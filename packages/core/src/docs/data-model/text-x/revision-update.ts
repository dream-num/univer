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
    IDocumentBody,
    IDocumentFormatRevisionSpan,
    IDocumentRevision,
    IDocumentRevisionSpan,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionAnchor, IDocumentRevisionUpdate, TextXAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { validFormatProperties } from './format-revision';

// A writer can reuse its freshly captured fragment when creating the local undo.
// Deserialized or rebased operations read from the receiver's current document.
const localDeleteBodies = new WeakMap<IDocumentBody, WeakMap<TextXAction, { index: number; fragment: IDocumentBody }>>();

export function rememberRevisionDeleteBody(action: TextXAction, source: IDocumentBody, index: number, fragment: IDocumentBody): void {
    let captures = localDeleteBodies.get(source);
    if (!captures) {
        captures = new WeakMap();
        localDeleteBodies.set(source, captures);
    }
    captures.set(action, { index, fragment });
}

export function takeRevisionDeleteBody(action: TextXAction, source: IDocumentBody, index: number): IDocumentBody | undefined {
    const captures = localDeleteBodies.get(source);
    const captured = captures?.get(action);
    captures?.delete(action);
    if (captured?.index === index) return { ...captured.fragment };
}

export function expireRevisionDeleteBodies(source: IDocumentBody): void {
    localDeleteBodies.delete(source);
}

interface ISourceRun {
    start: number;
    end: number;
    output: number;
    retained: boolean;
}

function mergeSpan(spans: IDocumentFormatRevisionSpan[], start: number, end: number, propertyKeys?: string[]): void {
    const previous = spans[spans.length - 1];
    if (previous && start === previous.end && Tools.diffValue(previous.propertyKeys, propertyKeys)) {
        previous.end = end;
    } else {
        spans.push({ start, end, ...(propertyKeys && { propertyKeys }) });
    }
}

/** A text operation maps all identities in a segment through the same compact index. */
export function revisionPositionMap(actions: TextXAction[], inverse = false): (revision: IDocumentRevision) => IDocumentRevision {
    if (!actions.some((action) => action.t !== TextXActionType.RETAIN && action.len > 0)) {
        return (revision) => revision;
    }
    const runs: ISourceRun[] = [];
    const beforeInsert = new Map<number, number>();
    let source = 0;
    let output = 0;
    for (const action of actions) {
        if (!action.len) continue;
        if (action.t === (inverse ? TextXActionType.DELETE : TextXActionType.INSERT)) {
            if (!beforeInsert.has(source)) beforeInsert.set(source, output);
            output += action.len;
        } else {
            const retained = action.t === TextXActionType.RETAIN;
            runs.push({ start: source, end: source + action.len, output, retained });
            source += action.len;
            if (retained) output += action.len;
        }
    }
    runs.push({ start: source, end: Number.POSITIVE_INFINITY, output, retained: true });

    function findRun(offset: number): number {
        let low = 0;
        let high = runs.length - 1;
        while (low < high) {
            const mid = Math.floor((low + high) / 2);
            if (runs[mid].end <= offset) low = mid + 1;
            else high = mid;
        }
        return low;
    }

    return (revision) => {
        if (revision.kind === 'insert' && revision.moveStart !== undefined) {
            const start = moveOffset(actions, revision.moveStart, 'right', inverse);
            if (start !== revision.moveStart) revision = { ...revision, moveStart: start };
        }
        const scope = revision.moveRange;
        if (scope) {
            const held = scope.nestedText && scope.start === scope.end;
            const start = moveOffset(actions, scope.start, held ? 'left' : 'right', inverse);
            const end = Math.max(start, moveOffset(actions, scope.end, 'left', inverse));
            if (scope.start !== start || scope.end !== end) revision = { ...revision, moveRange: { ...scope, start, end } };
        }
        if ('at' in revision) {
            const { offset, bias } = revision.at;
            const run = runs[findRun(offset)];
            const after = run.output + (run.retained ? offset - run.start : 0);
            const moved = bias === 'left' ? beforeInsert.get(offset) ?? after : after;
            return moved === offset ? revision : { ...revision, at: { offset: moved, bias } };
        }
        const spans: IDocumentFormatRevisionSpan[] = [];
        for (const span of revision.spans) {
            for (let i = findRun(span.start); runs[i].start < span.end; i++) {
                const run = runs[i];
                if (run.retained) {
                    mergeSpan(spans, run.output + Math.max(span.start - run.start, 0), run.output + Math.min(span.end, run.end) - run.start, 'propertyKeys' in span ? span.propertyKeys : undefined);
                }
                if (run.end >= span.end) break;
            }
        }
        return spans.length === revision.spans.length && spans.every((span, i) =>
            span.start === revision.spans[i].start && span.end === revision.spans[i].end)
            ? revision
            : { ...revision, spans };
    };
}

