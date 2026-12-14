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

import type { IClearSelectionAllCommandParams, IRangeInheritanceContext, ISheetLocationBase } from '@univerjs/sheets';
import { Inject, Injector, RxDisposable, toDisposable } from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { AutoFillCommand, ClearSelectionAllCommand, SheetInterceptorService } from '@univerjs/sheets';
import type { RangeMutation } from '../models/rule-matrix';
import { createRuleInheritance, getDataValidationDiffMutations } from '../commands/commands/data-validation.command';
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
        const batches = new WeakMap<IRangeInheritanceContext, ReturnType<typeof createRuleInheritance>>();
        this.disposeWithMe(this._sheetInterceptorService.interceptCommand({
            getMutations: ({ id, params, rangeInheritance }) => {
                if (rangeInheritance && id !== AutoFillCommand.id) {
                    const row = (params as ISheetLocationBase | undefined)?.row;
                    if (row === undefined) return createRuleInheritance(this._injector, rangeInheritance)();
                    if (row === rangeInheritance.targetRange.startRow) {
                        batches.set(rangeInheritance, createRuleInheritance(this._injector, rangeInheritance));
                    }
                    return batches.get(rangeInheritance)?.(row) ?? { redos: [], undos: [] };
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
}
