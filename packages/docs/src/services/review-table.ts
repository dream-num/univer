/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {
    DocumentDataModel,
    IDocumentBody,
    IDocumentFormatRevision,
    IDocumentRevisionAuthor,
    IDocumentRevisionUpdate,
    ITableFormatPositions,
    JSONXActions,
    TableFormatTarget,
} from '@univerjs/core';
import {
    getRevisionUpdates,
    getRichTextEditPath,
    getTableFormatPositions,
    getTableFormatRestorations,
    getTableProperty,
    getTableResizeGroups,
    isTableFormatProperty,
    JSON1,
    JSONX,
    TextX,
    TextXActionType,
    Tools,
} from '@univerjs/core';

type Path = (string | number)[];
interface IOwner {
    target: TableFormatTarget;
    anchor: number;
    path: Path;
    keys: Set<string>;
    tableId: string;
}

function tableOwner(path: Path, positions: ITableFormatPositions): Omit<IOwner, 'tableId' | 'keys'> | undefined {
    const [key, row, cells, column] = path;
    if (key === 'tableColumns') {
        if (typeof row !== 'number' || cells !== 'size') return;
        return { target: 'tableGrid', anchor: positions.table, path: [] };
    }
    if (key !== 'tableRows') return { target: 'table', anchor: positions.table, path: [] };
    if (typeof row !== 'number' || !positions.rows[row]) return;
    if (cells !== 'tableCells') return { target: 'tableRow', anchor: positions.rows[row].start, path: [key, row] };
    if (typeof column !== 'number') return;
    const anchor = positions.rows[row].cells[column];
    if (anchor !== undefined) return { target: 'tableCell', anchor, path: [key, row, cells, column] };
}

function valueOperation(path: Path, before: unknown, after: unknown): JSONXActions {
    const json = JSONX.getInstance();
    if (after === undefined) return json.removeOp(path, before);
    if (before === undefined) return json.insertOp(path, after);
    return json.replaceOp(path, before, after);
}

/** Rebuild semantic table-property edits at both the writer and the collaboration authority. */
export function getTableFormatEdit(document: DocumentDataModel, segmentId: string, actions: JSONXActions) {
    const snapshot = document.getSnapshot();
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    const note = snapshot.notes?.[segmentId];
    const tables = note ? note.tableSource : snapshot.tableSource;
    const tablePath: Path = note ? ['notes', segmentId, 'tableSource'] : ['tableSource'];
    if (!body?.tables?.length || !tables || !actions) return;
    const textPath = getRichTextEditPath(document, segmentId);
    const owners = new Map<string, IOwner>();
    const positions = new Map<string, ITableFormatPositions>();
    let properties: JSONXActions = null;
    let valid = true;
    let submittedResizeLink = false;
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        if (!valid) return;
        const path = cursor.getPath();
        if (path.length === textPath.length && textPath.every((key, index) => path[index] === key) && component.et === TextX.id) {
            // The authority compares the entire submitted body operation with the rebuilt one.
            if (!Array.isArray(component.e) || component.e.some((a) => a.t !== TextXActionType.RETAIN || a.len !== 0 || a.body)) valid = false;
            else submittedResizeLink = getRevisionUpdates(component.e).some(({ revision }) => revision?.kind === 'format' && revision.tableSizeRevisionId !== undefined);
            return;
        }
        const [tableId, ...localPath] = path.slice(tablePath.length);
        if (!tablePath.every((key, index) => key === path[index]) || typeof tableId !== 'string' || !Object.prototype.hasOwnProperty.call(tables, tableId) ||
            !localPath.length || Object.keys(component).some((k) => k !== 'i' && k !== 'r') ||
            localPath.some((key) => typeof key === 'string' && ['__proto__', 'prototype', 'constructor'].includes(key))) {
            valid = false;
            return;
        }
        const loc = positions.get(tableId) ?? getTableFormatPositions(body, tableId);
        if (loc) positions.set(tableId, loc);
        const owner = loc && tableOwner(localPath, loc);
        const key = owner && localPath[owner.path.length];
        if (!owner || typeof key !== 'string' || !isTableFormatProperty(owner.target, key) || !getTableProperty(tables, [tableId, ...owner.path])) {
            valid = false;
            return;
        }
        const current = getTableProperty(snapshot, path);
        if (('r' in component) !== (current !== undefined) || (!('i' in component) && !('r' in component)) ||
            ('r' in component && !Tools.diffValue(current, component.r))) {
            valid = false;
            return;
        }
        const mapKey = JSON.stringify([tableId, owner.target, owner.anchor]);
        const item = owners.get(mapKey) ?? { ...owner, tableId, keys: new Set<string>() };
        item.keys.add(key);
        owners.set(mapKey, item);
        properties = JSONX.compose(properties, valueOperation(path, current, component.i));
    });
    if (!valid || !properties || !owners.size) return;
    const after = JSONX.apply(snapshot, properties) as unknown as typeof snapshot;
    const proposed: Pick<IDocumentFormatRevision, 'target' | 'properties' | 'spans' | 'tableId'>[] = [];
    for (const { tableId, path, keys, target, anchor } of owners.values()) {
        const changed: IDocumentFormatRevision['properties'] = [];
        for (const key of keys) {
            const at = [tableId, ...path, key];
            const before = getTableProperty(tables, at);
            const next = getTableProperty(note ? after.notes?.[segmentId].tableSource : after.tableSource, at);
            if (!Tools.diffValue(before, next)) changed.push({ key, ...(before !== undefined && { before }), ...(next !== undefined && { after: next }) });
        }
        if (changed.length) proposed.push({ tableId, target, spans: [{ start: anchor, end: anchor + 1 }], properties: changed });
    }
    if (!proposed.length) return;
    return { textPath, properties, proposed, body, submittedResizeLink };
}

