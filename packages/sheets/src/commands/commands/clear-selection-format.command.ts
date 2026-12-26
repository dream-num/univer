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

import type { ICommand, IRange, IUndoRedoCommandInfos } from '@univerjs/core';
import {
    CommandType,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    sequenceExecute,
} from '@univerjs/core';
import { generateNullCellStyle, getVisibleRanges } from '../../basics/utils';
import { SheetsSelectionsService } from '../../services/selections/selection.service';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import { SheetSkeletonService } from '../../skeleton/skeleton.service';
import { executeRangeStyleMutations, getRangeStyleMutations, restoreCompletedStyleEdit } from './set-style.command';
import { getSuitableRangesInView } from './util';
import { getSheetCommandTarget } from './utils/target-util';

export interface IClearSelectionFormatCommandParams {
    unitId?: string;
    subUnitId?: string;
    ranges?: IRange[];
}

/**
 * The command to clear content in current selected ranges.
 */
export const ClearSelectionFormatCommand: ICommand<IClearSelectionFormatCommandParams> = {
    id: 'sheet.command.clear-selection-format',

    type: CommandType.COMMAND,

    handler: (accessor, params) => {
        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService), { unitId: params?.unitId, subUnitId: params?.subUnitId });
        if (!target) return false;

        const selectionManagerService = accessor.get(SheetsSelectionsService);
        const { unitId, subUnitId } = target;
        const ranges = params?.ranges || selectionManagerService.getCurrentSelections()?.map((s) => s.range);
        if (!ranges?.length) return false;

        const sheetSkeletonService = accessor.get(SheetSkeletonService);
        if (sheetSkeletonService.isDisplayProjectionPending(unitId, subUnitId)) {
            return false;
        }
        const displaySkeleton = sheetSkeletonService.getDisplaySkeleton(unitId, subUnitId);
        const skeleton = displaySkeleton ?? sheetSkeletonService.getSkeleton(unitId, subUnitId);
        if (!skeleton) return false;

        const commandService = accessor.get(ICommandService);
        const undoRedoService = accessor.get(IUndoRedoService);
        const sheetInterceptorService = accessor.get(SheetInterceptorService);

        // clear style
        const isRowFiltered = displaySkeleton ? (row: number) => displaySkeleton.getRowFiltered(row) : undefined;
        const visibleRanges = getVisibleRanges(ranges, accessor, unitId, subUnitId, isRowFiltered);
        const mutations = getRangeStyleMutations(accessor, target, generateNullCellStyle(visibleRanges), visibleRanges);
        if (!mutations) return false;
        const { redos: redoMutations, undos: undoMutations } = mutations;

        // intercept
        const intercepted = sheetInterceptorService.onCommandExecute({
            id: ClearSelectionFormatCommand.id,
            params: { ...params, unitId, subUnitId, ranges: visibleRanges },
        });

        if (redoMutations.length + intercepted.redos.length === 0) return true;
        if (!executeRangeStyleMutations(mutations, accessor, unitId)) return false;
        const result = sequenceExecute(intercepted.redos, commandService);
        if (!result.result) {
            restoreCompletedStyleEdit(mutations, accessor, unitId);
            return false;
        }

        let height: IUndoRedoCommandInfos;
        try {
            const { suitableRanges, remainingRanges } = getSuitableRangesInView(ranges, skeleton);
            height = sheetInterceptorService.generateMutationsOfAutoHeight({
                unitId,
                subUnitId,
                ranges: suitableRanges,
                autoHeightRanges: suitableRanges,
                lazyAutoHeightRanges: remainingRanges,
            });
        } catch (error) {
            restoreCompletedStyleEdit(mutations, accessor, unitId, intercepted.undos);
            throw error;
        }
        const autoHeightExecuteResult = sequenceExecute(height.redos, commandService);

        if (!autoHeightExecuteResult.result) {
            restoreCompletedStyleEdit(mutations, accessor, unitId, intercepted.undos);
            return false;
        }

        undoRedoService.pushUndoRedo({
            unitID: unitId,
            undoMutations: [...intercepted.undos, ...undoMutations, ...height.undos],
            redoMutations: [...redoMutations, ...intercepted.redos, ...height.redos],
        });

        return true;
    },
};
