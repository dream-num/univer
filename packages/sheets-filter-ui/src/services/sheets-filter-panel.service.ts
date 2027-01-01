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

import type { IDateGroupItem, IDisposable, IRange, Nullable, Workbook } from '@univerjs/core';
import type {
    FilterColumn,
    FilterModel,
    IFilterColumn,
    IFilters,
    ISetSheetsFilterCriteriaCommandParams,
} from '@univerjs/sheets-filter';
import type { Observable } from 'rxjs';
import {
    ColorKit,
    createIdentifier,
    Disposable,
    getIntlLocaleTag,
    ICommandService,
    ILogService,
    Inject,
    Injector,
    IUniverInstanceService,
    LocaleService,
    Quantity,
    UniverInstanceType,
} from '@univerjs/core';
import { COLOR_BLACK_RGB } from '@univerjs/engine-render';
import { RefRangeService } from '@univerjs/sheets';
import { FilterBy, SetSheetsFilterCriteriaCommand } from '@univerjs/sheets-filter';
import { BehaviorSubject, combineLatest, map, of, ReplaySubject, shareReplay, throttleTime } from 'rxjs';
import type { LocaleKey } from '../locale/types';
import type { FilterOperator, IFilterConditionFormParams, IFilterConditionItem } from '../models/conditions';
import type {
    IDateGroupCandidate,
    IDateGroupDraftValue,
    IDateGroupSelectionAction,
    IDateGroupSelectionDraft,
} from './date-group-selection';
import { FilterConditionItems } from '../models/conditions';
import {
    generateDateGroupFilterCandidates,
    ISheetsGenerateFilterValuesService,
} from '../worker/generate-filter-values.service';
import {
    applyDateGroupSelectionAction,
    createDateGroupSelectionDraft,
    getDateGroupSelectionState,
    serializeDateGroupSelectionDraft,
} from './date-group-selection';
import { searchTree } from './util';

export interface IFilterByValueItem {
    value: string;
    checked: boolean;
    count: number;
    index: number;

    /**
     * This property indicates that this is a special item which maps to empty strings or empty cells.
     */
    isEmpty: boolean;
}

export interface IFilterByValueWithTreeItem {
    title: string;
    key: string;
    count: number;
    checked: boolean;
    leaf: boolean;
    originValues?: Set<string>;
    children?: IFilterByValueWithTreeItem[];
    group?: IDateGroupItem;
}

export interface IFilterByColorItem {
    color: string | null;
    checked?: boolean;
}

export interface ISheetsFilterPanelOptions {
    renderId?: string;
    applyCriteria?: (params: ISetSheetsFilterCriteriaCommandParams) => Promise<boolean>;
    getCachedColumnRows?: () => ReadonlyMap<number, ReadonlySet<number>> | undefined;
}

export interface ISheetsFilterPanelService {
    readonly col: number;
    readonly renderId?: string;
    readonly col$: Observable<number>;
    readonly filterBy: FilterBy;
    readonly filterBy$: Observable<FilterBy>;
    readonly filterByModel: Nullable<IFilterByModel>;
    readonly filterByModel$: Observable<Nullable<IFilterByModel>>;
    readonly filterModel: Nullable<FilterModel>;
    readonly hasCriteria$: Observable<boolean>;

    setupCol(filterModel: FilterModel, col: number, options?: ISheetsFilterPanelOptions): void;
    changeFilterBy(filterBy: FilterBy): boolean;
    terminate(): boolean;
}
export const ISheetsFilterPanelService = createIdentifier<ISheetsFilterPanelService>('sheets-filter-ui.sheets-filter-panel.service');

export interface IFilterByModel extends IDisposable {
    canApply$: Observable<boolean>;

    deltaCol(offset: number): void;

    clear(): Promise<boolean>;
    apply(): Promise<boolean>;
}

/**
 * This service controls the state of the filter panel. There should be only one instance of the filter panel
 * at one time.
 */
export class SheetsFilterPanelService extends Disposable implements ISheetsFilterPanelService {
    private readonly _filterBy$ = new BehaviorSubject<FilterBy>(FilterBy.VALUES);
    readonly filterBy$ = this._filterBy$.asObservable();
    get filterBy(): FilterBy {
        return this._filterBy$.getValue();
    }

    private readonly _filterByModel$ = new ReplaySubject<Nullable<IFilterByModel>>(1);
    readonly filterByModel$ = this._filterByModel$.asObservable();
    private _filterByModel: Nullable<IFilterByModel> = null;
    get filterByModel(): Nullable<IFilterByModel> {
        return this._filterByModel;
    }

    private set filterByModel(model: Nullable<IFilterByModel>) {
        this._filterByModel = model;
        this._filterByModel$.next(model);
    }

    private readonly _hasCriteria$ = new BehaviorSubject<boolean>(false);
    readonly hasCriteria$ = this._hasCriteria$.asObservable();

