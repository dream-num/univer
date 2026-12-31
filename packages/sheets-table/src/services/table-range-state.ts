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

import type { IRange } from '@univerjs/core';
import { Rectangle } from '@univerjs/core';
import type { Table } from '../models/table';
import type {
    ITableRangeChange,
    ITableRangeEditStep,
    ITableRangeProjection,
    ITableRangeReference,
} from './table-range.service';
import { getTableBodyRange, hasTableDataRows } from '../util/table-geometry';

export interface ITableLayout {
    subUnitId: string;
    range: IRange;
    bodyRange: IRange;
    showHeader: boolean;
    showFooter: boolean;
}

export type TableReferenceState =
    | {
        kind: 'table';
        tableId: string;
        sheetId: string;
        scope: 'full';
        includeHeader: boolean;
    }
    | {
        kind: 'table';
        tableId: string;
        sheetId: string;
        scope: 'subset';
        startOffset: number;
        endOffset: number;
        includeHeader: boolean;
        includeTotals: boolean;
    };

export type ReferenceState =
    | { kind: 'ordinary'; sheetId: string; range: IRange }
    | TableReferenceState
    | { kind: 'invalid' };

export interface IProjectedReference {
    range: IRange;
    hasHeader: boolean;
}

export interface ITableBindingMatch {
    state: TableReferenceState;
    reference: ITableRangeReference;
}

export function createTableLayout(
    subUnitId: string,
    range: IRange,
    showHeader: boolean,
    showFooter: boolean
): ITableLayout {
    return {
        subUnitId,
        range: { ...range },
        bodyRange: getTableBodyRange(range, showHeader, showFooter),
        showHeader,
        showFooter,
    };
}

export function captureTableLayout(table: Table): ITableLayout {
    return createTableLayout(
        table.getSubunitId(),
        table.getRange(),
        table.isShowHeader(),
        table.isShowFooter()
    );
}

export function getReferenceRange(state: ReferenceState, layout?: ITableLayout): IProjectedReference | null {
    if (state.kind === 'invalid') return null;
    if (state.kind === 'ordinary') return { range: { ...state.range }, hasHeader: false };
    if (!layout || !hasTableDataRows(layout.range, layout.showHeader, layout.showFooter)) return null;

    const { range: bounds, bodyRange: body, showHeader, showFooter } = layout;
    const startColumn = state.scope === 'full' ? bounds.startColumn : bounds.startColumn + state.startOffset;
    const endColumn = state.scope === 'full' ? bounds.endColumn : bounds.startColumn + state.endOffset;
    if (startColumn > endColumn || startColumn < bounds.startColumn || endColumn > bounds.endColumn) {
        return null;
    }

    const hasHeader = state.includeHeader && showHeader;
    const startRow = hasHeader ? bounds.startRow : body.startRow;
    const endRow = state.scope === 'subset' && state.includeTotals && showFooter ? bounds.endRow : body.endRow;
    if (startRow > endRow) return null;

    return {
        range: { startRow, endRow, startColumn, endColumn },
        hasHeader,
    };
}

export function bindTableReference(
    layout: ITableLayout,
    tableId: string,
    source: IRange
): ITableBindingMatch | undefined {
    const { range: bounds, bodyRange: body, showHeader, showFooter, subUnitId } = layout;
    // Without a data row there is no table body to bind to, so the source remains an ordinary range.
    if (!hasTableDataRows(bounds, showHeader, showFooter)
        || !Rectangle.contains(bounds, source)
        || (source.startRow !== bounds.startRow && source.startRow !== body.startRow)
        || (source.endRow !== bounds.endRow && source.endRow !== body.endRow)) {
        return undefined;
    }

    const isFullWidth = source.startColumn === bounds.startColumn && source.endColumn === bounds.endColumn;
    // A headerless Table has no header row to exclude; enabling headers later turns the top row into the header.
    const includeHeader = !showHeader || source.startRow < body.startRow;
    const state: TableReferenceState = isFullWidth
        ? { kind: 'table', tableId, sheetId: subUnitId, scope: 'full', includeHeader }
        : {
            kind: 'table',
            tableId,
            sheetId: subUnitId,
            scope: 'subset',
            startOffset: source.startColumn - bounds.startColumn,
            endOffset: source.endColumn - bounds.startColumn,
            includeHeader,
            includeTotals: showFooter && source.endRow === bounds.endRow,
        };

    const projected = getReferenceRange(state, layout);
    if (!projected) return undefined;

    return {
        state,
        reference: {
            tableId,
            subUnitId,
            range: projected.range,
            headerVisible: showHeader,
            hasHeader: projected.hasHeader,
            dataEndRow: body.endRow,
            isFullWidth,
        },
    };
}