export function hasRevisionUpdates(actions: TextXAction[]): boolean {
    return actions.some((action) => action.t === TextXActionType.RETAIN && (action.revisionUpdates || action.oldRevisionUpdates || action.revisionAnchors));
}

export function getRevisionUpdates(actions: TextXAction[], old = false): IDocumentRevisionUpdate[] {
    return actions.flatMap((action) => action.t === TextXActionType.RETAIN
        ? (old ? action.oldRevisionUpdates : action.revisionUpdates) ?? []
        : []);
}

export function withoutRevisionUpdates(actions: TextXAction[]): TextXAction[] {
    return actions.flatMap((action): TextXAction[] => {
        if (action.t !== TextXActionType.RETAIN || !(action.revisionUpdates || action.oldRevisionUpdates || action.revisionAnchors)) return [action];
        const { revisionUpdates, oldRevisionUpdates, revisionAnchors, ...rest } = action;
        return rest.len || rest.body || rest.rangeUpdates ? [rest] : [];
    });
}

export function appendRevisionUpdates(actions: TextXAction[], revisionUpdates: IDocumentRevisionUpdate[], oldRevisionUpdates?: IDocumentRevisionUpdate[]): TextXAction[] {
    return revisionUpdates.length || oldRevisionUpdates?.length
        ? [...actions, { t: TextXActionType.RETAIN, len: 0, revisionUpdates, ...(oldRevisionUpdates ? { oldRevisionUpdates } : {}) }]
        : actions;
}

export function moveRevisionUpdates(updates: IDocumentRevisionUpdate[], actions: TextXAction[]): IDocumentRevisionUpdate[] {
    if (!updates.length) return [];
    const move = revisionPositionMap(actions);
    return updates.map((update) => ({ ...update, revision: update.revision && move(update.revision) }));
}

export function getRevisionAnchors(actions: TextXAction[]): IDocumentRevisionAnchor[] {
    return actions.flatMap((action) => action.t === TextXActionType.RETAIN ? action.revisionAnchors ?? [] : []);
}

export function appendRevisionAnchors(actions: TextXAction[], revisionAnchors: IDocumentRevisionAnchor[]): TextXAction[] {
    return revisionAnchors.length ? [...actions, { t: TextXActionType.RETAIN, len: 0, revisionAnchors }] : actions;
}

function moveOffset(actions: TextXAction[], offset: number, bias: 'left' | 'right', inverse = false): number {
    let cursor = 0;
    let result = offset;
    for (const action of actions) {
        if (action.t === TextXActionType.RETAIN) {
            cursor += action.len;
        } else if (action.t === (inverse ? TextXActionType.DELETE : TextXActionType.INSERT)) {
            if (cursor < result || (cursor === result && bias === 'right')) result += action.len;
            cursor += action.len;
        } else if (cursor < result) {
            result -= Math.min(action.len, result - cursor);
        }
    }
    return result;
}

/** Only a deletion touching an anchor needs to send its previous relative ordering. */
export function captureDocumentRevisionAnchors(body: IDocumentBody, actions: TextXAction[]): TextXAction[] {
    if (!body.revisions || !actions.some((a) => a.t === TextXActionType.DELETE)) return actions;
    const deletes: Array<{ start: number; end: number }> = [];
    let offset = 0;
    for (const action of actions) {
        if (action.t === TextXActionType.INSERT) continue;
        if (action.t === TextXActionType.DELETE) deletes.push({ start: offset, end: offset + action.len });
        offset += action.len;
    }
    const touched = new Set(getRevisionUpdates(actions).map((update) => update.revisionId));
    const anchors: IDocumentRevisionAnchor[] = [];
    for (const [id, revision] of Object.entries(body.revisions)) {
        if (touched.has(id)) continue;
        let anchor;
        if ('at' in revision) {
            anchor = revision.at;
        } else if (revision.kind === 'insert' && revision.moveStart !== undefined) {
            anchor = { offset: revision.moveStart, bias: 'right' as const };
        }
        if (!anchor) continue;
        const { offset: before, bias } = anchor;
        if (deletes.some(({ start, end }) => start <= before && before <= end)) {
            anchors.push({ id, bias, before, after: moveOffset(actions, before, bias) });
        }
    }
    return appendRevisionAnchors(actions, anchors);
}

