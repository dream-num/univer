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
    Disposable,
    Inject,
    Injector,
    IUniverInstanceService,
    Rectangle,
} from '@univerjs/core';
import {
    discreteRangeToRange,
    EffectRefRangId,
    getSheetCommandTarget,
    rangeToDiscreteRange,
    virtualizeDiscreteRanges,
} from '@univerjs/sheets';
import {
    copyDataValidationRule,
    DATA_VALIDATION_PLUGIN_NAME,
    getDataValidationDiffMutations,
    moveDataValidationRules,
    SheetDataValidationModel,
} from '@univerjs/sheets-data-validation';
import { COPY_TYPE, getRepeatRange, ISheetClipboardService, PREDEFINED_HOOK_NAME_PASTE } from '@univerjs/sheets-ui';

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
        this.disposeWithMe(this._sheetClipboardService.addClipboardHook({
            id: DATA_VALIDATION_PLUGIN_NAME,
            onBeforeCopy: (unitId, subUnitId, range, _copyType, discreteRange) => this._collect(unitId, subUnitId, range, discreteRange),
            onPasteCells: (pasteFrom, pasteTo, data, payload) => {
                if (!pasteFrom || !this._copyInfo || specialPastes.includes(payload.pasteType)) {
                    return { redos: [], undos: [] };
                }
                return this._generateMutations(pasteFrom, pasteTo, payload);
            },
        }));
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

        // A cell move transfers validation in the base plugin, including across sheets.
        const sameSheet = pastedUnitId === copyUnitId && pastedSubUnitId === copySubUnitId;
        if (copyType === COPY_TYPE.CUT && (payload.movesCells || sameSheet)) {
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

        const ruleMatrix = this._sheetDataValidationModel.getRuleObjectMatrix(pastedUnitId, pastedSubUnitId).clone();
        const additionRules = new Map<string, ISheetDataValidationRule>();
        const additions = [{ id: '', ranges: clearTargetRanges }];

        copyInfo.rules.forEach((ranges, ruleId) => {
            const source = this._sheetDataValidationModel.getRuleById(copyUnitId, copySubUnitId, ruleId);
            const targetRanges = Rectangle.sort(getTargetRanges(ranges));
            if (!source || !targetRanges.length) {
                return;
            }
            const copies = copyType === COPY_TYPE.CUT && copyUnitId === pastedUnitId
                ? moveDataValidationRules(this._injector, source, targetRanges, {
                    fromUnitId: copyUnitId,
                    fromSubUnitId: copySubUnitId,
                    fromRange: discreteRangeToRange(copyRange),
                    toSubUnitId: pastedSubUnitId,
                    toRange: discreteRangeToRange(pastedRange),
                })
                : [copyDataValidationRule(this._injector, source, targetRanges, sameSheet)];
            for (const copied of copies) {
                if (copied.uid !== source.uid) {
                    additionRules.set(copied.uid, copied);
                }
                additions.push({ id: copied.uid, ranges: copied === source ? targetRanges : copied.ranges });
            }
        });
        ruleMatrix.addRangeRules(additions);
        const { redoMutations, undoMutations } = getDataValidationDiffMutations(
            pastedUnitId,
            pastedSubUnitId,
            ruleMatrix.diffWithAddition(this._sheetDataValidationModel.getRules(pastedUnitId, pastedSubUnitId), additionRules.values()),
            this._injector,
            'patched',
            false,
            copyType === COPY_TYPE.CUT ? EffectRefRangId.MoveRangeCommandId : undefined
        );

        if (copyType === COPY_TYPE.CUT) {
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
                false,
                EffectRefRangId.MoveRangeCommandId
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
