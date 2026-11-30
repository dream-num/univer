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

import type { IRange, ISheetDataValidationRule, Nullable } from '@univerjs/core';
import type { IDiscreteRange } from '@univerjs/sheets';
import type { ICopyPastePayload, IPasteHookValueType, ISheetDiscreteRangeLocation } from '@univerjs/sheets-ui';
import {
    DataValidationType,
    Disposable,
    generateRandomId,
    Inject,
    Injector,
    isFormulaString,
    IUniverInstanceService,
    Rectangle,
} from '@univerjs/core';
import { DataValidatorRegistryService } from '@univerjs/data-validation';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import { getSheetCommandTarget, rangeToDiscreteRange } from '@univerjs/sheets';
import { DATA_VALIDATION_PLUGIN_NAME, getDataValidationDiffMutations, SheetDataValidationModel } from '@univerjs/sheets-data-validation';
import { COPY_TYPE, getRepeatRange, ISheetClipboardService, PREDEFINED_HOOK_NAME_PASTE, virtualizeDiscreteRanges } from '@univerjs/sheets-ui';

interface ICopyInfoType {
    rules: Map<string, IRange[]>;
    unitId: string;
    subUnitId: string;
}

const specialPastes: IPasteHookValueType[] = [
    PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_COL_WIDTH,
    PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_VALUE,
    PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_FORMAT,
    PREDEFINED_HOOK_NAME_PASTE.SPECIAL_PASTE_FORMULA,
];

export class DataValidationCopyPasteController extends Disposable {
    private _copyInfo: Nullable<ICopyInfoType>;

    constructor(
        @ISheetClipboardService private _sheetClipboardService: ISheetClipboardService,
        @Inject(SheetDataValidationModel) private _sheetDataValidationModel: SheetDataValidationModel,
        @Inject(Injector) private _injector: Injector,
        @Inject(IUniverInstanceService) private _univerInstanceService: IUniverInstanceService
    ) {
        super();
        this._initCopyPaste();
    }

    private _initCopyPaste() {
        this._sheetClipboardService.addClipboardHook({
            id: DATA_VALIDATION_PLUGIN_NAME,
            onBeforeCopy: (unitId, subUnitId, range, _copyType, discreteRange) => this._collect(unitId, subUnitId, range, discreteRange),
            onPasteCells: (pasteFrom, pasteTo, data, payload) => {
                if (!pasteFrom || !this._copyInfo || specialPastes.includes(payload.pasteType)) {
                    return { redos: [], undos: [] };
                }
                return this._generateMutations(pasteFrom, pasteTo, payload);
            },
        });
    }

    private _collect(unitId: string, subUnitId: string, range: IRange, sourceRange?: IDiscreteRange) {
        const rules = new Map<string, IRange[]>();
        this._copyInfo = {
            unitId,
            subUnitId,
            rules,
        };

        const discreteRange = sourceRange ?? this._injector.invoke((accessor) => {
            return rangeToDiscreteRange(range, accessor, unitId, subUnitId);
        });
        if (!discreteRange) {
            return;
        }
        const worksheet = getSheetCommandTarget(this._univerInstanceService, { unitId, subUnitId })?.worksheet;
        const { projectRange } = virtualizeDiscreteRanges([discreteRange], worksheet);
        this._sheetDataValidationModel.getRules(unitId, subUnitId).forEach((rule) => {
            const projectedRanges = rule.ranges.flatMap((ruleRange) => {
                const projected = projectRange(ruleRange);
                return projected ? [projected] : [];
            });
            if (projectedRanges.length) {
                rules.set(rule.uid, projectedRanges);
            }
        });
    }

