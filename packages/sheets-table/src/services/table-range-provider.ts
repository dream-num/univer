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
import type { ISheetCommandSharedParams, ITableRangeProvider } from '@univerjs/sheets';
import type { Subscription } from 'rxjs';
import { Rectangle } from '@univerjs/core';
import {
    InsertRowMutation,
    MoveColsMutation,
    MoveRowsMutation,
    RemoveRowMutation,
    RemoveSheetMutation,
} from '@univerjs/sheets';
import type { TableManager } from '../models/table-manager';
import type { ITableChange, ITableLayout } from '../types/type';
import type { AtomicTableOp, ITableLayoutSnapshot, WorkbookRawEvent } from './table-range-op';
import type { ReferenceState, TableLayoutLookup } from './table-range-state';
import { captureTableLayout } from '../models/table-manager';
import { getMoveRangeBounds, getMutationRange, normalizeWorkbookOps } from './table-range-op';
import {
    applyAtomicOp,
    bindTableReference,
    canAttachOrdinaryOnChange,
    getReferenceRange,
} from './table-range-state';

const nonCompanionMutations = new Set([RemoveSheetMutation.id, MoveRowsMutation.id, MoveColsMutation.id]);

function findTableLayoutAt(tables: TableManager, unitId: string, sheetId: string, range: IRange): ITableLayoutSnapshot | undefined {
    const table = tables.getTablesBySubunitId(unitId, sheetId).find((item) => Rectangle.contains(item.getRange(), range));
    return table ? { tableId: table.getId(), layout: captureTableLayout(table) } : undefined;
}

function findMatchingTable(tables: TableManager, unitId: string, sheetId: string, range: IRange) {
    const found = findTableLayoutAt(tables, unitId, sheetId, range);
    if (!found) return undefined;
    const match = bindTableReference(found.layout, found.tableId, range);
    return match && { ...found, match };
}

function getMutationSheetId(mutation: IMutationInfo<ISheetCommandSharedParams>): string | undefined {
    return getMoveRangeBounds(mutation)?.fromSheet ?? mutation.params?.subUnitId;
}

function getLayoutSnapshotSheetId(mutation: IMutationInfo<ISheetCommandSharedParams>): string | undefined {
    if (mutation.id === RemoveSheetMutation.id) return undefined;
    const move = getMoveRangeBounds(mutation);
    if (move) return move.fromSheet && move.fromSheet === move.toSheet ? move.toSheet : undefined;
    return mutation.params?.subUnitId;
}

function mutationMayAffectTableBounds(
    mutation: IMutationInfo<ISheetCommandSharedParams>,
    sheetId: string,
    bounds: IRange
): boolean {
    if (nonCompanionMutations.has(mutation.id)) return false;
    const move = getMoveRangeBounds(mutation);
    if (move) {
        return move.fromSheet === sheetId
            && (Rectangle.intersects(move.fromRange, bounds)
                || (move.toSheet === sheetId && Rectangle.intersects(move.toRange, bounds)));
    }
    const range = getMutationRange(mutation);
    if (!range || mutation.params?.subUnitId !== sheetId) return false;
    const isRow = mutation.id === InsertRowMutation.id || mutation.id === RemoveRowMutation.id;
    return isRow ? range.startRow <= bounds.endRow : range.startColumn <= bounds.endColumn;
}

function addIndexed<K1, K2, V>(map: Map<K1, Map<K2, Set<V>>>, key1: K1, key2: K2, value: V): void {
    let inner = map.get(key1);
    if (!inner) {
        inner = new Map();
        map.set(key1, inner);
    }
    let set = inner.get(key2);
    if (!set) {
        set = new Set();
        inner.set(key2, set);
    }
    set.add(value);
}

function removeIndexed<K1, K2, V>(map: Map<K1, Map<K2, Set<V>>>, key1: K1, key2: K2, value: V): void {
    const inner = map.get(key1);
    const set = inner?.get(key2);
    if (!set) return;
    set.delete(value);
    if (set.size === 0) {
        inner!.delete(key2);
        if (inner!.size === 0) map.delete(key1);
    }
}

