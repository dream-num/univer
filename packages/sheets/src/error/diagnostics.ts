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

import type { TErrorModules } from '@univerjs/core';
import { UniverError } from '@univerjs/core';

const groups = {
    Sheets: {
        RangeOutOfBounds: {
            code: 'U11001',
            action: 'fail',
            summary: 'Range out of bounds.',
            format: (startRow: number, startColumn: number, endRow: number, endColumn: number, rows: number, columns: number) =>
                `Range is out of bounds. Received rows ${startRow}–${endRow}, columns ${startColumn}–${endColumn}. Expected rows 0–${rows - 1}, columns 0–${columns - 1} (inclusive).`,
        },
        SingleCellRequired: {
            code: 'U11002',
            action: 'fail',
            summary: 'Select a single current cell.',
            format: () => 'The range is not a single cell',
        },
        AutoFillSourceNotContained: {
            code: 'U11003',
            action: 'fail',
            summary: 'The fill target excludes the source.',
            format: () => 'AutoFill target range must contain source range',
        },
        AutoFillDirectionInvalid: {
            code: 'U11004',
            action: 'fail',
            summary: 'Auto-fill extends in multiple directions.',
            format: () => 'AutoFill can only fill in one direction',
        },
        DefinedNameUnitMissing: {
            code: 'U11005',
            action: 'fail',
            summary: 'The defined name has no workbook ID.',
            format: () => 'unitId is required to convert to FDefinedNameBuilder',
        },
        DuplicateAutoFillRule: {
            code: 'U11006',
            action: 'fail',
            summary: 'The auto-fill rule is already registered.',
            format: (type: string) => `Registry rule failed, type '${type}' already exist!`,
        },
        InvalidAlignment: {
            code: 'U11007',
            action: 'fail',
            summary: 'Unsupported cell alignment.',
            format: (axis: 'horizontal' | 'vertical', value: string) => `Invalid ${axis} alignment: ${value}`,
        },
        InvalidCellValue: {
            code: 'U11008',
            action: 'fail',
            summary: 'Unsupported cell value.',
            format: () => 'Invalid value',
        },
        InvalidFontLine: {
            code: 'U11009',
            action: 'fail',
            summary: 'Unsupported text decoration.',
            format: () => 'Invalid fontLine',
        },
        InvalidFontStyle: {
            code: 'U11010',
            action: 'fail',
            summary: 'Unsupported font style.',
            format: () => 'Invalid fontStyle',
        },
        InvalidFontWeight: {
            code: 'U11011',
            action: 'fail',
            summary: 'Unsupported font weight.',
            format: () => 'Invalid fontWeight',
        },
        InvalidHiddenState: {
            code: 'U11012',
            action: 'fail',
            summary: 'Invalid worksheet visibility.',
            format: (hidden: string) => `Unsupported worksheet hidden state: ${hidden}`,
            createError: (message: string) => new RangeError(message),
        },
        InvalidRangeSpecification: {
            code: 'U11013',
            action: 'fail',
            summary: 'Invalid worksheet range arguments.',
            format: () => 'Invalid range specification',
        },
        InvalidRowCount: {
            code: 'U11014',
            action: 'fail',
            summary: 'Invalid row insertion count.',
            format: (methodName: string, howMany: number) =>
                `${methodName}(): row count ${howMany} must be a positive integer.`,
            createError: (message: string) => new RangeError(message),
        },
        InvalidTextLineGap: {
            code: 'U11015',
            action: 'fail',
            summary: 'Invalid sheet text line gap.',
            format: () => 'textLineGap must be a finite, non-negative number.',
            createError: (message: string) => new RangeError(message),
        },
        NegativeOffsetCoordinate: {
            code: 'U11016',
            action: 'fail',
            summary: 'Range offset creates a negative coordinate.',
            format: () => 'The row or column index is out of range',
        },
        RangeOutsideWorksheet: {
            code: 'U11017',
            action: 'fail',
            summary: 'The active range belongs to another sheet.',
            format: () => 'Specified range must be part of the sheet.',
        },
        RowIndexOutOfBounds: {
            code: 'U11018',
            action: 'fail',
            summary: 'Row insertion index is out of bounds.',
            format: (methodName: string, rowIndex: number, rowCount: number, howMany: number) =>
                `${methodName}(): row index ${rowIndex} is out of bounds. ` +
            `The worksheet has ${rowCount} rows; expected an integer from 0 to ${rowCount - 1}. ` +
            `To insert ${howMany} row(s) at the bottom, use insertRowsAfter(${rowCount - 1}, ${howMany}). ` +
            `To resize the worksheet directly, use setRowCount(${rowCount + howMany}).`,
            createError: (message: string) => new RangeError(message),
        },
    },
    SheetsPermission: {
        EmptyConfiguration: {
            code: 'U11019',
            action: 'fail',
            summary: 'No protection rules supplied.',
            format: () => 'Configs cannot be empty',
        },
        EmptyRanges: {
            code: 'U11020',
            action: 'fail',
            summary: 'No ranges supplied for protection.',
            format: () => 'Ranges cannot be empty',
        },
        UnknownRangePoint: {
            code: 'U11021',
            action: 'fail',
            summary: 'Invalid range permission point.',
            format: (point: string) => `Unknown range permission point: ${point}`,
        },
        UnknownWorkbookPoint: {
            code: 'U11022',
            action: 'fail',
            summary: 'Invalid workbook permission point.',
            format: (point: string) => `Unknown workbook permission point: ${point}`,
        },
        UnknownWorksheetPoint: {
            code: 'U11023',
            action: 'fail',
            summary: 'Invalid worksheet permission point.',
            format: (point: string) => `Unknown worksheet permission point: ${point}`,
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