    private _filterModel: Nullable<FilterModel> = null;
    get filterModel() {
        return this._filterModel;
    }

    private readonly _col$ = new BehaviorSubject<number>(-1);
    readonly col$ = this._col$.asObservable();
    get col(): number {
        return this._col$.getValue();
    }

    private _options: ISheetsFilterPanelOptions | undefined;
    private _setupVersion = 0;
    get renderId(): string | undefined {
        return this._options?.renderId;
    }

    constructor(
        @Inject(Injector) private readonly _injector: Injector,
        @Inject(RefRangeService) private readonly _refRangeService: RefRangeService,
        @ILogService private readonly _logService: ILogService
    ) {
        super();
    }

    override dispose(): void {
        this.terminate();
        super.dispose();
        this._col$.complete();
        this._filterBy$.complete();
        this._filterByModel$.complete();
        this._hasCriteria$.complete();
    }

    setupCol(filterModel: FilterModel, col: number, options?: ISheetsFilterPanelOptions): void {
        this.terminate();

        this._options = options;
        this._filterModel = filterModel;
        this._col$.next(col);

        // We use filter type that (if) has been set on the column as the default filter type.
        const filterColumn = filterModel.getFilterColumn(col);
        if (filterColumn) {
            const info = filterColumn.getColumnData();
            if (info.customFilters) {
                this._hasCriteria$.next(true);
                this._setupByConditions(filterModel, col);
                return;
            }

            if (info.colorFilters) {
                this._hasCriteria$.next(true);
                this._setupByColors(filterModel, col);
                return;
            }

            if (info.filters) {
                this._hasCriteria$.next(true);
                this._setupByValues(filterModel, col);
                return;
            }

            // Use value values by default.
            this._hasCriteria$.next(false);
            this._setupByValues(filterModel, col);
            return;
        }

        // By default we filter by values.
        this._hasCriteria$.next(false);
        this._setupByValues(filterModel, col);
    };

    changeFilterBy(filterBy: FilterBy): boolean {
        if (!this._filterModel || this.col === -1) {
            return false;
        }

        switch (filterBy) {
            case FilterBy.VALUES:
                this._setupByValues(this._filterModel, this.col);
                break;
            case FilterBy.COLORS:
                this._setupByColors(this._filterModel, this.col);
                break;
            case FilterBy.CONDITIONS:
                this._setupByConditions(this._filterModel, this.col);
                break;
        }

        return true;
    }

    terminate(): boolean {
        this._options = undefined;
        this._disposePreviousModel();
        this._filterModel = null;
        this._col$.next(-1);

        this._disposeFilterHeaderChangeListener();
        return true;
    }

    private _filterHeaderListener: Nullable<IDisposable> = null;
    private _disposeFilterHeaderChangeListener(): void {
        this._filterHeaderListener?.dispose();
        this._filterHeaderListener = null;
    }

    private _listenToFilterHeaderChange(filterModel: FilterModel, col: number): void {
        this._disposeFilterHeaderChangeListener();
        // Embedded editors validate their captured source on apply and retain unconfirmed input.
        if (this._options?.applyCriteria) {
            return;
        }

        const unitId = filterModel.unitId;
        const subUnitId = filterModel.subUnitId;
        const filterRange = filterModel.getRange();
        const columnHeaderRange: IRange = {
            startColumn: col,
            startRow: filterRange.startRow,
            endRow: filterRange.startRow,
            endColumn: col,
        };

        this._filterHeaderListener = this._refRangeService.watchRange(unitId, subUnitId, columnHeaderRange, (before, after) => {
            if (!after) {
                // If the range collapsed, the column header must be deleted.
                this.terminate();
            } else {
                const offset = after.startColumn - before.startColumn;
                if (offset !== 0) {
                    this._filterByModel!.deltaCol(offset);
                    this._col$.next(after.startColumn);
                }
            }
        });
    }

    private async _setupByValues(filterModel: FilterModel, col: number): Promise<boolean> {
        this._disposePreviousModel();

        const range = filterModel.getRange();
        if (range.startRow === range.endRow) {
            return false;
        }

        const setupVersion = this._setupVersion;
        let filterByModel: ByValuesModel;
        try {
            filterByModel = await ByValuesModel.fromFilterColumn(this._injector, filterModel, col, this._options?.getCachedColumnRows?.(), setupVersion);
        } catch (error) {
            if (setupVersion === this._setupVersion) {
                this._logService.error(error);
            }
            return false;
        }

        if (setupVersion !== this._setupVersion) {
            filterByModel.dispose();
            return false;
        }

        if (this._options?.applyCriteria) {
            filterByModel.applyCriteria = this._options.applyCriteria;
        }
        this.filterByModel = filterByModel;
        this._filterBy$.next(FilterBy.VALUES);

        this._listenToFilterHeaderChange(filterModel, col);
        return true;
    }

