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

import type { ICommandInfo, ICommandService, IDisposable, IExecutionOptions, IMutationInfo, IRange, Nullable } from '@univerjs/core';
import { CommandType, Disposable, Rectangle, toDisposable } from '@univerjs/core';
import type { IMoveRangeMutationParams } from '../../commands/mutations/move-range.mutation';
import type { ISheetCommandSharedParams } from '../../commands/utils/interface';
import type {
    ITableRangeChange,
    ITableRangeNotification,
    ITableRangeProvider,
    ITableRangeSession,
} from './ref-range.service';
import { InsertColMutation, InsertRowMutation } from '../../commands/mutations/insert-row-col.mutation';
import { MoveRangeMutation } from '../../commands/mutations/move-range.mutation';
import { MoveColsMutation, MoveRowsMutation } from '../../commands/mutations/move-rows-cols.mutation';
import { RemoveColMutation, RemoveRowMutation } from '../../commands/mutations/remove-row-col.mutation';
import { RemoveSheetMutation } from '../../commands/mutations/remove-sheet.mutation';
import { adjustRangeOnMutation } from './util';

export type TableRangeCallback = (before: Nullable<IRange>, after: Nullable<IRange>, change?: ITableRangeChange) => void;

const structuralMutations = new Set([
    InsertRowMutation.id,
    InsertColMutation.id,
    RemoveRowMutation.id,
    RemoveColMutation.id,
    MoveRangeMutation.id,
    MoveRowsMutation.id,
    MoveColsMutation.id,
    RemoveSheetMutation.id,
]);

function getMutationSheetTarget(mutation: IMutationInfo<ISheetCommandSharedParams>): { unitId: string; subUnitId: string } | undefined {
    const unitId = mutation.params?.unitId;
    if (!unitId) return undefined;
    if (mutation.id === MoveRangeMutation.id) {
        const move = mutation.params as unknown as IMoveRangeMutationParams;
        const subUnitId = move?.from?.subUnitId;
        return subUnitId ? { unitId, subUnitId } : undefined;
    }
    const subUnitId = mutation.params?.subUnitId;
    return subUnitId ? { unitId, subUnitId } : undefined;
}

/** Owns a single watched Table/ordinary reference without parallel WatchRange state. */
export class TableRangeWatcher extends Disposable {
    private _session?: ITableRangeSession;
    private _pendingOrdinary: ITableRangeNotification[] = [];

    constructor(
        readonly revision: number,
        readonly unitId: string,
        private _sheetId: string,
        private _current: Nullable<IRange>,
        private readonly _callback: TableRangeCallback,
        private readonly _coordinator: TableRangeCoordinator
    ) {
        super();
        this.disposeWithMe(() => {
            this._session?.dispose();
            this._session = undefined;
            this._pendingOrdinary.length = 0;
            this._coordinator.removeWatcher(this);
        });
    }

    get sheetId(): string {
        return this._sheetId;
    }

    get disposed(): boolean {
        return this._disposed;
    }

    syncProvider(provider: ITableRangeProvider | undefined): void {
        if (this._disposed) return;

        if (this._session) {
            this._coordinator.flushUnit(this.unitId);
            if (this._disposed) return;
            const snapshot = this._session.getSnapshot();
            if (snapshot.range) {
                this._updateSheet(snapshot.subUnitId);
            }
            this._current = snapshot.range;
            this._session.dispose();
            this._session = undefined;
        } else if (this._pendingOrdinary.length > 0) {
            this.flushOrdinary();
            if (this._disposed) return;
        }

        if (!provider || !this._current) return;

        this._session = provider.createSession(this.unitId, this._sheetId, this._current, {
            isInBatch: () => this._coordinator.isInBatch(),
            onPendingChange: () => this._coordinator.markUnitDirty(this.unitId),
            onNotify: (notif) => this.handleNotification(notif),
        });
        const initial = this._session.getInitialNotification();
        if (initial) {
            this.handleNotification(initial);
        }
    }

