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
    IDisposable,
    IMutationInfo,
    IRange,
    IUndoRedoCommandInfosByInterceptor,
    Nullable,
    Workbook,
} from '@univerjs/core';
import {
    CommandType,
    createInterceptorKey,
    Disposable,
    ICommandService,
    Inject,
    InterceptorManager,
    IUniverInstanceService,
    RANGE_TYPE,
    Rectangle,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import type { IDeleteRangeMoveLeftCommandParams } from '../../commands/commands/delete-range-move-left.command';
import type { IDeleteRangeMoveUpCommandParams } from '../../commands/commands/delete-range-move-up.command';
import type { IInsertRangeMoveDownCommandParams } from '../../commands/commands/insert-range-move-down.command';
import type { IInsertRangeMoveRightCommandParams } from '../../commands/commands/insert-range-move-right.command';
import type { IInsertColCommandParams, IInsertRowCommandParams } from '../../commands/commands/insert-row-col.command';
import type { IMoveRangeCommandParams } from '../../commands/commands/move-range.command';
import type { IRemoveRowColCommandInterceptParams } from '../../commands/commands/remove-row-col.command';
import type { IReorderRangeCommandParams } from '../../commands/commands/reorder-range.command';
import type { IMoveRangeMutationParams } from '../../commands/mutations/move-range.mutation';
import type { ISheetCommandSharedParams } from '../../commands/utils/interface';
import type { EffectRefRangeParams } from './type';
import { getSheetCommandTarget } from '../../commands/commands/utils/target-util';
import { MoveRangeMutation } from '../../commands/mutations/move-range.mutation';
import { RemoveSheetMutation } from '../../commands/mutations/remove-sheet.mutation';
import { SheetsSelectionsService } from '../selections/selection.service';
import { SheetInterceptorService } from '../sheet-interceptor/sheet-interceptor.service';
import { EffectRefRangId } from './type';
import { adjustRangeOnMutation, getEffectedRangesOnMutation } from './util';

type RefRangCallback = (params: EffectRefRangeParams) => IUndoRedoCommandInfosByInterceptor;

export type WatchRangeCallback = (before: IRange, after: Nullable<IRange>) => void;

/** The stored source can include a totals row beyond the last observation. */
export interface ITableRangeReference {
    range: IRange;
    /** The Table may show a header even when the reference starts at its first data row. */
    headerVisible: boolean;
    hasHeader: boolean;
    dataEndRow: number;
}

export interface ITableRangeChange {
    before: IRange;
    after: IRange;
    subUnitId: string;
    hasHeader?: boolean;
    /** Defined for edits to an existing binding, absent when attaching or detaching a Table. */
    previousHasHeader?: boolean;
    /** Whether the watched source covered every column before the change. */
    isFullWidth?: boolean;
    /** Absolute position of an inserted or removed Table row, if any. */
    rowIndex?: number;
    /** Absolute position of an inserted or removed Table column, if any. */
    columnIndex?: number;
}

export interface ITableRangeProvider {
    resolve(unitId: string, subUnitId: string, range: IRange): ITableRangeReference | undefined;
    watch(
        unitId: string,
        subUnitId: string,
        range: IRange,
        callback: (change: ITableRangeChange) => void,
        /** Read the latest worksheet coordinates when matching an unbound reference. */
        getCurrentRange?: () => IRange
    ): IDisposable;
}

type TableRangeCallback = (before: IRange, after: Nullable<IRange>, change?: ITableRangeChange) => void;

const MERGE_REDO = createInterceptorKey<IMutationInfo[], null>('MERGE_REDO');
const MERGE_UNDO = createInterceptorKey<IMutationInfo[], null>('MERGE_UNDO');

class WatchRange extends Disposable {
    constructor(
        readonly revision: number,
        private readonly _unitId: string,
        private readonly _subUnitId: string,
        private _range: Nullable<IRange>,
        private readonly _callback: WatchRangeCallback,
        private readonly _skipIntersects: boolean = false
    ) {
        super();
    }

    onMutation(mutation: IMutationInfo<ISheetCommandSharedParams>) {
        if (mutation.params?.unitId !== this._unitId) {
            return;
        }
        // move range don't have subUnitId on params
        if (mutation.id === MoveRangeMutation.id) {
            const params = mutation.params as unknown as IMoveRangeMutationParams;
            if (params.from.subUnitId !== this._subUnitId || params.to.subUnitId !== this._subUnitId) {
                return;
            }
        } else if (mutation.params?.subUnitId !== this._subUnitId) {
            return;
        }

        if (!this._range) {
            return;
        }

        if (this._skipIntersects) {
            if (mutation.id === RemoveSheetMutation.id) {
                return;
            }
            const effectRanges = getEffectedRangesOnMutation(mutation);
            if (effectRanges?.some((effectRange) => Rectangle.intersects(effectRange, this._range!))) {
                return;
            }
        }

        const afterRange: Nullable<IRange> = adjustRangeOnMutation(this._range, mutation);
        if (afterRange && Rectangle.equals(afterRange, this._range)) {
            return false;
        }

        const beforeChange = this._range;
        this._range = afterRange;
        this._callback(beforeChange, afterRange);
    }
}

/**
 * Collect side effects caused by ref range change
 */
export class RefRangeService extends Disposable {
    interceptor = new InterceptorManager({ MERGE_REDO, MERGE_UNDO });

    private _watchRanges = new Set<WatchRange>();
    private _watchRangesListener: Nullable<IDisposable> = null;
    private _watchRangeRevision = 0;

    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(SheetInterceptorService) private _sheetInterceptorService: SheetInterceptorService,
        @Inject(IUniverInstanceService) private _univerInstanceService: IUniverInstanceService,
        @Inject(SheetsSelectionsService) private _selectionManagerService: SheetsSelectionsService
    ) {
        super();
        this._onRefRangeChange();
        this.interceptor.intercept(this.interceptor.getInterceptPoints().MERGE_REDO, {
            priority: -1,
            handler: (list) => list,
        });
        this.interceptor.intercept(this.interceptor.getInterceptPoints().MERGE_UNDO, {
            priority: -1,
            handler: (list) => list,
        });
    }

    watchRange(unitId: string, subUnitId: string, range: IRange, callback: WatchRangeCallback, skipIntersects?: boolean): IDisposable {
        if (!this._watchRangesListener) {
            this._watchRangesListener = this.disposeWithMe(this._commandService.onCommandExecuted((command) => {
                if (command.type !== CommandType.MUTATION) return false;

                // A callback may synchronously replace its watcher. The replacement starts with the next mutation.
                const revision = this._watchRangeRevision;
                for (const watchRange of this._watchRanges) {
                    if (watchRange.revision > revision) continue;
                    watchRange.onMutation(command as IMutationInfo<ISheetCommandSharedParams>);
                }
            }));
        }

        const watchRange = new WatchRange(++this._watchRangeRevision, unitId, subUnitId, range, callback, skipIntersects);
        this._watchRanges.add(watchRange);

        const teardownWatching = toDisposable(() => {
            this._watchRanges.delete(watchRange);

            if (this._watchRanges.size === 0) {
                this._watchRangesListener?.dispose();
                this._watchRangesListener = null;
            }
        });

        const registerToService = this.disposeWithMe(teardownWatching);

        return toDisposable(() => {
            registerToService.dispose();
            teardownWatching.dispose();
        });
    }

    private _tableRangeProvider?: ITableRangeProvider;
    private readonly _tableRangeBindings = new Set<() => void>();

    registerTableRangeProvider(provider: ITableRangeProvider): IDisposable {
        this._tableRangeProvider = provider;
        this._tableRangeBindings.forEach((bind) => bind());
        return toDisposable(() => {
            if (this._tableRangeProvider !== provider) return;
            this._tableRangeProvider = undefined;
            if (!this._disposed) this._tableRangeBindings.forEach((bind) => bind());
        });
    }

    getTableRange(unitId: string, subUnitId: string, range: IRange): ITableRangeReference | undefined {
        return this._tableRangeProvider?.resolve(unitId, subUnitId, range);
    }

    // A worksheet resize inside a Table can be followed by a Table mutation carrying the
    // insertion or removal position. Ordinary references and translations stay synchronous.
    private _isTableResize(unitId: string, sheetId: string, before: IRange, after: IRange): boolean {
        const resized = after.endRow - after.startRow !== before.endRow - before.startRow
            || after.endColumn - after.startColumn !== before.endColumn - before.startColumn;
        return resized && !!this.getTableRange(unitId, sheetId, before);
    }

    /** Worksheet edits always use watchRange. Table notifications supplement it for opted-in references. */
    watchTableRange(unitId: string, subUnitId: string, range: IRange, callback: TableRangeCallback): IDisposable {
        let sheetId = subUnitId;
        let current = range;
        let sheetWatch: IDisposable;
        let tableWatch: IDisposable | undefined;
        let disposed = false;
        let pending = false;
        let pendingResize: IRange | undefined;

        // A single insertion can move cells and resize a Table in either order. Let both
        // observers apply that edit to the original coordinates before rebinding the other.
        const bindings = {
            flushResize: () => {
                const before = pendingResize;
                pendingResize = undefined;
                if (before) callback(before, current);
            },
            scheduleSync: () => {
                if (pending) return;
                pending = true;
                queueMicrotask(() => {
                    pending = false;
                    if (!disposed) bindings.flushResize();
                    if (disposed) return;
                    bindings.bindSheet();
                    bindings.bindTable();
                });
            },
            bindSheet: () => {
                sheetWatch?.dispose();
                sheetWatch = this.watchRange(unitId, sheetId, current, (before, after) => {
                    bindings.flushResize();
                    if (disposed) return;
                    if (!after) {
                        bindings.dispose();
                        callback(current, after);
                        return;
                    }
                    if (!Rectangle.equals(before, current)) return;
                    current = after;
                    if (tableWatch) bindings.scheduleSync();
                    if (tableWatch && this._isTableResize(unitId, sheetId, before, after)) pendingResize = before;
                    else callback(before, after);
                });
            },
            bindTable: () => {
                tableWatch?.dispose();
                tableWatch = this._tableRangeProvider?.watch(unitId, sheetId, current, (change) => {
                    const { before, after, subUnitId: targetSheet, rowIndex, columnIndex } = change;
                    const sameTarget = sheetId === targetSheet && Rectangle.equals(current, after);
                    if (pendingResize && Rectangle.equals(pendingResize, before)) {
                        pendingResize = undefined;
                    } else {
                        bindings.flushResize();
                        if (disposed || (sameTarget && !Rectangle.equals(before, after))) return;
                    }
                    if (!sameTarget) {
                        current = after;
                        sheetId = targetSheet;
                        if (rowIndex !== undefined || columnIndex !== undefined) bindings.scheduleSync();
                        else bindings.bindSheet();
                    }
                    callback(before, after, change);
                }, () => current);
            },
            dispose: () => {
                disposed = true;
                this._tableRangeBindings.delete(bindings.bindTable);
                tableWatch?.dispose();
                sheetWatch.dispose();
            },
        };

        bindings.bindSheet();
        this._tableRangeBindings.add(bindings.bindTable);
        bindings.bindTable();
        return this.disposeWithMe(bindings.dispose);
    }

    private _refRangeManagerMap = new Map<string, Map<string, Set<RefRangCallback>>>();

    private _serializer = createRangeSerializer();

    // eslint-disable-next-line max-lines-per-function
    private _onRefRangeChange = () => {
        this._sheetInterceptorService.interceptCommand({
            // eslint-disable-next-line max-lines-per-function
            getMutations: (command: EffectRefRangeParams) => {
                // eslint-disable-next-line max-lines-per-function, complexity
                const getEffectsCbList = () => {
                    switch (command.id) {
                        case EffectRefRangId.MoveColsCommandId: {
                            const params = command.params!;
                            const target = getSheetCommandTarget(this._univerInstanceService, params.resolvedMove ?? params);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const fromRange = params.resolvedMove?.sourceRange ?? params.fromRange;
                            const toRange = params.resolvedMove?.targetRange ?? params.toRange;
                            const startColumn = Math.min(fromRange.startColumn, toRange.startColumn);

                            return this._checkRange(
                                [{
                                    ...fromRange,
                                    startRow: 0,
                                    endRow: worksheet.getRowCount() - 1,
                                    startColumn,
                                    endColumn: worksheet.getColumnCount() - 1,
                                }],
                                unitId,
                                subUnitId
                            );
                        }
                        case EffectRefRangId.MoveRowsCommandId: {
                            const params = command.params!;
                            const target = getSheetCommandTarget(this._univerInstanceService, params.resolvedMove ?? params);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const fromRange = params.resolvedMove?.sourceRange ?? params.fromRange;
                            const toRange = params.resolvedMove?.targetRange ?? params.toRange;
                            const startRow = Math.min(fromRange.startRow, toRange.startRow);

                            return this._checkRange(
                                [{
                                    ...fromRange,
                                    startRow,
                                    endRow: worksheet.getRowCount() - 1,
                                    startColumn: 0,
                                    endColumn: worksheet.getColumnCount() - 1,
                                }],
                                unitId,
                                subUnitId
                            );
                        }
                        case EffectRefRangId.MoveRangeCommandId: {
                            const params = command.params as IMoveRangeCommandParams;
                            const sourceTarget = getSheetCommandTarget(this._univerInstanceService, {
                                unitId: params.fromUnitId,
                                subUnitId: params.fromSubUnitId,
                            });
                            const destinationTarget = getSheetCommandTarget(this._univerInstanceService, {
                                unitId: params.toUnitId ?? params.fromUnitId,
                                subUnitId: params.toSubUnitId ?? params.fromSubUnitId,
                            });
                            if (!sourceTarget && !destinationTarget) return [];

                            if (
                                sourceTarget
                                && destinationTarget
                                && sourceTarget.unitId === destinationTarget.unitId
                                && sourceTarget.subUnitId === destinationTarget.subUnitId
                            ) {
                                return this._checkRange(
                                    [params.fromRange, params.toRange],
                                    sourceTarget.unitId,
                                    sourceTarget.subUnitId
                                );
                            }

                            const effects = [];
                            if (sourceTarget) {
                                effects.push(
                                    ...this._checkRange(
                                        [params.fromRange],
                                        sourceTarget.unitId,
                                        sourceTarget.subUnitId
                                    )
                                );
                            }
                            if (destinationTarget) {
                                effects.push(
                                    ...this._checkRange(
                                        [params.toRange],
                                        destinationTarget.unitId,
                                        destinationTarget.subUnitId
                                    )
                                );
                            }
                            // One callback can observe both sheets of a cut. Its function identity is the registration key.
                            return [...new Set(effects)];
                        }
                        case EffectRefRangId.InsertRowCommandId: {
                            const params = command.params as IInsertRowCommandParams;
                            const target = getSheetCommandTarget(this._univerInstanceService, params);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const effectRange: IRange = {
                                startRow: Math.max(0, params.range.startRow - 1),
                                endRow: worksheet.getRowCount() - 1,
                                startColumn: 0,
                                endColumn: worksheet.getColumnCount() - 1,
                                rangeType: RANGE_TYPE.ROW,
                            };

                            return this._checkRange([effectRange], unitId, subUnitId);
                        }
                        case EffectRefRangId.InsertColCommandId: {
                            const params = command.params as IInsertColCommandParams;
                            const target = getSheetCommandTarget(this._univerInstanceService, params);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const effectRange: IRange = {
                                startRow: 0,
                                endRow: worksheet.getRowCount() - 1,
                                startColumn: Math.max(0, params.range.startColumn - 1),
                                endColumn: worksheet.getColumnCount() - 1,
                                rangeType: RANGE_TYPE.COLUMN,
                            };

                            return this._checkRange([effectRange], unitId, subUnitId);
                        }
                        case EffectRefRangId.RemoveRowCommandId: {
                            const params = command.params as IRemoveRowColCommandInterceptParams;
                            const target = getSheetCommandTarget(this._univerInstanceService, params);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const effectRange: IRange = {
                                startRow: params.range.startRow,
                                endRow: worksheet.getRowCount() - 1,
                                startColumn: 0,
                                endColumn: worksheet.getColumnCount() - 1,
                                rangeType: RANGE_TYPE.ROW,
                            };

                            return this._checkRange([effectRange], unitId, subUnitId);
                        }
                        case EffectRefRangId.RemoveColCommandId: {
                            const params = command.params as IRemoveRowColCommandInterceptParams;
                            const target = getSheetCommandTarget(this._univerInstanceService, params);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const effectRange: IRange = {
                                startRow: 0,
                                endRow: worksheet.getRowCount() - 1,
                                startColumn: params.range.startColumn,
                                endColumn: worksheet.getColumnCount() - 1,
                                rangeType: RANGE_TYPE.COLUMN,
                            };

                            return this._checkRange([effectRange], unitId, subUnitId);
                        }
                        case EffectRefRangId.DeleteRangeMoveUpCommandId:
                        case EffectRefRangId.InsertRangeMoveDownCommandId: {
                            const params = command.params as IDeleteRangeMoveUpCommandParams | IInsertRangeMoveDownCommandParams;
                            const target = getSheetCommandTarget(this._univerInstanceService);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const effectRange = {
                                ...params.range,
                                endRow: worksheet.getRowCount() - 1,
                            };

                            return this._checkRange([effectRange], unitId, subUnitId);
                        }
                        case EffectRefRangId.DeleteRangeMoveLeftCommandId:
                        case EffectRefRangId.InsertRangeMoveRightCommandId: {
                            const params = command.params as IDeleteRangeMoveLeftCommandParams | IInsertRangeMoveRightCommandParams;
                            const target = getSheetCommandTarget(this._univerInstanceService);
                            if (!target) return [];

                            const { worksheet, unitId, subUnitId } = target;
                            const effectRange = {
                                ...params.range,
                                endColumn: worksheet.getColumnCount() - 1,
                            };

                            return this._checkRange([effectRange], unitId, subUnitId);
                        }
                        case EffectRefRangId.ReorderRangeCommandId: {
                            const params = command.params as IReorderRangeCommandParams;
                            const target = getSheetCommandTarget(this._univerInstanceService, params);
                            if (!target) return [];

                            const { unitId, subUnitId } = target;
                            const { range, order } = params;

                            const effectRanges = [];
                            for (let row = range.startRow; row <= range.endRow; row++) {
                                if (row in order) {
                                    effectRanges.push({
                                        startRow: row,
                                        endRow: row,
                                        startColumn: range.startColumn,
                                        endColumn: range.endColumn,
                                    });
                                }
                            }

                            return this._checkRange(effectRanges, unitId, subUnitId);
                        }
                    }
                };

                const cbList = getEffectsCbList();
                if (!cbList || cbList.length === 0) {
                    return { redos: [], undos: [], preRedos: [], preUndos: [] };
                }

                const results = cbList.map((callback) => callback(command));
                const result = results.reduce(
                    (result, currentValue) => {
                        result.redos.push(...currentValue.redos);
                        result.undos.push(...currentValue.undos);
                        result.preRedos!.push(...(currentValue.preRedos ?? []));
                        result.preUndos!.push(...(currentValue.preUndos ?? []));
                        return result;
                    },
                    { redos: [], undos: [], preUndos: [], preRedos: [] }
                );

                const preRedos = this.interceptor.fetchThroughInterceptors(this.interceptor.getInterceptPoints().MERGE_REDO)(
                    result.preRedos,
                    null
                ) || [];

                const redos =
                    this.interceptor.fetchThroughInterceptors(this.interceptor.getInterceptPoints().MERGE_REDO)(
                        result.redos,
                        null
                    ) || [];

                const preUndos = this.interceptor.fetchThroughInterceptors(this.interceptor.getInterceptPoints().MERGE_UNDO)(
                    result.preUndos,
                    null
                ) || [];

                const undos =
                    this.interceptor.fetchThroughInterceptors(this.interceptor.getInterceptPoints().MERGE_UNDO)(
                        result.undos,
                        null
                    ) || [];

                return { redos, undos, preRedos, preUndos };
            },
        });
    };

    private _checkRange = (effectRanges: IRange[], unitId: string, subUnitId: string) => {
        const managerId = getRefRangId(unitId, subUnitId);
        const manager = this._refRangeManagerMap.get(managerId);
        if (manager) {
            const callbackSet = new Set<RefRangCallback>();
            // this keyList will to prevent an endless cycle ！！！
            const keyList = [...manager.keys()];

            keyList.forEach((key) => {
                const cbList = manager.get(key);

                const range = this._serializer.deserialize(key);
                const realRange: IRange = {
                    ...range,
                    startRow: +range.startRow,
                    endRow: +range.endRow,
                    startColumn: +range.startColumn,
                    endColumn: +range.endColumn,
                    rangeType: range.rangeType && +range.rangeType,
                };

                // Todo@Gggpound : How to reduce this calculation
                if (
                    effectRanges.some((item) => Rectangle.intersects(item, realRange))
                ) {
                    cbList &&
                        cbList.forEach((callback) => {
                            callbackSet.add(callback);
                        });
                }
            });
            return [...callbackSet];
        }
        return [];
    };

    /**
     * Listens to an area and triggers a fall back when movement occurs
     * @param {IRange} range the area that needs to be monitored
     * @param {RefRangCallback} callback the callback function that is executed when the range changes
     * @param {string} [_unitId]
     * @param {string} [_subUnitId]
     * @memberof RefRangeService
     */
    registerRefRange = (
        range: IRange,
        callback: RefRangCallback,
        _unitId?: string,
        _subUnitId?: string
    ): IDisposable => {
        const unitId = _unitId || getUnitId(this._univerInstanceService);
        const subUnitId = _subUnitId || getSubUnitId(this._univerInstanceService);
        if (!unitId || !subUnitId) {
            return toDisposable(() => {});
        }

        const refRangeManagerId = getRefRangId(unitId, subUnitId);
        const rangeString = this._serializer.serialize(range);

        let manager = this._refRangeManagerMap.get(refRangeManagerId) as Map<string, Set<RefRangCallback>>;
        if (!manager) {
            manager = new Map();
            this._refRangeManagerMap.set(refRangeManagerId, manager);
        }
        const refRangeCallbackList = manager.get(rangeString);

        if (refRangeCallbackList) {
            refRangeCallbackList.add(callback);
        } else {
            manager.set(rangeString, new Set([callback]));
        }
        return toDisposable(() => {
            const refRangeCallbackList = manager.get(rangeString);
            if (refRangeCallbackList) {
                refRangeCallbackList.delete(callback);
                if (!refRangeCallbackList.size) {
                    manager.delete(rangeString);
                    if (!manager.size) {
                        this._refRangeManagerMap.delete(refRangeManagerId);
                    }
                }
            }
        });
    };
}