    private async _setupByColors(filterModel: FilterModel, col: number): Promise<boolean> {
        this._disposePreviousModel();

        const range = filterModel.getRange();
        if (range.startRow === range.endRow) {
            return false;
        }

        const setupVersion = this._setupVersion;
        let filterByModel: ByColorsModel;
        try {
            filterByModel = await ByColorsModel.fromFilterColumn(this._injector, filterModel, col, this._options?.getCachedColumnRows?.());
        } catch (error) {
            if (setupVersion === this._setupVersion) {
                this._logService.error(error);
            }
            return false;
        }

        if (setupVersion !== this._setupVersion) {
            filterByModel.dispose();
            return false;
        }

        if (this._options?.applyCriteria) {
            filterByModel.applyCriteria = this._options.applyCriteria;
        }
        this.filterByModel = filterByModel;
        this._filterBy$.next(FilterBy.COLORS);

        this._listenToFilterHeaderChange(filterModel, col);
        return true;
    }

    private _setupByConditions(filterModel: FilterModel, col: number): boolean {
        this._disposePreviousModel();

        const range = filterModel.getRange();
        if (range.startRow === range.endRow) {
            return false;
        }

        const model = ByConditionsModel.fromFilterColumn(
            this._injector,
            filterModel,
            col,
            filterModel.getFilterColumn(col)
        );

        if (this._options?.applyCriteria) {
            model.applyCriteria = this._options.applyCriteria;
        }
        this.filterByModel = model;
        this._filterBy$.next(FilterBy.CONDITIONS);

        this._listenToFilterHeaderChange(filterModel, col);

        return true;
    }

    private _disposePreviousModel(): void {
        this._setupVersion++;
        this._disposeFilterHeaderChangeListener();
        this._filterByModel?.dispose();
        this.filterByModel = null;
    }
}

// #region ByConditionsModel

/**
 * This model would be used to control the "Filter By Conditions" panel. It should be reconstructed in the following
 * situations:
 *
 * 1. The target `FilterColumn` object is changed
 * 2. User toggles "Filter By"
 */
export class ByConditionsModel extends Disposable implements IFilterByModel {
    applyCriteria = (params: ISetSheetsFilterCriteriaCommandParams): Promise<boolean> =>
        this._commandService.executeCommand(SetSheetsFilterCriteriaCommand.id, params);

    /**
     * Create a model with targeting filter column. If there is not a filter column, the model would be created with
     * default values.
     *
     * @param injector
     * @param filterModel
     * @param col
     * @param filterColumn
     *
     * @returns the model to control the panel's state
     */
    static fromFilterColumn(injector: Injector, filterModel: FilterModel, col: number, filterColumn?: Nullable<FilterColumn>): ByConditionsModel {
        const [conditionItem, conditionParams] = FilterConditionItems.testMappingFilterColumn(filterColumn?.getColumnData());
        const model = injector.createInstance(ByConditionsModel, filterModel, col, conditionItem, conditionParams);
        return model;
    }

    canApply$: Observable<boolean> = of(true);

    private readonly _conditionItem$: BehaviorSubject<IFilterConditionItem>;
    readonly conditionItem$: Observable<IFilterConditionItem>;
    get conditionItem(): IFilterConditionItem {
        return this._conditionItem$.getValue();
    }

    private readonly _filterConditionFormParams$: BehaviorSubject<IFilterConditionFormParams>;
    readonly filterConditionFormParams$: Observable<IFilterConditionFormParams>;
    get filterConditionFormParams(): IFilterConditionFormParams {
        return this._filterConditionFormParams$.getValue();
    }

    constructor(
        private readonly _filterModel: FilterModel,
        public col: number,
        conditionItem: IFilterConditionItem,
        conditionParams: IFilterConditionFormParams,
        @ICommandService private readonly _commandService: ICommandService
    ) {
        super();

        this._conditionItem$ = new BehaviorSubject<IFilterConditionItem>(conditionItem);
        this.conditionItem$ = this._conditionItem$.asObservable();

        this._filterConditionFormParams$ = new BehaviorSubject(conditionParams);
        this.filterConditionFormParams$ = this._filterConditionFormParams$.asObservable();
    }

    override dispose(): void {
        super.dispose();

        this._conditionItem$.complete();
        this._filterConditionFormParams$.complete();
    }

    deltaCol(offset: number): void {
        this.col += offset;
    }

    clear(): Promise<boolean> {
        if (this._disposed) {
            return Promise.resolve(false);
        }

        return this.applyCriteria({
            unitId: this._filterModel.unitId,
            subUnitId: this._filterModel.subUnitId,
            col: this.col,
            criteria: null,
        } as ISetSheetsFilterCriteriaCommandParams);
    }

