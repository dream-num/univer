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
import { CellValueType, moveRangeByOffset } from '@univerjs/core';
import type { FormulaCalculationCache } from '../../services/formula-cache.service';
import type { BaseReferenceObject, FunctionVariantType } from '../reference-object/base-reference-object';
import type { BaseValueObject } from '../value-object/base-value-object';
import { ERROR_TYPE_SET, ErrorType } from '../../basics/error-type';
import { compareToken } from '../../basics/token';
import { CellReferenceObject } from '../reference-object/cell-reference-object';
import { ColumnReferenceObject } from '../reference-object/column-reference-object';
import { MultiAreaReferenceObject } from '../reference-object/multi-area-reference-object';
import { RangeReferenceObject } from '../reference-object/range-reference-object';
import { RowReferenceObject } from '../reference-object/row-reference-object';
import { ArrayValueObject, mapCycleValues, rangeCacheIdentity, worksheetComparisonIndex } from '../value-object/array-value-object';
import { ErrorValueObject } from '../value-object/base-value-object';
import { BooleanValueObject, NumberValueObject } from '../value-object/primitive-object';
import { createNewArray, expandArrayValueObject } from './array-object';
import { isWildcard, normalizeTextForComparison } from './compare';
import { createEscapedWildcardMatcher } from './escaped-wildcard';
import { numericComparisonKey } from './math-kit';
import {
    booleanObjectIntersection,
    createCriteriaValueObject,
    findCompareToken,
    valueObjectCompare,
} from './object-compare';
import { copyReferenceContext } from './three-dimensional-reference';

export function convertTonNumber(valueObject: BaseValueObject) {
    const currentValue = valueObject.getValue();
    let result = 0;
    if (currentValue) {
        result = 1;
    }
    return NumberValueObject.create(result);
}

export function mapReferenceGridCriteria(
    range: BaseReferenceObject,
    criteria: BaseValueObject,
    target: BaseReferenceObject | undefined,
    evaluate: (range: BaseReferenceObject, criteria: BaseValueObject, target?: BaseReferenceObject) => BaseValueObject
): BaseValueObject {
    const missing = ErrorValueObject.create(ErrorType.NA);
    const source = referenceGridReader(range, missing);
    const destination = referenceGridReader(target, missing);
    const criteriaGrid = criteria.isArray() ? criteria as ArrayValueObject : undefined;
    const criteriaRows = criteriaGrid?.getRowCount() ?? 1;
    const criteriaColumns = criteriaGrid?.getColumnCount() ?? 1;
    const rows = Math.max(source.rows, destination.rows, criteriaRows);
    const columns = Math.max(source.columns, destination.columns, criteriaColumns);
    const cells: BaseValueObject[][] = [];
    for (let row = 0; row < rows; row++) {
        const values: BaseValueObject[] = [];
        for (let column = 0; column < columns; column++) {
            const rangeCell = source.read(row, column);
            const targetCell = destination.read(row, column);
            const criteriaCell = criteriaGrid
                ? criteriaGrid.get(criteriaRows === 1 ? 0 : row, criteriaColumns === 1 ? 0 : column)
                : criteria;
            if (rangeCell instanceof ErrorValueObject) {
                values.push(rangeCell);
            } else if (targetCell instanceof ErrorValueObject) {
                values.push(targetCell);
            } else {
                values.push(criteriaCell == null ? missing : evaluate(rangeCell, criteriaCell, targetCell));
            }
        }
        cells.push(values);
    }
    return rows === 1 && columns === 1 ? cells[0][0] : createNewArray(cells, rows, columns);
}

function referenceGridReader<T extends BaseReferenceObject | undefined>(reference: T, missing: ErrorValueObject) {
    if (!(reference instanceof MultiAreaReferenceObject) || !reference.isArrayOfReferences()) {
        return { rows: 1, columns: 1, read: (_row: number, _column: number) => reference };
    }
    const entries = reference.getAreas();
    const rows = entries.length;
    const columns = reference.getColumnCount();
    return {
        rows,
        columns,
        read: (row: number, column: number) => entries[rows === 1 ? 0 : row]?.[columns === 1 ? 0 : column] ?? missing,
    };
}

export function isSingleValueObject(valueObject: FunctionVariantType) {
    if (valueObject.isArray() && (valueObject as ArrayValueObject).getRowCount() === 1 && (valueObject as ArrayValueObject).getColumnCount() === 1) {
        return true;
    }

    if (valueObject.isReferenceObject()) {
        if ((valueObject as BaseReferenceObject).isCell()) {
            return true;
        }

        if ((valueObject as BaseReferenceObject).getRowCount() === 1 && (valueObject as BaseReferenceObject).getColumnCount() === 1) {
            return true;
        }

        return false;
    }

    valueObject = valueObject as BaseValueObject;

    if (valueObject.isString() || valueObject.isNumber() || valueObject.isBoolean() || valueObject.isError() || valueObject.isNull()) {
        return true;
    }

    return false;
}

/**
 * Covert BaseValueObject to cell value
 * @param objectValue
 * @returns
 */
