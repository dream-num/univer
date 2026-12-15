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

import type { BooleanNumber, IAccessor, IMutation, Workbook } from '@univerjs/core';
import {
    CommandType,
    IUniverInstanceService,
    UniverError,
    UniverErrorCode,
    UniverInstanceType,
    WorksheetHiddenState,
} from '@univerjs/core';
import { getSheetMutationTarget } from '../commands/utils/target-util';

export interface ISetWorksheetHideMutationParams {
    hidden: WorksheetHiddenState | BooleanNumber;
    unitId: string;
    subUnitId: string;
}

export const SetWorksheetHideMutationFactory = (
    accessor: IAccessor,
    params: ISetWorksheetHideMutationParams
): ISetWorksheetHideMutationParams => {
    const target = getSheetMutationTarget(accessor.get(IUniverInstanceService), params);
    if (!target) {
        throw new UniverError(UniverErrorCode.WORKSHEET_NOT_FOUND, '[SetWorksheetHideMutationFactory]: worksheet is null error!');
    }

    const { worksheet } = target;
    return {
        hidden: worksheet.getHiddenState(),
        unitId: params.unitId,
        subUnitId: worksheet.getSheetId(),
    };
};

export const SetWorksheetHideMutation: IMutation<ISetWorksheetHideMutationParams> = {
    id: 'sheet.mutation.set-worksheet-hidden',
    type: CommandType.MUTATION,
    handler: (accessor, params) => {
        const universheet = accessor.get(IUniverInstanceService).getUnit<Workbook>(params.unitId, UniverInstanceType.UNIVER_SHEET);

        if (universheet == null) {
            return false;
        }

        const worksheet = universheet.getSheetBySheetId(params.subUnitId);

        if (!worksheet) {
            return false;
        }

        if (params.hidden !== WorksheetHiddenState.VISIBLE
            && params.hidden !== WorksheetHiddenState.HIDDEN
            && params.hidden !== WorksheetHiddenState.VERY_HIDDEN) {
            return false;
        }
        worksheet.setHiddenState(params.hidden);

        return true;
    },
};