    /**
     * Apply the filter condition to the target filter column.
     */
    async apply(): Promise<boolean> {
        if (this._disposed) {
            return false;
        }

        const filterColumn = FilterConditionItems.mapToFilterColumn(this.conditionItem, this.filterConditionFormParams);
        const previousColumn = this._filterModel.getFilterColumn(this.col)?.getColumnData();
        const previousFilters = previousColumn?.customFilters?.customFilters;
        const [previousCondition] = FilterConditionItems.testMappingFilterColumn(previousColumn);
        filterColumn?.customFilters?.customFilters.forEach((filter, index) => {
            const previous = previousFilters?.[index];
            // The condition form does not expose the imported comparison type.
            if (this.conditionItem === previousCondition && previous?.compareAsText && previous.operator === filter.operator) {
                filter.compareAsText = true;
            }
        });
        return this.applyCriteria({
            unitId: this._filterModel.unitId,
            subUnitId: this._filterModel.subUnitId,
            col: this.col,
            criteria: filterColumn,
        } as ISetSheetsFilterCriteriaCommandParams);
    }

    /**
     * This method would be called when user changes the primary condition. The model would load the corresponding
     * `IFilterConditionFormParams` and load default condition form params.
     */
    onPrimaryConditionChange(operator: FilterOperator): void {
        const conditionItem = FilterConditionItems.ALL_CONDITIONS.find((item) => item.operator === operator);
        if (!conditionItem) {
            throw new Error(`[ByConditionsModel]: condition item not found for operator: ${operator}!`);
        }

        this._conditionItem$.next(conditionItem);
        this._filterConditionFormParams$.next(FilterConditionItems.getInitialFormParams(operator));
    }

    /**
     * This method would be called when user changes the primary conditions, the input values or "AND" "OR" ratio.
     * If the primary conditions or the ratio is changed, the method would load the corresponding `IFilterCondition`.
     *
     * When the panel call this method, it only has to pass the changed keys.
     *
     * @param params
     */
    onConditionFormChange(params: Partial<Omit<IFilterConditionFormParams, 'and'> & { and: boolean }>): void {
        const newParams = { ...this.filterConditionFormParams, ...params };
        if (newParams.and !== true) {
            delete newParams.and;
        }

        if (typeof params.and !== 'undefined' || typeof params.operator1 !== 'undefined' || typeof params.operator2 !== 'undefined') {
            const conditionItem = FilterConditionItems.testMappingParams(newParams as IFilterConditionFormParams, this.conditionItem.numOfParameters);
            this._conditionItem$.next(conditionItem);
        }

        this._filterConditionFormParams$.next(newParams as IFilterConditionFormParams);
    }
}

// #endregion

// #region - ByValuesModel

/**
 * This model would be used to control the "Filter By Values" panel. It should be reconstructed in the following
 * situations:
 *
 * 1. The target `FilterColumn` object is changed
 * 2. User toggles "Filter By"
 */
export class ByValuesModel extends Disposable implements IFilterByModel {
    applyCriteria = (params: ISetSheetsFilterCriteriaCommandParams): Promise<boolean> =>
        this._commandService.executeCommand(SetSheetsFilterCriteriaCommand.id, params);

    /**
     * Create a model with targeting filter column. If there is not a filter column, the model would be created with
     * default values.
     *
     * @param injector
     * @param filterModel
     * @param col
     *
     * @returns the model to control the panel's state
     */
    static async fromFilterColumn(
        injector: Injector,
        filterModel: FilterModel,
        col: number,
        cachedRows?: ReadonlyMap<number, ReadonlySet<number>>,
        sourceVersion = 0
    ): Promise<ByValuesModel> {
        const univerInstanceService = injector.get(IUniverInstanceService);
        const localeService = injector.get(LocaleService);
        const generateFilterValuesService = injector.get(ISheetsGenerateFilterValuesService, Quantity.OPTIONAL);

        const { unitId, subUnitId } = filterModel;
        const workbook = univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new Error(`[ByValuesModel]: Workbook not found for filter model with unitId: ${unitId}!`);
        }

