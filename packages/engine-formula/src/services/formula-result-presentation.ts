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
import { CellValueType, DEFAULT_NUMBER_FORMAT, numfmt, ObjectMatrix } from '@univerjs/core';
import type { IFormulaLastValue } from '../models/formula-last-value';
import type { IOtherFormulaResult } from './formula-common';

export interface IFormulaResultPresentation {
    text: string;
    color?: string;
    pattern: string;
    cell?: ICellData;
    source: 'persisted' | 'calculated';
    stale: boolean;
}

export interface IResolveFormulaResultPresentationOptions {
    numberFormat?: {
        pattern: string;
    };
    lastValue?: IFormulaLastValue;
    result?: IOtherFormulaResult;
}

export function resolveFormulaResultPresentation(
    options: IResolveFormulaResultPresentationOptions
): IFormulaResultPresentation {
    const calculatedCell = getFormulaResultCell(options.result);
    const cell = calculatedCell ?? createCellFromLastValue(options.lastValue);
    const source = calculatedCell ? 'calculated' : 'persisted';
    const stale = calculatedCell == null && options.lastValue != null;
    const pattern = options.numberFormat?.pattern ??
        getCellPattern(calculatedCell) ??
        options.lastValue?.pattern ??
        DEFAULT_NUMBER_FORMAT;
    const value = cell?.v;
    const color = value == null
        ? undefined
        : numfmt.formatColor(pattern, value, { throws: false })?.toString();

    if (value == null) {
        return { text: '', pattern, cell, source, stale };
    }
    if (cell?.t === CellValueType.BOOLEAN) {
        return { text: value ? 'TRUE' : 'FALSE', color, pattern, cell, source, stale };
    }
    if (cell?.t !== CellValueType.NUMBER) {
        return { text: String(value), color, pattern, cell, source, stale };
    }
    return {
        text: numfmt.format(pattern, value, { throws: false }),
        color,
        pattern,
        cell,
        source,
        stale,
    };
}

export function getFormulaResultCell(result: IOtherFormulaResult | undefined): ICellData | undefined {
    const { cell, count } = collectFormulaResultCells(result);
    return count > 1
        ? { v: '#VALUE!', t: CellValueType.STRING }
        : cell;
}

export function getScalarFormulaResultCell(
    result: IOtherFormulaResult | undefined
): ICellData | undefined {
    const { cell, count } = collectFormulaResultCells(result);
    return count === 1 ? cell : undefined;
}

function collectFormulaResultCells(
    result: IOtherFormulaResult | undefined
): { cell: ICellData | undefined; count: number } {
    if (!result?.result) {
        return { cell: undefined, count: 0 };
    }

    const matrix = new ObjectMatrix<Nullable<ICellData>[][]>(result.result);
    let count = 0;
    let cell: ICellData | undefined;
    matrix.forValue((_row, _column, values) => {
        for (const row of values) {
            for (const value of row) {
                if (value != null) {
                    count += 1;
                    cell = value;
                }
            }
        }
    });

    return { cell, count };
}

export function toFormulaLastValue(cell: ICellData): IFormulaLastValue | null {
    if (
        cell.v !== null &&
        typeof cell.v !== 'string' &&
        typeof cell.v !== 'number' &&
        typeof cell.v !== 'boolean'
    ) {
        return null;
    }
    const pattern = getCellPattern(cell);
    return {
        v: cell.v ?? null,
        ...(cell.t == null ? null : { t: cell.t }),
        ...(pattern == null ? null : { pattern }),
    };
}

function createCellFromLastValue(lastValue: IFormulaLastValue | undefined): ICellData | undefined {
    if (!lastValue) {
        return undefined;
    }
    return {
        v: lastValue.v,
        ...(lastValue.t == null ? null : { t: lastValue.t }),
    };
}

function getCellPattern(cell: ICellData | undefined): string | undefined {
    return cell?.s && typeof cell.s === 'object'
        ? cell.s.n?.pattern
        : undefined;
}