export function objectValueToCellValue(objectValue: Nullable<BaseValueObject>): ICellData | undefined {
    const pattern = objectValue?.getPattern();
    let cellWithStyle: ICellData = {};
    let cellWithCustomData: ICellData = {};

    if (pattern) {
        cellWithStyle = {
            s: {
                n: {
                    pattern,
                },
            },
        };
    }

    if (objectValue?.getCustomData()) {
        cellWithCustomData = {
            custom: objectValue.getCustomData(),
        };
    }

    if (objectValue == null) {
        return {
            v: null,
            ...cellWithStyle,
        };
    }
    if (objectValue.isLambda()) {
        return { v: ErrorType.CALC, t: CellValueType.STRING };
    }
    if (objectValue.isError()) {
        return {
            v: (objectValue as ErrorValueObject).getErrorType() as string,
            t: CellValueType.STRING,
            ...cellWithStyle,
            ...cellWithCustomData,
        };
    }
    if (objectValue.isValueObject()) {
        const vo = objectValue as BaseValueObject;
        const v = vo.getValue();
        if (vo.isNumber()) {
            return {
                v,
                t: CellValueType.NUMBER,
                ...cellWithStyle,
                ...cellWithCustomData,
            };
        }
        if (vo.isBoolean()) {
            return {
                v: v ? 1 : 0,
                t: CellValueType.BOOLEAN,
                ...cellWithStyle,
                ...cellWithCustomData,
            };
        }
        // Error-looking text must remain distinct from actual errors when read back.
        if (vo.isString()) {
            return {
                v,
                t: ERROR_TYPE_SET.has(v as ErrorType) ? CellValueType.FORCE_STRING : CellValueType.STRING,
                ...cellWithStyle,
                ...cellWithCustomData,
            };
        }

        if (vo.isNull()) {
            return {
                v: null,
                ...cellWithStyle,
                ...cellWithCustomData,
            };
        }

        return {
            v,
            t: CellValueType.STRING,
            ...cellWithStyle,
            ...cellWithCustomData,
        };
    }
}

/**
 * The size of the extended range is determined by the maximum width and height of the criteria range.
 * @param variants
 * @returns
 */
export function calculateMaxDimensions(variants: BaseValueObject[]) {
    let maxRowLength = 0;
    let maxColumnLength = 0;

    variants.forEach((variant, i) => {
        if (i % 2 === 1) {
            if (variant.isArray()) {
                const arrayValue = variant as ArrayValueObject;
                maxRowLength = Math.max(maxRowLength, arrayValue.getRowCount());
                maxColumnLength = Math.max(maxColumnLength, arrayValue.getColumnCount());
            } else {
                maxRowLength = Math.max(maxRowLength, 1);
                maxColumnLength = Math.max(maxColumnLength, 1);
            }
        }
    });

    return { maxRowLength, maxColumnLength };
}

// SUMIFS, AVERAGEIFS, MINIFS and MAXIFS accept a target followed by up to 127 range/criteria pairs.
export const TARGET_AND_CRITERIA_RANGE_ARGUMENT_INDEXES = [0, ...Array.from({ length: 127 }, (_, index) => 2 * index + 1)];

/**
 * Parse the paired range and criteria in functions like COUNTIFS, SUMIFS, etc.
 * @param variants - The range and criteria pairs
 * @param targetRange - The target range for calculation (e.g., sumRange in SUMIFS)
 * @returns An object containing parsed information
 */
// eslint-disable-next-line max-lines-per-function
export function parsePairedRangeAndCriteria(
    variants: FunctionVariantType[],
    targetRange?: FunctionVariantType
): {
    isError: boolean;
    errorObject: ErrorValueObject | null;
    rangeIsDifferentSize: boolean;
    criteriaMaxRowLength: number;
    criteriaMaxColumnLength: number;
    targetRange: ArrayValueObject | null;
    variants: BaseValueObject[];
} {
    /**
     * The range and criteria must be in pairs.
     * If not, Excel will prevent the operation. But we can't do it like that, so we just return a #VALUE! error.
     */
    if (variants.length === 0 || variants.length % 2 !== 0) {
        return {
            isError: true,
            errorObject: ErrorValueObject.create(ErrorType.VALUE),
            rangeIsDifferentSize: false,
            criteriaMaxRowLength: 0,
            criteriaMaxColumnLength: 0,
            targetRange: null,
            variants: [],
        };
    }

    let _targetRange: ArrayValueObject | null = null;
    let targetRangeRowCount = -1;
    let targetRangeColumnCount = -1;

    if (targetRange) {
        /**
         * If the target range is provided, it must be a reference object.
         * If not, Excel will prevent the operation. But we can't do it like that, so we just return a #VALUE! error.
         */
        if (!targetRange.isReferenceObject()) {
            return {
                isError: true,
                errorObject: ErrorValueObject.create(ErrorType.VALUE),
                rangeIsDifferentSize: false,
                criteriaMaxRowLength: 0,
                criteriaMaxColumnLength: 0,
                targetRange: null,
                variants: [],
            };
        }

        _targetRange = (targetRange as BaseReferenceObject).toArrayValueObject();
        targetRangeRowCount = (_targetRange as ArrayValueObject).getRowCount();
        targetRangeColumnCount = (_targetRange as ArrayValueObject).getColumnCount();
    }

    let criteriaMaxRowLength = 0;
    let criteriaMaxColumnLength = 0;
    let rangeIsDifferentSize = false;

    const _variants: BaseValueObject[] = [];

    for (let i = 0; i < variants.length; i++) {
        if (i % 2 === 1) {
            const range = variants[i - 1];
            const criteria = variants[i];

            /**
             * The range must be a reference object.
             * If not, Excel will prevent the operation. But we can't do it like that, so we just return a #VALUE! error.
             */
            if (!range.isReferenceObject()) {
                return {
                    isError: true,
                    errorObject: ErrorValueObject.create(ErrorType.VALUE),
                    rangeIsDifferentSize: false,
                    criteriaMaxRowLength: 0,
                    criteriaMaxColumnLength: 0,
                    targetRange: null,
                    variants: [],
                };
            }

            const _range = (range as BaseReferenceObject).toArrayValueObject();
            const rangeRowCount = _range.getRowCount();
            const rangeColumnCount = _range.getColumnCount();

            if (i === 1 && targetRangeRowCount === -1 && targetRangeColumnCount === -1) {
                // If the target range is not specified, use the first range as the target range. e.g. COUNTIFS(A1:A3, ">1", B1:B3, "<5").
                targetRangeRowCount = rangeRowCount;
                targetRangeColumnCount = rangeColumnCount;
            } else if (!rangeIsDifferentSize && (targetRangeRowCount !== rangeRowCount || targetRangeColumnCount !== rangeColumnCount)) {
                // The size of each range must be the same as the target range
                rangeIsDifferentSize = true;
            }

            let _criteria = criteria;

            if (criteria.isReferenceObject()) {
                _criteria = (criteria as BaseReferenceObject).toArrayValueObject();
            }

            criteriaMaxRowLength = Math.max(criteriaMaxRowLength, _criteria.isArray() ? (_criteria as ArrayValueObject).getRowCount() : 1);
            criteriaMaxColumnLength = Math.max(criteriaMaxColumnLength, _criteria.isArray() ? (_criteria as ArrayValueObject).getColumnCount() : 1);

            _variants.push(_range);
            _variants.push(_criteria as BaseValueObject);
        }
    }

    return {
        isError: false,
        errorObject: null,
        rangeIsDifferentSize,
        criteriaMaxRowLength,
        criteriaMaxColumnLength,
        targetRange: _targetRange,
        variants: _variants,
    };
}

