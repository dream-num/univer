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
    DateSystem,
    ICellInterceptor,
    IDateGroupContext,
    IDateGroupItem,
    IRange,
    Nullable,
    Styles,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import {
    CellValueType,
    createIdentifier,
    Disposable,
    extractPureTextFromCell,
    ILogService,
    Inject,
    isNumeric,
    IUniverInstanceService,
    LocaleService,
    numfmt,
    prepareDateGroupFilterFormat,
} from '@univerjs/core';
import { FilterBy } from '@univerjs/sheets-filter';
import type { LocaleKey } from '../locale/types';
import type { IDateGroupCandidate, IDateGroupCandidateValue } from '../services/date-group-selection';
import type { IFilterByValueWithTreeItem } from '../services/sheets-filter-panel.service';
import { buildDateGroupCandidates } from '../services/date-group-selection';

export interface IFilterValueColumnState {
    filterBy: FilterBy;
    filteredOutRowCount: number;
}

export interface IGenerateFilterValuesParams {
    unitId: string;
    subUnitId: string;
    filteredOutRowsByOtherColumns: number[];
    filterColumn: Nullable<IFilterValueColumnState>;
    filters: boolean;
    blankChecked: boolean;
    iterateRange: IRange;
    alreadyChecked: string[];
    dateSystem?: DateSystem;
    dateGroupItems?: IDateGroupItem[];
    sourceVersion?: number;
}

export interface IGeneratedFilterValues {
    filterTreeItems: IFilterByValueWithTreeItem[];
    filterTreeMapCache: Map<string, string[]>;
    dateGroupCandidates: IDateGroupCandidate<string>[];
    sourceVersion?: number;
}

export interface ISheetsGenerateFilterValuesService {
    getFilterValues(params: IGenerateFilterValuesParams): Promise<IGeneratedFilterValues>;
}
export const SHEETS_GENERATE_FILTER_VALUES_SERVICE_NAME = 'sheets-filter.generate-filter-values.service';
export const ISheetsGenerateFilterValuesService = createIdentifier<ISheetsGenerateFilterValuesService>(SHEETS_GENERATE_FILTER_VALUES_SERVICE_NAME);

export class SheetsGenerateFilterValuesService extends Disposable {
    constructor(
        @Inject(LocaleService) private readonly _localeService: LocaleService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @ILogService private readonly _logService: ILogService
    ) {
        super();
    }

    async getFilterValues(params: IGenerateFilterValuesParams): Promise<IGeneratedFilterValues> {
        const { unitId, subUnitId, filteredOutRowsByOtherColumns, filterColumn, filters, blankChecked, iterateRange, alreadyChecked } = params;
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
        const worksheet = this._univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId);

        if (!workbook || !worksheet || (params.dateSystem !== undefined && params.dateSystem !== workbook.getDateSystem())) {
            return { filterTreeItems: [], filterTreeMapCache: new Map(), dateGroupCandidates: [], sourceVersion: params.sourceVersion };
        }

        this._logService.debug('[SheetsGenerateFilterValuesService]', 'getFilterValues for', { unitId, subUnitId });

        return { ...getFilterTreeByValueItems(
            filters,
            this._localeService,
            iterateRange,
            worksheet,
            new Set(filteredOutRowsByOtherColumns),
            filterColumn,
            new Set(alreadyChecked.map(String)),
            blankChecked,
            workbook.getStyles(),
            { dateSystem: workbook.getDateSystem() },
            params.dateGroupItems
        ), sourceVersion: params.sourceVersion };
    }
}

