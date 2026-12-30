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

import type { IMutationInfo, IRange, Nullable } from '@univerjs/core';
import type {
    ISheetCommandSharedParams,
    ITableRangeChange,
    ITableRangeReference,
} from '@univerjs/sheets';
import { Rectangle } from '@univerjs/core';
import {
    adjustRangeOnMutation,
    InsertColMutation,
    InsertRowMutation,
    RemoveSheetMutation,
} from '@univerjs/sheets';
import type { ITableChange, ITableLayout } from '../types/type';
import type { AtomicTableOp, ITableLayoutSnapshot, ITableRebuildPair } from './table-range-op';
import { getMoveRangeBounds, getMutationRange } from './table-range-op';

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
    /** Null only when a live data-only Table binding temporarily has no data rows. */
    range: Nullable<IRange>;
    hasHeader: boolean;
    emptyBody: boolean;
}

export interface ITableBindingMatch {
    state: TableReferenceState;
    reference: ITableRangeReference;
    emptyBody: boolean;
}

interface ITransitionMeta {
    rowIndex?: number;
    columnIndex?: number;
    fromWorksheet?: boolean;
    isFullWidth?: boolean;
}

export interface ITableTransitionResult extends ITransitionMeta {
    nextState: ReferenceState;
    afterLayout?: ITableLayout;
}

export interface IBatchNotification {
    before: Nullable<IRange>;
    after: Nullable<IRange>;
    subUnitId: string;
    change?: ITableRangeChange;
}

export interface IAtomicStepResult {
    nextState: ReferenceState;
    nextLayout?: ITableLayout;
    notification?: IBatchNotification;
}

export type TableLayoutLookup = (sheetId: string, range: IRange) => ITableLayoutSnapshot | undefined;

export function canAttachOrdinaryOnChange(change: ITableChange): boolean {
    return change.edit.type === 'add'
        || (change.edit.type !== 'delete' && !(change.edit.type === 'move' && change.edit.fromWorksheet));
}

export function getReferenceRange(state: ReferenceState, layout?: ITableLayout): IProjectedReference | null {
    if (state.kind === 'invalid') return null;
    if (state.kind === 'ordinary') return { range: { ...state.range }, hasHeader: false, emptyBody: false };
    if (!layout) return null;

    const { range: bounds, bodyRange: body, showHeader, showFooter } = layout;
    const startColumn = state.scope === 'full' ? bounds.startColumn : bounds.startColumn + state.startOffset;
    const endColumn = state.scope === 'full' ? bounds.endColumn : bounds.startColumn + state.endOffset;
    if (bounds.startRow > bounds.endRow || startColumn > endColumn || startColumn < bounds.startColumn || endColumn > bounds.endColumn) {
        return null;
    }

    const emptyBody = body.startRow > body.endRow;
    const hasHeader = state.includeHeader && showHeader;
    const startRow = hasHeader ? bounds.startRow : body.startRow;
    const endRow = state.scope === 'subset' && state.includeTotals && showFooter ? bounds.endRow : body.endRow;
    if (startRow > endRow) {
        // Table still exists with valid surviving columns, but data rows are temporarily empty.
        return emptyBody ? { range: null, hasHeader, emptyBody: true } : null;
    }

    return {
        range: { startRow, endRow, startColumn, endColumn },
        hasHeader,
        emptyBody,
    };
}