type TableRangeSessionContract = ReturnType<ITableRangeProvider['createSession']>;
type TableRangeSessionHooks = Parameters<ITableRangeProvider['createSession']>[3];
type TableRangeNotification = NonNullable<ReturnType<TableRangeSessionContract['getInitialNotification']>>;

class TableRangeSession implements TableRangeSessionContract {
    private _state: ReferenceState;
    private _layout?: ITableLayout;
    private _initialNotification?: TableRangeNotification;
    private _disposed = false;

    constructor(
        readonly revision: number,
        readonly unitId: string,
        subUnitId: string,
        source: IRange,
        private readonly _tables: TableManager,
        readonly hooks: TableRangeSessionHooks,
        private readonly _onStateChange: (session: TableRangeSession, prev: ReferenceState, next: ReferenceState) => void,
        private readonly _onDispose: (session: TableRangeSession) => void
    ) {
        const initial = findMatchingTable(_tables, unitId, subUnitId, source);
        if (initial) {
            this._state = initial.match.state;
            this._layout = initial.layout;
            const after = initial.match.reference.range;
            if (!Rectangle.equals(source, after)) {
                this._initialNotification = {
                    before: source,
                    after,
                    subUnitId,
                    change: { before: source, after, subUnitId, hasHeader: initial.match.reference.hasHeader },
                };
            }
        } else {
            this._state = { kind: 'ordinary', sheetId: subUnitId, range: { ...source } };
        }
    }

    get state(): ReferenceState {
        return this._state;
    }

    get disposed(): boolean {
        return this._disposed;
    }

    getInitialNotification(): TableRangeNotification | undefined {
        const notif = this._initialNotification;
        this._initialNotification = undefined;
        return notif;
    }

    applyOp(op: AtomicTableOp, findLiveTableLayout: TableLayoutLookup): void {
        if (this._disposed || this._state.kind === 'invalid') return;

        const prevState = this._state;
        const result = applyAtomicOp(this._state, this._layout, op, findLiveTableLayout);
        this._state = result.nextState;
        this._layout = result.nextLayout;
        if (this._state.kind === 'table' && !this._layout) {
            const liveTable = this._tables.getTable(this.unitId, this._state.tableId);
            this._layout = liveTable ? captureTableLayout(liveTable) : undefined;
        }
        // Update live routing indices immediately so the next op in this flush sees the exact new binding.
        this._onStateChange(this, prevState, this._state);
        if (result.notification) this.hooks.onNotify(result.notification);
    }

    getSnapshot(): { subUnitId: string; range: Nullable<IRange> } {
        if (this._state.kind === 'invalid') return { subUnitId: '', range: null };
        if (this._state.kind === 'ordinary') return { subUnitId: this._state.sheetId, range: { ...this._state.range } };
        const liveTable = this._tables.getTable(this.unitId, this._state.tableId);
        const layout = liveTable ? captureTableLayout(liveTable) : this._layout;
        const projected = getReferenceRange(this._state, layout);
        return { subUnitId: layout?.subUnitId ?? this._state.sheetId, range: projected ? projected.range : null };
    }

    dispose(): void {
        if (this._disposed) return;
        this._disposed = true;
        this._initialNotification = undefined;
        this._onDispose(this);
    }
}

function sameSessionIndex(prev: ReferenceState, next: ReferenceState): boolean {
    if (prev.kind !== next.kind) return false;
    if (prev.kind === 'invalid') return true;
    if (prev.kind === 'table' && next.kind === 'table') {
        return prev.tableId === next.tableId && prev.sheetId === next.sheetId;
    }
    return prev.kind === 'ordinary' && next.kind === 'ordinary' && prev.sheetId === next.sheetId;
}

