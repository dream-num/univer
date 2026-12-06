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

export enum ErrorType {
    /** Division by zero. */
    DIV_BY_ZERO = '#DIV/0!',

    /** Function error. */
    NAME = '#NAME?',
    VALUE = '#VALUE!',
    NUM = '#NUM!',
    NA = '#N/A',

    /**
     * Circular-reference error token. With iteration disabled, circular formulas keep their cached value
     * or use zero when no value is cached. Use `FWorkbook.getCircularReferences()` to locate cycles.
     */
    CYCLE = '#CYCLE!',

    /** Wrong reference. */
    REF = '#REF!',

    /** Array spill error. */
    SPILL = '#SPILL!',

    /** Calculation error. */
    CALC = '#CALC!',

    /** Generic formula error, for example when a LET expression omits its final calculation. */
    ERROR = '#ERROR!',

    /** Excel's #GETTING_DATA error (ERROR.TYPE code 8). An explicit `=#GETTING_DATA` remains an error after calculation. */
    CONNECT = '#GETTING_DATA',

    /** In the case of SUM(B1 C1), */
    NULL = '#NULL!',
}

export const ERROR_TYPE_NUMBER = new Map<ErrorType, number>([
    [ErrorType.NULL, 1],
    [ErrorType.DIV_BY_ZERO, 2],
    [ErrorType.VALUE, 3],
    [ErrorType.REF, 4],
    [ErrorType.NAME, 5],
    [ErrorType.NUM, 6],
    [ErrorType.NA, 7],
    [ErrorType.CONNECT, 8],
    [ErrorType.SPILL, 9],
    [ErrorType.CALC, 14],
]);

/** Recognized error tokens. A formula can also return any of these strings as literal text. */
export const ERROR_TYPE_SET = new Set(Object.values(ErrorType));

export const ERROR_TYPE_COUNT_ARRAY = [...new Set(Object.values(ErrorType).map((error) => error.length))];

/** Interface for sheet formula errors */
export interface ISheetFormulaError {
    /** sheet name */
    sheetName: string;

    /** cell row */
    row: number;

    /** cell column */
    column: number;

    /** formula string (e.g., "=SUM(A1:B10)") */
    formula: string;

    /** error type, refer to ErrorType enum */
    errorType: ErrorType;
}