    onOrdinarySheetMutation(mutation: IMutationInfo<ISheetCommandSharedParams>): void {
        if (this._disposed || !this._current) return;

        if (mutation.id === RemoveSheetMutation.id) {
            if (mutation.params?.subUnitId !== this._sheetId) return;
            const before = this._current;
            this._current = null;
            this._pendingOrdinary.push({ before, after: null, subUnitId: this._sheetId });
            return;
        }

        if (mutation.id === MoveRangeMutation.id) {
            const move = mutation.params as unknown as IMoveRangeMutationParams;
            if (move.from.subUnitId !== this._sheetId || move.to.subUnitId !== this._sheetId) {
                return;
            }
        } else if (mutation.params?.subUnitId !== this._sheetId) {
            return;
        }

        const after = adjustRangeOnMutation(this._current, mutation);
        if (after && Rectangle.equals(after, this._current)) {
            return;
        }

        const before = this._current;
        this._current = after;
        this._pendingOrdinary.push({ before, after, subUnitId: this._sheetId });
    }

    flushOrdinary(): void {
        if (this._disposed || this._pendingOrdinary.length === 0) return;
        const notifications = this._pendingOrdinary.splice(0);
        for (const notif of notifications) {
            if (this._disposed) break;
            this.handleNotification(notif);
        }
    }

    handleNotification(notif: ITableRangeNotification): void {
        if (this._disposed) return;
        this._updateSheet(notif.subUnitId);
        this._current = notif.after;
        if (!notif.after && !notif.change?.emptyBody) {
            this.dispose();
            this._callback(notif.before, null);
            return;
        }
        if (notif.change) {
            this._callback(notif.before, notif.after, notif.change);
        } else {
            this._callback(notif.before, notif.after);
        }
    }

    private _updateSheet(nextSheetId: string): void {
        if (this._sheetId === nextSheetId) return;
        const previousSheetId = this._sheetId;
        this._sheetId = nextSheetId;
        this._coordinator.moveWatcherSheet(this, previousSheetId, nextSheetId);
    }
}

/**
 * Coordinates TableRangeWatcher instances with lazy command listeners, workbook-level provider routing,
 * synchronous command-boundary flushing, and a single shared safety-net microtask per turn.
 */
export class TableRangeCoordinator extends Disposable {
    private _provider?: ITableRangeProvider;
    private readonly _watchers = new Set<TableRangeWatcher>();
    private readonly _watchersBySheet = new Map<string, Map<string, Set<TableRangeWatcher>>>();
    private readonly _dirtyUnits = new Set<string>();
    private readonly _dirtyOrdinaryWatchers = new Set<TableRangeWatcher>();
    private readonly _syncCommandStack: ICommandInfo[] = [];
    private _inStructuralMutation = false;
    private _inReplayBatch = false;
    private _cleanupScheduled = false;
    private _watcherRevision = 0;
    private _beforeListener?: IDisposable;
    private _afterListener?: IDisposable;

    constructor(private readonly _commandService: ICommandService) {
        super();
        this.disposeWithMe(() => {
            this._teardownListeners();
            for (const watcher of this._watchers) {
                watcher.dispose();
            }
            this._watchers.clear();
            this._watchersBySheet.clear();
            this._dirtyUnits.clear();
            this._dirtyOrdinaryWatchers.clear();
            this._syncCommandStack.length = 0;
            this._provider = undefined;
        });
    }

    registerProvider(provider: ITableRangeProvider): IDisposable {
        this._provider = provider;
        const watchers = [...this._watchers];
        for (const watcher of watchers) {
            watcher.syncProvider(provider);
        }
        return toDisposable(() => {
            if (this._provider !== provider) return;
            provider.flush();
            this._dirtyUnits.clear();
            this._provider = undefined;
            if (!this._disposed) {
                const activeWatchers = [...this._watchers];
                for (const watcher of activeWatchers) {
                    watcher.syncProvider(undefined);
                }
            }
        });
    }