export function trackTableFormatEdit(edit: NonNullable<ReturnType<typeof getTableFormatEdit>>, author: IDocumentRevisionAuthor, date: string, nextId: () => string, linkResize = true): JSONXActions {
    const used = new Set(Object.keys(edit.body.revisions ?? {}));
    const updates = edit.proposed.map((change) => {
        const revisionId = nextId();
        if (!revisionId || used.has(revisionId)) throw new Error('Duplicate table revision identity.');
        used.add(revisionId);
        return { revisionId, revision: { kind: 'format' as const, ...change, author, date } };
    });
    if (linkResize && updates.length === 2) {
        const size = updates.find(({ revision }) => revision.target === 'table' && revision.properties.length === 1 && revision.properties[0].key === 'size');
        const grid = updates.find(({ revision }) => revision.target === 'tableGrid');
        if (size && grid && size.revision.tableId === grid.revision.tableId) {
            const revision: IDocumentFormatRevision = grid.revision;
            revision.tableSizeRevisionId = size.revisionId;
        }
    }
    return JSONX.compose(edit.properties, JSONX.getInstance().editOp([{ t: TextXActionType.RETAIN, len: 0, revisionUpdates: updates }], edit.textPath));
}

function changedColumn(grid: IDocumentFormatRevision): number | undefined {
    const { before, after } = grid.properties[0];
    if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) return;
    const changed = after.flatMap((column, index) => Tools.diffValue(column, before[index]) ? [] : [index]);
    if (changed.length === 1) return changed[0];
}

function withPreviousResize(entry: IDocumentFormatRevision, previous: IDocumentFormatRevision): IDocumentFormatRevision {
    return { ...entry, properties: [{ ...entry.properties[0], before: previous.properties[0].after }] };
}

/** Concurrent drags from the same grid have independent review records but only one visible width. */
export function reviewCompetingResizes(body: IDocumentBody, size: IDocumentFormatRevision, grid: IDocumentFormatRevision, decision: 'accept' | 'reject') {
    const updates: IDocumentRevisionUpdate[] = [];
    const column = changedColumn(grid);
    if (!grid.tableSizeRevisionId || column === undefined) return { size, grid, updates };
    const groups = getTableResizeGroups(body);
    for (const id of [...groups.keys()].sort()) {
        const peer = body.revisions![id];
        const [gridId] = groups.get(id)!;
        const peerGrid = body.revisions![gridId];
        if (id === grid.tableSizeRevisionId || peer.kind !== 'format' || peer.tableId !== size.tableId ||
            peerGrid.kind !== 'format' || peerGrid.tableSizeRevisionId !== id || changedColumn(peerGrid) !== column ||
            !Tools.diffValue(peer.properties[0].before, size.properties[0].before) ||
            !Tools.diffValue(peerGrid.properties[0].before, grid.properties[0].before)) {
            continue;
        }

        // Rejecting the visible proposal exposes another pending proposal. Accepting one
        // establishes the width that each remaining proposal must restore on rejection.
        if (decision === 'reject') return { size: withPreviousResize(size, peer), grid: withPreviousResize(grid, peerGrid), updates };
        updates.push({ revisionId: id, revision: withPreviousResize(peer, size) }, { revisionId: gridId, revision: withPreviousResize(peerGrid, grid) });
    }
    return { size, grid, updates };
}

export function rejectTableFormat(document: DocumentDataModel, segmentId: string, revision: IDocumentFormatRevision, resizeGrid?: IDocumentFormatRevision): JSONXActions {
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    if (!body) return null;
    let result: JSONXActions = null;
    const snapshot = document.getSnapshot();
    const note = snapshot.notes?.[segmentId];
    const tablePath: Path = note ? ['notes', segmentId, 'tableSource'] : ['tableSource'];
    for (const { path, current, previous } of getTableFormatRestorations(note ? note.tableSource : snapshot.tableSource, body, revision, resizeGrid)) {
        result = JSONX.compose(result, valueOperation([...tablePath, ...path], current, previous));
    }
    return result;
}