function tableGrew(before: ITableLayout, after: ITableLayout): boolean {
    return after.range.endRow - after.range.startRow > before.range.endRow - before.range.startRow
        || after.range.endColumn - after.range.startColumn > before.range.endColumn - before.range.startColumn;
}

function nextBoundState(
    state: TableReferenceState,
    beforeLayout: ITableLayout,
    afterLayout: ITableLayout,
    canGrowHeader = false
): TableReferenceState {
    if (state.scope === 'full') {
        const includeHeader = state.includeHeader || (canGrowHeader && afterLayout.showHeader && tableGrew(beforeLayout, afterLayout));
        return { ...state, sheetId: afterLayout.subUnitId, includeHeader };
    }
    return { ...state, sheetId: afterLayout.subUnitId };
}

function applyColumnSpanState(
    state: Extract<TableReferenceState, { scope: 'subset' }>,
    afterLayout: ITableLayout,
    startOffset: number,
    endOffset: number
): TableReferenceState {
    const afterColCount = afterLayout.range.endColumn - afterLayout.range.startColumn + 1;
    // Any bound reference spanning every surviving column becomes full-width (and excludes totals per Excel).
    if (startOffset === 0 && endOffset === afterColCount - 1) {
        return {
            kind: 'table',
            tableId: state.tableId,
            sheetId: afterLayout.subUnitId,
            scope: 'full',
            includeHeader: state.includeHeader,
        };
    }
    return { ...state, sheetId: afterLayout.subUnitId, startOffset, endOffset };
}

export function applyLayoutStep(layout: ITableLayout, step: ITableRangeEditStep): ITableLayout {
    switch (step.kind) {
        case 'insert':
        case 'remove': {
            const delta = step.kind === 'insert' ? step.count : -step.count;
            const nextRange = step.axis === 'row'
                ? { ...layout.range, endRow: layout.range.endRow + delta }
                : { ...layout.range, endColumn: layout.range.endColumn + delta };
            return createTableLayout(layout.subUnitId, nextRange, layout.showHeader, layout.showFooter);
        }
        case 'resize':
            return createTableLayout(layout.subUnitId, step.newRange, layout.showHeader, layout.showFooter);
        case 'visibility':
            return createTableLayout(
                layout.subUnitId,
                layout.range,
                step.showHeader ?? layout.showHeader,
                step.showFooter ?? layout.showFooter
            );
        case 'move':
            return createTableLayout(step.toSubUnitId, step.toRange, layout.showHeader, layout.showFooter);
    }
}