        const worksheet = workbook?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new Error(`[ByValuesModel]: Worksheet not found for filter model with unitId: ${unitId} and subUnitId: ${subUnitId}!`);
        }

        const range = filterModel.getRange();
        const column = col;
        const filterColumn = filterModel.getFilterColumn(col);
        const filters = filterColumn?.getColumnData().filters;
        const columnState = filterColumn ? { filterBy: filterColumn.filterBy, filteredOutRowCount: filterColumn.filteredOutRows?.size ?? 0 } : null;
        // Imported unsupported calendars cannot be recalculated. Keep their cached visibility while editing.
        const filteredOutRowsByOtherColumns = filterModel.hasUnsupportedCriteria
            ? filterModel.filteredOutRows
            : filterModel.getFilteredOutRowsExceptCol(col, cachedRows);
        const iterateRange: IRange = { ...range, startRow: range.startRow + 1, startColumn: column, endColumn: column };

        let candidates: IDateGroupCandidate<string>[];
        if (generateFilterValuesService) {
            const res = await generateFilterValuesService.getFilterValues({
                unitId,
                subUnitId,
                filteredOutRowsByOtherColumns: Array.from(filteredOutRowsByOtherColumns),
                iterateRange,
                dateSystem: workbook.getDateSystem(),
                dateGroupItems: filters?.dateGroupItems,
                sourceVersion,
            });
            if (res.sourceVersion !== sourceVersion) {
                throw new Error('[ByValuesModel]: Filter candidate source changed.');
            }
            candidates = res.dateGroupCandidates;
        } else {
            candidates = generateDateGroupFilterCandidates(
                worksheet,
                iterateRange,
                filteredOutRowsByOtherColumns,
                { dateSystem: workbook.getDateSystem() },
                filters?.dateGroupItems
            );
        }

        let value: IDateGroupDraftValue<string> = { values: [], all: true };
        if (filters) {
            value = {
                values: [...(filters.filters ?? []), ...(filters.blank ? [''] : [])],
                dateGroupItems: filters.dateGroupItems,
                calendarType: filters.calendarType,
            };
        } else if (columnState && columnState.filterBy !== FilterBy.VALUES && columnState.filteredOutRowCount) {
            value = { values: [] };
        }
        return injector.createInstance(ByValuesModel, filterModel, col, candidates, value, localeService);
    }

    private _draft: IDateGroupSelectionDraft<string>;
    private readonly _rawFilterItems$: BehaviorSubject<IFilterByValueWithTreeItem[]>;
    readonly rawFilterItems$: Observable<IFilterByValueWithTreeItem[]>;
    get rawFilterItems(): IFilterByValueWithTreeItem[] {
        return this._rawFilterItems$.getValue();
    }

    readonly filterItems$: Observable<IFilterByValueWithTreeItem[]>;
    private _filterItems: IFilterByValueWithTreeItem[] = [];
    get filterItems() {
        return this._filterItems;
    }

    private readonly _treeMapCache = new Map<string, string[]>();
    get treeMapCache() {
        return this._treeMapCache;
    }

    private readonly _canApply$ = new BehaviorSubject(true);
    readonly canApply$ = this._canApply$.asObservable();
    private readonly _searchString$ = new BehaviorSubject('');
    readonly searchString$ = this._searchString$.asObservable();
    get searchString() {
        return this._searchString$.value;
    }

    get isDateGroupReadOnly(): boolean {
        const { calendarType, dateGroupItems } = this._draft.value;
        return !!dateGroupItems?.length && calendarType !== undefined && calendarType !== 'none' && calendarType !== 'gregorian';
    }

    constructor(
        private readonly _filterModel: FilterModel,
        public col: number,
        candidates: IDateGroupCandidate<string>[],
        original: IDateGroupDraftValue<string>,
        private readonly _localeService: LocaleService,
        @ICommandService private readonly _commandService: ICommandService
    ) {
        super();
        this._draft = createDateGroupSelectionDraft(original, candidates);
        this._rawFilterItems$ = new BehaviorSubject(this._projectCandidates(candidates));
        this.rawFilterItems$ = this._rawFilterItems$.asObservable();
        this.filterItems$ = combineLatest([
            this._searchString$.pipe(throttleTime(500, undefined, { leading: true, trailing: true })),
            this._rawFilterItems$,
        ]).pipe(map(([text, items]) => text ? searchTree(items, text.toLowerCase().split(/\s+/).filter(Boolean)) : items), shareReplay({ bufferSize: 1, refCount: true }));
        this.disposeWithMe(this.filterItems$.subscribe((items) => this._filterItems = items));
        this.disposeWithMe(this._localeService.localeChanged$.subscribe(() => {
            this._rawFilterItems$.next(this._projectCandidates(this._draft.candidates));
        }));
        this._updateCanApply();
    }

    private _projectCandidates(candidates: readonly IDateGroupCandidate<string>[], path: string[] = []): IFilterByValueWithTreeItem[] {
        const localeTag = getIntlLocaleTag(this._localeService.getCurrentLocale());
        return candidates.filter((candidate) => candidate.hasData || (!this._draft.value.all &&
            getDateGroupSelectionState(this._draft, candidate.key) !== 'unchecked')).map((candidate) => {
            const nextPath = [...path, candidate.key];
            this._treeMapCache.set(candidate.key, nextPath);
            const group = candidate.group;
            let title = candidate.literal || this._localeService.t<LocaleKey>('sheets-filter-ui.panel.empty');
            if (group) {
                switch (group.dateTimeGrouping) {
                    case 'year':
                        title = group.year.toLocaleString(localeTag, { useGrouping: false });
                        break;
                    case 'month':
                        // LocaleLeafKeys skips numeric keys such as the month numbers in date.
                        title = this._localeService.t<LocaleKey>(`sheets-filter-ui.date.${group.month}` as LocaleKey);
                        break;
                    case 'day':
                        title = group.day!.toLocaleString(localeTag);
                        break;
                    case 'hour':
                        title = this._localeService.t<LocaleKey>('sheets-filter-ui.panel.date-hour', group.hour!.toLocaleString(localeTag));
                        break;
                    case 'minute':
                        title = this._localeService.t<LocaleKey>('sheets-filter-ui.panel.date-minute', group.minute!.toLocaleString(localeTag));
                        break;
                    case 'second':
                        title = this._localeService.t<LocaleKey>('sheets-filter-ui.panel.date-second', group.second!.toLocaleString(localeTag));
                        break;
                }
            }
            const children = candidate.children?.length ? this._projectCandidates(candidate.children, nextPath) : undefined;
            return {
                key: candidate.key,
                title,
                count: candidate.count,
                group,
                checked: getDateGroupSelectionState(this._draft, candidate.key) === 'checked',
                leaf: !children?.length,
                ...(candidate.literalValues ? { originValues: new Set(candidate.literalValues) } : {}),
                ...(children ? { children } : {}),
            };
        }).sort((a, b) => {
            if (a.group && b.group) {
                return 0;
            }
            if (a.group) {
                return -1;
            }
            if (b.group) {
                return 1;
            }
            return a.title.localeCompare(b.title, localeTag, { numeric: true });
        });
    }

    private _updateCanApply(): void {
        this._canApply$.next(!this.isDateGroupReadOnly);
    }

    private _dispatch(action: IDateGroupSelectionAction): void {
        if (this._disposed || (this.isDateGroupReadOnly && action.kind !== 'all')) {
            return;
        }
        this._draft = applyDateGroupSelectionAction(this._draft, action);
        this._rawFilterItems$.next(this._projectCandidates(this._draft.candidates));
        this._updateCanApply();
    }

    override dispose(): void {
        super.dispose();
        this._canApply$.complete();
        this._rawFilterItems$.complete();
        this._searchString$.complete();
        this._treeMapCache.clear();
    }

    deltaCol(offset: number): void {
        this.col += offset;
    }

    setSearchString(str: string): void {
        this._searchString$.next(str);
    }

    private _searchDomainKeys(items: IFilterByValueWithTreeItem[], onlyChecked: boolean, insideMatch = false): string[] {
        const keywords = this.searchString.toLowerCase().split(/\s+/).filter(Boolean);
        return items.flatMap((item) => {
            const matches = insideMatch || !keywords.length || keywords.some((keyword) => item.title.toLowerCase().includes(keyword) ||
                Array.from(item.originValues ?? []).some((value) => value.toLowerCase().includes(keyword)));
            if (matches && (!onlyChecked || item.checked)) {
                return [item.key];
            }
            return this._searchDomainKeys(item.children ?? [], onlyChecked, matches);
        });
    }

    onCheckAllToggled(checked: boolean): void {
        if (!this.searchString) {
            this._dispatch({ kind: checked ? 'all' : 'clear' });
            return;
        }
        const keys = this._searchDomainKeys(this._filterItems, false);
        this._toggleKeys(keys, checked);
    }

    private _toggleKeys(keys: string[], checked: boolean): void {
        if (this._disposed || this.isDateGroupReadOnly) {
            return;
        }
        this._dispatch({ kind: 'set', keys, checked });
    }

    onFilterCheckToggled(item: IFilterByValueWithTreeItem): void {
        if (this._disposed) {
            return;
        }
        const changed = this._draft.index.get(item.key);
        if (!changed) {
            return;
        }
        if (this.searchString) {
            const projected = findTreeItem(this._filterItems, item.key);
            const keys = this._searchDomainKeys(projected ? [projected] : [], false);
            const checked = !keys.every((key) => getDateGroupSelectionState(this._draft, key) === 'checked');
            this._toggleKeys(keys, checked);
            return;
        }
        this._dispatch({ kind: 'toggle', key: item.key });
    }

    onFilterOnly(itemKeys: string[]): void {
        const keys = this.searchString
            ? itemKeys.flatMap((key) => {
                const item = findTreeItem(this._filterItems, key);
                return this._searchDomainKeys(item ? [item] : [], false);
            })
            : itemKeys;
        this._dispatch({ kind: 'replaceSearch', keys });
    }

    applySearchSelection(append: boolean): void {
        this._dispatch({ kind: append ? 'appendSearch' : 'replaceSearch', keys: this._searchDomainKeys(this._filterItems, true) });
    }

    clear(): Promise<boolean> {
        if (this._disposed) {
            return Promise.resolve(false);
        }
        return this.applyCriteria({ unitId: this._filterModel.unitId, subUnitId: this._filterModel.subUnitId, col: this.col, criteria: null });
    }

    async apply(): Promise<boolean> {
        if (this._disposed) {
            return false;
        }
        if (!this._draft.dirty) {
            return true;
        }
        const value = serializeDateGroupSelectionDraft(this._draft);
        if (value.all) {
            return this.clear();
        }
        const filters: IFilters = {};
        const literals = value.values.filter((literal) => literal !== '');
        if (literals.length) {
            filters.filters = literals;
        }
        if (value.values.includes('')) {
            filters.blank = true;
        }
        if (value.dateGroupItems?.length) {
            filters.dateGroupItems = value.dateGroupItems.map((item) => ({ ...item }));
        }
        if (value.calendarType !== undefined) {
            filters.calendarType = value.calendarType;
        }
        return this.applyCriteria({ unitId: this._filterModel.unitId, subUnitId: this._filterModel.subUnitId, col: this.col, criteria: { colId: this.col, filters } });
    }
}