function createSessionRegistry() {
    const byUnit = new Map<string, Set<TableRangeSession>>();
    const bySheet = new Map<string, Map<string, Set<TableRangeSession>>>();
    const boundByTable = new Map<string, Map<string, Set<TableRangeSession>>>();
    const unboundBySheet = new Map<string, Map<string, Set<TableRangeSession>>>();

    const mutateState = (
        op: (map: Map<string, Map<string, Set<TableRangeSession>>>, k1: string, k2: string, value: TableRangeSession) => void,
        session: TableRangeSession,
        state: ReferenceState
    ) => {
        if (state.kind === 'invalid') return;
        op(bySheet, session.unitId, state.sheetId, session);
        op(
            state.kind === 'table' ? boundByTable : unboundBySheet,
            session.unitId,
            state.kind === 'table' ? state.tableId : state.sheetId,
            session
        );
    };

    return {
        byUnit,
        bySheet,
        boundByTable,
        unboundBySheet,
        register(session: TableRangeSession) {
            const unitSet = byUnit.get(session.unitId);
            if (unitSet) unitSet.add(session);
            else byUnit.set(session.unitId, new Set([session]));
            mutateState(addIndexed, session, session.state);
        },
        update(session: TableRangeSession, prev: ReferenceState, next: ReferenceState) {
            if (sameSessionIndex(prev, next)) return;
            mutateState(removeIndexed, session, prev);
            mutateState(addIndexed, session, next);
        },
        unregister(session: TableRangeSession) {
            mutateState(removeIndexed, session, session.state);
            const unitSet = byUnit.get(session.unitId);
            if (unitSet) {
                unitSet.delete(session);
                if (unitSet.size === 0) byUnit.delete(session.unitId);
            }
        },
    };
}

function getOpRecipients(
    registry: ReturnType<typeof createSessionRegistry>,
    unitId: string,
    op: AtomicTableOp
): TableRangeSession[] {
    if (op.kind === 'table-only') {
        const result: TableRangeSession[] = [];
        const bound = registry.boundByTable.get(unitId)?.get(op.change.tableId);
        if (bound?.size) result.push(...bound);
        if (canAttachOrdinaryOnChange(op.change) && op.change.after) {
            const unbound = registry.unboundBySheet.get(unitId)?.get(op.change.after.subUnitId);
            if (unbound?.size) result.push(...unbound);
        }
        return result;
    }

    const sheetId = op.kind === 'whole-move' ? op.fromSheetId : op.sheetId;
    const sheetSessions = registry.bySheet.get(unitId)?.get(sheetId);
    return sheetSessions?.size ? [...sheetSessions] : [];
}

function captureSheetTableLayouts(
    tables: TableManager,
    unitId: string,
    mutation: IMutationInfo<ISheetCommandSharedParams>
): readonly ITableLayoutSnapshot[] | undefined {
    const layoutSheetId = getLayoutSnapshotSheetId(mutation);
    if (!layoutSheetId) return undefined;
    return tables.getTablesBySubunitId(unitId, layoutSheetId).map((table) => ({
        tableId: table.getId(),
        layout: captureTableLayout(table),
    }));
}

function getRelevantOpRevision(state: ReferenceState, op: AtomicTableOp): number | undefined {
    switch (op.kind) {
        case 'table-only':
            return op.tableRevision;
        case 'worksheet-only':
            return op.sheetRevision;
        case 'whole-move':
            return state.kind === 'table' && op.movedTables.has(state.tableId)
                ? op.movedTableRevisions.get(state.tableId)
                : op.sheetRevision;
        case 'table-strip':
            if (state.kind === 'table') {
                if (state.tableId === op.tableId) return op.tableRevision;
                if (op.movedTables.has(state.tableId)) return op.movedTableRevisions.get(state.tableId);
            }
            return op.sheetRevision;
        case 'worksheet-structural':
            return state.kind === 'table' && op.tableRevisions.has(state.tableId)
                ? op.tableRevisions.get(state.tableId)
                : op.sheetRevision;
    }
}

function shouldDeferSheetMutation(
    tables: TableManager,
    unitId: string,
    sheetId: string,
    mutation: IMutationInfo<ISheetCommandSharedParams>,
    hasFromWorksheet: boolean,
    options?: { fromCollab?: boolean; fromChangeset?: boolean }
): boolean {
    if (options?.fromCollab || options?.fromChangeset) return true;
    if (hasFromWorksheet) return false;
    return tables.getTablesBySubunitId(unitId, sheetId)
        .some((table) => mutationMayAffectTableBounds(mutation, sheetId, table.getRange()));
}

