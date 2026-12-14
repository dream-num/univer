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
    ICellDataForSheetInterceptor,
    ICellInterceptor,
    Nullable,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import type { INumfmtService } from '@univerjs/sheets';
import type { SheetsNumfmtCellContentController } from '@univerjs/sheets-numfmt';
import { isTextFormat } from '@univerjs/core';

const EDIT_CELL_INTERCEPTOR_KEY = 'sheets-find-replace.edit-cell';

/** Style overrides are editable. A different semantic value has no inverse write mapping. */
export function getCellForEdit(
    worksheet: Worksheet,
    row: number,
    column: number,
    raw = worksheet.getCellRaw(row, column)
): Nullable<ICellDataForSheetInterceptor> {
    if (!raw) return null;
    const cell = worksheet.getCellWithFilteredInterceptors(
        row,
        column,
        EDIT_CELL_INTERCEPTOR_KEY,
        (interceptor: ICellInterceptor<unknown, unknown>) => !interceptor.displayOnly
    );
    if (!cell || cell.f !== raw.f || cell.si !== raw.si) return null;
    if (raw.f) return cell;
    if (cell.v !== raw.v || cell.t !== raw.t || cell.p?.body?.dataStream !== raw.p?.body?.dataStream) return null;
    return cell;
}

function getInheritedTextFormat(
    worksheet: Worksheet,
    row: number,
    column: number
): string | undefined {
    if (
        worksheet.getRowStyle(row)?.n === undefined &&
        worksheet.getColumnStyle(column)?.n === undefined &&
        worksheet.getDefaultCellStyleInternal()?.n === undefined
    ) {
        return undefined;
    }

    const inherited = worksheet.getComposedCellStyleByCellData(row, column, undefined).n?.pattern;
    return isTextFormat(inherited) ? inherited : undefined;
}

/**
 * Resolve the effective number format used to display a cell.
 * When `displayedCell` comes from `worksheet.getCell`, `numfmtController.getNumfmtValue`
 * reads the exact display-stage format (including post-format interceptor protection and
 * explicit `s: { n: null }` clears) without re-running filtered interceptors.
 */
export function getEffectiveNumberFormat(
    workbook: Workbook,
    worksheet: Worksheet,
    numfmtService: INumfmtService,
    row: number,
    column: number,
    rawCell: ICellDataForSheetInterceptor,
    displayedCell?: ICellDataForSheetInterceptor,
    numfmtController?: SheetsNumfmtCellContentController
): string | undefined {
    const styleCell = displayedCell ?? rawCell;

    const resolved = numfmtController
        ? numfmtController.getNumfmtValue(styleCell, {
            unitId: workbook.getUnitId(),
            subUnitId: worksheet.getSheetId(),
            row,
            col: column,
            workbook,
            worksheet,
        })
        : workbook.getStyles().get(styleCell.s)?.n ?? numfmtService.getValue(workbook.getUnitId(), worksheet.getSheetId(), row, column);

    // Without the optional number format plugin, Values sees the raw serial.
    // The stored style still controls typed input and Formulas-mode editing.
    if (displayedCell && !numfmtController && !isTextFormat(resolved?.pattern)) {
        return undefined;
    }
    if (resolved?.pattern !== undefined) {
        return resolved.pattern;
    }
    if (
        styleCell.themeStyle?.n !== undefined ||
        workbook.getStyles().get(rawCell.s)?.n === null ||
        workbook.getStyles().get(styleCell.s)?.n === null
    ) {
        return undefined;
    }
    return getInheritedTextFormat(worksheet, row, column);
}
