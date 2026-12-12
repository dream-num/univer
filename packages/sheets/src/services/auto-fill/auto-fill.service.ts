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
    IAccessor,
    IDisposable,
    IMutationInfo,
    IRange,
    IUndoRedoCommandInfos,
    IUndoRedoItem,
    Nullable,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import type { Observable } from 'rxjs';
import {
    BooleanNumber,
    createIdentifier,
    Direction,
    Disposable,
    ICommandService,
    Inject,
    Injector,
    IUndoRedoService,
    IUniverInstanceService,
    ObjectMatrix,
    RANGE_TYPE,
    Rectangle,
    sequenceExecute,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import { BehaviorSubject } from 'rxjs';
import type { ISetRangeValuesMutationParams } from '../../commands/mutations/set-range-values.mutation';
import type {
    ISetWorksheetRowAutoHeightMutationParams,
} from '../../commands/mutations/set-worksheet-row-height.mutation';
import type { IAutoFillLocation, IAutoFillRule, ISheetAutoFillHook } from './type';
import { discreteRangeToRange, rangeToDiscreteRange } from '../../basics/utils';
import { AutoClearContentCommand } from '../../commands/commands/auto-fill.command';
import { AFFECT_LAYOUT_STYLES } from '../../commands/commands/set-style.command';
import { getPrimaryForRange } from '../../commands/commands/utils/selection-utils';
import { SetRangeValuesMutation } from '../../commands/mutations/set-range-values.mutation';
import { SetWorksheetRowAutoHeightMutation } from '../../commands/mutations/set-worksheet-row-height.mutation';
import { SetSelectionsOperation } from '../../commands/operations/selection.operation';
import { SheetSkeletonService } from '../../skeleton/skeleton.service';
import { SheetInterceptorService } from '../sheet-interceptor/sheet-interceptor.service';
import { executeSheetValueChangeEffects, getSheetMutationRollback } from '../sheet-interceptor/sheet-value-change';
import AutoFillRules from './rules';
import { AUTO_FILL_APPLY_TYPE, AUTO_FILL_HOOK_TYPE } from './type';

const {
    chnNumberRule,
    chnWeek2Rule,
    chnWeek3Rule,
    dateRule,
    extendNumberRule,
    loopSeriesRule,
    numberRule,
    otherRule,
} = AutoFillRules;

export interface IAutoFillService {
    applyType$: Observable<AUTO_FILL_APPLY_TYPE>;
    applyType: AUTO_FILL_APPLY_TYPE;

    direction: Direction;

    menu$: Observable<IApplyMenuItem[]>;
    menu: IApplyMenuItem[];

    showMenu$: Observable<boolean>;
    setShowMenu: (show: boolean) => void;

    setDisableApplyType: (type: AUTO_FILL_APPLY_TYPE, disable: boolean) => void;

    getRules(): IAutoFillRule[];
    isFillingStyle(): boolean;

    autoFillLocation$: Observable<Nullable<IAutoFillLocation>>;
    autoFillLocation: Nullable<IAutoFillLocation>;

    setFillingStyle(isFillingStyle: boolean): void;
    registerRule(rule: IAutoFillRule): void;

    getAllHooks(): ISheetAutoFillHook[];
    getActiveHooks(applyType?: AUTO_FILL_APPLY_TYPE): ISheetAutoFillHook[];
    addHook(hook: ISheetAutoFillHook): IDisposable;
    fillData(applyType: AUTO_FILL_APPLY_TYPE): boolean;

    triggerAutoFill(unitId: string, subUnitId: string, source: IRange, target: IRange, manualApplyType?: AUTO_FILL_APPLY_TYPE): Promise<boolean>;
}

export interface IApplyMenuItem {
    label: string;
    value: AUTO_FILL_APPLY_TYPE;
    disable: boolean;
}

export class AutoFillService extends Disposable implements IAutoFillService {
    private _rules: IAutoFillRule[] = [];
    private _hooks: ISheetAutoFillHook[] = [];
    private readonly _applyType$: BehaviorSubject<AUTO_FILL_APPLY_TYPE> = new BehaviorSubject<AUTO_FILL_APPLY_TYPE>(AUTO_FILL_APPLY_TYPE.SERIES);
    private _isFillingStyle: boolean = true;

    private _prevUndos: IMutationInfo[] = [];
    private _prevRedos: IMutationInfo[] = [];
    private _prevHistoryItem: IUndoRedoItem | undefined;

    private readonly _autoFillLocation$: BehaviorSubject<Nullable<IAutoFillLocation>> = new BehaviorSubject<
        Nullable<IAutoFillLocation>
    >(null);

    readonly autoFillLocation$ = this._autoFillLocation$.asObservable();

    private readonly _showMenu$: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
    readonly showMenu$ = this._showMenu$.asObservable();

    private _direction: Direction = Direction.DOWN;
    readonly applyType$ = this._applyType$.asObservable();

    private readonly _menu$: BehaviorSubject<IApplyMenuItem[]> = new BehaviorSubject<IApplyMenuItem[]>([
        {
            label: 'sheets.autoFill.copy',
            value: AUTO_FILL_APPLY_TYPE.COPY,
            disable: false,
        },
        {
            label: 'sheets.autoFill.series',
            value: AUTO_FILL_APPLY_TYPE.SERIES,
            disable: false,
        },
        {
            label: 'sheets.autoFill.formatOnly',
            value: AUTO_FILL_APPLY_TYPE.ONLY_FORMAT,
            disable: false,
        },
        {
            label: 'sheets.autoFill.noFormat',
            value: AUTO_FILL_APPLY_TYPE.NO_FORMAT,
            disable: false,
        },
    ]);

    readonly menu$ = this._menu$.asObservable();
    constructor(
        @ICommandService private _commandService: ICommandService,
        @IUndoRedoService private _undoRedoService: IUndoRedoService,
        @Inject(IUniverInstanceService) private _univerInstanceService: IUniverInstanceService,
        @Inject(Injector) private readonly _injector: Injector
    ) {
        super();
        this._init();
    }

    private _init() {
        this._rules = [
            dateRule,
            numberRule,
            extendNumberRule,
            chnNumberRule,
            chnWeek2Rule,
            chnWeek3Rule,
            loopSeriesRule,
            otherRule,
        ].sort((a, b) => b.priority - a.priority);
        this._isFillingStyle = true;
    }

    private _getSkeletonService(): SheetSkeletonService | undefined {
        if (this._injector.has(SheetSkeletonService)) {
            return this._injector.get(SheetSkeletonService);
        }
    }

    private _getOneByPriority(items: ISheetAutoFillHook[]) {
        if (items.length <= 0) {
            return [];
        }
        const maxPriority = items.reduce((maxItem, currentItem) => {
            return (currentItem.priority || 0) > (maxItem.priority || 0) ? currentItem : maxItem;
        }, items[0]);
        return [maxPriority];
    }

    // a cache to undo commands of last apply-type
    private _initPrevUndo() {
        this._prevUndos = [];
        this._prevRedos = [];
        this._prevHistoryItem = undefined;
    }

    // eslint-disable-next-line max-lines-per-function, complexity
    async triggerAutoFill(unitId: string, subUnitId: string, source: IRange, selection: IRange, manualApplyType?: AUTO_FILL_APPLY_TYPE) {
        const skeletons = this._getSkeletonService();
        if (skeletons?.isDisplayProjectionPending(unitId, subUnitId)) {
            return false;
        }
        // if source range === dest range, do nothing;
        if (
            source.startColumn === selection.startColumn &&
            source.startRow === selection.startRow &&
            source.endColumn === selection.endColumn &&
            source.endRow === selection.endRow
        ) {
            return false;
        }
        // situation 1: drag to smaller range, horizontally.
        if (selection.endColumn < source.endColumn && selection.endColumn > source.startColumn) {
            return this._commandService.executeCommand(AutoClearContentCommand.id, {
                unitId,
                subUnitId,
                clearRange: {
                    startRow: selection.startRow,
                    endRow: selection.endRow,
                    startColumn: selection.endColumn + 1,
                    endColumn: source.endColumn,
                },
                selectionRange: selection,
            });
        }
        // situation 2: drag to smaller range, vertically.
        if (selection.endRow < source.endRow && selection.endRow > source.startRow) {
            return this._commandService.executeCommand(AutoClearContentCommand.id, {
                unitId,
                subUnitId,
                clearRange: {
                    startRow: selection.endRow + 1,
                    endRow: source.endRow,
                    startColumn: selection.startColumn,
                    endColumn: selection.endColumn,
                },
                selectionRange: selection,
            });
        }
        // situation 3: drag to larger range, expand to fill

        // save ranges
        const target = {
            startRow: selection.startRow,
            endRow: selection.endRow,
            startColumn: selection.startColumn,
            endColumn: selection.endColumn,
        };
        let direction: Nullable<Direction> = null;
        if (selection.startRow < source.startRow) {
            direction = Direction.UP;
            target.endRow = source.startRow - 1;
        } else if (selection.endRow > source.endRow) {
            direction = Direction.DOWN;
            target.startRow = source.endRow + 1;
        } else if (selection.startColumn < source.startColumn) {
            direction = Direction.LEFT;
            target.endColumn = source.startColumn - 1;
        } else if (selection.endColumn > source.endColumn) {
            direction = Direction.RIGHT;
            target.startColumn = source.endColumn + 1;
        } else {
            return false;
        }

        // A new drag replaces the cached fill session; its old menu must not survive a rejected preparation.
        this.setShowMenu(false);
        this.direction = direction;

        const displaySkeleton = skeletons?.getDisplaySkeleton(unitId, subUnitId);
        const isRowFiltered = displaySkeleton ? (row: number) => displaySkeleton.getRowFiltered(row) : undefined;
        const autoFillSource = this._injector.invoke((accessor: IAccessor) => rangeToDiscreteRange(source, accessor, unitId, subUnitId, isRowFiltered));
        const autoFillTarget = this._injector.invoke((accessor: IAccessor) => rangeToDiscreteRange(target, accessor, unitId, subUnitId, isRowFiltered));

        if (!autoFillSource?.rows.length || !autoFillTarget?.rows.length) {
            return false;
        }

        this.autoFillLocation = {
            source: autoFillSource,
            target: autoFillTarget,
            unitId,
            subUnitId,
        };

        const preferTypes: AUTO_FILL_APPLY_TYPE[] = [];
        const activeHooks = this.getActiveHooks();
        activeHooks.forEach((hook) => {
            const type = hook?.onBeforeFillData?.({ source: autoFillSource, target: autoFillTarget, unitId, subUnitId }, direction!);
            if (type) {
                preferTypes.unshift(type);
            }
        });

        this._initPrevUndo();

        // If manual apply type is given, use it
        if (manualApplyType) {
            return this.fillData(manualApplyType);
        }

        // set apply type will trigger fillData
        for (let i = 0; i < preferTypes.length; i++) {
            const menuItem = this.menu.find((m) => m.value === preferTypes[i]);
            if (menuItem && !menuItem.disable) {
                return this.fillData(preferTypes[i]);
            }
        }

        // if no hook return apply type, use first available apply type
        const first = this.menu.find((m) => m.disable === false)?.value;
        if (first) {
            return this.fillData(first);
        }

        return false;
    }

    addHook(hook: ISheetAutoFillHook) {
        if (this._hooks.find((h) => h.id === hook.id)) {
            throw new Error(`Add hook failed, hook id '${hook.id}' already exist!`);
        }
        if (hook.priority === undefined) {
            hook.priority = 0;
        }

        if (hook.type === undefined) {
            hook.type = AUTO_FILL_HOOK_TYPE.APPEND;
        }
        this._hooks.push(hook);
        return toDisposable(() => {
            const index = this._hooks.findIndex((item) => item === hook);
            if (index > -1) {
                this._hooks.splice(index, 1);
            }
        });
    }

    registerRule(rule: IAutoFillRule) {
        // if rule.type is used, console error
        if (this._rules.find((r) => r.type === rule.type)) {
            throw new Error(`Registry rule failed, type '${rule.type}' already exist!`);
        }
        // insert rules according to the rule.priority, the higher priority will be inserted at the beginning of the array
        const index = this._rules.findIndex((r) => r.priority < rule.priority);
        this._rules.splice(index === -1 ? this._rules.length : index, 0, rule);
    }

    getRules() {
        return this._rules;
    }

    getAllHooks() {
        return this._hooks;
    }

    getActiveHooks(applyType = this.applyType) {
        const { source, target, unitId, subUnitId } = this.autoFillLocation || {};
        if (!source || !target || !unitId || !subUnitId) {
            return [];
        }
        const enabledHooks = this._hooks.filter(
            (h) => !h.disable?.({ source, target, unitId, subUnitId }, this._direction, applyType) === true
        );
        const onlyHooks = enabledHooks.filter((h) => h.type === AUTO_FILL_HOOK_TYPE.ONLY);
        if (onlyHooks.length > 0) {
            return this._getOneByPriority(onlyHooks);
        }

        const defaultHooks = this._getOneByPriority(enabledHooks.filter((h) => h.type === AUTO_FILL_HOOK_TYPE.DEFAULT));

        const appendHooks = enabledHooks.filter((h) => h.type === AUTO_FILL_HOOK_TYPE.APPEND) || [];

        return [...defaultHooks, ...appendHooks];
    }

    get applyType() {
        return this._applyType$.getValue();
    }

    set applyType(type: AUTO_FILL_APPLY_TYPE) {
        this._applyType$.next(type);
    }

    get menu() {
        return this._menu$.getValue();
    }

    get direction() {
        return this._direction;
    }

    set direction(direction: Direction) {
        this._direction = direction;
    }

    isFillingStyle(): boolean {
        return this._isFillingStyle;
    }

    setFillingStyle(isFillingStyle: boolean) {
        this._isFillingStyle = isFillingStyle;
    }

    get autoFillLocation() {
        return this._autoFillLocation$.getValue();
    }

    set autoFillLocation(location: Nullable<IAutoFillLocation>) {
        this._autoFillLocation$.next(location);
    }

    setDisableApplyType(type: AUTO_FILL_APPLY_TYPE, disable: boolean) {
        this._menu$.next(
            this._menu$.getValue().map((item) => {
                if (item.value === type) {
                    return {
                        ...item,
                        disable,
                    };
                }
                return item;
            })
        );
    }

    setShowMenu(show: boolean) {
        this._showMenu$.next(show);
    }

    // eslint-disable-next-line max-lines-per-function
    fillData(applyType: AUTO_FILL_APPLY_TYPE) {
        const activeWorkbook = this._univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
        const activeUnitId = activeWorkbook?.getUnitId();
        const activeSubUnitId = activeWorkbook?.getActiveSheet()?.getSheetId();
        const { source, target, unitId = activeUnitId, subUnitId = activeSubUnitId } = this.autoFillLocation || {};

        if (!source || !target || !unitId || !subUnitId) {
            return false;
        }
        if (this._getSkeletonService()?.isDisplayProjectionPending(unitId, subUnitId)) {
            return false;
        }

        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            return false;
        }
        const worksheet = workbook.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return false;
        }

        const direction = this.direction;
        if (this._prevHistoryItem && this._undoRedoService.pitchTopUndoElement() !== this._prevHistoryItem) {
            return false;
        }
        const activeHooks = this.getActiveHooks(applyType);
        // Prepare and validate before updating the apply type, undoing a previous fill or changing the selection.
        const fillCallbacks = activeHooks.map((hook) => hook.onPrepareFillData?.(
            { source, target, unitId, subUnitId },
            direction,
            applyType
        ) ?? (() => hook.onFillData?.({ source, target, unitId, subUnitId }, direction, applyType)));
        const previousApplyType = this.applyType;
        this.applyType = applyType;

        const previousUndo = sequenceExecute(this._prevUndos, this._commandService);
        if (!previousUndo.result) {
            this.applyType = previousApplyType;
            if ((previousUndo.index > 0 || previousUndo.error) && !sequenceExecute(this._prevRedos, this._commandService).result) {
                throw new Error('[AutoFillService]: Failed to restore the previous fill.');
            }
            if (previousUndo.error) throw previousUndo.error;
            return false;
        }

        const selection = Rectangle.union(discreteRangeToRange(source), discreteRangeToRange(target));

        // If filling the active sheet, update the selection immediately
        if (unitId === activeUnitId && subUnitId === activeSubUnitId) {
            this._commandService.syncExecuteCommand(SetSelectionsOperation.id, {
                selections: [
                    {
                        primary: getPrimaryForRange({
                            startRow: source.rows[0],
                            endRow: source.rows[source.rows.length - 1],
                            startColumn: source.cols[0],
                            endColumn: source.cols[source.cols.length - 1],
                        }, worksheet),
                        range: {
                            ...selection,
                            rangeType: RANGE_TYPE.NORMAL,
                        },
                    },
                ],
                unitId,
                subUnitId,
            });
        }

        const undos: IMutationInfo[] = [];
        const redos: IMutationInfo[] = [];
        const mutationGroups: IUndoRedoCommandInfos[] = [];
        let effects: ReturnType<SheetInterceptorService['onValueChange']>;
        try {
            fillCallbacks.forEach((fill) => {
                const { undos: hookUndos, redos: hookRedos } = fill() || {};
                mutationGroups.push({ redos: hookRedos ?? [], undos: hookUndos ?? [] });
                if (hookUndos) {
                    undos.push(...hookUndos);
                }
                if (hookRedos) {
                    redos.push(...hookRedos);
                }
            });
            const interceptor = this._injector.get(SheetInterceptorService);
            const context = applyType !== AUTO_FILL_APPLY_TYPE.ONLY_FORMAT
                ? interceptor.createValueChangeContext(unitId, subUnitId, 'fill', worksheet, redos, [discreteRangeToRange(target)])
                : undefined;
            effects = context ? interceptor.onValueChange(context) : [];
        } catch (error) {
            this.applyType = previousApplyType;
            if (!this._prevRedos.every((mutation) => this._commandService.syncExecuteCommand(mutation.id, mutation.params))) {
                throw new Error('[AutoFillService]: Failed to restore the previous fill.');
            }
            throw error;
        }
        const execution = sequenceExecute(redos, this._commandService);
        const result = execution.result;

        // deal with auto-height
        if (result) {
            const { redos: autoHeightRedos, undos: autoHeightUndos } = this._getAutoHeightUndoRedos(redos, workbook, worksheet);
            redos.push(...autoHeightRedos);
            undos.push(...autoHeightUndos);
            const affiliated = executeSheetValueChangeEffects(effects, this._commandService);
            redos.push(...affiliated.redos);
            undos.unshift(...affiliated.undos);
            this._prevUndos = undos;
            this._prevRedos = redos;
            if (this._prevHistoryItem) {
                this._undoRedoService.popUndoToRedo();
            }
            // add to undo redo services
            const historyItem: IUndoRedoItem = {
                unitID: unitId,
                undoMutations: undos,
                redoMutations: redos,
            };
            this._undoRedoService.pushUndoRedo(historyItem);
            this._prevHistoryItem = historyItem;
            if ('error' in affiliated) throw affiliated.error;
        } else {
            this.applyType = previousApplyType;
            let rolledBack = true;
            for (const undo of getSheetMutationRollback(mutationGroups, execution.index)) {
                try {
                    if (!this._commandService.syncExecuteCommand(undo.id, undo.params)) rolledBack = false;
                } catch {
                    rolledBack = false;
                }
            }
            const restored = sequenceExecute(this._prevRedos, this._commandService);
            if (!rolledBack || !restored.result) {
                throw new Error('[AutoFillService]: Failed to restore the previous fill.');
            }
            if (execution.error) throw execution.error;
            return false;
        }
        activeHooks.forEach((hook) => {
            hook.onAfterFillData?.({ source, target, unitId, subUnitId }, direction, applyType);
        });
        this.setShowMenu(true);
        return true;
    }

    private _getAutoHeightUndoRedos(executedRedos: IMutationInfo[], workbook: Workbook, worksheet: Worksheet) {
        if (this.applyType === AUTO_FILL_APPLY_TYPE.NO_FORMAT) {
            return { undos: [], redos: [] };
        }

        const expandedRowHeights = new Map<number, number>();
        const rowManager = worksheet.getRowManager();

        executedRedos.forEach((m) => {
            if (m.id === SetRangeValuesMutation.id) {
                const { cellValue } = m.params as ISetRangeValuesMutationParams;
                const matrix = new ObjectMatrix(cellValue);
                matrix.forValue((row, col, value) => {
                    const style = Object.keys(workbook.getStyles().get(value?.s) || {});
                    if (value?.p || (style.length && AFFECT_LAYOUT_STYLES.some((s) => style.includes(s)))) {
                        const rowData = rowManager.getRow(row);
                        const hasFixedHeight = rowData?.h != null && rowData.ia == null && rowData.ah == null;
                        if (rowData?.ia === BooleanNumber.FALSE || hasFixedHeight) {
                            return;
                        }
                        const cellHeight = worksheet.getCellHeight(row, col);
                        if (cellHeight > (expandedRowHeights.get(row) ?? rowManager.getRowHeight(row))) {
                            expandedRowHeights.set(row, cellHeight);
                        }
                    }
                });
            }
        });

        if (expandedRowHeights.size === 0) {
            return { undos: [], redos: [] };
        }

        const redoParams: ISetWorksheetRowAutoHeightMutationParams = {
            unitId: workbook.getUnitId(),
            subUnitId: worksheet.getSheetId(),
            rowsAutoHeightInfo: Array.from(expandedRowHeights, ([row, autoHeight]) => ({ row, autoHeight })),
        };
        const undoParams: ISetWorksheetRowAutoHeightMutationParams = {
            ...redoParams,
            rowsAutoHeightInfo: Array.from(expandedRowHeights.keys(), (row) => ({ row, autoHeight: rowManager.getRow(row)?.ah })),
        };

        const redo = {
            id: SetWorksheetRowAutoHeightMutation.id,
            params: redoParams,
        };
        const result = this._commandService.syncExecuteCommand(redo.id, redo.params);

        if (!result) {
            return { undos: [], redos: [] };
        }

        return {
            redos: [redo],
            undos: [
                {
                    id: SetWorksheetRowAutoHeightMutation.id,
                    params: undoParams,
                },
            ],
        };
    }
}

export const IAutoFillService = createIdentifier<IAutoFillService>('univer.auto-fill-service');