function findTreeItem(items: IFilterByValueWithTreeItem[], key: string): IFilterByValueWithTreeItem | undefined {
    for (const item of items) {
        if (item.key === key) {
            return item;
        }
        const child = findTreeItem(item.children ?? [], key);
        if (child) {
            return child;
        }
    }
    return undefined;
}

// #endregion

// #region - ByColorsModel

/**
 * This model would be used to control the "Filter By Colors" panel. It should be reconstructed in the following
 * situations:
 *
 * 1. The target `FilterColumn` object is changed
 * 2. User toggles "Filter By"
 */
export class ByColorsModel extends Disposable implements IFilterByModel {
    applyCriteria = (params: ISetSheetsFilterCriteriaCommandParams): Promise<boolean> =>
        this._commandService.executeCommand(SetSheetsFilterCriteriaCommand.id, params);

    /**
     * Create a model with targeting filter column. If there is not a filter column, the model would be created with
     * default values.
     *
     * @param injector
     * @param filterModel
     * @param col
     *
     * @returns the model to control the panel's state
     */
    static async fromFilterColumn(
        injector: Injector,
        filterModel: FilterModel,
        col: number,
        cachedRows?: ReadonlyMap<number, ReadonlySet<number>>
    ): Promise<ByColorsModel> {
        const univerInstanceService = injector.get(IUniverInstanceService);

        const { unitId, subUnitId } = filterModel;
        const workbook = univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new Error(`[ByColorsModel]: Workbook not found for filter model with unitId: ${unitId}!`);
        }