    getTableRange(unitId: string, subUnitId: string, range: IRange) {
        return this._provider?.getTableRange(unitId, subUnitId, range);
    }

    watch(unitId: string, subUnitId: string, range: IRange, callback: TableRangeCallback): TableRangeWatcher {
        this._ensureListeners();
        const watcher = new TableRangeWatcher(
            ++this._watcherRevision,
            unitId,
            subUnitId,
            range,
            callback,
            this
        );
        this._watchers.add(watcher);
        this._indexWatcher(watcher, subUnitId);
        watcher.syncProvider(this._provider);
        return watcher;
    }

    removeWatcher(watcher: TableRangeWatcher): void {
        this._watchers.delete(watcher);
        this._dirtyOrdinaryWatchers.delete(watcher);
        this._unindexWatcher(watcher, watcher.sheetId);
        if (!this._watchersBySheet.has(watcher.unitId)) {
            this._dirtyUnits.delete(watcher.unitId);
        }
        if (this._watchers.size === 0) {
            this._teardownListeners();
            this._syncCommandStack.length = 0;
            this._inStructuralMutation = false;
            this._inReplayBatch = false;
        }
    }

    moveWatcherSheet(watcher: TableRangeWatcher, fromSheetId: string, toSheetId: string): void {
        if (!this._watchers.has(watcher)) return;
        this._unindexWatcher(watcher, fromSheetId);
        this._indexWatcher(watcher, toSheetId);
    }

    isInBatch(): boolean {
        return this._syncCommandStack.length > 0 || this._inStructuralMutation || this._inReplayBatch;
    }

    markUnitDirty(unitId: string): void {
        if (this._disposed) return;
        this._dirtyUnits.add(unitId);
        this._scheduleSafetyCleanup();
    }

    flushUnit(unitId: string): void {
        if (this._disposed) return;
        this._dirtyUnits.delete(unitId);
        this._provider?.flush(unitId);
    }

    private _indexWatcher(watcher: TableRangeWatcher, sheetId: string): void {
        let unitMap = this._watchersBySheet.get(watcher.unitId);
        if (!unitMap) {
            unitMap = new Map();
            this._watchersBySheet.set(watcher.unitId, unitMap);
        }
        let sheetSet = unitMap.get(sheetId);
        if (!sheetSet) {
            sheetSet = new Set();
            unitMap.set(sheetId, sheetSet);
        }
        sheetSet.add(watcher);
    }

    private _unindexWatcher(watcher: TableRangeWatcher, sheetId: string): void {
        const unitMap = this._watchersBySheet.get(watcher.unitId);
        const sheetSet = unitMap?.get(sheetId);
        if (!sheetSet) return;
        sheetSet.delete(watcher);
        if (sheetSet.size === 0) {
            unitMap!.delete(sheetId);
            if (unitMap!.size === 0) {
                this._watchersBySheet.delete(watcher.unitId);
            }
        }
    }

    private _ensureListeners(): void {
        if (this._beforeListener) return;
        this._beforeListener = this._commandService.beforeCommandExecuted(this._onBeforeCommand);
        this._afterListener = this._commandService.onCommandExecuted(this._onAfterCommand);
    }

    private _teardownListeners(): void {
        this._beforeListener?.dispose();
        this._beforeListener = undefined;
        this._afterListener?.dispose();
        this._afterListener = undefined;
    }

    private _scheduleSafetyCleanup(): void {
        if (this._cleanupScheduled) return;
        this._cleanupScheduled = true;
        queueMicrotask(this._runSafetyCleanup);
    }

    private readonly _runSafetyCleanup = () => {
        this._cleanupScheduled = false;
        if (this._disposed) return;
        this._syncCommandStack.length = 0;
        this._inStructuralMutation = false;
        this._inReplayBatch = false;
        this._flushAllDirty();
    };

