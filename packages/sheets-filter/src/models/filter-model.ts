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

import type { CellValue, ICellData, IRange, IStyleData, Nullable, Worksheet } from '@univerjs/core';
import type { Observable } from 'rxjs';
import {
    CellValueType,
    ColorKit,
    createUniverError,
    DataStreamTreeTokenType,
    Disposable,
    extractPureTextFromCell,
    mergeSets,
    Rectangle,
    regexp,
    Tools,
    UniverError,
    UniverErrorCode,
} from '@univerjs/core';
import { COLOR_BLACK_RGB } from '@univerjs/engine-render';
import { BehaviorSubject } from 'rxjs';
import type { IAutoFilter, IColorFilters, ICustomFilter, ICustomFilters, IFilterColumn, IFilters } from './types';
import { createTextNotEqualsFilter, ensureNumeric, getCustomFilterFn, isNumericFilterFn } from './custom-filters';
import { CustomFilterOperator, FilterBy } from './types';

const EMPTY = () => new Set<number>();
const DOCUMENT_END = `${DataStreamTreeTokenType.PARAGRAPH}${DataStreamTreeTokenType.SECTION_BREAK}`;

/**
 * This is the in-memory model of filter.
 */
export class FilterModel extends Disposable {
    private readonly _filteredOutRows$ = new BehaviorSubject<Readonly<Set<number>>>(EMPTY());
    /** An observable value. A set of filtered out rows. */
    readonly filteredOutRows$: Observable<Readonly<Set<number>>> = this._filteredOutRows$.asObservable();
    get filteredOutRows() { return this._filteredOutRows$.getValue(); }
    set filteredOutRows(rows: Set<number>) {
        this._alreadyFilteredOutRows = rows;
        this._filteredOutRows$.next(rows);
    }
    // TODO: we may need to update which cols have criteria rather than simple boolean

    private readonly _hasCriteria$ = new BehaviorSubject<boolean>(false);
    readonly hasCriteria$: Observable<boolean> = this._hasCriteria$.asObservable();

    private _filterColumnByIndex = new Map<number, FilterColumn>();

    private _alreadyFilteredOutRows = EMPTY();

    private _range: Nullable<IRange>;

    constructor(
        public readonly unitId: string,
        public readonly subUnitId: string,
        private readonly _worksheet: Worksheet
    ) {
        super();
    }

    override dispose(): void {
        super.dispose();

        this._filteredOutRows$.complete();
        this._hasCriteria$.complete();
        //@ts-ignore
        this._worksheet = null;
    }

    /**
     * Serialize this filter model to the JSON format representation.
     */
    serialize(): IAutoFilter {
        const result: IAutoFilter = {
            ref: Rectangle.clone(this._range!),
            filterColumns: this._getAllFilterColumns(true)
                .sort(([offset1], [offset2]) => offset1 - offset2)
                .map(([_, filterColumn]) => filterColumn.serialize()),
        };

        if (this._alreadyFilteredOutRows) {
            result.cachedFilteredOut = Array.from(this._alreadyFilteredOutRows).sort();
        }

        return result;
    }

    /**
     * Deserialize auto filter info to construct a `FilterModel` object.
     * @param unitId workbook id
     * @param subUnitId worksheet id
     * @param worksheet the Worksheet object
     * @param autoFilter auto filter data
     */
    static deserialize(
        unitId: string,
        subUnitId: string,
        worksheet: Worksheet,
        autoFilter: IAutoFilter
    ): FilterModel {
        const filterModel = new FilterModel(unitId, subUnitId, worksheet);
        filterModel._dump(autoFilter);

        return filterModel;
    }

    private _dump(autoFilter: IAutoFilter) {
        this.setRange(autoFilter.ref);
        autoFilter.filterColumns?.filter((filterColumn) => {
            // we only support 3 types of filters now.Other types of filters are not supported yet.
            if (!filterColumn.filters && !filterColumn.colorFilters && !filterColumn.customFilters) {
                return false;
            }
            return true;
        }).forEach((filterColumn) => this._setCriteriaWithoutReCalc(filterColumn.colId, filterColumn));

        if (autoFilter.cachedFilteredOut) {
            this._alreadyFilteredOutRows = new Set(autoFilter.cachedFilteredOut);
            this._emit();
        } else if (autoFilter.filterColumns && autoFilter.filterColumns.length > 0) {
            // If there is no cached filtered out rows, we need to re-calc all columns.
            this._reCalcAllColumns();
            this._emit();
        }

        this._emitHasCriteria();
    }