export function bindTableReference(
    layout: ITableLayout,
    tableId: string,
    source: IRange,
    options?: { bound?: boolean; restoreFullWidth?: boolean }
): ITableBindingMatch | undefined {
    const { range: bounds, bodyRange: body, showHeader, showFooter, subUnitId } = layout;
    const emptyBody = body.startRow > body.endRow;
    // Only a live binding can span an empty body. A new header-only selection stays ordinary.
    if ((!options?.bound && emptyBody)
        || !Rectangle.contains(bounds, source)
        || (source.startRow !== bounds.startRow && source.startRow !== body.startRow)
        || (source.endRow !== bounds.endRow && source.endRow !== body.endRow)) {
        return undefined;
    }

    const full = Boolean(options?.restoreFullWidth)
        || (source.startColumn === bounds.startColumn && source.endColumn === bounds.endColumn);
    // A headerless Table has no header row to exclude; enabling headers later turns the top row into the header.
    const includeHeader = !showHeader || source.startRow < body.startRow;
    const state: TableReferenceState = full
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
    if (!projected?.range) return undefined;

    return {
        state,
        reference: { range: projected.range, headerVisible: showHeader, hasHeader: projected.hasHeader, dataEndRow: body.endRow },
        emptyBody: projected.emptyBody,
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

function validateTableTransition(
    nextState: TableReferenceState,
    afterLayout: ITableLayout,
    meta: ITransitionMeta
): ITableTransitionResult {
    return getReferenceRange(nextState, afterLayout)
        ? { nextState, afterLayout, ...meta }
        : { nextState: { kind: 'invalid' } };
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
        return { kind: 'table', tableId: state.tableId, sheetId: afterLayout.subUnitId, scope: 'full', includeHeader: state.includeHeader };
    }
    return { ...state, sheetId: afterLayout.subUnitId, startOffset, endOffset };
}

function applyRowColTableEdit(
    state: TableReferenceState,
    beforeLayout: ITableLayout,
    afterLayout: ITableLayout,
    edit: Extract<ITableChange['edit'], { type: 'insert' | 'remove' }>
): ITableTransitionResult {
    const isInsert = edit.type === 'insert';
    if (edit.axis === 'row') {
        return validateTableTransition(nextBoundState(state, beforeLayout, afterLayout, isInsert), afterLayout, {
            rowIndex: edit.index,
            isFullWidth: state.scope === 'full',
        });
    }
    if (state.scope === 'full') {
        return validateTableTransition(nextBoundState(state, beforeLayout, afterLayout, isInsert), afterLayout, {
            columnIndex: edit.index,
            isFullWidth: true,
        });
    }

    const relIndex = edit.index - beforeLayout.range.startColumn;
    if (isInsert) {
        const startOffset = state.startOffset + (relIndex <= state.startOffset ? edit.count : 0);
        const endOffset = state.endOffset + (relIndex <= state.endOffset ? edit.count : 0);
        return validateTableTransition({ ...state, sheetId: afterLayout.subUnitId, startOffset, endOffset }, afterLayout, {
            columnIndex: edit.index,
            isFullWidth: false,
        });
    }

    const startOffset = state.startOffset - Math.min(edit.count, Math.max(0, state.startOffset - relIndex));
    const endOffset = state.endOffset - Math.min(edit.count, Math.max(0, state.endOffset - relIndex + 1));
    // Deleting every referenced column invalidates the reference instead of rebinding adjacent data.
    if (startOffset > endOffset) return { nextState: { kind: 'invalid' } };
    return validateTableTransition(applyColumnSpanState(state, afterLayout, startOffset, endOffset), afterLayout, {
        columnIndex: edit.index,
        isFullWidth: false,
    });
}

function applyOrdinaryTableChange(
    state: Extract<ReferenceState, { kind: 'ordinary' }>,
    change: ITableChange
): ITableTransitionResult {
    if (!canAttachOrdinaryOnChange(change) || !change.after || change.after.subUnitId !== state.sheetId) {
        return { nextState: state };
    }
    const matched = bindTableReference(change.after, change.tableId, state.range);
    return matched
        ? { nextState: matched.state, afterLayout: change.after, isFullWidth: matched.state.scope === 'full' }
        : { nextState: state };
}

function applyResizeTableEdit(
    state: TableReferenceState,
    beforeLayout: ITableLayout,
    afterLayout: ITableLayout,
    beforeRange: Nullable<IRange>
): ITableTransitionResult {
    if (state.scope === 'full') {
        return validateTableTransition(nextBoundState(state, beforeLayout, afterLayout, true), afterLayout, { isFullWidth: true });
    }
    // Resizing from the left or right keeps selected cells anchored to their worksheet columns.
    const absStart = beforeLayout.range.startColumn + state.startOffset;
    const absEnd = beforeLayout.range.startColumn + state.endOffset;
    if (absStart < afterLayout.range.startColumn || absEnd > afterLayout.range.endColumn) {
        return beforeRange
            ? { nextState: { kind: 'ordinary', sheetId: afterLayout.subUnitId, range: beforeRange }, isFullWidth: false }
            : { nextState: { kind: 'invalid' } };
    }
    const nextState = applyColumnSpanState(state, afterLayout, absStart - afterLayout.range.startColumn, absEnd - afterLayout.range.startColumn);
    return validateTableTransition(nextState, afterLayout, { isFullWidth: false });
}

export function applyTableChange(state: ReferenceState, change: ITableChange): ITableTransitionResult {
    if (state.kind === 'invalid') return { nextState: state };
    if (state.kind === 'ordinary') return applyOrdinaryTableChange(state, change);
    if (change.tableId !== state.tableId) return { nextState: state };

    const { before: beforeLayout, after: afterLayout, edit } = change;
    const wasFullWidth = state.scope === 'full';

    if (edit.type === 'delete') {
        const beforeProjected = beforeLayout ? getReferenceRange(state, beforeLayout) : null;
        return beforeProjected?.range
            ? { nextState: { kind: 'ordinary', sheetId: state.sheetId, range: beforeProjected.range }, isFullWidth: wasFullWidth }
            : { nextState: { kind: 'invalid' } };
    }

    if (!beforeLayout || !afterLayout) return { nextState: state };
    const beforeProjected = getReferenceRange(state, beforeLayout);
    if (!beforeProjected) return { nextState: { kind: 'invalid' } };

    switch (edit.type) {
        case 'move': {
            const afterColCount = afterLayout.range.endColumn - afterLayout.range.startColumn + 1;
            if (state.scope === 'subset' && state.endOffset >= afterColCount) {
                return beforeProjected.range
                    ? { nextState: { kind: 'ordinary', sheetId: afterLayout.subUnitId, range: beforeProjected.range }, isFullWidth: false }
                    : { nextState: { kind: 'invalid' } };
            }
            return validateTableTransition(nextBoundState(state, beforeLayout, afterLayout, true), afterLayout, {
                fromWorksheet: edit.fromWorksheet,
                isFullWidth: wasFullWidth,
            });
        }
        case 'visibility':
            return validateTableTransition({ ...state, sheetId: afterLayout.subUnitId }, afterLayout, { isFullWidth: wasFullWidth });
        case 'resize':
            return applyResizeTableEdit(state, beforeLayout, afterLayout, beforeProjected.range);
        case 'insert':
        case 'remove':
            return applyRowColTableEdit(state, beforeLayout, afterLayout, edit);
        default:
            return { nextState: state };
    }
}

function isSameShiftShrinkPair(first: ITableChange, second: ITableChange): boolean {
    if (first.tableId !== second.tableId || first.edit.type !== 'move' || !first.edit.fromWorksheet) return false;
    if (second.edit.type !== 'remove' && second.edit.type !== 'insert') return false;
    if (!first.before || !first.after || !second.before || !second.after) return false;
    const startKey = second.edit.axis === 'row' ? 'startRow' : 'startColumn';
    return second.edit.type === 'remove'
        ? first.after.range[startKey] < first.before.range[startKey] && second.edit.index === second.before.range[startKey]
        : first.after.range[startKey] > first.before.range[startKey] && second.after.range[startKey] < second.before.range[startKey];
}

function projectShiftShrinkRowIndex(first: ITableChange, second: ITableChange, rowIndex: number | undefined): number | undefined {
    const edit = second.edit;
    if (rowIndex === undefined || (edit.type !== 'insert' && edit.type !== 'remove') || edit.axis !== 'row'
        || !first.before || !second.before || !second.after) {
        return rowIndex;
    }
    const secondAnchor = edit.type === 'insert' ? second.after.range.startRow : second.before.range.startRow;
    return first.before.range.startRow + (edit.index - secondAnchor);
}

function createTableRangeChange(
    beforeProjected: IProjectedReference,
    afterProjected: IProjectedReference,
    subUnitId: string,
    wasBound: boolean,
    isBound: boolean,
    rangeChanged: boolean,
    meta: ITransitionMeta
): ITableRangeChange {
    const change: ITableRangeChange = { before: beforeProjected.range, after: afterProjected.range, subUnitId };
    if (isBound) {
        change.hasHeader = afterProjected.hasHeader;
        if (afterProjected.emptyBody) change.emptyBody = true;
    }
    if (wasBound && isBound) {
        change.previousHasHeader = beforeProjected.hasHeader;
        if (meta.isFullWidth !== undefined) change.isFullWidth = meta.isFullWidth;
        if (rangeChanged && meta.rowIndex !== undefined) change.rowIndex = meta.rowIndex;
        if (rangeChanged && meta.columnIndex !== undefined) change.columnIndex = meta.columnIndex;
    }
    return change;
}

function rangesEqual(a: Nullable<IRange>, b: Nullable<IRange>): boolean {
    if (!a || !b) return !a && !b;
    return Rectangle.equals(a, b);
}

function buildNotification(
    beforeState: Exclude<ReferenceState, { kind: 'invalid' }>,
    beforeProjected: IProjectedReference,
    afterState: ReferenceState,
    afterProjected: IProjectedReference | null,
    subUnitId: string,
    meta: ITransitionMeta
): IBatchNotification | undefined {
    if (afterState.kind === 'invalid' || !afterProjected) {
        return { before: beforeProjected.range, after: null, subUnitId };
    }

    const rangeChanged = !rangesEqual(beforeProjected.range, afterProjected.range);
    const wasBound = beforeState.kind === 'table';
    const isBound = afterState.kind === 'table';
    const metaChanged = wasBound !== isBound
        || (wasBound && isBound && (beforeProjected.hasHeader !== afterProjected.hasHeader || beforeProjected.emptyBody !== afterProjected.emptyBody));
    if (!rangeChanged && beforeState.sheetId === subUnitId && !metaChanged) return undefined;

    // Pure worksheet translation mirrors watchRange (2-argument callback without ITableRangeChange).
    // Never drop `change` when afterProjected.range is null so emptyBody is never mistaken for invalidation.
    if (meta.fromWorksheet && !metaChanged && afterProjected.range) {
        return { before: beforeProjected.range, after: afterProjected.range, subUnitId };
    }

    return {
        before: beforeProjected.range,
        after: afterProjected.range,
        subUnitId,
        change: createTableRangeChange(beforeProjected, afterProjected, subUnitId, wasBound, isBound, rangeChanged, meta),
    };
}

function finalizeTableStep(
    beforeState: Exclude<ReferenceState, { kind: 'invalid' }>,
    beforeProjected: IProjectedReference,
    nextState: ReferenceState,
    nextLayout: ITableLayout | undefined,
    meta: ITransitionMeta
): IAtomicStepResult {
    const afterProjected = getReferenceRange(nextState, nextLayout);
    const subUnitId = nextLayout?.subUnitId ?? (nextState.kind !== 'invalid' ? nextState.sheetId : beforeState.sheetId);
    const notification = buildNotification(beforeState, beforeProjected, nextState, afterProjected, subUnitId, meta);
    const finalState: ReferenceState = afterProjected ? nextState : { kind: 'invalid' };
    return { nextState: finalState, nextLayout: finalState.kind === 'table' ? nextLayout : undefined, notification };
}

function applySingleTableChange(state: ReferenceState, layout: ITableLayout | undefined, change: ITableChange): IAtomicStepResult {
    if (state.kind === 'invalid') return { nextState: state };
    if (state.kind === 'table' && change.tableId !== state.tableId) return { nextState: state, nextLayout: layout };

    const beforeProjected = getReferenceRange(state, state.kind === 'table' ? (change.before ?? layout) : undefined);
    if (!beforeProjected) return { nextState: { kind: 'invalid' } };

    const transition = applyTableChange(state, change);
    return finalizeTableStep(state, beforeProjected, transition.nextState, transition.afterLayout, transition);
}

function applyChainedTableChanges(
    state: TableReferenceState,
    layout: ITableLayout | undefined,
    changes: readonly ITableChange[]
): IAtomicStepResult {
    const beforeProjected = getReferenceRange(state, changes[0].before ?? layout);
    if (!beforeProjected) return { nextState: { kind: 'invalid' } };

    let nextState: ReferenceState = state;
    let nextLayout: ITableLayout | undefined = layout;
    let lastMeta: ITransitionMeta = {};
    for (const change of changes) {
        const transition = applyTableChange(nextState, change);
        nextState = transition.nextState;
        nextLayout = transition.afterLayout;
        lastMeta = transition;
        if (nextState.kind === 'invalid') break;
    }

    const meta = changes.length === 2 && isSameShiftShrinkPair(changes[0], changes[1])
        ? {
            rowIndex: projectShiftShrinkRowIndex(changes[0], changes[1], lastMeta.rowIndex),
            columnIndex: lastMeta.columnIndex,
            isFullWidth: state.scope === 'full',
        }
        : lastMeta;
    return finalizeTableStep(state, beforeProjected, nextState, nextLayout, meta);
}

function rebuildSubsetState(
    state: Extract<TableReferenceState, { scope: 'subset' }>,
    beforeLayout: ITableLayout | undefined,
    beforeRange: Nullable<IRange>,
    afterLayout: ITableLayout,
    sheetMutation: IMutationInfo<ISheetCommandSharedParams>
): ReferenceState {
    const probeRange = beforeRange ?? (beforeLayout
        ? {
            startRow: beforeLayout.range.startRow,
            endRow: beforeLayout.range.startRow,
            startColumn: beforeLayout.range.startColumn + state.startOffset,
            endColumn: beforeLayout.range.startColumn + state.endOffset,
        }
        : null);
    const shifted = probeRange ? adjustRangeOnMutation(probeRange, sheetMutation) : null;
    if (!shifted) return { kind: 'invalid' };

    const startOffset = shifted.startColumn - afterLayout.range.startColumn;
    const endOffset = shifted.endColumn - afterLayout.range.startColumn;
    const colCount = afterLayout.range.endColumn - afterLayout.range.startColumn + 1;
    if (startOffset < 0 || endOffset >= colCount || startOffset > endOffset) {
        return beforeRange
            ? { kind: 'ordinary', sheetId: afterLayout.subUnitId, range: shifted }
            : { kind: 'invalid' };
    }
    return { ...state, sheetId: afterLayout.subUnitId, startOffset, endOffset };
}

function applyRebuildPair(
    state: TableReferenceState,
    layout: ITableLayout | undefined,
    pair: ITableRebuildPair,
    sheetMutation: IMutationInfo<ISheetCommandSharedParams>
): IAtomicStepResult {
    const beforeLayout = pair.deleteChange.before ?? layout;
    const beforeProjected = getReferenceRange(state, beforeLayout);
    const afterLayout = pair.addChange.after;
    if (!afterLayout || !beforeProjected) {
        return {
            nextState: { kind: 'invalid' },
            notification: beforeProjected ? { before: beforeProjected.range, after: null, subUnitId: beforeLayout?.subUnitId ?? '' } : undefined,
        };
    }

    const nextState: ReferenceState = state.scope === 'full'
        ? { ...state, sheetId: afterLayout.subUnitId }
        : rebuildSubsetState(state, beforeLayout, beforeProjected.range, afterLayout, sheetMutation);

    const mutRange = getMutationRange(sheetMutation);
    return finalizeTableStep(state, beforeProjected, nextState, afterLayout, {
        columnIndex: sheetMutation.id === InsertColMutation.id ? mutRange?.startColumn : undefined,
        rowIndex: sheetMutation.id === InsertRowMutation.id ? mutRange?.startRow : undefined,
        isFullWidth: state.scope === 'full',
    });
}

function appliesSheetMutationToSheet(mutation: IMutationInfo<ISheetCommandSharedParams>, sheetId: string): boolean {
    const move = getMoveRangeBounds(mutation);
    return move ? move.fromSheet === sheetId && move.toSheet === sheetId : mutation.params?.subUnitId === sheetId;
}

function findPostOpTableLayout(
    sheetId: string,
    range: IRange,
    layoutsAfter: readonly ITableLayoutSnapshot[] | undefined,
    fallbackLookup: TableLayoutLookup
): ITableLayoutSnapshot | undefined {
    if (layoutsAfter !== undefined) {
        return layoutsAfter.find((item) => item.layout.subUnitId === sheetId && Rectangle.contains(item.layout.range, range));
    }
    return fallbackLookup(sheetId, range);
}

function buildWorksheetMoveResult(
    state: ReferenceState,
    beforeRange: IRange,
    afterRange: IRange,
    currentSheet: string,
    matchedTable: ITableLayoutSnapshot | undefined,
    boundMatch: ITableBindingMatch | undefined
): IAtomicStepResult {
    const nextState: ReferenceState = boundMatch ? boundMatch.state : { kind: 'ordinary', sheetId: currentSheet, range: afterRange };
    const nextLayout = boundMatch ? matchedTable!.layout : undefined;
    const afterProjected = getReferenceRange(nextState, nextLayout);
    if (!afterProjected?.range) {
        return { nextState: { kind: 'invalid' }, notification: { before: beforeRange, after: null, subUnitId: currentSheet } };
    }

    const notification: IBatchNotification = { before: beforeRange, after: afterProjected.range, subUnitId: currentSheet };
    if (state.kind === 'ordinary' && nextState.kind === 'table') {
        notification.change = { before: beforeRange, after: afterProjected.range, subUnitId: currentSheet, hasHeader: afterProjected.hasHeader };
    }
    return { nextState, nextLayout, notification };
}

function applyWorksheetMutation(
    state: ReferenceState,
    layout: ITableLayout | undefined,
    mutation: IMutationInfo<ISheetCommandSharedParams>,
    layoutsAfter: readonly ITableLayoutSnapshot[] | undefined,
    findTableLayout: TableLayoutLookup,
    attachableTableIds?: ReadonlySet<string>
): IAtomicStepResult {
    if (state.kind === 'invalid') return { nextState: state };
    const currentSheet = state.sheetId;

    if (mutation.id === RemoveSheetMutation.id) {
        if (mutation.params?.subUnitId !== currentSheet) return { nextState: state, nextLayout: layout };
        const beforeProjected = getReferenceRange(state, layout);
        return {
            nextState: { kind: 'invalid' },
            notification: beforeProjected ? { before: beforeProjected.range, after: null, subUnitId: currentSheet } : undefined,
        };
    }

    if (!appliesSheetMutationToSheet(mutation, currentSheet)) return { nextState: state, nextLayout: layout };

    const beforeProjected = getReferenceRange(state, layout);
    if (!beforeProjected) return { nextState: { kind: 'invalid' } };
    // A live data-only empty-body binding has no cells to adjust on unrelated worksheet mutations.
    if (!beforeProjected.range) return { nextState: state, nextLayout: layout };

    const afterRange = adjustRangeOnMutation(beforeProjected.range, mutation);
    if (!afterRange) {
        return { nextState: { kind: 'invalid' }, notification: { before: beforeProjected.range, after: null, subUnitId: currentSheet } };
    }

    const moved = !Rectangle.equals(beforeProjected.range, afterRange);
    if (!moved && (state.kind !== 'ordinary' || !attachableTableIds?.size)) {
        return { nextState: state, nextLayout: layout };
    }

    // Bind only against post-operation layoutsAfter (never intermediate pre-shrink Table state).
    const matchedTable = findPostOpTableLayout(currentSheet, afterRange, layoutsAfter, findTableLayout);
    const canBind = Boolean(matchedTable) && (moved || Boolean(attachableTableIds?.has(matchedTable!.tableId)));
    const boundMatch = canBind ? bindTableReference(matchedTable!.layout, matchedTable!.tableId, afterRange) : undefined;
    if (!moved && !boundMatch) return { nextState: state, nextLayout: layout };

    return buildWorksheetMoveResult(state, beforeProjected.range, afterRange, currentSheet, matchedTable, boundMatch);
}

function collectAttachableTableIds(changes: Iterable<ITableChange>, extraIds?: Iterable<string>): Set<string> | undefined {
    const attachable = new Set<string>();
    for (const change of changes) {
        if (canAttachOrdinaryOnChange(change)) attachable.add(change.tableId);
    }
    if (extraIds) {
        for (const id of extraIds) attachable.add(id);
    }
    return attachable.size > 0 ? attachable : undefined;
}

function applyWorksheetStructuralOp(
    state: ReferenceState,
    layout: ITableLayout | undefined,
    op: Extract<AtomicTableOp, { kind: 'worksheet-structural' }>,
    findTableLayout: TableLayoutLookup
): IAtomicStepResult {
    if (state.kind === 'table') {
        const rebuild = op.rebuiltTables.get(state.tableId);
        if (rebuild) return applyRebuildPair(state, layout, rebuild, op.mutation);

        const deleted = op.deletedTables.get(state.tableId);
        if (deleted) {
            const beforeProjected = getReferenceRange(state, deleted.before ?? layout);
            if (!beforeProjected) return { nextState: { kind: 'invalid' } };
            const afterRange = beforeProjected.range ? adjustRangeOnMutation(beforeProjected.range, op.mutation) : null;
            return afterRange
                ? {
                    nextState: { kind: 'ordinary', sheetId: op.sheetId, range: afterRange },
                    notification: { before: beforeProjected.range, after: afterRange, subUnitId: op.sheetId },
                }
                : { nextState: { kind: 'invalid' }, notification: { before: beforeProjected.range, after: null, subUnitId: op.sheetId } };
        }

        const changes = op.tableChanges.get(state.tableId);
        if (changes?.length) return applyChainedTableChanges(state, layout, changes);
        return applyWorksheetMutation(state, layout, op.mutation, op.layoutsAfter, findTableLayout);
    }

    const allChanges: ITableChange[] = [];
    for (const changes of op.tableChanges.values()) allChanges.push(...changes);
    const attachable = collectAttachableTableIds(allChanges, op.rebuiltTables.keys());
    return applyWorksheetMutation(state, layout, op.mutation, op.layoutsAfter, findTableLayout, attachable);
}

/** Applies one complete, post-operation-consistent AtomicTableOp to a single watcher's ReferenceState. */
export function applyAtomicOp(
    state: ReferenceState,
    layout: ITableLayout | undefined,
    op: AtomicTableOp,
    findTableLayout: TableLayoutLookup
): IAtomicStepResult {
    if (state.kind === 'invalid') return { nextState: state };

    switch (op.kind) {
        case 'table-only':
            return applySingleTableChange(state, layout, op.change);
        case 'worksheet-only':
            return applyWorksheetMutation(state, layout, op.mutation, op.layoutsAfter, findTableLayout);
        case 'whole-move': {
            const moved = state.kind === 'table' ? op.movedTables.get(state.tableId) : undefined;
            if (moved) return applySingleTableChange(state, layout, moved);
            return applyWorksheetMutation(state, layout, op.mutation, op.layoutsAfter, findTableLayout, collectAttachableTableIds(op.movedTables.values()));
        }
        case 'table-strip': {
            if (state.kind === 'table') {
                const tableChange = state.tableId === op.tableId ? op.change : op.movedTables.get(state.tableId);
                if (tableChange) return applySingleTableChange(state, layout, tableChange);
            }
            const attachable = collectAttachableTableIds([op.change, ...op.movedTables.values()]);
            return applyWorksheetMutation(state, layout, op.stripMove, op.layoutsAfter, findTableLayout, attachable);
        }
        case 'worksheet-structural':
            return applyWorksheetStructuralOp(state, layout, op, findTableLayout);
    }
}
