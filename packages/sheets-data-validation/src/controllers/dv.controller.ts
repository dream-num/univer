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
import type { IUpdateDataValidationMutationParams } from '@univerjs/data-validation';
import type { IClearSelectionAllCommandParams, IRangeInheritanceContext } from '@univerjs/sheets';
import { cellToRange, Inject, Injector, Rectangle, RxDisposable, toDisposable } from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import {
    ClearSelectionAllCommand,
    RangeProtectionPermissionEditPoint,
    SheetInterceptorService,
    SheetPermissionCheckController,
    WorkbookEditablePermission,
    WorksheetEditPermission,
    WorksheetSetCellStylePermission,
} from '@univerjs/sheets';
import type { RangeMutation } from '../models/rule-matrix';
import { getDataValidationDiffMutations } from '../commands/commands/data-validation.command';
import { SheetDataValidationModel } from '../models/sheet-data-validation-model';
import { CheckboxValidator, DateValidator, DecimalValidator, ListValidator, TextLengthValidator } from '../validators';
import { AnyValidator } from '../validators/any-validator';
import { CustomFormulaValidator } from '../validators/custom-validator';
import { ListMultipleValidator } from '../validators/list-multiple-validator';
import { TimeValidator } from '../validators/time-validator';
import { WholeValidator } from '../validators/whole-validator';

export class DataValidationController extends RxDisposable {
    constructor(
        @Inject(DataValidatorRegistryService) private readonly _dataValidatorRegistryService: DataValidatorRegistryService,
        @Inject(Injector) private readonly _injector: Injector,
        @Inject(SheetInterceptorService) private readonly _sheetInterceptorService: SheetInterceptorService,
        @Inject(SheetDataValidationModel) private readonly _sheetDataValidationModel: SheetDataValidationModel
    ) {
        super();
        this._init();
    }

    private _init() {
        this._registerValidators();
        this._initCommandInterceptor();
    }

    private _registerValidators(): void {
        ([
            AnyValidator,
            DecimalValidator,
            WholeValidator,
            TextLengthValidator,
            DateValidator,
            TimeValidator,
            CheckboxValidator,
            ListValidator,
            ListMultipleValidator,
            CustomFormulaValidator,
        ]).forEach((Validator) => {
            const validator = this._injector.createInstance(Validator as typeof ListValidator);
            this.disposeWithMe(this._dataValidatorRegistryService.register(validator));
            this.disposeWithMe(toDisposable(() => this._injector.delete(Validator as typeof ListValidator)));
        });
    }

    private _initCommandInterceptor() {
        this.disposeWithMe(this._sheetInterceptorService.interceptCommand({
            getMutations: ({ id, params, rangeInheritance }) => {
                if (rangeInheritance) {
                    const { unitId, subUnitId } = rangeInheritance;
                    const diffs = this._getInheritedRuleDiffs(rangeInheritance);
                    const { redos, undos } = this._getRuleMutations(unitId, subUnitId, diffs);
                    // Merging ranges loses their original partition and the first range anchors relative formulas.
                    const sources = new Map(diffs.map(({ ruleId, oldRanges, rule }) => [
                        ruleId,
                        { ranges: oldRanges, formula1: rule.formula1, formula2: rule.formula2 },
                    ]));
                    for (const step of redos) {
                        const update = step.params as IUpdateDataValidationMutationParams;
                        step.params = { ...update, inheritanceSource: sources.get(update.ruleId) };
                    }
                    return { redos, undos };
                }
                if (id !== ClearSelectionAllCommand.id) return { redos: [], undos: [] };

                // The command already resolved the target and excluded filtered rows.
                const { unitId, subUnitId, ranges } = params as Required<IClearSelectionAllCommandParams>;
                const matrix = this._sheetDataValidationModel.getRuleObjectMatrix(unitId, subUnitId).clone();
                matrix.removeRange(ranges);
                const diffs = matrix.diff(this._sheetDataValidationModel.getRules(unitId, subUnitId));
                return this._getRuleMutations(unitId, subUnitId, diffs);
            },
        }));
    }

    private _getRuleMutations(unitId: string, subUnitId: string, diffs: RangeMutation[]) {
        if (!diffs.length) return { redos: [], undos: [] };
        // Only change rule ranges. Checkbox defaults must not overwrite a submitted value.
        const { redoMutations, undoMutations } = getDataValidationDiffMutations(unitId, subUnitId, diffs, this._injector, 'patched', false);
        return { redos: redoMutations, undos: undoMutations };
    }

    private _getInheritedRuleDiffs(context: IRangeInheritanceContext) {
        const diffs: Extract<RangeMutation, { type: 'update' }>[] = [];
        const { unitId, subUnitId, sourceRange: source, targetRange: target } = context;
        if (source.startRow > source.endRow || target.startRow !== source.endRow + 1 || target.endRow !== target.startRow
            || source.startColumn !== target.startColumn || source.endColumn !== target.endColumn) {
            return diffs;
        }

        const model = this._sheetDataValidationModel;
        const additions = new Map<string, IRange[]>();
        for (let col = source.startColumn; col <= source.endColumn; col++) {
            const rule = model.getRuleByLocation(unitId, subUnitId, source.endRow, col);
            if (!rule || model.getRuleIdByLocation(unitId, subUnitId, target.startRow, col)) continue;
            // A single rule must cover the entire source column, even if its ranges are disjoint.
            const column = { ...source, startColumn: col, endColumn: col };
            if (Rectangle.subtractMulti([column], rule.ranges).length) continue;
            const ranges = additions.get(rule.uid) ?? [];
            ranges.push(cellToRange(target.startRow, col));
            additions.set(rule.uid, ranges);
        }

        for (const [ruleId, ranges] of additions) {
            const rule = model.getRuleById(unitId, subUnitId, ruleId)!;
            const oldRanges = rule.ranges;
            const newRanges = Rectangle.sort(Rectangle.mergeRanges([...oldRanges, ...ranges]));
            if (!this._injector.get(SheetPermissionCheckController).permissionCheckWithRanges({
                workbookTypes: [WorkbookEditablePermission],
                worksheetTypes: [WorksheetEditPermission, WorksheetSetCellStylePermission],
                rangeTypes: [RangeProtectionPermissionEditPoint],
            }, [...oldRanges, ...newRanges], unitId, subUnitId)) {
                continue;
            }

            diffs.push({ type: 'update', ruleId, rule, oldRanges, newRanges });
        }
        return diffs;
    }
}