// eslint-disable-next-line max-lines-per-function, complexity
export function getFilterTreeByValueItems(
    filters: boolean,
    localeService: LocaleService,
    iterateRange: IRange,
    worksheet: Worksheet,
    filteredOutRowsByOtherColumns: Set<number>,
    filterColumn: Nullable<IFilterValueColumnState>,
    alreadyChecked: Set<string>,
    blankChecked: boolean,
    styles: Styles,
    context: IDateGroupContext,
    selectedGroups: readonly IDateGroupItem[] = []
): IGeneratedFilterValues {
    const items: Map<string, IFilterByValueWithTreeItem> = new Map();
    const treeMap: Map<string, string[]> = new Map();
    const candidateValues = new Map<string, IDateGroupCandidateValue<string>>();
    const readSerial = createDateGroupSerialReader(worksheet);

    const DefaultPattern = 'yyyy-mm-dd';
    const EmptyKey = 'empty';
    // filter column is the column that is currently being filtered.
    // If the filter column is filter by colors or conditions, it means that the tab is switched from filter by colors or conditions to filter by values,
    // so if the filter column has filtered out rows, we need clear all values checked status, refer to excel and wps.
    const isNeedClearCheckedStatus = !filters
        && (filterColumn?.filterBy === FilterBy.COLORS || filterColumn?.filterBy === FilterBy.CONDITIONS)
        && filterColumn.filteredOutRowCount;

    let emptyCount = 0;
    for (const cell of worksheet.iterateByColumn(iterateRange, false, false)) { // iterate and do not skip empty cells
        const { row, rowSpan = 1 } = cell;

        let rowIndex = 0;
        while (rowIndex < rowSpan) {
            const targetRow = row + rowIndex;

            const value = cell?.value ? extractPureTextFromCell(cell.value) : '';
            const serial = readSerial(targetRow, cell.col);
            const candidateKey = JSON.stringify([serial, value]);
            const previous = candidateValues.get(candidateKey);
            candidateValues.set(candidateKey, { key: value ? JSON.stringify(value) : 'empty', literal: value, serial, count: (previous?.count ?? 0) + (filteredOutRowsByOtherColumns.has(targetRow) ? 0 : 1) });
            if (filteredOutRowsByOtherColumns.has(targetRow)) {
                rowIndex++;
                continue;
            }
            if (!value) {
                emptyCount += 1;
                rowIndex += rowSpan;
                continue;
            }

            const fmtStr = (cell.value?.v && !cell.value.p) ? styles.get(cell.value?.s)?.n?.pattern : '';
            const isDateValue = fmtStr && numfmt.getFormatInfo(fmtStr).isDate;

            // The date formatted value must include date part (year/month/day) to be treated as date grouping tree item.
            let isIncludeDatePart = false;
            if (isDateValue) {
                const { year, month, day } = numfmt.getFormatDateInfo(fmtStr);
                isIncludeDatePart = year || month || day;
            }

            if (fmtStr && isDateValue && isIncludeDatePart) {
                const originValue = worksheet.getCellRaw(cell.row, cell.col)?.v;
                if (!originValue) {
                    rowIndex++;
                    continue;
                }
                const valueParsedByDefaultPattern = numfmt.format(DefaultPattern, Number(originValue));
                const [year, month, day] = valueParsedByDefaultPattern.split('-').map(Number);
                let yearItem = items.get(`${year}`);
                if (!yearItem) {
                    yearItem = {
                        title: `${year}`,
                        key: `${year}`,
                        children: [],
                        count: 0,
                        leaf: false,
                        checked: false,
                    };
                    items.set(`${year}`, yearItem);
                    treeMap.set(`${year}`, [`${year}`]);
                }
                let monthItem = yearItem.children?.find((item) => item.key === `${year}-${month}`);
                if (!monthItem) {
                    monthItem = {
                        title: localeService.t(`sheets-filter-ui.date.${month}`),
                        key: `${year}-${month}`,
                        children: [],
                        count: 0,
                        leaf: false,
                        checked: false,
                    };
                    yearItem.children?.push(monthItem);
                    treeMap.set(`${year}-${month}`, [`${year}`, `${year}-${month}`]);
                }
                const dayItem = monthItem?.children?.find((item) => item.key === `${year}-${month}-${day}`);
                if (!dayItem) {
                    monthItem.children?.push({
                        title: `${day}`,
                        key: `${year}-${month}-${day}`,
                        count: 1,
                        originValues: new Set([value]),
                        leaf: true,
                        checked: isNeedClearCheckedStatus
                            ? false
                            : alreadyChecked.size
                                ? alreadyChecked.has(value)
                                : !blankChecked,
                    });
                    monthItem.count++;
                    yearItem.count++;
                    treeMap.set(`${year}-${month}-${day}`, [`${year}`, `${year}-${month}`, `${year}-${month}-${day}`]);
                } else {
                    dayItem.originValues!.add(value);
                    dayItem.count++;
                    monthItem.count++;
                    yearItem.count++;
                }
            } else {
                const key = value;
                let item = items.get(key);
                if (!item) {
                    item = {
                        title: value,
                        leaf: true,
                        checked: isNeedClearCheckedStatus
                            ? false
                            : alreadyChecked.size
                                ? alreadyChecked.has(value)
                                : !blankChecked,
                        key,
                        count: 1,
                    };
                    items.set(key, item);
                    treeMap.set(key, [key]);
                } else {
                    item.count++;
                }
            }
            rowIndex++;
        }
    }

    const initialBlankChecked = isNeedClearCheckedStatus
        ? false
        : filters
            ? blankChecked
            : true;
    if (emptyCount > 0) {
        const item: IFilterByValueWithTreeItem = {
            title: localeService.t<LocaleKey>('sheets-filter-ui.panel.empty'),
            count: emptyCount,
            leaf: true,
            checked: initialBlankChecked,
            key: EmptyKey,
        };
        items.set('empty', item);
        treeMap.set('empty', [EmptyKey]);
    }

    return {
        filterTreeItems: generateFilterTreeBySort(Array.from(items.values())),
        filterTreeMapCache: treeMap,
        dateGroupCandidates: buildDateGroupCandidates([...candidateValues.values()], context, selectedGroups, filteredOutRowsByOtherColumns.size === 0),
    };
}