    get hasCriteria(): boolean {
        return this._hasCriteria$.value;
    }

    isRowFiltered(row: number): boolean {
        return this._alreadyFilteredOutRows.has(row);
    }

    /**
     * Whether the current criteria hide at least one row. Layout uses it to skip the per-row
     * filter chain when this worksheet hides nothing.
     */
    hasFilteredOutRows(): boolean {
        return this._alreadyFilteredOutRows.size > 0;
    }

    getRange(): IRange {
        if (!this._range) {
            throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterModel] could not get range before a range is set!');
        }

        return this._range;
    }

    /**
     * Get filtered out rows except the specific column. This method is considered as "pure". In
     * another word it would not change `filteredOutRows` on `FilterModel` nor `FilterColumn`.
     * @param col
     */
    getFilteredOutRowsExceptCol(col: number, cachedRows?: ReadonlyMap<number, ReadonlySet<number>>): Set<number> {
        const rows = new Set<number>();
        let useCache = !!cachedRows;
        for (const [column, filter] of this._getAllFilterColumns(true)) {
            if (column === col) {
                // Later columns originally skipped rows hidden by this column.
                useCache = false;
                continue;
            }
            const cached = useCache ? cachedRows?.get(column) : undefined;
            const filtered = cached ?? filter.calc({ getAlreadyFilteredOutRows: () => rows });
            if (filtered) {
                for (const row of filtered) {
                    rows.add(row);
                }
            }
        }
        return rows;
    }

    /**
     * Set range of the filter model, this would remove some `IFilterColumn`
     * if the new range not overlaps the old range.
     */
    setRange(range: IRange): void {
        this._range = range;

        // TODO@wzhudev: maybe we should remove the FilterColumn that is not in the new range!
        // TODO@wzhudev: when a column in the range is deleted, we may need to change some FilterColumns' offset

        // set range for each FilterColumn
        this._getAllFilterColumns(true)
            .forEach(([col, filterColumn]) => {
                filterColumn.setRangeAndColumn({
                    startRow: range.startRow,
                    endRow: range.endRow,
                    startColumn: col,
                    endColumn: col,
                }, col);
            });
    }

    /**
     * Set or remove filter criteria on a specific row.
     */
    setCriteria(col: number, criteria: Nullable<IFilterColumn>, reCalc = false): void {
        if (!this._range) {
            throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterModel] could not set criteria before a range is set!');
        }

        if (!criteria) {
            this._removeCriteria(col);
            this._rebuildAlreadyFilteredOutRowsWithCache();
            if (reCalc) {
                this._reCalcAllColumns();
            }
            this._emit();
            this._emitHasCriteria();
            return;
        }

        this._setCriteriaWithoutReCalc(col, criteria);
        if (reCalc) {
            // save some performance if we can reuse the cached filtered out rows.
            this._rebuildAlreadyFilteredOutRowsWithCache();
            // but we still need to recalc the all columns.
            this._getAllFilterColumns().forEach((filterColumn) => filterColumn.__clearCache());
            this._reCalcWithNoCacheColumns();
            this._emit();
            this._emitHasCriteria();
        }
    }

    getAllFilterColumns(): [number, FilterColumn][] {
        return this._getAllFilterColumns(true);
    }

    getFilterColumn(index: number): Nullable<FilterColumn> {
        return this._filterColumnByIndex.get(index) ?? null;
    }

    reCalc(): void {
        this._reCalcAllColumns();
        this._emit();
    }

    private _getAllFilterColumns(): FilterColumn[];
    private _getAllFilterColumns(withCol: true): [number, FilterColumn][];
    private _getAllFilterColumns(withCol = false): [number, FilterColumn][] | FilterColumn[] {
        const columns = Array.from(this._filterColumnByIndex.entries());
        if (withCol) {
            return columns;
        }

        return columns.map(([_, filterColumn]) => filterColumn);
    }

    private _reCalcAllColumns(): void {
        this._alreadyFilteredOutRows = EMPTY();
        this._getAllFilterColumns().forEach((filterColumn) => filterColumn.__clearCache());
        this._reCalcWithNoCacheColumns();
    }

    private _setCriteriaWithoutReCalc(col: number, criteria: IFilterColumn): void {
        const range = this._range;
        if (!range) {
            throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterModel] could not set criteria before a range is set!');
        }

        const { startColumn, endColumn } = range;
        if (col > endColumn || col < startColumn) {
            throw new UniverError(
                UniverErrorCode.INVALID_FILTER,
                `[FilterModel] could not set criteria on column ${col} which is out of range!`
            );
        }

        let filterColumn: FilterColumn;
        if (this._filterColumnByIndex.has(col)) {
            filterColumn = this._filterColumnByIndex.get(col)!;
        } else {
            filterColumn = new FilterColumn(
                this.unitId,
                this.subUnitId,
                this._worksheet,
                criteria,
                { getAlreadyFilteredOutRows: () => this._alreadyFilteredOutRows }
            );
            filterColumn.setRangeAndColumn(range, col);

            this._filterColumnByIndex.set(col, filterColumn);
        }

        filterColumn.setCriteria(criteria);
    }

    private _removeCriteria(col: number): void {
        const filterColumn = this._filterColumnByIndex.get(col);
        if (filterColumn) {
            filterColumn.dispose();
            this._filterColumnByIndex.delete(col);
        }
    }

    private _emit(): void {
        this._filteredOutRows$.next(this._alreadyFilteredOutRows);
    }

    private _emitHasCriteria(): void {
        this._hasCriteria$.next(this._filterColumnByIndex.size > 0);
    }

    private _rebuildAlreadyFilteredOutRowsWithCache(): void {
        const newFilteredOutRows = this._getAllFilterColumns()
            .filter((filterColumn) => filterColumn.hasCache())
            .reduce((acc, filterColumn) => {
                return mergeSets(acc, filterColumn.filteredOutRows!);
            }, new Set<number>());

        this._alreadyFilteredOutRows = newFilteredOutRows;
    }

    private _reCalcWithNoCacheColumns(): void {
        const noCacheFilteredOutRows = this._getAllFilterColumns().filter((filterColumn) => !filterColumn.hasCache());
        for (const filterColumn of noCacheFilteredOutRows) {
            const filteredRows = filterColumn.reCalc();
            if (filteredRows) {
                this._alreadyFilteredOutRows = mergeSets(this._alreadyFilteredOutRows, filteredRows);
            }
        }
    }
}