        const worksheet = workbook?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new Error(`[ByColorsModel]: Worksheet not found for filter model with unitId: ${unitId} and subUnitId: ${subUnitId}!`);
        }

        const range = filterModel.getRange();
        const column = col;
        const colorFilters = filterModel.getFilterColumn(col)?.getColumnData().colorFilters;
        // Imported unsupported calendars cannot be recalculated. Keep their cached visibility while editing.
        const filteredOutRowsByOtherColumns = filterModel.hasUnsupportedCriteria
            ? filterModel.filteredOutRows
            : filterModel.getFilteredOutRowsExceptCol(col, cachedRows);
        const iterateRange: IRange = { ...range, startRow: range.startRow + 1, startColumn: column, endColumn: column };

        const cellFillColors = new Map<string, IFilterByColorItem>();
        const cellFillColorsChecked = new Set<string | null>(colorFilters?.cellFillColors ?? []);
        const cellTextColors = new Map<string, IFilterByColorItem>();
        const cellTextColorsChecked = new Set<string>(colorFilters?.cellTextColors ?? []);

        for (const cell of worksheet.iterateByColumn(iterateRange, false, true)) {
            const { row, col, value } = cell;

            if (filteredOutRowsByOtherColumns.has(row)) {
                // If the row is filtered out by other columns, we skip it.
                continue;
            }

            const style = worksheet.getComposedCellStyleByCellData(row, col, value);

            if (style.bg && style.bg.rgb) {
                const bg = new ColorKit(style.bg.rgb).toRgbString();

                if (!cellFillColors.has(bg)) {
                    cellFillColors.set(bg, { color: bg, checked: cellFillColorsChecked.has(bg) });
                }
            } else {
                cellFillColors.set('default-fill-color', { color: null, checked: cellFillColorsChecked.has(null) });
            }

            if (style.cl && style.cl.rgb) {
                const cl = new ColorKit(style.cl.rgb).toRgbString();

                if (!cellTextColors.has(cl)) {
                    cellTextColors.set(cl, { color: cl, checked: cellTextColorsChecked.has(cl) });
                }
            } else {
                cellTextColors.set('default-font-color', { color: COLOR_BLACK_RGB, checked: cellTextColorsChecked.has(COLOR_BLACK_RGB) });
            }
        }

        return injector.createInstance(ByColorsModel, filterModel, col, cellFillColors, cellTextColors);
    }

    canApply$: Observable<boolean> = of(true);

    private readonly _cellFillColors$: BehaviorSubject<IFilterByColorItem[]>;
    readonly cellFillColors$: Observable<IFilterByColorItem[]>;
    get cellFillColors(): IFilterByColorItem[] {
        return this._cellFillColors$.getValue();
    }

    private readonly _cellTextColors$: BehaviorSubject<IFilterByColorItem[]>;
    readonly cellTextColors$: Observable<IFilterByColorItem[]>;
    get cellTextColors(): IFilterByColorItem[] {
        return this._cellTextColors$.getValue();
    }

    constructor(
        private readonly _filterModel: FilterModel,
        public col: number,
        /**
         * Filter items would remain unchanged after we create them,
         * though data may change after.
         */
        cellFillColors: Map<string, IFilterByColorItem>,
        cellTextColors: Map<string, IFilterByColorItem>,
        @ICommandService private readonly _commandService: ICommandService
    ) {
        super();

        this._cellFillColors$ = new BehaviorSubject<IFilterByColorItem[]>(Array.from(cellFillColors.values()));
        this.cellFillColors$ = this._cellFillColors$.asObservable();

        this._cellTextColors$ = new BehaviorSubject<IFilterByColorItem[]>(Array.from(cellTextColors.values()));
        this.cellTextColors$ = this._cellTextColors$.asObservable();
    }

    override dispose(): void {
        super.dispose();

        this._cellFillColors$.complete();
        this._cellTextColors$.complete();
    }

    deltaCol(offset: number): void {
        this.col += offset;
    }

    // expose method here to let the panel change filter items

    // #region ByColorsModel apply methods
    clear(): Promise<boolean> {
        if (this._disposed) {
            return Promise.resolve(false);
        }

        return this.applyCriteria({
            unitId: this._filterModel.unitId,
            subUnitId: this._filterModel.subUnitId,
            col: this.col,
            criteria: null,
        } as ISetSheetsFilterCriteriaCommandParams);
    }

    onFilterCheckToggled(item: IFilterByColorItem, isFillColor: boolean = true): void {
        const colors = isFillColor ? this.cellFillColors : this.cellTextColors;
        const items: IFilterByColorItem[] = [];

        let found = false;

        for (let i = 0; i < colors.length; i++) {
            const colorItem = colors[i];

            if (colorItem.color === item.color) {
                found = true;
                items.push({
                    color: colorItem.color,
                    checked: !colorItem.checked,
                });
                continue;
            }

            items.push({
                color: colorItem.color,
                checked: colorItem.checked,
            });
        }

        if (!found) {
            return;
        }

        // fill color and text color are mutually exclusive
        this._resetColorsCheckedStatus(!isFillColor);

        if (isFillColor) {
            this._cellFillColors$.next([...items]);
        } else {
            this._cellTextColors$.next([...items]);
        }
    }

    private _resetColorsCheckedStatus(isFillColor: boolean = true): void {
        const colors = isFillColor ? this.cellFillColors : this.cellTextColors;
        const items: IFilterByColorItem[] = [];

        for (let i = 0; i < colors.length; i++) {
            items.push({
                color: colors[i].color,
                checked: false,
            });
        }

        if (isFillColor) {
            this._cellFillColors$.next([...items]);
        } else {
            this._cellTextColors$.next([...items]);
        }
    }

    /**
     * Apply the filter condition to the target filter column.
     */
    async apply(): Promise<boolean> {
        if (this._disposed) {
            return false;
        }

        const cellFillColorsChecked = this.cellFillColors.filter((item) => item.checked).map((item) => item.color);
        const cellTextColorsChecked = this.cellTextColors.filter((item) => item.checked).map((item) => item.color);

        if (cellFillColorsChecked.length === 0 && cellTextColorsChecked.length === 0) {
            // If no colors are checked, we clear the filter.
            return this.applyCriteria({
                unitId: this._filterModel.unitId,
                subUnitId: this._filterModel.subUnitId,
                col: this.col,
                criteria: null,
            } as ISetSheetsFilterCriteriaCommandParams);
        }

        const criteria: IFilterColumn = { colId: this.col };

        if (cellFillColorsChecked.length > 0) {
            criteria.colorFilters = {
                cellFillColors: cellFillColorsChecked,
            };
        } else if (cellTextColorsChecked.length > 0) {
            criteria.colorFilters = {
                cellTextColors: cellTextColorsChecked as string[],
            };
        }

        return this.applyCriteria({
            unitId: this._filterModel.unitId,
            subUnitId: this._filterModel.subUnitId,
            col: this.col,
            criteria,
        } as ISetSheetsFilterCriteriaCommandParams);
    }

    // #endregion
}

// #endregion