export function composeRevisionAnchors(first: TextXAction[], second: TextXAction[]): IDocumentRevisionAnchor[] {
    const result = new Map<string, IDocumentRevisionAnchor>();
    for (const item of getRevisionAnchors(first)) {
        result.set(item.id, { ...item, after: moveOffset(second, item.after, item.bias) });
    }
    for (const item of getRevisionAnchors(second)) {
        const before = result.get(item.id)?.before ?? moveOffset(first, item.before, item.bias, true);
        result.set(item.id, { ...item, before });
    }
    return Array.from(result.values());
}

export function transformRevisionAnchors(
    own: TextXAction[],
    peer: TextXAction[],
    ownAfterPeer: TextXAction[],
    peerAfterOwn: TextXAction[],
    ownFirst: boolean,
    rebaseDecision = false
): IDocumentRevisionAnchor[] {
    if (rebaseDecision) {
        // A grouped decision can restore several fragments at one position. Move its
        // explicit endpoints independently, without inheriting anchors from prior votes.
        return getRevisionAnchors(own).map(({ id, bias, before, after }) => ({
            id,
            bias,
            before: moveOffset(peer, before, bias),
            after: moveOffset(peerAfterOwn, after, bias),
        }));
    }
    const left = new Map(getRevisionAnchors(own).map((item) => [item.id, item]));
    const right = new Map(getRevisionAnchors(peer).map((item) => [item.id, item]));
    // An insertion moves anchors implicitly. Copying the peer's deletion metadata
    // would turn a direct edit into an explicit (and stale) revision update.
    if (!left.size && !ownFirst && !own.some((action) => action.t === TextXActionType.DELETE)) return [];
    const removed = new Set(getRevisionUpdates(peer).filter((update) => update.revision === null).map((update) => update.revisionId));
    const result: IDocumentRevisionAnchor[] = [];
    for (const id of new Set([...left.keys(), ...right.keys()])) {
        if (removed.has(id)) continue;
        const original = left.get(id) ?? right.get(id)!;
        const { before, bias } = original;
        const afterLeft = left.get(id)?.after ?? moveOffset(own, before, bias);
        const afterRight = right.get(id)?.after ?? moveOffset(peer, before, bias);
        const after = ownFirst ? moveOffset(peerAfterOwn, afterLeft, bias) : moveOffset(ownAfterPeer, afterRight, bias);
        result.push({ id, bias, before: afterRight, after });
    }
    return result;
}

function validSpan(span: IDocumentRevisionSpan, length: number): boolean {
    return !!span && Number.isSafeInteger(span.start) && Number.isSafeInteger(span.end) && span.start >= 0 && span.end > span.start && span.end <= length;
}

