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

import type { DocumentDataModel, JSONXActions, Nullable } from '@univerjs/core';
import {
    createIdentifier,
    ICommandService,
    Inject,
    IUndoRedoService,
    IUniverInstanceService,
    JSONX,
    Optional,
    RedoCommandId,
    RxDisposable,
    UndoCommandId,
    UniverInstanceType,
} from '@univerjs/core';
import { BehaviorSubject, takeUntil } from 'rxjs';
import type { IRichTextEditingMutationParams } from '../commands/mutations/core-editing.mutation';
import type { IDocStateChangeInfo, IDocStateChangeParams, IHistoryCreatedSdtLock } from './doc-state-emit.service';
import { DocSelectionManagerService } from './doc-selection-manager.service';
import { DocStateEmitService } from './doc-state-emit.service';

function mergeHistoryCreatedSdtLocks(
    cacheStates: readonly IDocStateChangeParams[]
): IHistoryCreatedSdtLock[] | undefined {
    const merged = new Map<string, IHistoryCreatedSdtLock>();
    for (const state of cacheStates) {
        for (const entry of state.undoState.createdLockedSdts ?? []) {
            merged.set(`${entry.segmentId}\0${entry.rangeId}`, entry);
        }
    }
    return merged.size > 0 ? Array.from(merged.values()) : undefined;
}

type ChangeStateCacheType = 'history' | 'collaboration';

const DEBOUNCE_DELAY = 300;

interface IStateCache {
    history: IDocStateChangeParams[];
    collaboration: IDocStateChangeParams[];
}

export interface IDocStateChangeInterceptorService {
    transformChangeStateInfo(changeStateInfo: IDocStateChangeInfo): Nullable<IDocStateChangeInfo>;
}

export const IDocStateChangeInterceptorService = createIdentifier<IDocStateChangeInterceptorService>('doc.state-change-interceptor-service');

// This class sends out state-changing events, what the state is, the data model,
// and cursor & selection information. It mainly serves history and collaboration.
export class DocStateChangeManagerService extends RxDisposable {
    private readonly _docStateChange$ = new BehaviorSubject<Nullable<IDocStateChangeParams>>(null);
    readonly docStateChange$ = this._docStateChange$.asObservable();
    // This cache used for history compose.
    private _historyStateCache: Map<string, IDocStateChangeParams[]> = new Map();
    // This cache used for collaboration state compose.
    private _changeStateCache: Map<string, IDocStateChangeParams[]> = new Map();
    private readonly _debounceTimers: Record<ChangeStateCacheType, Map<string, ReturnType<typeof setTimeout>>> = {
        history: new Map(),
        collaboration: new Map(),
    };

    constructor(
        @Optional(IUndoRedoService) private _undoRedoService: Nullable<IUndoRedoService>,
        @ICommandService private readonly _commandService: ICommandService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(DocStateEmitService) private readonly _docStateEmitService: DocStateEmitService,
        @Optional(IDocStateChangeInterceptorService) private readonly _docStateChangeInterceptorService?: IDocStateChangeInterceptorService,
        @Optional(DocSelectionManagerService) private readonly _selections?: DocSelectionManagerService
    ) {
        super();

        this._initialize();
        this._listenDocStateChange();
    }

    override dispose(): void {
        for (const timers of Object.values(this._debounceTimers)) {
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
        }
        this._historyStateCache.clear();
        this._changeStateCache.clear();
        this._docStateChange$.complete();
        super.dispose();
    }

    getStateCache(unitId: string) {
        return {
            history: this._historyStateCache.get(unitId) ?? [],
            collaboration: this._changeStateCache.get(unitId) ?? [],
        };
    }

    setStateCache(unitId: string, cache: IStateCache) {
        this._historyStateCache.set(unitId, cache.history);
        this._changeStateCache.set(unitId, cache.collaboration);
    }

    clearHistory(unitId: string): void {
        this._cancelDebounce(unitId, 'history');
        this._historyStateCache.delete(unitId);
    }

    flushPendingChanges(unitId: string): void {
        this._pushHistory(unitId);
        this._emitChangeState(unitId);
    }

    private _setChangeState(changeState: IDocStateChangeParams) {
        this._cacheChangeState(changeState, 'history');
        // Mutations by user or historyService need collaboration.
        this._cacheChangeState(changeState, 'collaboration');
    }

