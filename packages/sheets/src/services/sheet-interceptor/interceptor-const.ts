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
    ICellData,
    ICellDataForSheetInterceptor,
    ICellInterceptor,
    ICommandInfo,
    IMutationInfo,
    IObjectMatrixPrimitiveType,
    IRange,
    IUndoRedoCommandInfos,
    Nullable,
    Worksheet,
} from '@univerjs/core';
import { createInterceptorKey } from '@univerjs/core';
import type { ISheetLocation, ISheetRowLocation } from './utils/interceptor';

export interface ICellContentLocation extends ISheetLocation {
    rawData: Nullable<ICellData>;
    displayValue?: Pick<ICellData, 'v' | 't'> | null;
}

const CELL_CONTENT = createInterceptorKey<ICellDataForSheetInterceptor, ICellContentLocation>('CELL_CONTENT') as ICellInterceptor<ICellDataForSheetInterceptor, ICellContentLocation>;
const ROW_FILTERED = createInterceptorKey<boolean, ISheetRowLocation>('ROW_FILTERED');

export interface IStyleMutations extends IUndoRedoCommandInfos {
    /** A listener can throw after the mutation changed the provider. Used only on rollback. */
    hasChanged?: Map<IMutationInfo, () => boolean>;
}

interface IRangeStyleEdit extends IStyleMutations {
    /** Cells still owned by the worksheet. Null means all cells were handled by an interceptor. */
    cellValue: IObjectMatrixPrimitiveType<ICellData> | null;
}

interface INumfmtEdit extends IStyleMutations {
    values: Array<{ row: number; col: number; pattern?: string }>;
}

export const INTERCEPTOR_POINT = {
    CELL_CONTENT,
    ROW_FILTERED,
    // Run after filtering/edge expansion but before capturing undo. Returning null rejects the whole edit.
    RANGE_STYLE: createInterceptorKey<IRangeStyleEdit, { worksheet: Worksheet; ranges?: IRange[] }>('RANGE_STYLE'),
    // Virtual cell providers can change a selected cell's style without writing raw cell data.
    STYLE_MUTATION: createInterceptorKey<boolean, ICommandInfo>('STYLE_MUTATION'),
    NUMFMT: createInterceptorKey<INumfmtEdit, { worksheet: Worksheet }>('NUMFMT'),
    MERGE_REQUIRES_CONFIRMATION: createInterceptorKey<boolean, { worksheet: Worksheet; range: IRange }>('MERGE_REQUIRES_CONFIRMATION'),
};

export enum InterceptCellContentPriority {
    DATA_VALIDATION = 9,
    NUMFMT = 10,
    CELL_IMAGE = 11,
    TABLE_STYLE = 12,
    DISPLAY_VALUE = 99,
}

export const ConditionalFormattingInterceptorId = 'sheet.interceptor.conditional-formatting-id';
export const RangeThemeInterceptorId = 'sheet.interceptor.range-theme-id';

export const CopyRangeStylesInterceptorKey = 'sheet.interceptor.copy-range-styles';