interface IFilterColumnContext {
    getAlreadyFilteredOutRows(): Set<number>;
}

/**
 * This is the filter criteria on a specific column.
 */
export class FilterColumn extends Disposable {
    private _filteredOutRows: Nullable<Set<number>> = null;
    get filteredOutRows(): Readonly<Nullable<Set<number>>> { return this._filteredOutRows; }

    /** Cache the filter function.  */
    private _filterFn: Nullable<FilterFn | ColorFilterFn> = null;

    private _range: Nullable<IRange> = null;
    private _column: number = 0;

    private _filterBy: FilterBy = FilterBy.VALUES;
    get filterBy(): Readonly<FilterBy> { return this._filterBy; }

    constructor(
        public readonly unitId: string,
        public readonly subUnitId: string,
        private readonly _worksheet: Worksheet,

        /**
         * A `FilterColumn` instance should not be created without a filter criteria.
         */
        private _criteria: IFilterColumn,
        private readonly _filterColumnContext: IFilterColumnContext
    ) {
        super();
    }

    override dispose(): void {
        super.dispose();

        this._filteredOutRows = null;
    }

    /**
     * @internal
     */
    __clearCache(): void {
        this._filteredOutRows = null;
    }

    serialize(): IFilterColumn {
        if (!this._criteria) {
            throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterColumn]: could not serialize without a filter column!');
        }