    private _initialize() {
        this._univerInstanceService.getTypeOfUnitDisposed$<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)
            .pipe(takeUntil(this.dispose$))
            .subscribe((unit) => {
                const unitId = unit.getUnitId();
                this.clearHistory(unitId);
                this._cancelDebounce(unitId, 'collaboration');
                this._changeStateCache.delete(unitId);
            });

        this.disposeWithMe(
            this._commandService.beforeCommandExecuted((command) => {
                if (command.id === UndoCommandId || command.id === RedoCommandId) {
                    const univerDoc = this._univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
                    if (univerDoc == null) {
                        return;
                    }

                    this.flushPendingChanges(univerDoc.getUnitId());
                }
            })
        );
    }

    private _listenDocStateChange() {
        this._docStateEmitService.docStateChangeParams$.pipe(takeUntil(this.dispose$)).subscribe((changeStateInfo) => {
            if (changeStateInfo == null) {
                return;
            }

            const interceptedChangeStateInfo = this._docStateChangeInterceptorService?.transformChangeStateInfo(changeStateInfo) ?? changeStateInfo;
            if (interceptedChangeStateInfo == null) {
                return;
            }

            if (interceptedChangeStateInfo.isSync) {
                return;
            }

            const { isCompositionEnd: _isCompositionEnd, isSync: _isSync, syncer: _syncer, ...changeState } = interceptedChangeStateInfo;

            this._setChangeState(changeState);
        });
    }

    private _cacheChangeState(changeState: IDocStateChangeParams, type: ChangeStateCacheType = 'history') {
        const { trigger, unitId, noHistory, skipHistory, debounce = false } = changeState;
        if (noHistory || (type === 'history' && (skipHistory || trigger == null))) {
            return;
        }

        if (type === 'history' && (trigger === RedoCommandId || trigger === UndoCommandId)) {
            return;
        }

        const stateCache = type === 'history'
            ? this._historyStateCache
            : this._changeStateCache;

        const cb = type === 'history'
            ? this._pushHistory.bind(this)
            : this._emitChangeState.bind(this);

        const pendingStates = stateCache.get(unitId);
        const prevState = pendingStates?.[pendingStates.length - 1];
        // Break debounce groups across discrete non-debounced edits, segment boundaries,
        // or selection-suppression changes so undo/redo metadata stays symmetric.
        if (
            prevState != null && (
                !debounce ||
                prevState.segmentId !== changeState.segmentId ||
                Boolean(prevState.redoState.noNeedSetTextRange) !== Boolean(changeState.redoState.noNeedSetTextRange)
            )
        ) {
            cb(unitId);
        }

        // A local history item can restore the cursor even for a command with no explicit
        // selection. Keep this projection out of the mutation event and shared changeset.
        const states = stateCache.get(unitId) ?? [];
        const { undoState } = changeState;
        if (type === 'history' && states.length === 0 && undoState.textRanges == null &&
            !undoState.noNeedSetTextRange && this._selections) {
            const previous = this._selections.getSelectionForUndo(unitId);
            states.push({
                ...changeState,
                undoState: {
                    ...undoState,
                    textRanges: previous.prevTextRanges,
                    options: previous.prevOptions,
                    isEditing: previous.prevIsEditing,
                },
            });
        } else {
            states.push(changeState);
        }
        stateCache.set(unitId, states);

        if (debounce) {
            this._cancelDebounce(unitId, type);
            this._debounceTimers[type].set(unitId, setTimeout(() => cb(unitId), DEBOUNCE_DELAY));
        } else {
            cb(unitId);
        }
    }

    private _cancelDebounce(unitId: string, type: ChangeStateCacheType): void {
        const timers = this._debounceTimers[type];
        const timer = timers.get(unitId);
        if (timer != null) {
            clearTimeout(timer);
            timers.delete(unitId);
        }
    }

    private _pushHistory(unitId: string) {
        this._cancelDebounce(unitId, 'history');
        const undoRedoService = this._undoRedoService;
        const cacheStates = this._historyStateCache.get(unitId);

        if (undoRedoService == null || !Array.isArray(cacheStates) || cacheStates.length === 0) {
            return;
        }

        const len = cacheStates.length;
        // Use the first state.commandId as commandId, because we will only have one core mutation type.
        const commandId = cacheStates[0].commandId;

        const firstState = cacheStates[0];
        const lastState = cacheStates[len - 1];
        const createdLockedSdts = mergeHistoryCreatedSdtLocks(cacheStates);

        const redoParams: IRichTextEditingMutationParams = {
            unitId,
            trigger: RedoCommandId,
            ...(lastState.redoState.layoutState === undefined ? {} : { layoutState: lastState.redoState.layoutState }),
            actions: cacheStates.reduce((acc, cur) => JSONX.compose(acc, cur.redoState.actions), null as JSONXActions),
            textRanges: lastState.redoState.textRanges,
            ...(lastState.segmentId !== undefined ? { segmentId: lastState.segmentId } : {}),
            options: lastState.redoState.options,
            isEditing: lastState.redoState.isEditing,
            ...(lastState.redoState.noNeedSetTextRange ? { noNeedSetTextRange: true } : {}),
        };

        const undoParams: IRichTextEditingMutationParams = {
            unitId,
            trigger: UndoCommandId,
            ...(firstState.undoState.layoutState === undefined ? {} : { layoutState: firstState.undoState.layoutState }),
            ...(createdLockedSdts ? { createdLockedSdts } : {}),
            // Always need to put undoParams after redoParams, because `reverse` will change the `cacheStates` order.
            actions: cacheStates.reverse().reduce((acc, cur) => JSONX.compose(acc, cur.undoState.actions), null as JSONXActions),
            textRanges: firstState.undoState.textRanges,
            ...(firstState.segmentId !== undefined ? { segmentId: firstState.segmentId } : {}),
            options: firstState.undoState.options,
            isEditing: firstState.undoState.isEditing,
            ...(firstState.undoState.noNeedSetTextRange ? { noNeedSetTextRange: true } : {}),
        };

        undoRedoService.pushUndoRedo({
            unitID: unitId,
            undoMutations: [{ id: commandId, params: undoParams }],
            redoMutations: [{ id: commandId, params: redoParams }],
        });

        // Empty the cacheState.
        cacheStates.length = 0;
    }

    private _emitChangeState(unitId: string) {
        this._cancelDebounce(unitId, 'collaboration');
        const cacheStates = this._changeStateCache.get(unitId);

        if (!Array.isArray(cacheStates) || cacheStates.length === 0) {
            return;
        }

        const len = cacheStates.length;
        // Use the first state.commandId as commandId, because we will only have one core mutation type.
        const { commandId, trigger, segmentId, noHistory, debounce } = cacheStates[0];

        const firstState = cacheStates[0];
        const lastState = cacheStates[len - 1];

        const redoState: IRichTextEditingMutationParams = {
            unitId,
            actions: cacheStates.reduce((acc, cur) => JSONX.compose(acc, cur.redoState.actions), null as JSONXActions),
            textRanges: lastState.redoState.textRanges,
            ...(lastState.segmentId !== undefined ? { segmentId: lastState.segmentId } : {}),
            options: lastState.redoState.options,
            isEditing: lastState.redoState.isEditing,
            ...(lastState.redoState.noNeedSetTextRange ? { noNeedSetTextRange: true } : {}),
        };

        const undoState: IRichTextEditingMutationParams = {
            unitId,
            // Always need to put undoParams after redoParams, because `reverse` will change the `cacheStates` order.
            actions: cacheStates.reverse().reduce((acc, cur) => JSONX.compose(acc, cur.undoState.actions), null as JSONXActions),
            textRanges: firstState.undoState.textRanges,
            ...(firstState.segmentId !== undefined ? { segmentId: firstState.segmentId } : {}),
            options: firstState.undoState.options,
            isEditing: firstState.undoState.isEditing,
            ...(firstState.undoState.noNeedSetTextRange ? { noNeedSetTextRange: true } : {}),
        };

        const changeState: IDocStateChangeParams = {
            commandId,
            unitId,
            trigger,
            redoState,
            undoState,
            segmentId,
            noHistory,
            debounce,
        };

        // Empty the cacheState.
        cacheStates.length = 0;

        this._docStateChange$.next(changeState);
    }
}