function validateUpdate({ revisionId, revision }: IDocumentRevisionUpdate, length: number): void {
    if (typeof revisionId !== 'string' || !revisionId || ['__proto__', 'constructor', 'prototype'].includes(revisionId)) {
        throw new Error('Invalid document revision identity.');
    }
    if (revision === null) return;
    if (!revision?.author || typeof revision.author.name !== 'string') throw new Error('Invalid revision author.');
    if ('moveStart' in revision && (!revision.moveId || revision.kind !== 'insert' ||
        typeof revision.moveStart !== 'number' || !Number.isSafeInteger(revision.moveStart) ||
        revision.moveStart < 0 || revision.moveStart > length)) {
        throw new Error('Invalid document move start.');
    }
    if ('trailingParagraphId' in revision && (revision.kind !== 'insert' ||
        typeof revision.trailingParagraphId !== 'string' || !revision.trailingParagraphId)) {
        throw new Error('Invalid trailing paragraph identity.');
    }
    if (revision.moveRange) {
        const { start, end, children } = revision.moveRange;
        if (!revision.moveId || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || end > length ||
            (revision.moveRange.nestedText !== undefined && (revision.moveRange.nestedText !== true || revision.moveRange.tableId !== undefined)) ||
            (revision.moveRange.tableId !== undefined && (typeof revision.moveRange.tableId !== 'string' || !revision.moveRange.tableId)) ||
            !Array.isArray(children) || new Set(children).size !== children.length || children.some((id) => typeof id !== 'string' || !id || id in Object.prototype)) {
            throw new Error('Invalid document move range.');
        }
    }
    if (revision.moveId !== undefined && (typeof revision.moveId !== 'string' || !revision.moveId || revision.kind === 'format')) {
        throw new Error('Invalid move revision.');
    }
    if (revision.kind === 'deleteTableRow' && !revision.tableRow) throw new Error('Missing deleted row owner.');
    if (revision.kind === 'deleteTableCell' && !revision.tableCell) throw new Error('Missing deleted cell owner.');
    if ('tableCell' in revision && ((revision.kind !== 'insert' && revision.kind !== 'deleteTableCell') || !revision.tableCell ||
        typeof revision.tableCell.tableId !== 'string' || !revision.tableCell.tableId || revision.tableRow || revision.moveId ||
        !Array.isArray(revision.spans) || revision.spans.length !== 1 || revision.spans[0].end !== revision.spans[0].start + 1)) {
        throw new Error('Invalid table cell revision.');
    }
    if ('tableRow' in revision && ((revision.kind !== 'insert' && revision.kind !== 'deleteTableRow') || !revision.tableRow || typeof revision.tableRow.tableId !== 'string' ||
        !revision.tableRow.tableId || !Array.isArray(revision.spans) || !revision.spans.length || (revision.kind === 'insert' && revision.spans.length !== 1) || revision.spans.some((s) => s.end !== s.start + 1))) {
        throw new Error('Invalid table row revision.');
    }
    if (revision.kind === 'format' && !validFormatProperties(revision)) throw new Error('Invalid formatting revision properties.');
    if (revision.kind === 'insert' || revision.kind === 'insertParagraphMark' || revision.kind === 'format' || revision.kind === 'deleteTableRow' || revision.kind === 'deleteTableCell') {
        if (!Array.isArray(revision.spans) || revision.spans.some((span, i) => !validSpan(span, length) || (i > 0 && span.start < revision.spans[i - 1].end))) {
            throw new Error('Invalid insertion revision spans.');
        }
    } else if (revision.kind === 'delete' || revision.kind === 'deleteParagraphMark') {
        if (!revision.at || !Number.isSafeInteger(revision.at.offset) || revision.at.offset < 0 || revision.at.offset > length ||
            !['left', 'right'].includes(revision.at.bias) || typeof revision.fragment?.dataStream !== 'string' || revision.fragment.revisions ||
            [revision.sourceSpans, revision.sourceFormats, revision.movePrefixes].some((spans) => spans && (!Array.isArray(spans) || spans.some((span) =>
                !validSpan(span, revision.fragment.dataStream.length) || !span.revisionId)))) {
            throw new Error('Invalid deletion revision anchor or fragment.');
        }
    } else {
        throw new Error('Invalid document revision kind.');
    }
}

/** Prepare before applying any text so a malformed update cannot partially change the body. */
export function revisionsAfterActions(doc: IDocumentBody, actions: TextXAction[]): IDocumentBody['revisions'] {
    const updates = getRevisionUpdates(actions);
    const length = actions.reduce((size, action) => {
        if (action.t === TextXActionType.INSERT) return size + action.len;
        if (action.t === TextXActionType.DELETE) return size - action.len;
        return size;
    }, doc.dataStream.length);
    for (const update of updates) {
        validateUpdate(update, length);
        if (update.createsSplit && doc.revisions && Object.prototype.hasOwnProperty.call(doc.revisions, update.revisionId)) {
            throw new Error('Duplicate split deletion identity.');
        }
    }
    // Build the next map in one pass. Metadata-only decisions preserve all
    // surviving positions and need no per-revision transform.
    const revisions: NonNullable<IDocumentBody['revisions']> = Object.create(null);
    if (doc.revisions) {
        const move = actions.some((action) => action.t !== TextXActionType.RETAIN && action.len > 0)
            ? revisionPositionMap(actions)
            : undefined;
        for (const id of Object.keys(doc.revisions)) {
            const revision = doc.revisions[id];
            revisions[id] = move ? move(revision) : revision;
        }
    }
    for (const { id, after } of getRevisionAnchors(actions)) {
        if (!Number.isSafeInteger(after) || after < 0 || after > length) throw new Error('Invalid revision anchor offset.');
        const revision = revisions[id];
        if (revision && 'at' in revision) revisions[id] = { ...revision, at: { ...revision.at, offset: after } };
        else if (revision?.kind === 'insert' && revision.moveStart !== undefined) revisions[id] = { ...revision, moveStart: after };
    }
    for (const { revisionId, revision } of updates) {
        if (revision) revisions[revisionId] = Tools.deepClone(revision);
        else delete revisions[revisionId];
    }
    return Object.keys(revisions).length ? revisions : undefined;
}