        return Tools.deepClone({
            ...this._criteria,
            colId: this._column,
        });
    }

    hasCache(): boolean {
        return this._filteredOutRows !== null;
    }

    // The first row should be omitted!
    setRangeAndColumn(range: IRange, column: number): void {
        this._range = range;
        this._column = column;
    }

    setCriteria(criteria: IFilterColumn): void {
        this._criteria = criteria;
        this._generateFilterFn();

        // clear cache
        this._filteredOutRows = null;
    }

    getColumnData(): Readonly<IFilterColumn> {
        return Tools.deepClone(this._criteria);
    }

    /**
     * Trigger new calculation on this `FilterModel` instance.
     *
     * @external DO NOT EVER call this method from `FilterColumn` itself. The whole process heavily relies on
     * `filteredOutByOthers`, and it is more comprehensible if we let `FilterModel` take full control over the process.
     */
    reCalc(): Readonly<Nullable<Set<number>>> {
        this._filteredOutRows = this.calc(this._filterColumnContext);
        return this._filteredOutRows;
    }

    calc(context: IFilterColumnContext): Readonly<Nullable<Set<number>>> {
        if (!this._filterFn) {
            throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterColumn] cannot calculate without a filter fn!');
        }

        if (!this._range) {
            throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterColumn] cannot calculate without a range!');
        }

        if (typeof this._column !== 'number') {
            throw createUniverError(
                TypeError,
                UniverErrorCode.INVALID_FILTER,
                '[FilterColumn] cannot calculate without a column offset!'
            );
        }

        const column = this._column;
        const iterateRange: IRange = { startColumn: column, endColumn: column, startRow: this._range.startRow + 1, endRow: this._range.endRow };
        const filteredOutRows = new Set<number>();
        const filteredOutByOthers = context.getAlreadyFilteredOutRows();

        // Merged cells are take into consideration here.
        for (const range of this._worksheet.iterateByColumn(iterateRange, false, false)) {
            const { row, rowSpan, col } = range;

            // If this row is already filtered out by others, we don't need to check it again.
            // But it only works for non-vertically-merged cells.
            if (filteredOutByOthers.has(row) && (!rowSpan || rowSpan === 1)) {
                continue;
            }

            const filterResult = this._filterBy === FilterBy.VALUES
                ? (this._filterFn as FilterFn)(extractPureTextFromCell(this._worksheet.getCell(row, col)))
                : this._filterBy === FilterBy.COLORS
                    ? (this._filterFn as ColorFilterFn)(this._worksheet.getComposedCellStyle(row, col))
                    : (this._filterFn as FilterFn)(getFilterValueForConditionalFiltering(this._worksheet, row, col));

            if (!filterResult) {
                filteredOutRows.add(row);

                // Add all rows into filtered out rows if the cell is a merged cell.
                if (rowSpan) {
                    for (let i = 1; i < rowSpan; i++) {
                        filteredOutRows.add(row + i);
                    }
                }
            }
        }

        return filteredOutRows;
    }

    private _generateFilterFn(): void {
        if (!this._criteria) {
            return;
        }

        this._filterFn = generateFilterFn(this._criteria);
        this._filterBy = this._criteria.filters
            ? FilterBy.VALUES
            : this._criteria.colorFilters
                ? FilterBy.COLORS
                : FilterBy.CONDITIONS;
    }
}

/**
 * Filter function is a close function which received a cell's content and determine this value is considered as
 * "matched" and the corresponding row would not be filtered out.
 */
export type FilterFn = (value: Nullable<CellValue>) => boolean;
export type ColorFilterFn = (value: Nullable<IStyleData>) => boolean;

/**
 * This functions take a `IFilterColumn` as input and return a function that can be used to filter rows.
 * @param column
 * @returns the filter function that takes the cell's value and return a boolean.
 */
export function generateFilterFn(column: IFilterColumn): FilterFn | ColorFilterFn {
    if (column.filters) {
        return filterByValuesFnFactory(column.filters);
    }

    if (column.colorFilters) {
        return filterByColorsFnFactory(column.colorFilters);
    }

    if (column.customFilters) {
        return customFilterFnFactory(column.customFilters);
    }

    throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterModel]: other types of filters are not supported yet.');
}

function filterByValuesFnFactory(values: IFilters): FilterFn {
    const includeBlank = !!values.blank;
    const valuesSet = new Set(values.filters);

    return (value) => {
        if (value === undefined || value === '') return includeBlank;
        return valuesSet.has(typeof value === 'string' ? value : `${value}`);
    };
}

function filterByColorsFnFactory(colorFilters: IColorFilters): ColorFilterFn {
    if (colorFilters.cellFillColors) {
        const fillColorsSet = new Set(colorFilters.cellFillColors);
        return (cellStyle) => {
            // default cell fill color is save as null in the color filters.
            if (!cellStyle || !cellStyle.bg?.rgb) {
                if (fillColorsSet.has(null)) return true;
                return false;
            }

            const bg = new ColorKit(cellStyle.bg.rgb).toRgbString();
            return fillColorsSet.has(bg);
        };
    }

    if (colorFilters.cellTextColors) {
        const textColorsSet = new Set(colorFilters.cellTextColors);
        return (cellStyle) => {
            if (!cellStyle || !cellStyle.cl?.rgb) {
                if (textColorsSet.has(COLOR_BLACK_RGB)) return true;
                return false;
            }

            const cl = new ColorKit(cellStyle.cl.rgb).toRgbString();
            return textColorsSet.has(cl);
        };
    }

    throw new UniverError(UniverErrorCode.INVALID_FILTER, '[FilterModel]: color filters are not supported yet.');
}