export function baseValueObjectToArrayValueObject(valueObject: BaseValueObject): ArrayValueObject {
    if (valueObject.isArray()) {
        return valueObject as ArrayValueObject;
    }

    return ArrayValueObject.createByArray([[valueObject.getValue()]]);
}

function getEqualityValueKeys(value: BaseValueObject): Array<string | number> {
    const keys: Array<string | number> = [];
    if (value.isString()) {
        keys.push(normalizeTextForComparison(String(value.getValue())));
    } else if (!value.isNumber()) {
        return keys;
    }

    const number = value.isNumber() ? value : createCriteriaValueObject(String(value.getValue()), value.getDateSystem());
    if (number.isNumber() && Number.isFinite(Number(number.getValue()))) {
        keys.push(numericComparisonKey(Number(number.getValue())));
    }
    return keys;
}

type Positions = Array<[number, number]>;
// A null bucket denotes a dense key that must still be evaluated by scanning.
type EqualityIndex = Map<string | number, Positions | null>;
type RecordMatchCount = (matches: number) => void;

interface ICriteriaPair {
    range: ArrayValueObject;
    criteriaArray: ArrayValueObject;
    recordMatchCount?: RecordMatchCount;
}

interface IDeferredEqualityIndex {
    denseKey?: string;
}

// Range identities are reusable only while their backing matrix is private and the calculation is live.
const passEqualityIndexes = new WeakMap<FormulaCalculationCache, WeakMap<object, EqualityIndex | IDeferredEqualityIndex>>();

function getOrBuildEqualityIndex(
    range: ArrayValueObject,
    localIndexes: Map<ArrayValueObject, EqualityIndex> | undefined,
    keys: Array<string | number>
): EqualityIndex | RecordMatchCount | undefined {
    if (!localIndexes && !range[worksheetComparisonIndex]()) {
        return;
    }
    const calculationCache = range.getCalculationCache();
    const identity = calculationCache && !calculationCache.closed && range[rangeCacheIdentity]();
    if (!identity) {
        if (!localIndexes) {
            return;
        }
        let index = localIndexes.get(range);
        if (index === undefined) {
            index = buildEqualityIndex(range);
            localIndexes.set(range, index);
        }
        return index;
    }

    let indexes = passEqualityIndexes.get(calculationCache);
    if (indexes === undefined) {
        indexes = new WeakMap();
        passEqualityIndexes.set(calculationCache, indexes);
        calculationCache.disposeWithMe(() => {
            passEqualityIndexes.delete(calculationCache);
        });
    }

    const previous = indexes.get(identity);
    if (previous instanceof Map) {
        return previous;
    }
    const firstKey = keys[0];
    if (!previous && !localIndexes && typeof firstKey === 'string') {
        const deferred: IDeferredEqualityIndex = {};
        indexes.set(identity, deferred);
        // The first scalar scan already visits the matches. Reuse its count before allocating coordinates.
        return (matches) => {
            if (matches >= range.getRowCount() * range.getColumnCount() / 2) {
                deferred.denseKey = firstKey;
            }
        };
    }
    if (previous?.denseKey !== undefined && keys.includes(previous.denseKey)) {
        return;
    }
    const index = buildEqualityIndex(range, previous?.denseKey);
    indexes.set(identity, index);
    return index;
}