    // eslint-disable-next-line max-lines-per-function
    private _generateMutations(pasteFrom: ISheetDiscreteRangeLocation, pasteTo: ISheetDiscreteRangeLocation, payload: ICopyPastePayload) {
        const copyInfo = this._copyInfo;
        if (!copyInfo) {
            return { redos: [], undos: [] };
        }
        const { unitId: copyUnitId, subUnitId: copySubUnitId, range: copyRange } = pasteFrom;
        const { unitId: pastedUnitId, subUnitId: pastedSubUnitId, range: pastedRange } = pasteTo;
        const { copyType = COPY_TYPE.COPY } = payload;

        const target = getSheetCommandTarget(this._univerInstanceService, { unitId: pastedUnitId, subUnitId: pastedSubUnitId });
        if (!target) {
            return { redos: [], undos: [] };
        }

        // If it is cut and paste in the same worksheet, do not need to handle the data validation rules, because the move range had handle the ref range of data validation rules, to see dv-formula-ref-range.controller.ts.
        if (copyType === COPY_TYPE.CUT && pastedUnitId === copyUnitId && pastedSubUnitId === copySubUnitId) {
            this._copyInfo = null;
            return { redos: [], undos: [] };
        }

        const sourceVirtualRange = virtualizeDiscreteRanges([copyRange]).ranges[0];
        const targetVirtualization = virtualizeDiscreteRanges([pastedRange], target.worksheet);
        const targetVirtualRange = targetVirtualization.ranges[0];
        const repeatRange = getRepeatRange(sourceVirtualRange, targetVirtualRange, true);
        const clearTargetRanges = targetVirtualization.mapRange(targetVirtualRange);
        const getTargetRanges = (sourceRanges: IRange[]) => repeatRange.flatMap(({ startRange }) => sourceRanges.flatMap((sourceRange) => (
            targetVirtualization.mapRange(Rectangle.moveOffset(sourceRange, startRange.startColumn, startRange.startRow))
        )));

        const sameSheet = pastedUnitId === copyUnitId && pastedSubUnitId === copySubUnitId;
        const ruleMatrix = this._sheetDataValidationModel.getRuleObjectMatrix(pastedUnitId, pastedSubUnitId).clone();
        const additionRules = new Map<string, ISheetDataValidationRule>();
        const additions = [{ id: '', ranges: clearTargetRanges }];
        const lexer = this._injector.get(LexerTreeBuilder);
        const registry = this._injector.get(DataValidatorRegistryService);

        copyInfo.rules.forEach((ranges, ruleId) => {
            const source = this._sheetDataValidationModel.getRuleById(copyUnitId, copySubUnitId, ruleId);
            const targetRanges = Rectangle.sort(getTargetRanges(ranges));
            if (!source || !targetRanges.length) {
                return;
            }
            const list = source.type === DataValidationType.LIST || source.type === DataValidationType.LIST_MULTIPLE;
            const x = targetRanges[0].startColumn - source.ranges[0].startColumn;
            const y = targetRanges[0].startRow - source.ranges[0].startRow;
            const offset = (formula: string | undefined) => formula && isFormulaString(formula)
                ? lexer.moveFormulaRefOffset(formula, x, y)
                : formula;
            const translate = list || registry.getValidatorItem(source.type)?.offsetFormulaByRange;
            const formula1 = translate ? offset(source.formula1) : source.formula1;
            const formula2 = translate ? offset(source.formula2) : source.formula2;
            // Copying a dropdown can shift its relative source once. All destination cells
            // share that source, so give them a separate rule if it differs from the original.
            if (sameSheet && !(list && formula1 !== source.formula1)) {
                additions.push({ id: ruleId, ranges: targetRanges });
                return;
            }
            let id = `${copySubUnitId}-${ruleId}`;
            const existing = this._sheetDataValidationModel.getRuleById(pastedUnitId, pastedSubUnitId, id);
            if (existing) {
                id = generateRandomId();
            }
            additionRules.set(id, { ...source, uid: id, ranges: targetRanges, formula1, formula2 });
            additions.push({ id, ranges: targetRanges });
        });
        ruleMatrix.addRangeRules(additions);
        const { redoMutations, undoMutations } = getDataValidationDiffMutations(
            pastedUnitId,
            pastedSubUnitId,
            ruleMatrix.diffWithAddition(this._sheetDataValidationModel.getRules(pastedUnitId, pastedSubUnitId), additionRules.values())
                .filter((diff) => !payload.movesCells || diff.type === 'add'),
            this._injector,
            'patched',
            false
        );

        if (copyType === COPY_TYPE.CUT && !payload.movesCells) {
            // Delete rules in copy range
            const copySheetRuleMatrix = this._sheetDataValidationModel.getRuleObjectMatrix(copyUnitId, copySubUnitId).clone();
            copySheetRuleMatrix.addRangeRules([
                {
                    id: '',
                    ranges: virtualizeDiscreteRanges([copyRange]).mapRange(sourceVirtualRange),
                },
            ]);
            const { redoMutations: cutRedos, undoMutations: cutUndos } = getDataValidationDiffMutations(
                copyUnitId,
                copySubUnitId,
                copySheetRuleMatrix.diff(this._sheetDataValidationModel.getRules(copyUnitId, copySubUnitId)),
                this._injector,
                'patched',
                false
            );
            redoMutations.push(...cutRedos);
            undoMutations.push(...cutUndos);
        }

        return {
            redos: redoMutations,
            undos: undoMutations,
        };
    }
}
