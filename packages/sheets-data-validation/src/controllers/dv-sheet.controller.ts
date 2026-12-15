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

import type { IMutationInfo, IRange, ISheetDataValidationRule, IUnitRangeWithName, Worksheet } from '@univerjs/core';
import type { IUpdateDataValidationMutationParams } from '@univerjs/data-validation';
import type {
    ICopySheetCommandParams,
    IMoveRangeCommandParams,
    IRemoveSheetCommandParams,
    ISetWorksheetNameCommandParams,
} from '@univerjs/sheets';
import {
    Disposable,
    generateRandomId,
    getIntersectRange,
    Inject,
    Injector,
    IUniverInstanceService,
    RANGE_TYPE,
    Rectangle,
} from '@univerjs/core';
import {
    AddDataValidationMutation,
    getRuleSetting,
    RemoveDataValidationMutation,
    UpdateDataValidationMutation,
    UpdateRuleType,
} from '@univerjs/data-validation';
import {
    CopySheetCommand,
    getSheetCommandTarget,
    MoveRangeCommand,
    RemoveSheetCommand,
    SetWorksheetNameCommand,
    SheetInterceptorService,
} from '@univerjs/sheets';
import { FormulaRefRangeService } from '@univerjs/sheets-formula';
import { SheetDataValidationModel } from '../models/sheet-data-validation-model';
import { moveDataValidationRules } from '../utils/copy-rule';

interface IValidationTransfer {
    move: { from: IUnitRangeWithName; to: IUnitRangeWithName };
    origins: { uid: string; ruleId: string; subUnitId: string; formulaAnchor: IRange }[];
}

export class SheetDataValidationSheetController extends Disposable {
    constructor(
        @Inject(SheetInterceptorService) sheetInterceptorService: SheetInterceptorService,
        @IUniverInstanceService private readonly _instanceService: IUniverInstanceService,
        @Inject(SheetDataValidationModel) private readonly _model: SheetDataValidationModel,
        @Inject(FormulaRefRangeService) private readonly _formulaRefs: FormulaRefRangeService,
        @Inject(Injector) private readonly _injector: Injector
    ) {
        super();
        this.disposeWithMe(sheetInterceptorService.interceptCommand({
            getMutations: ({ id, params }) => {
                if (id === MoveRangeCommand.id) {
                    return this._moveAcrossSheets(params as IMoveRangeCommandParams);
                }
                if (id === CopySheetCommand.id) {
                    const { unitId, subUnitId, targetSubUnitId } = params as ICopySheetCommandParams & { targetSubUnitId: string };
                    if (unitId && subUnitId && targetSubUnitId) {
                        const rules = this._model.getRules(unitId, subUnitId).map((rule) => ({ ...rule, uid: generateRandomId(6) }));
                        return this._addRules(unitId, targetSubUnitId, rules);
                    }
                }
                if (id === SetWorksheetNameCommand.id || id === RemoveSheetCommand.id) {
                    const target = getSheetCommandTarget(this._instanceService, params as IRemoveSheetCommandParams);
                    if (target) {
                        const name = id === RemoveSheetCommand.id ? null : (params as ISetWorksheetNameCommandParams).name;
                        return this._changeSheet(target.unitId, target.subUnitId, target.worksheet.getName(), name, id);
                    }
                }
                return { redos: [], undos: [] };
            },
        }));
    }

    private _addRules(unitId: string, subUnitId: string, rules: ISheetDataValidationRule[], transfer?: IValidationTransfer) {
        const redos: IMutationInfo[] = [];
        const undos: IMutationInfo[] = [];
        if (rules.length) {
            redos.push({ id: AddDataValidationMutation.id, params: { unitId, subUnitId, rule: rules, source: 'patched', ...transfer } });
            undos.push({
                id: RemoveDataValidationMutation.id,
                params: { unitId, subUnitId, ruleId: rules.map((rule) => rule.uid), source: 'patched' },
            });
        }
        return { redos, undos };
    }

