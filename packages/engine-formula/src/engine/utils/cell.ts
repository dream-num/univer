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

import type { ICellData, Nullable } from '@univerjs/core';
import { BuildTextUtils, CellValueType, CustomRangeType, isFormulaId, isFormulaString } from '@univerjs/core';
import type { ErrorType } from '../../basics/error-type';
import { ERROR_TYPE_SET } from '../../basics/error-type';

export function getCellValue(cell: Nullable<ICellData>) {
    if (cell === null) {
        return 0;
    }

    if (cell?.p) {
        const body = cell?.p.body;

        if (body == null) {
            return 0;
        }

        // A calculated hyperlink can have a typed scalar alongside its display text.
        if (cell.t != null && cell.v != null && body.customRanges?.some((range) => range.rangeType === CustomRangeType.HYPERLINK)) {
            return cell.v;
        }

        const data = body.dataStream;
        const newDataStream = BuildTextUtils.transform.getPlainText(data);

        return normalizeRichTextFormulaValue(newDataStream);
    }

    return cell?.v ?? 0;
}

function normalizeRichTextFormulaValue(value: string) {
    return value.replace(/\r\n|\r/g, '\n');
}

/** Returns the calculated error code, or null for text and other non-error values. */
export function extractFormulaError(cell: Nullable<ICellData>, isArrayFormulaCell: boolean = false) {
    if (!isArrayFormulaCell && !(isFormulaString(cell?.f) || isFormulaId(cell?.si))) {
        return null;
    }

    // =1/0 and ="#DIV/0!" have the same stored value. The engine marks the literal text as FORCE_STRING.
    if (typeof cell?.v === 'string' && cell.t !== CellValueType.FORCE_STRING && ERROR_TYPE_SET.has(cell.v as ErrorType)) {
        return cell.v as ErrorType;
    }

    return null;
}