function dispatchNormalizedOps(
    tables: TableManager,
    registry: ReturnType<typeof createSessionRegistry>,
    unitId: string,
    rawEvents: readonly WorkbookRawEvent[],
    flushRevision: number
): void {
    const ops = normalizeWorkbookOps(rawEvents);
    const findLiveTableLayout: TableLayoutLookup = (sheetId, range) => findTableLayoutAt(tables, unitId, sheetId, range);

    for (const op of ops) {
        for (const session of getOpRecipients(registry, unitId, op)) {
            if (session.disposed || session.revision > flushRevision) continue;
            const opRevision = getRelevantOpRevision(session.state, op);
            if (opRevision !== undefined && session.revision > opRevision) continue;
            session.applyOp(op, findLiveTableLayout);
        }
    }
}

export function createTableRangeProvider(tables: TableManager): ITableRangeProvider {
    const registry = createSessionRegistry();
    const pendingByUnit = new Map<string, WorkbookRawEvent[]>();
    const hasFromWorksheetByUnit = new Set<string>();
    let sessionRevision = 0;
    let tableChangeSubscription: Subscription | undefined;

    const enqueue = (unitId: string, event: WorkbookRawEvent): void => {
        const list = pendingByUnit.get(unitId);
        if (list) list.push(event);
        else pendingByUnit.set(unitId, [event]);
    };

    const flushUnit = (unitId: string) => {
        const rawEvents = pendingByUnit.get(unitId);
        hasFromWorksheetByUnit.delete(unitId);
        if (!rawEvents?.length) return;
        pendingByUnit.delete(unitId);
        dispatchNormalizedOps(tables, registry, unitId, rawEvents, sessionRevision);
    };

    const onTableChange = (change: ITableChange) => {
        const session = registry.byUnit.get(change.unitId)?.values().next().value;
        if (!session) return;
        if (change.edit.type === 'move' && change.edit.fromWorksheet) hasFromWorksheetByUnit.add(change.unitId);
        enqueue(change.unitId, { kind: 'table', change, revision: sessionRevision });
        if (!session.hooks.isInBatch()) flushUnit(change.unitId);
        else session.hooks.onPendingChange();
    };

    const onDisposeSession = (session: TableRangeSession) => {
        registry.unregister(session);
        if (!registry.byUnit.has(session.unitId)) {
            pendingByUnit.delete(session.unitId);
            hasFromWorksheetByUnit.delete(session.unitId);
        }
        if (registry.byUnit.size === 0 && tableChangeSubscription) {
            tableChangeSubscription.unsubscribe();
            tableChangeSubscription = undefined;
        }
    };

    return {
        getTableRange: (unitId, subUnitId, range) => findMatchingTable(tables, unitId, subUnitId, range)?.match.reference,
        createSession(unitId, subUnitId, range, hooks) {
            tableChangeSubscription ??= tables.tableChange$.subscribe(onTableChange);
            const session = new TableRangeSession(++sessionRevision, unitId, subUnitId, range, tables, hooks, registry.update, onDisposeSession);
            registry.register(session);
            return session;
        },
        onSheetMutation(unitId, mutation, options) {
            if (!registry.byUnit.has(unitId)) return false;
            const sheetId = getMutationSheetId(mutation);
            const hasPending = Boolean(pendingByUnit.get(unitId)?.length);
            if (!sheetId || (!hasPending && !registry.bySheet.get(unitId)?.has(sheetId))) return false;
            enqueue(unitId, {
                kind: 'sheet',
                mutation,
                tableLayouts: captureSheetTableLayouts(tables, unitId, mutation),
                revision: sessionRevision,
            });
            return shouldDeferSheetMutation(tables, unitId, sheetId, mutation, hasFromWorksheetByUnit.has(unitId), options);
        },
        flush(unitId) {
            if (unitId !== undefined) {
                flushUnit(unitId);
                return;
            }
            if (pendingByUnit.size === 0) return;
            const pendingUnitIds = [...pendingByUnit.keys()];
            for (const pendingUnitId of pendingUnitIds) flushUnit(pendingUnitId);
        },
    };
}