function customFilterFnFactory(customFilters: ICustomFilters): FilterFn {
    const customFilterFns: FilterFn[] = customFilters.customFilters.map((filter) => generateCustomFilterFn(filter));
    if (isCompoundCustomFilter(customFilterFns)) {
        if (customFilters.and) {
            return AND(customFilterFns);
        }

        return OR(customFilterFns);
    }

    return customFilterFns[0];
}

function AND(filterFns: [FilterFn, FilterFn]): FilterFn {
    const [fn1, fn2] = filterFns;
    return (value) => fn1(value) && fn2(value);
}

function OR(filterFns: [FilterFn, FilterFn]): FilterFn {
    const [fn1, fn2] = filterFns;
    return (value) => fn1(value) || fn2(value);
}

function isCompoundCustomFilter(filter: FilterFn[]): filter is [FilterFn, FilterFn] {
    return filter.length === 2;
}

// TODO@wzhudev: this is not ideal
function generateCustomFilterFn(filter: ICustomFilter): FilterFn {
    const compare = filter.val;

    if (filter.compareAsText && typeof compare === 'string' &&
        (!filter.operator || filter.operator === CustomFilterOperator.EQUAL || filter.operator === CustomFilterOperator.NOT_EQUALS)) {
        const pattern = regexp.createFromWildcard(compare);
        const negate = filter.operator === CustomFilterOperator.NOT_EQUALS;
        return (value) => {
            const matches = value == null ? compare === '' : pattern.test(String(value));
            return negate ? !matches : matches;
        };
    }

    if (filter.operator === CustomFilterOperator.NOT_EQUALS && typeof compare === 'string' && !ensureNumeric(compare)) {
        return createTextNotEqualsFilter(compare);
    }

    // numeric match
    if (isNumericFilterFn(filter.operator)) {
        const ensured = ensureNumeric(compare);
        if (!ensured) return () => false;

        const customFilterFn = getCustomFilterFn(filter.operator);
        const ensuredNumber = Number(compare);
        return (value) => customFilterFn.fn(value, ensuredNumber);
    }

    // text match
    const customFilterFn = getCustomFilterFn(filter.operator);
    return (value) => customFilterFn.fn(value, compare);
}

function getFilterValueForConditionalFiltering(worksheet: Worksheet, row: number, col: number): Nullable<string | number | boolean> {
    const interceptedCell = worksheet.getCell(row, col);
    if (!interceptedCell) return null;

    const rawCell = worksheet.getCellRaw(row, col);

    if (interceptedCell && !rawCell) return extractFilterValueFromCell(interceptedCell);

    if (!rawCell) return null;

    if (interceptedCell.t === CellValueType.NUMBER && typeof interceptedCell.v === 'string') {
        return rawCell.v as number;
    }

    // if the type is number, no matter what the raw value is, we should always return a number.
    if (interceptedCell.t === CellValueType.NUMBER) {
        return Number(rawCell.v);
    }

    return extractFilterValueFromCell(rawCell);
}

function extractFilterValueFromCell(cell: ICellData): Nullable<string | number> {
    const richTextValue = cell.p?.body?.dataStream;
    if (richTextValue) {
        const text = richTextValue.endsWith(DOCUMENT_END) ? richTextValue.slice(0, -DOCUMENT_END.length) : richTextValue;
        return text || null;
    }

    const rawValue = cell.v;

    if (typeof rawValue === 'string') {
        if (cell.t === CellValueType.BOOLEAN) return rawValue.toUpperCase();
        return rawValue;
    };

    if (typeof rawValue === 'number') {
        if (cell.t === CellValueType.BOOLEAN) return rawValue ? 'TRUE' : 'FALSE';
        return rawValue;
    };

    if (typeof rawValue === 'boolean') return rawValue ? 'TRUE' : 'FALSE';

    return null;
}