function getUnitId(univerInstanceService: IUniverInstanceService) {
    return univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)?.getUnitId();
}

function getSubUnitId(univerInstanceService: IUniverInstanceService) {
    return univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)?.getActiveSheet()?.getSheetId();
}

function getRefRangId(unitId: string, subUnitId: string) {
    return `${unitId}_${subUnitId}`;
}

function createRangeSerializer() {
    const keyList = ['startRow', 'startColumn', 'endRow', 'endColumn', 'rangeType'];
    const SPLIT_CODE = '_';
    return {
        deserialize: (rangeString: string) => {
            const map = keyList.reduce(
                (preValue, currentValue, index) => {
                    preValue[String(index)] = currentValue;
                    return preValue;
                },
                {} as Record<string, string>
            );
            const res = rangeString.split(SPLIT_CODE).reduce(
                (preValue, currentValue, _index) => {
                    const index = String(_index) as keyof typeof map;
                    if (currentValue && map[index]) {
                        preValue[map[index]] = currentValue;
                    }
                    return preValue;
                },
                {} as Record<string, string>
            );
            return res as unknown as IRange;
        },
        serialize: (range: IRange) =>
            keyList.reduce((preValue, currentValue, index) => {
                const value = range[currentValue as keyof IRange];
                if (value !== undefined) {
                    return `${preValue}${index > 0 ? SPLIT_CODE : ''}${value}`;
                }
                return `${preValue}`;
            }, ''),
    };
}
