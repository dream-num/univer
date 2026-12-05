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

import type { IDocumentBody, IDocumentFormatRevision, ITables } from '../../../types/interfaces/i-document-data';
import { Tools } from '../../../shared/tools';
import { DataStreamTreeTokenType as Token } from '../types';

export type TableFormatTarget = 'table' | 'tableGrid' | 'tableRow' | 'tableCell';
type TableFormat = IDocumentFormatRevision & { target: TableFormatTarget; tableId: string };
type Property = IDocumentFormatRevision['properties'][number];

const tableKeys: Record<TableFormatTarget, ReadonlySet<string>> = {
    table: new Set(['styleId', 'align', 'indent', 'textWrap', 'position', 'dist', 'size', 'directTableWidth', 'sourceSize', 'cellMargin', 'cellSpacing', 'borderDefaults', 'layout', 'overlap', 'description']),
    tableGrid: new Set(['tableColumns']),
    tableRow: new Set(['cellSpacing', 'defaultCellSpacing', 'cellMargin', 'borderDefaults', 'trHeight', 'repeatHeaderRow', 'cantSplit', 'widthBefore', 'widthAfter']),
    tableCell: new Set(['margin', 'backgroundColor', 'borderLeft', 'borderRight', 'borderTop', 'borderBottom', 'size', 'tcWidthType', 'tcFitText', 'tcHideMark', 'textDirection', 'vAlign']),
};

export function isTableFormatRevision(revision: IDocumentFormatRevision): revision is TableFormat {
    return typeof revision.tableId === 'string' && revision.tableId.length > 0 && Object.prototype.hasOwnProperty.call(tableKeys, revision.target);
}

export function isTableFormatProperty(target: TableFormatTarget, key: string): boolean {
    return tableKeys[target].has(key);
}

export interface ITableFormatPositions {
    table: number;
    rows: Array<{ start: number; end: number; cells: number[] }>;
}

/** Row and cell ordinals count only this table's tokens. Nested tables have separate identities. */
export function getTableFormatPositions(body: IDocumentBody, id: string): ITableFormatPositions | undefined {
    const ref = body.tables?.find((entry) => entry.tableId === id);
    if (!ref || body.dataStream[ref.startIndex] !== Token.TABLE_START || body.dataStream[ref.endIndex - 1] !== Token.TABLE_END) return;
    const rows: ITableFormatPositions['rows'] = [];
    let depth = 0;
    for (let index = ref.startIndex; index < ref.endIndex; index++) {
        const token = body.dataStream[index];
        if (token === Token.TABLE_START) depth++;
        else if (token === Token.TABLE_END) depth--;
        else if (depth === 1 && token === Token.TABLE_ROW_START) rows.push({ start: index, end: index, cells: [] });
        else if (depth === 1 && token === Token.TABLE_ROW_END && rows.length) rows[rows.length - 1].end = index + 1;
        else if (depth === 1 && token === Token.TABLE_CELL_START) rows.at(-1)?.cells.push(index);
    }
    return { table: ref.startIndex, rows };
}

export function getTableFormatOwnerPath(positions: ITableFormatPositions, target: TableFormatTarget, anchor: number): (number | string)[] | undefined {
    if (target === 'table' || target === 'tableGrid') return anchor === positions.table ? [] : undefined;
    for (const [row, item] of positions.rows.entries()) {
        if (target === 'tableRow' && item.start === anchor) return ['tableRows', row];
        if (target === 'tableCell') {
            const cell = item.cells.indexOf(anchor);
            if (cell >= 0) return ['tableRows', row, 'tableCells', cell];
        }
    }
}

export function getTableProperty(owner: unknown, path: (string | number)[]): unknown {
    for (const key of path) {
        if (owner == null || typeof owner !== 'object' || !Object.prototype.hasOwnProperty.call(owner, key)) return;
        owner = Reflect.get(owner, key);
    }
    return owner;
}

/** Restore the recorded leaves, leaving unrelated borders, widths and other later changes in place. */
function restoreValue(current: unknown, before: unknown, after: unknown): unknown {
    if (Tools.diffValue(current, after)) return before;
    const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';
    if (!object(current) || !object(after) || (before !== undefined && !object(before))) return current;
    if (Array.isArray(current) && (!Array.isArray(after) || !Array.isArray(before) || current.length !== after.length || after.length !== before.length)) return current;
    const result = Array.isArray(current) ? [...current] : { ...current };
    for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) {
        if (Tools.diffValue(before?.[key], after[key])) continue;
        const restored = restoreValue(current[key], before?.[key], after[key]);
        if (restored === undefined) Reflect.deleteProperty(result, key);
        else Reflect.set(result, key, restored);
    }
    return result;
}

export function getTableFormatRestorations(tables: ITables | undefined, body: IDocumentBody, revision: IDocumentFormatRevision): Array<{ path: (string | number)[]; current: unknown; previous: unknown }> {
    const result: Array<{ path: (string | number)[]; current: unknown; previous: unknown }> = [];
    if (!isTableFormatRevision(revision) || !tables?.[revision.tableId]) return result;
    const positions = getTableFormatPositions(body, revision.tableId);
    if (!positions) return result;
    for (const span of revision.spans) {
        const owner = getTableFormatOwnerPath(positions, revision.target, span.start);
        if (!owner) continue;
        for (const prop of revision.properties) {
            const path = [revision.tableId, ...owner, prop.key];
            const current = getTableProperty(tables, path);
            const previous = restoreValue(current, prop.before, prop.after);
            if (!Tools.diffValue(current, previous)) result.push({ path, current, previous });
        }
    }
    return result;
}

export function validTableFormatProperties(revision: IDocumentFormatRevision): boolean {
    return isTableFormatRevision(revision) && revision.properties.every((p: Property) =>
        p && !p.parent && isTableFormatProperty(revision.target, p.key) && ('before' in p || 'after' in p));
}