    private _changeSheet(unitId: string, sheetId: string, oldName: string, newName: string | null, refRangeCommandId: string) {
        const redos: IMutationInfo[] = [];
        const undos: IMutationInfo[] = [];
        const transform = (formula?: string) => formula && this._formulaRefs.transformFormulaBySheetChange(unitId, formula, oldName, newName);
        for (const [subUnitId, rules] of this._model.getUnitRules(unitId)) {
            if (newName === null && subUnitId === sheetId) {
                const restore = this._addRules(unitId, subUnitId, [...rules]);
                redos.push(...restore.undos);
                undos.push(...restore.redos);
                continue;
            }
            for (const rule of rules) {
                const formula1 = transform(rule.formula1);
                const formula2 = transform(rule.formula2);
                if (formula1 === rule.formula1 && formula2 === rule.formula2) {
                    continue;
                }
                const settings = getRuleSetting(rule);
                const update = (payload: typeof settings): IMutationInfo<IUpdateDataValidationMutationParams & { refRangeCommandId: string }> => ({
                    id: UpdateDataValidationMutation.id,
                    params: {
                        unitId,
                        subUnitId,
                        ruleId: rule.uid,
                        source: 'patched',
                        refRangeCommandId,
                        payload: { type: UpdateRuleType.SETTING, payload },
                    },
                });
                redos.push(update({ ...settings, formula1, formula2 }));
                undos.unshift(update(settings));
            }
        }
        return { redos, undos };
    }

    private _getMovedRangeType(range: IRange, type: IRange['rangeType'], target: Worksheet) {
        const wholeColumn = range.startRow === 0 && range.endRow + 1 === target.getRowCount();
        const wholeRow = range.startColumn === 0 && range.endColumn + 1 === target.getColumnCount();
        if (wholeColumn && (type === RANGE_TYPE.COLUMN || type === RANGE_TYPE.ALL)) {
            return wholeRow && type === RANGE_TYPE.ALL ? RANGE_TYPE.ALL : RANGE_TYPE.COLUMN;
        }
        if (wholeRow && (type === RANGE_TYPE.ROW || type === RANGE_TYPE.ALL)) {
            return RANGE_TYPE.ROW;
        }
    }

    private _moveAcrossSheets(params: IMoveRangeCommandParams) {
        const { fromRange, toRange, toSubUnitId } = params;
        const source = getSheetCommandTarget(this._instanceService, {
            unitId: params.fromUnitId ?? params.toUnitId,
            subUnitId: params.fromSubUnitId,
        });
        const target = toSubUnitId && source?.workbook.getSheetBySheetId(toSubUnitId);
        if (!source || !toSubUnitId || !target || source.subUnitId === toSubUnitId) {
            return { redos: [], undos: [] };
        }

        // Ref-range handlers already subtract the overwritten cells on both sheets.
        const rules: ISheetDataValidationRule[] = [];
        const origins: IValidationTransfer['origins'] = [];
        const x = toRange.startColumn - fromRange.startColumn;
        const y = toRange.startRow - fromRange.startRow;
        for (const rule of this._model.getRules(source.unitId, source.subUnitId)) {
            const ranges: IRange[] = [];
            for (const range of rule.ranges) {
                const overlap = getIntersectRange(range, fromRange);
                if (!overlap) {
                    continue;
                }
                const moved = Rectangle.moveOffset(overlap, x, y);
                const rangeType = this._getMovedRangeType(moved, range.rangeType, target);
                if (rangeType !== undefined) {
                    moved.rangeType = rangeType;
                } else {
                    delete moved.rangeType;
                }
                ranges.push(moved);
            }
            if (ranges.length) {
                const moved = moveDataValidationRules(this._injector, rule, Rectangle.sort(ranges), {
                    ...params,
                    fromUnitId: source.unitId,
                    fromSubUnitId: source.subUnitId,
                    toSubUnitId,
                });
                for (const item of moved) {
                    rules.push(item);
                    origins.push({ uid: item.uid, ruleId: rule.uid, subUnitId: source.subUnitId, formulaAnchor: rule.ranges[0] });
                }
            }
        }
        return this._addRules(source.unitId, toSubUnitId, rules, {
            origins,
            move: {
                from: { unitId: source.unitId, sheetId: source.subUnitId, sheetName: source.worksheet.getName(), range: fromRange },
                to: { unitId: source.unitId, sheetId: toSubUnitId, sheetName: target.getName(), range: toRange },
            },
        });
    }
}
