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

import type { IAccessor, ICommand, IMutationInfo } from '@univerjs/core';
import type { IClearSelectionFormatCommandParams } from '@univerjs/sheets';
import {
    CommandType,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    sequenceExecute,
} from '@univerjs/core';
import { getSheetCommandTarget, SheetsSelectionsService } from '@univerjs/sheets';
import type { CFRuleType } from '../../base/const';
import type { IDeleteConditionalRuleMutationParams } from '../mutations/delete-conditional-rule.mutation';
import { ConditionalFormattingRangeIndexModel } from '../../models/conditional-formatting-range-index-model';
import { ConditionalFormattingRangeTransformService } from '../../services/conditional-formatting-range-transform.service';
import { DeleteConditionalRuleMutation, DeleteConditionalRuleMutationUndoFactory } from '../mutations/delete-conditional-rule.mutation';
import { getRuleRangeMutations } from '../mutations/rule-range-mutations';

export interface IClearRangeCfParams extends IClearSelectionFormatCommandParams {
    types?: CFRuleType[];
}

export function getClearRangeCfMutations(accessor: IAccessor, { unitId, subUnitId, ranges }: Required<IClearSelectionFormatCommandParams>, types?: CFRuleType[]) {
    const conditionalFormattingRangeIndexModel = accessor.get(ConditionalFormattingRangeIndexModel);
    const conditionalFormattingRangeTransformService = accessor.get(ConditionalFormattingRangeTransformService);
    const allRuleList = conditionalFormattingRangeIndexModel
        .getRulesByRanges(unitId, subUnitId, ranges)
        .filter((rule) => !types?.length || types.includes(rule.rule.type as CFRuleType));

    const redos: IMutationInfo[] = [];
    const undos: IMutationInfo[] = [];
    allRuleList.forEach((oldRule) => {
        const newRanges = conditionalFormattingRangeTransformService.subtractRanges(oldRule.ranges, ranges);
        if (newRanges.length) {
            const changes = getRuleRangeMutations(accessor, { unitId, subUnitId, rule: oldRule }, newRanges);
            redos.push(...changes.redos);
            undos.push(...changes.undos);
        } else {
            const params = { unitId, subUnitId, cfId: oldRule.cfId } as IDeleteConditionalRuleMutationParams;
            const undo = DeleteConditionalRuleMutationUndoFactory(accessor, params);
            redos.push({ id: DeleteConditionalRuleMutation.id, params });
            undos.push(...undo);
        }
    });
    return { redos, undos };
}

export const ClearRangeCfCommand: ICommand<IClearRangeCfParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.clear-range-conditional-rule',
    handler(accessor, params) {
        if (!params) {
            return false;
        }
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);
        const undoRedoService = accessor.get(IUndoRedoService);
        const selectionManagerService = accessor.get(SheetsSelectionsService);

        const target = getSheetCommandTarget(univerInstanceService, params);
        if (!target) return false;

        const { unitId, subUnitId } = target;
        const ranges = params.ranges ?? selectionManagerService.getCurrentSelections()?.map((selection) => selection.range) ?? [];
        const { redos, undos } = getClearRangeCfMutations(accessor, { unitId, subUnitId, ranges }, params.types);
        if (!redos.length) return false;

        const result = sequenceExecute(redos, commandService).result;
        if (result) {
            undoRedoService.pushUndoRedo({
                unitID: unitId,
                redoMutations: redos,
                undoMutations: undos,
            });
        }
        return result;
    },
};
