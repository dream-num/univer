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

import type { ICommandInfo, IDisposable, IMutationInfo, IRange, Workbook } from '@univerjs/core';
import {
    Disposable,
    DisposableCollection,
    ICommandService,
    Inject,
    IUniverInstanceService,
    RANGE_TYPE,
    Rectangle,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import { finalize, map, mergeMap, startWith, tap } from 'rxjs';
import type { IInsertColMutationParams } from '../../../basics/interfaces/mutation-interface';
import type { IInsertRowCommandParams } from '../../../commands/commands/insert-row-col.command';
import type { IAddRangeProtectionMutationParams } from '../../../commands/mutations/add-range-protection.mutation';
import type {
    IDeleteRangeProtectionMutationParams,
} from '../../../commands/mutations/delete-range-protection.mutation';
import type { IMoveRowsMutationParams } from '../../../commands/mutations/move-rows-cols.mutation';
import type { ISetRangeProtectionMutationParams } from '../../../commands/mutations/set-range-protection.mutation';
import type {
    ISetWorksheetPermissionPointsMutationParams,
} from '../../../commands/mutations/set-worksheet-permission-points.mutation';
import type { EffectRefRangeParams, IMoveColsCommand, IMoveRowsCommand } from '../../ref-range/type';
import { InsertColCommandId, InsertRowCommandId } from '../../../commands/commands/insert-row-col.command';
import { MoveColsCommandId, MoveRowsCommandId } from '../../../commands/commands/move-rows-cols.command';
import { RemoveColCommandId, RemoveRowCommandId } from '../../../commands/commands/remove-row-col.command';
import { RemoveSheetCommand } from '../../../commands/commands/remove-sheet.command';
import { AddRangeProtectionMutation } from '../../../commands/mutations/add-range-protection.mutation';
import { DeleteRangeProtectionMutation } from '../../../commands/mutations/delete-range-protection.mutation';
import { InsertColMutation, InsertRowMutation } from '../../../commands/mutations/insert-row-col.mutation';
import { MoveColsMutation, MoveRowsMutation } from '../../../commands/mutations/move-rows-cols.mutation';
import { RemoveColMutation, RemoveRowMutation } from '../../../commands/mutations/remove-row-col.mutation';
import { SetRangeProtectionMutation } from '../../../commands/mutations/set-range-protection.mutation';
import {
    SetWorksheetPermissionPointsMutation,
} from '../../../commands/mutations/set-worksheet-permission-points.mutation';
import { RangeProtectionRenderModel } from '../../../models/range-protection-render.model';
import { RangeProtectionRuleModel } from '../../../models/range-protection-rule.model';
import { RangeProtectionCache } from '../../../models/range-protection.cache';
import { RefRangeService } from '../../ref-range/ref-range.service';
import { adjustRangeOnMutation, handleCommonDefaultRangeChangeWithEffectRefCommands } from '../../ref-range/util';
import { SheetInterceptorService } from '../../sheet-interceptor/sheet-interceptor.service';
import { WorksheetProtectionPointModel } from '../worksheet-permission/worksheet-permission-point.model';
import { WorksheetProtectionRuleModel } from '../worksheet-permission/worksheet-permission-rule.model';

const mutationIdByRowCol = [InsertColMutation.id, InsertRowMutation.id, RemoveColMutation.id, RemoveRowMutation.id];
const mutationIdArrByMove = [MoveRowsMutation.id, MoveColsMutation.id];

export class RangeProtectionRefRangeService extends Disposable {
    disposableCollection = new DisposableCollection();
    private readonly _registrations = new Map<string, Map<string, IDisposable>>();

    constructor(
        @Inject(RangeProtectionRuleModel) private _selectionProtectionRuleModel: RangeProtectionRuleModel,
        @Inject(IUniverInstanceService) private _univerInstanceService: IUniverInstanceService,
        @ICommandService private readonly _commandService: ICommandService,
        @Inject(RefRangeService) private readonly _refRangeService: RefRangeService,
        @Inject(RangeProtectionRenderModel) private readonly _selectionProtectionRenderModel: RangeProtectionRenderModel,
        @Inject(RangeProtectionCache) private readonly _rangeProtectionCache: RangeProtectionCache,
        @Inject(SheetInterceptorService) private readonly _sheetInterceptorService: SheetInterceptorService,
        @Inject(WorksheetProtectionRuleModel) private readonly _worksheetRules: WorksheetProtectionRuleModel,
        @Inject(WorksheetProtectionPointModel) private readonly _worksheetPoints: WorksheetProtectionPointModel
    ) {
        super();
        this.disposeWithMe(this.disposableCollection);
        this._onRefRangeChange();
        this._correctPermissionRange();
        this._initReBuildCache();
        this._initRemoveSheet();
    }

    private _onRefRangeChange() {
        const type = UniverInstanceType.UNIVER_SHEET;
        this.disposeWithMe(this._univerInstanceService.getTypeOfUnitAdded$<Workbook>(type).pipe(
            map(({ unit }) => unit),
            startWith(...this._univerInstanceService.getAllUnitsForType<Workbook>(type)),
            mergeMap((workbook) => {
                const unitId = workbook.getUnitId();
                const sheets = new Map<string, IDisposable>();
                this._registrations.set(unitId, sheets);
                for (const sheet of workbook.getSheets()) this._registerRanges(unitId, sheet.getSheetId());

                return workbook.sheetDisposed$.pipe(
                    tap((sheet) => {
                        const sheetId = sheet.getSheetId();
                        sheets.get(sheetId)?.dispose();
                        sheets.delete(sheetId);
                    }),
                    finalize(() => {
                        for (const registration of sheets.values()) registration.dispose();
                        // WorkbookDisposed can synchronously open another workbook with the same ID.
                        if (this._registrations.get(unitId) === sheets) this._registrations.delete(unitId);
                    })
                );
            })
        ).subscribe());

        this.disposeWithMe(this._commandService.onCommandExecuted(({ id, params }) => {
            if (id === AddRangeProtectionMutation.id || id === SetRangeProtectionMutation.id || id === DeleteRangeProtectionMutation.id) {
                const { unitId, subUnitId } = params as IAddRangeProtectionMutationParams;
                this._registerRanges(unitId, subUnitId);
            }
        }));
    }

    private _registerRanges(unitId: string, subUnitId: string) {
        const sheets = this._registrations.get(unitId);
        if (!sheets) return;

        sheets.get(subUnitId)?.dispose();
        sheets.delete(subUnitId);
        const rules = this._selectionProtectionRuleModel.getSubunitRuleList(unitId, subUnitId);
        if (!rules.length) return;

        const collection = new DisposableCollection();
        sheets.set(subUnitId, this.disposableCollection.add(collection));
        // One handler per sheet lets RefRangeService deduplicate overlapping areas of the same edit.
        const handler = (config: EffectRefRangeParams) => this.refRangeHandle(config, unitId, subUnitId);
        for (const rule of rules) {
            for (const range of rule.ranges) {
                collection.add(this._refRangeService.registerRefRange(range, handler, unitId, subUnitId));
            }
        }
    }

    refRangeHandle(config: EffectRefRangeParams, unitId: string, subUnitId: string) {
        switch (config.id) {
            case MoveRowsCommandId:
            case MoveColsCommandId:
                return this._getMoveMutations(config, unitId, subUnitId);
            case InsertRowCommandId:
                return this._getStructuralMutations(config.params!.range, InsertRowMutation.id, unitId, subUnitId);
            case InsertColCommandId:
                return this._getStructuralMutations(config.params!.range, InsertColMutation.id, unitId, subUnitId);
            case RemoveColCommandId:
                return this._getStructuralMutations(config.params!.range, RemoveColMutation.id, unitId, subUnitId);
            case RemoveRowCommandId:
                return this._getStructuralMutations(config.params!.range, RemoveRowMutation.id, unitId, subUnitId);
            default:
                break;
        }
        return { redos: [], undos: [] };
    }

    // Deleting the last protection also clears the worksheet policy. Restore its binding after the ranges.
    private _getWorksheetPointUndo(unitId: string, subUnitId: string, removedRuleCount: number) {
        if (!removedRuleCount || this._worksheetRules.getRule(unitId, subUnitId)) return;
        if (removedRuleCount !== this._selectionProtectionRuleModel.getSubunitRuleListLength(unitId, subUnitId)) return;

        const rule = this._worksheetPoints.getRule(unitId, subUnitId);
        if (!rule) return;
        return { id: SetWorksheetPermissionPointsMutation.id, params: { unitId, subUnitId, rule } };
    }

    private _getStructuralMutations(target: IRange, id: string, unitId: string, subUnitId: string) {
        const isRow = id === InsertRowMutation.id || id === RemoveRowMutation.id;
        const insert = id === InsertRowMutation.id || id === InsertColMutation.id;
        const start = isRow ? target.startRow : target.startColumn;
        const end = isRow ? target.endRow : target.endColumn;
        const rangeType = isRow ? RANGE_TYPE.ROW : RANGE_TYPE.COLUMN;
        const mutation = { id, params: { unitId, subUnitId, range: { ...target, rangeType } } };
        const redos: IMutationInfo<ISetRangeProtectionMutationParams | IDeleteRangeProtectionMutationParams>[] = [];
        const undos: IMutationInfo<
            ISetRangeProtectionMutationParams | IAddRangeProtectionMutationParams | ISetWorksheetPermissionPointsMutationParams
        >[] = [];
        let removedRuleCount = 0;
        for (const rule of this._selectionProtectionRuleModel.getSubunitRuleList(unitId, subUnitId)) {
            // Pure shifts are handled by the structural mutation. Only replace a rule that changes shape.
            const affected = rule.ranges.some((range) => {
                if (isRow ? this._coversAllRows(range) : this._coversAllColumns(range)) return false;
                if (!insert) return Rectangle.intersects(range, target);
                return start > (isRow ? range.startRow : range.startColumn) && start <= (isRow ? range.endRow : range.endColumn);
            });
            if (!affected) continue;

            // Structural mutations shift live ranges. Capture the entire rule before preparing its replacement.
            const original = Tools.deepClone(rule);
            const ranges: IRange[] = [];
            for (const range of original.ranges) {
                const whole = { ...range };
                if (this._adjustWholeRangeForStructuralChange(whole, isRow, insert, start, end, end - start + 1)) {
                    ranges.push(whole);
                } else {
                    const adjusted = adjustRangeOnMutation(range, mutation);
                    if (adjusted) ranges.push(adjusted);
                }
            }
            if (ranges.length) {
                const target = { unitId, subUnitId, ruleId: rule.id };
                redos.push({ id: SetRangeProtectionMutation.id, params: { ...target, rule: { ...original, ranges } } });
                undos.push({ id: SetRangeProtectionMutation.id, params: { ...target, rule: original } });
            } else {
                removedRuleCount++;
                redos.push({ id: DeleteRangeProtectionMutation.id, params: { unitId, subUnitId, ruleIds: [rule.id] } });
                undos.push({ id: AddRangeProtectionMutation.id, params: { unitId, subUnitId, name: '', rules: [original] } });
            }
        }

        const pointUndo = this._getWorksheetPointUndo(unitId, subUnitId, removedRuleCount);
        if (pointUndo) undos.push(pointUndo);
        return { redos, undos };
    }

    private _getMoveMutations(command: IMoveRowsCommand | IMoveColsCommand, unitId: string, subUnitId: string) {
        const { id, params } = command;
        const redos: IMutationInfo<ISetRangeProtectionMutationParams>[] = [];
        const undos: IMutationInfo<ISetRangeProtectionMutationParams>[] = [];
        if (!params) return { redos, undos };

        const fromRange = params.resolvedMove?.sourceRange ?? params.fromRange;
        const toRange = params.resolvedMove?.targetRange ?? params.toRange;
        const rows = id === MoveRowsCommandId;
        const start = rows ? 'startRow' : 'startColumn';
        const end = rows ? 'endRow' : 'endColumn';
        const to = toRange[start];
        if (to >= fromRange[start] && to <= fromRange[end] + 1) return { redos, undos };

        const move = { id, params: { fromRange, toRange } };
        const rules = this._selectionProtectionRuleModel.getSubunitRuleList(unitId, subUnitId);
        const whole = (area: IRange) => rows ? this._coversAllRows(area) : this._coversAllColumns(area);
        const inSource = (area: IRange) => area[start] <= fromRange[end] && area[end] >= fromRange[start];
        const inside = (area: IRange) => area[start] < to && to <= area[end];
        const protectedSources = rules.flatMap((rule) => rule.ranges.filter(inSource));

        for (const rule of rules) {
            // The move mutation already translates rules that only shift along the axis.
            if (!rule.ranges.some((area) => !whole(area) && (inSource(area) || inside(area)))) continue;

            const original = Tools.deepClone(rule);
            const ranges = original.ranges.flatMap((area) => {
                if (whole(area)) return area;
                const parts = handleCommonDefaultRangeChangeWithEffectRefCommands(area, move);
                // Expand across an insertion unless the incoming cells have their own protection.
                if (inside(area) && !inSource(area)) {
                    const incoming = { ...area, [start]: fromRange[start], [end]: fromRange[end] };
                    if (!protectedSources.some((source) => Rectangle.intersects(source, incoming))) {
                        return { ...area, [start]: parts[0][start], [end]: parts[parts.length - 1][end] };
                    }
                }
                return parts.map((part) => ({ ...area, [start]: part[start], [end]: part[end] }));
            });
            if (ranges.length === original.ranges.length && ranges.every((area, i) => Rectangle.equals(area, original.ranges[i]))) continue;

            const target = { unitId, subUnitId, ruleId: rule.id };
            redos.push({ id: SetRangeProtectionMutation.id, params: { ...target, rule: { ...original, ranges } } });
            undos.push({ id: SetRangeProtectionMutation.id, params: { ...target, rule: original } });
        }
        return { redos, undos };
    }

    // Rules with only a translation need no replacement mutation, including during undo and replay.
    private _shiftRangesOnMove({ unitId, subUnitId, sourceRange, targetRange }: IMoveRowsMutationParams, rows: boolean) {
        const start = rows ? 'startRow' : 'startColumn';
        const end = rows ? 'endRow' : 'endColumn';
        const count = sourceRange[end] - sourceRange[start] + 1;
        for (const rule of this._selectionProtectionRuleModel.getSubunitRuleList(unitId, subUnitId)) {
            for (const range of rule.ranges) {
                if (rows ? this._coversAllRows(range) : this._coversAllColumns(range)) continue;
                if (sourceRange[end] < range[start] && targetRange[start] > range[end]) {
                    range[start] -= count;
                    range[end] -= count;
                } else if (sourceRange[start] > range[end] && targetRange[start] <= range[start]) {
                    range[start] += count;
                    range[end] += count;
                }
            }
        }
    }

    private _correctPermissionRange() {
        this.disposeWithMe(this._commandService.onCommandExecuted((command: ICommandInfo) => {
            if (mutationIdArrByMove.includes(command.id)) {
                if (!command.params) return;
                this._shiftRangesOnMove(command.params as IMoveRowsMutationParams, command.id === MoveRowsMutation.id);
                this._selectionProtectionRenderModel.clear();
                return;
            }

            if (mutationIdByRowCol.includes(command.id)) {
                const workbook = this._univerInstanceService.getUnit<Workbook>((command.params as IInsertColMutationParams).unitId, UniverInstanceType.UNIVER_SHEET);
                if (!workbook) return;
                const worksheet = workbook.getSheetBySheetId((command.params as IInsertColMutationParams).subUnitId);
                if (!worksheet) return;

                const params = command.params as IInsertRowCommandParams;
                if (!params) return;
                const { range } = params;

                const isRowOperation = command.id.includes('row');
                const isAddOperation = command.id.includes('insert');

                const operationStart = isRowOperation ? range.startRow : range.startColumn;
                const operationEnd = isRowOperation ? range.endRow : range.endColumn;
                const operationCount = operationEnd - operationStart + 1;

                const permissionListRule = this._selectionProtectionRuleModel.getSubunitRuleList(workbook.getUnitId(), worksheet.getSheetId());

                permissionListRule.forEach((rule) => {
                    const ranges = rule.ranges;
                    ranges.forEach((range) => {
                        // a whole column/row protection range always covers that axis, so structural
                        // edits there only move its end instead of shifting it
                        if (this._adjustWholeRangeForStructuralChange(range, isRowOperation, isAddOperation, operationStart, operationEnd, operationCount)) {
                            return;
                        }

                        let { startRow, endRow, startColumn, endColumn } = range;

                        if (isAddOperation) {
                            if (isRowOperation) {
                                if (operationStart <= startRow) {
                                    startRow += operationCount;
                                    endRow += operationCount;
                                }
                            } else {
                                if (operationStart <= startColumn) {
                                    startColumn += operationCount;
                                    endColumn += operationCount;
                                }
                            }
                        } else {
                            if (isRowOperation) {
                                if (operationEnd < startRow) {
                                    startRow -= operationCount;
                                    endRow -= operationCount;
                                }
                            } else {
                                if (operationEnd < startColumn) {
                                    startColumn -= operationCount;
                                    endColumn -= operationCount;
                                }
                            }
                        }

                        if (this._checkIsRightRange({ startRow, endRow, startColumn, endColumn })) {
                            range.startColumn = startColumn;
                            range.endColumn = endColumn;
                            range.startRow = startRow;
                            range.endRow = endRow;
                        }
                    });
                });

                this._selectionProtectionRenderModel.clear();
            }
        }));
    }

    private _checkIsRightRange(range: IRange) {
        return range.startRow <= range.endRow && range.startColumn <= range.endColumn;
    }

    private _coversAllRows(range: IRange) {
        return range.rangeType === RANGE_TYPE.COLUMN || range.rangeType === RANGE_TYPE.ALL;
    }

    private _coversAllColumns(range: IRange) {
        return range.rangeType === RANGE_TYPE.ROW || range.rangeType === RANGE_TYPE.ALL;
    }

    /**
     * A whole column/row/sheet protection range always covers that axis, so inserting or removing
     * rows/columns there only moves its end instead of shifting it.
     *
     * @returns `true` when the range was adjusted as a whole range
     */
    private _adjustWholeRangeForStructuralChange(
        range: IRange,
        isRowOperation: boolean,
        isAddOperation: boolean,
        operationStart: number,
        operationEnd: number,
        operationCount: number
    ) {
        const coversAll = isRowOperation ? this._coversAllRows(range) : this._coversAllColumns(range);
        if (!coversAll) {
            return false;
        }

        const startKey = isRowOperation ? 'startRow' : 'startColumn';
        const endKey = isRowOperation ? 'endRow' : 'endColumn';

        if (isAddOperation) {
            range[startKey] = 0;
            range[endKey] += operationCount;
            return true;
        }

        const removed = Math.min(operationEnd, range[endKey]) - Math.max(operationStart, 0) + 1;
        range[startKey] = 0;
        range[endKey] = Math.max(0, range[endKey] - Math.max(0, removed));
        return true;
    }

    private _initReBuildCache() {
        this.disposeWithMe(this._commandService.onCommandExecuted((command: ICommandInfo) => {
            if (mutationIdByRowCol.includes(command.id) || mutationIdArrByMove.includes(command.id)) {
                const { unitId, subUnitId } = command.params as IMoveRowsMutationParams;
                this._registerRanges(unitId, subUnitId);
                this._rangeProtectionCache.reBuildCache(unitId, subUnitId);
            }
        }));
    }

    private _initRemoveSheet() {
        this.disposeWithMe(this._sheetInterceptorService.interceptCommand(
            {
                getMutations: (commandInfo) => {
                    const undos: IMutationInfo[] = [];
                    const redos: IMutationInfo[] = [];
                    const preRedos: IMutationInfo[] = [];
                    const preUndos: IMutationInfo[] = [];
                    if (commandInfo.id === RemoveSheetCommand.id) {
                        const { unitId, subUnitId } = commandInfo.params as { unitId: string; subUnitId: string };
                        const rules = this._selectionProtectionRuleModel.getSubunitRuleList(unitId, subUnitId);
                        if (rules.length) {
                            const ruleIds = rules.map((rule) => rule.id);
                            preRedos.push({ id: DeleteRangeProtectionMutation.id, params: { unitId, subUnitId, ruleIds } });
                            undos.push({ id: AddRangeProtectionMutation.id, params: { unitId, subUnitId, name: '', rules } });
                            const pointUndo = this._getWorksheetPointUndo(unitId, subUnitId, ruleIds.length);
                            if (pointUndo) undos.push(pointUndo);
                        }
                    }
                    return {
                        redos,
                        undos,
                        preRedos,
                        preUndos,
                    };
                },
            }
        ));
    }
}