function applyStepToState(
    state: ReferenceState,
    beforeLayout: ITableLayout,
    afterLayout: ITableLayout,
    step: ITableRangeEditStep,
    fallbackRange: IRange
): ReferenceState {
    if (state.kind !== 'table') return state;
    const degradeRange = getReferenceRange(state, beforeLayout)?.range ?? fallbackRange;

    switch (step.kind) {
        case 'visibility':
            return { ...state, sheetId: afterLayout.subUnitId };
        case 'move': {
            const afterColCount = afterLayout.range.endColumn - afterLayout.range.startColumn + 1;
            if (state.scope === 'subset' && state.endOffset >= afterColCount) {
                return { kind: 'ordinary', sheetId: afterLayout.subUnitId, range: degradeRange };
            }
            return nextBoundState(state, beforeLayout, afterLayout, true);
        }
        case 'resize': {
            if (state.scope === 'full') {
                return nextBoundState(state, beforeLayout, afterLayout, true);
            }
            const absStart = beforeLayout.range.startColumn + state.startOffset;
            const absEnd = beforeLayout.range.startColumn + state.endOffset;
            if (absStart < afterLayout.range.startColumn || absEnd > afterLayout.range.endColumn) {
                return { kind: 'ordinary', sheetId: afterLayout.subUnitId, range: degradeRange };
            }
            return applyColumnSpanState(
                state,
                afterLayout,
                absStart - afterLayout.range.startColumn,
                absEnd - afterLayout.range.startColumn
            );
        }
        case 'insert':
        case 'remove': {
            const isInsert = step.kind === 'insert';
            if (step.axis === 'row' || state.scope === 'full') {
                return nextBoundState(state, beforeLayout, afterLayout, isInsert);
            }
            const relIndex = step.index - beforeLayout.range.startColumn;
            if (isInsert) {
                const startOffset = state.startOffset + (relIndex <= state.startOffset ? step.count : 0);
                const endOffset = state.endOffset + (relIndex <= state.endOffset ? step.count : 0);
                return { ...state, sheetId: afterLayout.subUnitId, startOffset, endOffset };
            }
            const startOffset = state.startOffset - Math.min(step.count, Math.max(0, state.startOffset - relIndex));
            const endOffset = state.endOffset - Math.min(step.count, Math.max(0, state.endOffset - relIndex + 1));
            // Deleting every referenced column invalidates the reference instead of rebinding adjacent data.
            if (startOffset > endOffset) return { kind: 'invalid' };
            return applyColumnSpanState(state, afterLayout, startOffset, endOffset);
        }
    }
}

export function projectTableReferenceEdits(
    beforeLayout: ITableLayout,
    tableId: string,
    source: IRange,
    edits: readonly ITableRangeEditStep[]
): ITableRangeProjection | undefined {
    if (!edits.length) return undefined;
    const matched = bindTableReference(beforeLayout, tableId, source);
    if (!matched) return undefined;

    const initialState = matched.state;
    const beforeProjected = getReferenceRange(initialState, beforeLayout);
    if (!beforeProjected) return undefined;

    let currentState: ReferenceState = initialState;
    let currentLayout: ITableLayout = beforeLayout;
    let lastValidRange: IRange = beforeProjected.range;
    let rowIndex: number | undefined;
    let columnIndex: number | undefined;

    for (const step of edits) {
        const nextLayout = applyLayoutStep(currentLayout, step);
        if (step.kind === 'insert' || step.kind === 'remove') {
            if (step.axis === 'row') {
                rowIndex = step.index;
            } else {
                columnIndex = step.index;
            }
        }
        currentState = applyStepToState(currentState, currentLayout, nextLayout, step, lastValidRange);
        currentLayout = nextLayout;
        if (currentState.kind === 'invalid') break;
        const stepProjected = getReferenceRange(currentState, currentLayout);
        if (stepProjected) {
            lastValidRange = stepProjected.range;
        }
    }

    const afterProjected = getReferenceRange(currentState, currentLayout);
    const subUnitId = currentState.kind === 'table'
        ? currentLayout.subUnitId
        : currentState.kind === 'ordinary'
            ? currentState.sheetId
            : beforeLayout.subUnitId;

    if (currentState.kind === 'invalid' || !afterProjected) {
        return {
            before: beforeProjected.range,
            after: null,
            subUnitId,
            change: {
                before: beforeProjected.range,
                after: null,
                subUnitId,
            },
        };
    }

    const isBound = currentState.kind === 'table';
    const rangeChanged = !Rectangle.equals(beforeProjected.range, afterProjected.range);
    const sheetChanged = subUnitId !== beforeLayout.subUnitId;
    const headerChanged = isBound && beforeProjected.hasHeader !== afterProjected.hasHeader;
    if (!rangeChanged && !sheetChanged && !headerChanged) {
        return undefined;
    }

    const change: ITableRangeChange = {
        before: beforeProjected.range,
        after: afterProjected.range,
        subUnitId,
    };
    if (isBound) {
        change.hasHeader = afterProjected.hasHeader;
        change.previousHasHeader = beforeProjected.hasHeader;
        change.isFullWidth = initialState.scope === 'full';
        if (rangeChanged && rowIndex !== undefined) change.rowIndex = rowIndex;
        if (rangeChanged && columnIndex !== undefined) change.columnIndex = columnIndex;
    }

    return {
        before: beforeProjected.range,
        after: afterProjected.range,
        subUnitId,
        change,
    };
}