const DATE_GROUP_VALUE_KEY = 'sheets-filter-ui.date-group-value';
const includeValueInterceptor = (interceptor: ICellInterceptor<unknown, unknown>) => !interceptor.displayOnly;

function createDateGroupSerialReader(worksheet: Worksheet): (row: number, col: number) => number | null {
    const formats = new Map<string, (serial: number) => boolean>();
    return (row, col) => {
        const cell = worksheet.getCellWithFilteredInterceptors(row, col, DATE_GROUP_VALUE_KEY, includeValueInterceptor);
        if (!cell || cell.p || cell.v == null || cell.v === '' || cell.t === CellValueType.STRING ||
            cell.t === CellValueType.FORCE_STRING || cell.t === CellValueType.BOOLEAN) {
            return null;
        }
        const serial = typeof cell.v === 'number' || (cell.t === CellValueType.NUMBER && typeof cell.v === 'string' && cell.v.trim())
            ? Number(cell.v)
            : Number.NaN;
        if (!Number.isFinite(serial)) {
            return null;
        }
        const pattern = worksheet.getComposedCellStyleByCellData(row, col, cell).n?.pattern;
        if (!pattern) {
            return null;
        }
        let accepts = formats.get(pattern);
        if (!accepts) {
            accepts = prepareDateGroupFilterFormat(pattern);
            formats.set(pattern, accepts);
        }
        return accepts(serial) ? serial : null;
    };
}

function generateFilterTreeBySort(tree: IFilterByValueWithTreeItem[]) {
    return Array.from(tree).sort((a, b) => {
        if (a.children && !b.children) return -1;
        if (!a.children && b.children) return 1;
        return compare(a.title, b.title);
    }).map((yearItem) => {
        if (yearItem.children) {
            yearItem.children.sort((a, b) => {
                const monthA = Number.parseInt(a.key.split('-')[1], 10);
                const monthB = Number.parseInt(b.key.split('-')[1], 10);
                return monthA - monthB;
            }).forEach((monthItem) => {
                if (monthItem.children) {
                    monthItem.children.sort((a, b) => {
                        const dayA = Number.parseInt(a.key.split('-')[2], 10);
                        const dayB = Number.parseInt(b.key.split('-')[2], 10);
                        return dayA - dayB;
                    });
                }
            });
        }
        return yearItem;
    });
}

function compare(strA: string, strB: string) {
    const aIsNumeric = isNumeric(strA);
    const bIsNumeric = isNumeric(strB);

    if (aIsNumeric && bIsNumeric) {
        return Number.parseFloat(strA) - Number.parseFloat(strB);
    } else if (aIsNumeric && !bIsNumeric) {
        return -1;
    } else if (!aIsNumeric && bIsNumeric) {
        return 1;
    } else {
        return strA.localeCompare(strB);
    }
}