    private _flushAllDirty(): void {
        if (this._dirtyUnits.size > 0) {
            const units = [...this._dirtyUnits];
            this._dirtyUnits.clear();
            for (const unitId of units) {
                this._provider?.flush(unitId);
            }
        }
        if (this._dirtyOrdinaryWatchers.size > 0) {
            const dirty = [...this._dirtyOrdinaryWatchers];
            this._dirtyOrdinaryWatchers.clear();
            for (const watcher of dirty) {
                watcher.flushOrdinary();
            }
        }
    }

    private readonly _onBeforeCommand = (command: Readonly<ICommandInfo>, options?: IExecutionOptions) => {
        if (command.type === CommandType.OPERATION) return;

        if (options?.fromCollab || options?.fromChangeset) {
            this._inReplayBatch = true;
            this._scheduleSafetyCleanup();
        }

        if (command.type === CommandType.COMMAND) {
            if (this._syncCommandStack.length === 0) {
                this._inReplayBatch = false;
                this._flushAllDirty();
            }
            this._syncCommandStack.push(command);
            this._scheduleSafetyCleanup();
            return;
        }

        if (command.type === CommandType.MUTATION && structuralMutations.has(command.id)) {
            this._inStructuralMutation = true;
            this._scheduleSafetyCleanup();
        }
    };

    private _popSyncCommand(command: Readonly<ICommandInfo>): void {
        const top = this._syncCommandStack.length - 1;
        if (top >= 0 && this._syncCommandStack[top] === command) {
            this._syncCommandStack.pop();
        } else {
            const idx = this._syncCommandStack.lastIndexOf(command);
            if (idx !== -1) this._syncCommandStack.splice(idx, 1);
        }
        if (this._syncCommandStack.length === 0) {
            this._flushAllDirty();
        }
    }

    private _dispatchOrdinaryMutation(
        target: { unitId: string; subUnitId: string },
        mutation: IMutationInfo<ISheetCommandSharedParams>,
        deferToBatch: boolean
    ): void {
        const sheetWatchers = this._watchersBySheet.get(target.unitId)?.get(target.subUnitId);
        if (!sheetWatchers?.size) return;

        const revision = this._watcherRevision;
        const watchers = [...sheetWatchers];
        for (const watcher of watchers) {
            if (watcher.disposed || watcher.revision > revision) continue;
            watcher.onOrdinarySheetMutation(mutation);
            if (deferToBatch) {
                this._dirtyOrdinaryWatchers.add(watcher);
                this._scheduleSafetyCleanup();
            } else {
                watcher.flushOrdinary();
            }
        }
    }

    private readonly _onAfterCommand = (command: Readonly<ICommandInfo>, options?: IExecutionOptions) => {
        if (command.type === CommandType.OPERATION) return;

        if (command.type === CommandType.COMMAND) {
            this._popSyncCommand(command);
            return;
        }

        if (command.type !== CommandType.MUTATION || !structuralMutations.has(command.id)) return;
        this._inStructuralMutation = false;

        const mutation = command as IMutationInfo<ISheetCommandSharedParams>;
        const target = getMutationSheetTarget(mutation);
        if (!target || !this._watchersBySheet.has(target.unitId)) return;

        const deferToBatch = this._syncCommandStack.length > 0
            || Boolean(options?.fromCollab || options?.fromChangeset)
            || this._inReplayBatch;

        if (this._provider) {
            const wantsCompanion = this._provider.onSheetMutation(target.unitId, mutation, options);
            if (deferToBatch || wantsCompanion) {
                this.markUnitDirty(target.unitId);
            } else {
                this.flushUnit(target.unitId);
            }
            return;
        }

        this._dispatchOrdinaryMutation(target, mutation, deferToBatch);
    };
}