function buildEqualityIndex(range: ArrayValueObject, denseKey?: string): EqualityIndex {
    const index: EqualityIndex = new Map();
    if (denseKey !== undefined) {
        index.set(denseKey, null);
    }
    const denseThreshold = range.getRowCount() * range.getColumnCount() / 2;
    let denseExample: BaseValueObject | undefined;
    range.iterator((value, row, column) => {
        if (!value) {
            return;
        }
        // Identical text in the same date system has the same set of equality keys.
        if (denseExample && value.isString() && value.getValue() === denseExample.getValue() &&
            value.getDateSystem() === denseExample.getDateSystem()) {
            return;
        }
        const keys = getEqualityValueKeys(value);
        if (denseKey !== undefined && keys.length === 1 && keys[0] === denseKey) {
            denseExample = value;
            return;
        }
        let position: [number, number] | undefined;
        for (const key of keys) {
            const matches = index.get(key);
            if (matches === null) {
                continue;
            }
            if ((matches?.length ?? 0) + 1 >= denseThreshold) {
                index.set(key, null);
                continue;
            }
            position ??= [row, column];
            if (matches) {
                matches.push(position);
            } else {
                index.set(key, [position]);
            }
        }
    });
    return index;
}

function getIndexedPositions(
    localIndexes: Map<ArrayValueObject, EqualityIndex> | undefined,
    keys: Array<string | number>,
    range: ArrayValueObject
): Positions | RecordMatchCount | undefined {
    // Only literal text has an unambiguous single bucket on the scalar path.
    if (!localIndexes && (keys.length !== 1 || typeof keys[0] !== 'string')) {
        return;
    }
    const index = getOrBuildEqualityIndex(range, localIndexes, keys);
    if (!(index instanceof Map)) {
        return index;
    }
    const buckets: Positions[] = [];
    let candidateCount = 0;
    for (const key of keys) {
        const matches = index.get(key);
        if (matches === null) {
            return;
        }
        if (matches) {
            buckets.push(matches);
            candidateCount += matches.length;
        }
    }
    // ponytail: conservatively bound candidate copies; refine overlapping buckets only if profiling warrants it.
    if (candidateCount >= range.getRowCount() * range.getColumnCount() / 2) {
        return undefined;
    }
    if (buckets.length <= 1) {
        return buckets[0] ?? [];
    }
    return Array.from(new Set(buckets.flat())).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

export function createEqualityCandidateReader(multipleCriteria: boolean) {
    const localIndexes = multipleCriteria ? new Map<ArrayValueObject, EqualityIndex>() : undefined;
    return (range: ArrayValueObject, operand: BaseValueObject) => {
        const keys = getEqualityValueKeys(operand);
        if (keys.length === 0) return;
        return getIndexedPositions(localIndexes, keys, range);
    };
}

function pickRangePositions(range: ArrayValueObject, positions: Array<[number, number]>): ArrayValueObject {
    const cache = range.getCalculationCache();
    const probe = cache?.probingArrayReads ? cache : undefined;
    return ArrayValueObject.create({
        calculateValueList: probe
            ? mapCycleValues(probe, positions.length, 1, (i) => range.get(...positions[i]))
            : positions.map(([row, column]) => [range.get(row, column)]),
        rowCount: positions.length,
        columnCount: 1,
        unitId: '',
        sheetId: '',
        row: -1,
        column: -1,
    }).withCalculationCache(probe);
}

function getExactCriteriaKeys(criteria: Nullable<BaseValueObject>): Array<string | number> | undefined {
    if (!criteria || (!criteria.isString() && !criteria.isNumber())) {
        return undefined;
    }

    const [operator, value] = criteria.isString()
        ? findCompareToken(String(criteria.getValue()), criteria.getDateSystem())
        : [compareToken.EQUALS, criteria];
    if (operator !== compareToken.EQUALS || value.isDateFormat()) {
        return undefined;
    }

    // Blanks and wildcard patterns retain the full comparison path.
    if (value.isString() && (value.getValue() === '' || isWildcard(String(value.getValue())))) {
        return undefined;
    }

    const keys = getEqualityValueKeys(value);
    return keys.length > 0 ? keys : undefined;
}

/**
 * Upper bound of the repeated-criteria cache. Repeated criteria are few in practice
 * (blank cells, a handful of keys); the bound guards against a criteria array that is
 * entirely made of distinct values.
 */
const MAX_REPEATED_CRITERIA_RESULTS = 4096;

/**
 * Build a cache key for one tuple of criteria values.
 *
 * Every value kind gets its own tagged key instead of requiring an exact equality
 * match, so repeated criteria — typically the trailing blank cells of a whole-column
 * criteria reference — reuse a single evaluation instead of rescanning the range once
 * per cell.
 */
function getCriteriaCacheKey(criteria: Array<Nullable<BaseValueObject>>): string {
    let key = '';
    for (const value of criteria) {
        const segment = getCriteriaKeySegment(value);
        // Length-prefix every segment: criteria text may contain the separator, and an
        // ambiguous join would let two different tuples share one cache entry.
        key += `${segment.length}:${segment}`;
    }
    return key;
}

function getCriteriaKeySegment(value: Nullable<BaseValueObject>): string {
    if (value == null || value.isNull()) {
        return 'n';
    }
    if (value.isBoolean()) {
        return `b:${value.getValue()}`;
    }
    if (value.isNumber()) {
        return `#:${value.getValue()}`;
    }
    if (value.isError()) {
        return `e:${value.getValue()}`;
    }
    // Text criteria may be parsed as dates, which depends on the date system.
    return `s:${value.getDateSystem()}:${value.getValue()}`;
}

function getPendingCriteriaPositions(pairs: ICriteriaPair[]) {
    const readsByRange = pairs[0].range.getCalculationCache()?.pendingRangeReads;
    if (!readsByRange || pairs.length === 1) return;

    // Any earlier criterion may read an unfinished cell, even if a later
    // criterion's index excludes that position based on the cached value.
    const pending = new Map<number, [number, number]>();
    for (const { range } of pairs) {
        const reads = readsByRange.get(range);
        if (reads) {
            for (const { row, column } of reads) {
                pending.set(row * range.getColumnCount() + column, [row, column]);
            }
        }
    }
    return pending.size ? pending : undefined;
}

function getProbePositions(range: ArrayValueObject, keys: Array<string | number>, indexes: Map<ArrayValueObject, EqualityIndex> | undefined) {
    const cache = range.getCalculationCache();
    if (!cache) return getIndexedPositions(indexes, keys, range);

    // Building the index is speculative. Only comparisons in criteria order
    // can establish which of the unfinished cells are actually needed.
    const previous = cache.deferCycleRead;
    cache.deferCycleRead = () => undefined;
    try {
        return getIndexedPositions(indexes, keys, range);
    } finally {
        cache.deferCycleRead = previous;
    }
}

function getCriteriaPositions(
    pairs: ICriteriaPair[],
    row: number,
    column: number,
    localIndexes: Map<ArrayValueObject, EqualityIndex> | undefined,
    pending?: ReadonlyMap<number, [number, number]>
): Array<[number, number]> | undefined {
    for (const pair of pairs) {
        const { range, criteriaArray } = pair;
        const keys = getExactCriteriaKeys(criteriaArray.get(row, column));
        if (!keys) {
            continue;
        }
        const positions = pending
            ? getProbePositions(range, keys, localIndexes)
            : getIndexedPositions(localIndexes, keys, range);
        // ponytail: stop at the first selective index; compare all criteria on its candidates.
        if (typeof positions === 'function') {
            pair.recordMatchCount = positions;
        } else if (positions !== undefined) {
            if (pending) {
                const width = range.getColumnCount();
                return positions.filter(([r, c]) => !pending.has(r * width + c)).concat([...pending.values()]);
            }
            return positions;
        }
    }
}

function getConditionalAggregateResult(
    formulaName: string,
    matchedCount: number,
    picked?: ArrayValueObject
): BaseValueObject | undefined {
    if (formulaName === 'COUNTIFS') {
        return NumberValueObject.create(matchedCount);
    }

    switch (formulaName) {
        case 'SUMIFS':
            return picked!.sum();
        case 'AVERAGEIFS':
            return picked!.sum().divided(picked!.count());
        case 'MAXIFS':
            return picked!.getColumnCount() === 0 ? NumberValueObject.create(0) : picked!.max();
        case 'MINIFS':
            return picked!.getColumnCount() === 0 ? NumberValueObject.create(0) : picked!.min();
    }
}

/**
 * Get the paired range and criteria result for COUNTIFS, SUMIFS, etc.
 */
// eslint-disable-next-line max-lines-per-function
export function getPairedRangeAndCriteriaResult(
    variants: BaseValueObject[],
    params: {
        formulaName: string;
        maxRowLength: number;
        maxColumnLength: number;
        isNumberSensitive?: boolean;
        targetRange?: ArrayValueObject;
    }
) {
    const { formulaName, maxRowLength, maxColumnLength, isNumberSensitive = false, targetRange } = params;

    // Align all criteria values to the same dimension as the maximum criteria range.
    const rangeAndCriteriaArrays: ICriteriaPair[] = [];

    for (let i = 0; i < variants.length; i++) {
        if (i % 2 === 1) {
            continue;
        }

        const range = variants[i] as ArrayValueObject;
        const criteria = variants[i + 1];
        const criteriaArray = expandArrayValueObject(maxRowLength, maxColumnLength, criteria, ErrorValueObject.create(ErrorType.NA));

        rangeAndCriteriaArrays.push({
            range,
            criteriaArray,
        });
    }

    if (rangeAndCriteriaArrays.length === 0) {
        return [];
    }

    const results: BaseValueObject[][] = [];
    const arrayPairs = rangeAndCriteriaArrays.filter((_, index) => {
        const criteria = variants[index * 2 + 1];
        return criteria.isArray() &&
            (criteria as ArrayValueObject).getRowCount() * (criteria as ArrayValueObject).getColumnCount() > 1;
    });
    const hasArrayResult = maxRowLength * maxColumnLength > 1;
    const indexPairs = hasArrayResult ? arrayPairs : rangeAndCriteriaArrays;
    const useEqualityIndex = isNumberSensitive && indexPairs.length > 0;
    const pending = useEqualityIndex && hasArrayResult
        ? getPendingCriteriaPositions(rangeAndCriteriaArrays)
        : undefined;
    // A single cell result is evaluated once, so caching repeated criteria only pays off for arrays.
    const useRepeatedCriteria = hasArrayResult && arrayPairs.length > 0;
    const repeatedResults = new Map<string, BaseValueObject>();
    const localIndexes = hasArrayResult ? new Map<ArrayValueObject, EqualityIndex>() : undefined;

    /**
     * Iterate through all criteria values for each dimension, calculate the comparison result with the corresponding range, and then calculate the Boolean intersection of all comparison results as the final result for that dimension criteria value.
     * Then calculate this dimension criteria value's result.
     * This avoiding store the all dimension comparison result in memory and then calculating all dimension criteria value's result, which may cause memory overflow when the range is large and there are multiple dimension criteria.
     * For example, `=COUNTIFS(Q$3:Q$10002,C$3:C$5002,R$3:R$10002,L6)`.
     */
    const firstPair = rangeAndCriteriaArrays[0];
    firstPair.criteriaArray.iterator((_, rowIndex, columnIndex) => {
        let finalCompareResult: ArrayValueObject | undefined;
        let positions: Array<[number, number]> | undefined;
        const cacheKey = useRepeatedCriteria
            ? getCriteriaCacheKey(arrayPairs.map(({ criteriaArray }) => criteriaArray.get(rowIndex, columnIndex)))
            : undefined;
        const cached = cacheKey === undefined ? undefined : repeatedResults.get(cacheKey);
        if (cached !== undefined) {
            results[rowIndex] ??= [];
            results[rowIndex][columnIndex] = cached;
            return;
        }

        if (useEqualityIndex) {
            positions = getCriteriaPositions(indexPairs, rowIndex, columnIndex, localIndexes, pending);
            if (positions?.length === 0) {
                results[rowIndex] ??= [];
                results[rowIndex][columnIndex] = formulaName === 'AVERAGEIFS'
                    ? ErrorValueObject.create(ErrorType.DIV_BY_ZERO)
                    : NumberValueObject.create(0);
                return;
            }
        }

        /**
         * Indexed positions already are the match set, so a single pair can be aggregated
         * without materializing the comparison mask or picking through it.
         */
        if (positions !== undefined && rangeAndCriteriaArrays.length === 1) {
            const picked = targetRange ? pickRangePositions(targetRange, positions) : undefined;
            const result = getConditionalAggregateResult(formulaName, positions.length, picked);
            results[rowIndex] ??= [];
            results[rowIndex][columnIndex] = result as BaseValueObject;
            if (cacheKey !== undefined && result && repeatedResults.size < MAX_REPEATED_CRITERIA_RESULTS) {
                repeatedResults.set(cacheKey, result);
            }
            return;
        }

        rangeAndCriteriaArrays.forEach(({ range: sourceRange, criteriaArray, recordMatchCount }) => {
            // Preserve paired row/column offsets and reuse the existing comparison semantics.
            const range = positions === undefined ? sourceRange : pickRangePositions(sourceRange, positions);
            const criteriaValueObject = criteriaArray.get(rowIndex, columnIndex);

            if (!criteriaValueObject) {
                return;
            }

            // range must be an ArrayValueObject, criteria must be a BaseValueObject
            let compareResult = compareCriteriaRange(range, criteriaValueObject);

            // When comparing non-numbers and numbers, countifs does not take the result
            if (isNumberSensitive) {
                compareResult = filterSameValueObjectResult(
                    compareResult,
                    range,
                    criteriaValueObject,
                    positions === undefined ? recordMatchCount : undefined
                );
            }

            if (finalCompareResult === undefined) {
                finalCompareResult = compareResult;
                return;
            }

            finalCompareResult = booleanObjectIntersection(finalCompareResult, compareResult);
        });

        const aggregateRange = positions === undefined || !targetRange ? targetRange : pickRangePositions(targetRange, positions);
        let matchedCount = 0;
        if (formulaName === 'COUNTIFS') {
            (finalCompareResult as ArrayValueObject).iterator((value) => {
                if (value?.isBoolean() && value.getValue() === true) {
                    matchedCount++;
                }
            });
        }
        const picked = formulaName === 'COUNTIFS' || aggregateRange === undefined
            ? undefined
            : aggregateRange.pick(finalCompareResult as ArrayValueObject);
        const result = getConditionalAggregateResult(formulaName, matchedCount, picked);

        if (!results[rowIndex]) {
            results[rowIndex] = [];
        }

        results[rowIndex][columnIndex] = result as BaseValueObject;
        if (cacheKey !== undefined && result && repeatedResults.size < MAX_REPEATED_CRITERIA_RESULTS) {
            repeatedResults.set(cacheKey, result);
        }
    });

    return results;
}

function compareCriteriaRange(range: ArrayValueObject, criteria: BaseValueObject): ArrayValueObject {
    // Unlike lookups, criteria only interpret tildes when a wildcard is present.
    if (criteria.isString()) {
        const text = String(criteria.getValue());
        if (text.includes('~') && isWildcard(text)) {
            const [operator, operand] = findCompareToken(text, criteria.getDateSystem());
            if (operator === compareToken.EQUALS || operator === compareToken.NOT_EQUAL) {
                const matches = createEscapedWildcardMatcher(String(operand.getValue()));
                return range.mapValue((cell) => {
                    const match = cell.isString() && matches(String(cell.getValue()));
                    return BooleanValueObject.create(operator === compareToken.EQUALS ? match : !match);
                });
            }
        }
    }
    return valueObjectCompare(range, criteria) as ArrayValueObject;
}

/**
 * Two ArrayValueObject of the same type can be compared
 */
export function filterSameValueObjectResult(
    array: ArrayValueObject,
    range: ArrayValueObject,
    criteria: BaseValueObject,
    recordTextMatchCount?: RecordMatchCount
): ArrayValueObject {
    const [operator, criteriaObject] = criteria.isString()
        ? findCompareToken(`${criteria.getValue()}`, criteria.getDateSystem())
        : [compareToken.EQUALS, criteria];

    let textMatches = 0;
    const filtered = array.mapValue((valueObject, r, c) => {
        const rangeValueObject = range.get(r, c);
        const isBlankStringCriteria = criteriaObject.isString() && criteriaObject.getValue() === '';

        if (
            isBlankStringCriteria &&
            (
                operator === compareToken.GREATER_THAN ||
                operator === compareToken.GREATER_THAN_OR_EQUAL ||
                operator === compareToken.LESS_THAN ||
                operator === compareToken.LESS_THAN_OR_EQUAL
            )
        ) {
            return BooleanValueObject.create(false);
        }

        if (operator === compareToken.NOT_EQUAL && isBlankStringCriteria && rangeValueObject?.isString() && rangeValueObject.getValue() === '') {
            return BooleanValueObject.create(true);
        }

        if (
            criteriaObject.isString() &&
            isWildcard(`${criteriaObject.getValue()}`) &&
            rangeValueObject?.isString() &&
            rangeValueObject.getValue() === ''
        ) {
            return valueObject;
        }

        if (
            criteriaObject.isString() &&
            criteriaObject.getValue() !== '' &&
            (operator === compareToken.LESS_THAN || operator === compareToken.LESS_THAN_OR_EQUAL) &&
            rangeValueObject?.isString() &&
            rangeValueObject.getValue() === ''
        ) {
            return BooleanValueObject.create(true);
        }

        if (
            criteriaObject.isString() &&
            criteriaObject.getValue() !== '' &&
            (operator === compareToken.LESS_THAN || operator === compareToken.LESS_THAN_OR_EQUAL) &&
            (rangeValueObject == null || rangeValueObject.isNull())
        ) {
            return BooleanValueObject.create(false);
        }

        if (
            criteriaObject.isString() &&
            rangeValueObject?.isString() &&
            (operator === compareToken.LESS_THAN || operator === compareToken.LESS_THAN_OR_EQUAL) &&
            isSameLowerBoundBucket(rangeValueObject.getValue() as string, criteriaObject.getValue() as string)
        ) {
            return BooleanValueObject.create(false);
        }

        if (rangeValueObject?.isNumber() && criteriaObject.isString()) {
            const criteriaNumber = createCriteriaValueObject(`${criteriaObject.getValue()}`, criteriaObject.getDateSystem());

            if (criteriaNumber.isNumber()) {
                return rangeValueObject.compare(criteriaNumber, operator);
            }
        }

        if (operator !== compareToken.NOT_EQUAL && criteriaObject.isNumber() && criteriaObject.isDateFormat() && rangeValueObject?.isString()) {
            const rangeNumber = rangeValueObject.convertToNumberObjectValue();

            if (rangeNumber.isNumber()) {
                return rangeNumber.compare(criteriaObject, operator);
            }
        }

        if (rangeValueObject && isSameValueObjectType(rangeValueObject, criteriaObject)) {
            if (recordTextMatchCount && valueObject.getValue() === true) {
                textMatches++;
            }
            return valueObject;
        }

        if (rangeValueObject?.isError() && criteriaObject.isError() && rangeValueObject.getValue() === criteriaObject.getValue()) {
            return BooleanValueObject.create(true);
        }

        /**
         * Equality criteria coerce numeric text; numeric inequality criteria
         * retain the distinction between text cells and numeric cells.
         * Other operators require both valueObjects to be of the same type.
         * For example:
         * | A1    | B1  |
         * | '123' | 123 |
         *
         * =COUNTIF(A1:B1, '=123') will return 2
         * =COUNTIF(A1:B1, '<>1') will return 2
         * =COUNTIF(A1:B1, '>1') will return 1
         * =COUNTIF(A1:B1, '<=123') will return 1
         */
        if (operator === compareToken.EQUALS || operator === compareToken.NOT_EQUAL) {
            if (operator === compareToken.EQUALS && criteriaObject.isNumber() && rangeValueObject?.isString()) {
                const rangeNumber = createCriteriaValueObject(`${rangeValueObject.getValue()}`, rangeValueObject.getDateSystem());

                if (rangeNumber.isNumber()) {
                    return rangeNumber.compare(criteriaObject, operator);
                }
            }

            if (operator === compareToken.EQUALS) {
                return BooleanValueObject.create(false);
            }

            if (operator === compareToken.NOT_EQUAL) {
                return BooleanValueObject.create(true);
            }
        }

        return BooleanValueObject.create(false);
    });
    recordTextMatchCount?.(textMatches);
    return filtered;
}

function isSameLowerBoundBucket(rangeValue: string, criteriaValue: string): boolean {
    const criteriaMatch = criteriaValue.match(/^(\d+)\|/);
    const rangeMatch = rangeValue.match(/^(\d+)-/);
    return criteriaMatch != null && rangeMatch != null && criteriaMatch[1] === rangeMatch[1];
}

/**
 * Check if the two valueObjects are of the same type
 * @param left
 * @param right
 * @returns
 */
export function isSameValueObjectType(left: BaseValueObject, right: BaseValueObject) {
    if (left.isNumber() && right.isNumber()) {
        return true;
    }

    if (left.isBoolean() && right.isBoolean()) {
        return true;
    }

    // blank string is same as a blank cell
    const isLeftBlank = left.isString() && left.getValue() === '';
    const isRightBlank = right.isString() && right.getValue() === '';

    if ((isLeftBlank || left.isNull()) && (isRightBlank || right.isNull())) {
        return true;
    }

    if (left.isString() && !isLeftBlank && right.isString() && !isRightBlank) {
        return true;
    }

    return false;
}

export enum ReferenceObjectType {
    CELL,
    COLUMN,
    ROW,
}

export function getScalarRangeEndpointSelector(value: FunctionVariantType): BaseValueObject {
    if (value.isReferenceObject()) {
        const reference = value as BaseReferenceObject;
        if (!reference.isMultiArea() && reference.getRowCount() === 1 && reference.getColumnCount() === 1) {
            return reference.getCellByPosition();
        }
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    return value.isArray() ? ErrorValueObject.create(ErrorType.VALUE) : value as BaseValueObject;
}

export function getReferenceObjectFromCache(trimToken: string, type: ReferenceObjectType) {
    let referenceObject: BaseReferenceObject;
    switch (type) {
        case ReferenceObjectType.COLUMN:
            referenceObject = new ColumnReferenceObject(trimToken);
            break;
        case ReferenceObjectType.ROW:
            referenceObject = new RowReferenceObject(trimToken);
            break;

        case ReferenceObjectType.CELL:
        default:
            referenceObject = new CellReferenceObject(trimToken);
            break;
    }

    return referenceObject;
}

export function getRangeReferenceObjectFromCache(variant1: BaseReferenceObject, variant2: BaseReferenceObject) {
    let referenceObject: FunctionVariantType;
    if (variant1 instanceof MultiAreaReferenceObject || variant2 instanceof MultiAreaReferenceObject) {
        referenceObject = mergeMultiAreaRangeEndpoints(variant1, variant2);
    } else if (variant1.isCell() && variant2.isCell()) {
        referenceObject = variant1.unionBy(variant2) as BaseReferenceObject;
    } else if ((variant1.isCell() || variant1.isRange()) && (variant2.isCell() || variant2.isRange())) {
        referenceObject = mergeRectangularReferences(variant1, variant2);
    } else if (variant1.isRow() && variant2.isRow()) {
        referenceObject = variant1.unionBy(variant2) as BaseReferenceObject;
    } else if (variant1.isColumn() && variant2.isColumn()) {
        referenceObject = variant1.unionBy(variant2) as BaseReferenceObject;
    } else {
        referenceObject = ErrorValueObject.create(ErrorType.NAME);
    }
    return referenceObject;
}

function mergeMultiAreaRangeEndpoints(left: BaseReferenceObject, right: BaseReferenceObject) {
    let source: BaseReferenceObject | undefined;
    const bounds = {
        startRow: Number.POSITIVE_INFINITY,
        startColumn: Number.POSITIVE_INFINITY,
        endRow: Number.NEGATIVE_INFINITY,
        endColumn: Number.NEGATIVE_INFINITY,
    };
    for (const endpoint of [left, right]) {
        if (endpoint instanceof MultiAreaReferenceObject && endpoint.isSheetSpan) {
            return ErrorValueObject.create(ErrorType.NAME);
        }
        if (endpoint instanceof MultiAreaReferenceObject && endpoint.isArrayOfReferences()) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        const rows = endpoint instanceof MultiAreaReferenceObject ? endpoint.getAreas() : [[endpoint]];
        for (const row of rows) {
            for (const area of row) {
                if (area instanceof ErrorValueObject) {
                    return area;
                }
                if (area.isMultiArea()) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                if (area.getForcedSheetName() && !area.getForcedSheetId()) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                source ??= area;
                if (area.getUnitId() !== source.getUnitId() || area.getSheetId() !== source.getSheetId()) {
                    return ErrorValueObject.create(ErrorType.VALUE);
                }
                const { x, y } = area.getRefOffset();
                // Preserve the open axis for whole-row and whole-column references.
                const range = moveRangeByOffset(area.getRangeData(), x, y);
                bounds.startRow = Math.min(bounds.startRow, range.startRow);
                bounds.startColumn = Math.min(bounds.startColumn, range.startColumn);
                bounds.endRow = Math.max(bounds.endRow, range.endRow);
                bounds.endColumn = Math.max(bounds.endColumn, range.endColumn);
            }
        }
    }
    if (!source) {
        return ErrorValueObject.create(ErrorType.REF);
    }
    const reference = new RangeReferenceObject(bounds, source.getSheetId(), source.getUnitId());
    copyReferenceContext(source, reference);
    reference.setRefOffset(0, 0);
    return reference;
}

function mergeRectangularReferences(variant1: BaseReferenceObject, variant2: BaseReferenceObject) {
    const first = variant1.getRangePosition();
    const last = variant2.getRangePosition();
    const firstUnit = variant1.getForcedUnitId();
    const lastUnit = variant2.getForcedUnitId();
    const firstSheet = variant1.getForcedSheetId();
    const lastSheet = variant2.getForcedSheetId();
    if ((variant1.getForcedSheetName() && !firstSheet) || (variant2.getForcedSheetName() && !lastSheet)) {
        return ErrorValueObject.create(ErrorType.NAME);
    }
    if ((firstUnit && lastUnit && firstUnit !== lastUnit) || (firstSheet && lastSheet && firstSheet !== lastSheet)) {
        return ErrorValueObject.create(ErrorType.REF);
    }

    const source = variant1.getForcedSheetName() ? variant1 : variant2;
    const range = new RangeReferenceObject({
        startRow: Math.min(first.startRow, last.startRow),
        endRow: Math.max(first.endRow, last.endRow),
        startColumn: Math.min(first.startColumn, last.startColumn),
        endColumn: Math.max(first.endColumn, last.endColumn),
    }, firstSheet || lastSheet, firstUnit || lastUnit);
    copyReferenceContext(source, range);
    range.setForcedSheetName(source.getForcedSheetName());
    range.setRefOffset(0, 0);
    return range;
}
