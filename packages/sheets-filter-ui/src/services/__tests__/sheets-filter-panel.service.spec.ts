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

import type { IDateGroupItem, IOperation, IWorkbookData, Workbook } from '@univerjs/core';
import type { IInsertColMutationParams } from '@univerjs/sheets';
import type { IEditorBridgeServiceVisibleParam } from '@univerjs/sheets-ui';
import {
    awaitTime,
    CommandType,
    ICommandService,
    Inject,
    Injector,
    LocaleService,
    LocaleType,
    Plugin,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { InsertColMutation } from '@univerjs/sheets';
import {
    CustomFilterOperator,
    FilterBy,
    SHEET_FILTER_SNAPSHOT_ID,
    SheetsFilterService,
    UniverSheetsFilterPlugin,
} from '@univerjs/sheets-filter';
import { afterEach, beforeEach, describe, expect, it, vitest } from 'vitest';
import type { IOpenFilterPanelOperationParams } from '../../commands/operations/sheets-filter.operation';
import type { IFilterConditionFormParams } from '../../models/conditions';
import type { IGeneratedFilterValues, IGenerateFilterValuesParams } from '../../worker/generate-filter-values.service';
import type { IFilterByValueWithTreeItem } from '../sheets-filter-panel.service';
import {
    WithCustomFilterModelFactory,
    WithMergedCellFilterFactory,
    WithMultiEmptyCellsModelFactory,
    WithTwoFilterColumnsFactory,
    WithValuesAndEmptyFilterModelFactory,
    WithValuesFilterModelFactory,
} from '../../__tests__/data';
import { CloseFilterPanelOperation, OpenFilterPanelOperation } from '../../commands/operations/sheets-filter.operation';
import enUS from '../../locale/en-US';
import frFR from '../../locale/fr-FR';
import { FilterConditionItems } from '../../models/conditions';
import { ExtendCustomFilterOperator } from '../../models/extended-operators';
import { ISheetsGenerateFilterValuesService } from '../../worker/generate-filter-values.service';
import {
    ByColorsModel,
    ByConditionsModel,
    ByValuesModel,
    ISheetsFilterPanelService,
    SheetsFilterPanelService,
} from '../sheets-filter-panel.service';

const SetCellEditVisibleOperation: IOperation<IEditorBridgeServiceVisibleParam> = {
    id: 'sheet.operation.set-cell-edit-visible',
    type: CommandType.OPERATION,
    handler: () => {
        return true;
    },
};

function countLeafNodesByCheckedStatus(
    items: IFilterByValueWithTreeItem[],
    checkedStatus: boolean
): number {
    let count = 0;

    function traverse(node: IFilterByValueWithTreeItem) {
        if (node.leaf && node.checked === checkedStatus) {
            count++;
        }
        if (node.children) {
            node.children.forEach(traverse);
        }
    }

    items.forEach(traverse);
    return count;
}

function getAllLeafNodes(
    items: IFilterByValueWithTreeItem[]
): IFilterByValueWithTreeItem[] {
    const leafNodes: IFilterByValueWithTreeItem[] = [];

    function traverse(node: IFilterByValueWithTreeItem) {
        if (node.leaf) {
            leafNodes.push(node);
        }
        if (node.children) {
            node.children.forEach(traverse);
        }
    }

    items.forEach(traverse);
    return leafNodes;
}

function createSheetsFilterPanelServiceTestBed(workbookData: IWorkbookData) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector);

    class SheetsFilterPanelTestPlugin extends Plugin {
        static override type = UniverInstanceType.UNIVER_SHEET;
        static override pluginName = 'sheets-filter-panel-test';

        constructor(_config: unknown, @Inject(Injector) protected readonly _injector: Injector) {
            super();
        }

        override onStarting(): void {
            this._injector.add([ISheetsFilterPanelService, { useClass: SheetsFilterPanelService }]);
        }
    }

    get(LocaleService).load({ [LocaleType.EN_US]: enUS });
    get(LocaleService).setLocale(LocaleType.EN_US);
    get(LocaleService).setDirection('ltr');

    univer.registerPlugin(UniverSheetsFilterPlugin);
    univer.registerPlugin(SheetsFilterPanelTestPlugin);

    univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, workbookData);

    const commandService = get(ICommandService);

    [
        OpenFilterPanelOperation,
        CloseFilterPanelOperation,
        SetCellEditVisibleOperation,
    ].forEach((command) => commandService.registerCommand(command));

    return { univer, get };
}

describe('test "SheetsFilterPanelService"', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;
    let sheetsFilterService: SheetsFilterService;
    let sheetsFilterPanelService: ISheetsFilterPanelService;

    function prepare(workbookData: IWorkbookData) {
        const testBed = createSheetsFilterPanelServiceTestBed(workbookData);

        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        sheetsFilterService = get(SheetsFilterService);
        sheetsFilterPanelService = get(ISheetsFilterPanelService);
    }

    afterEach(() => {
        univer.dispose();
    });

    it('routes criteria through the supplied committer across filter modes without changing the public filter', async () => {
        prepare(WithValuesFilterModelFactory());
        const filterModel = sheetsFilterService.activeFilterModel!;
        const before = filterModel.getFilterColumn(0)?.getColumnData();
        const applyCriteria = vitest.fn().mockResolvedValue(false);
        sheetsFilterPanelService.setupCol(filterModel, 0, { applyCriteria });
        await awaitTime(0);
        const valuesModel = sheetsFilterPanelService.filterByModel!;
        expect(await valuesModel.clear()).toBe(false);
        expect(sheetsFilterPanelService.filterByModel).toBe(valuesModel);
        sheetsFilterPanelService.changeFilterBy(FilterBy.CONDITIONS);
        expect(await sheetsFilterPanelService.filterByModel!.apply()).toBe(false);
        sheetsFilterPanelService.changeFilterBy(FilterBy.COLORS);
        await awaitTime(0);
        expect(await sheetsFilterPanelService.filterByModel!.clear()).toBe(false);
        expect(applyCriteria).toHaveBeenCalledTimes(3);
        expect(applyCriteria).toHaveBeenLastCalledWith({ unitId: 'test', subUnitId: 'sheet1', col: 0, criteria: null });
        expect(filterModel.getFilterColumn(0)?.getColumnData()).toEqual(before);
        sheetsFilterPanelService.terminate();
        expect(await valuesModel.apply()).toBe(false);
    });

    it('retains embedded input when a structural change moves its captured column', async () => {
        prepare(WithValuesFilterModelFactory());
        const filterModel = sheetsFilterService.activeFilterModel!;
        const applyCriteria = vitest.fn().mockResolvedValue(false);
        sheetsFilterPanelService.setupCol(filterModel, 0, { applyCriteria });
        sheetsFilterPanelService.changeFilterBy(FilterBy.CONDITIONS);
        const model = sheetsFilterPanelService.filterByModel!;
        expect(commandService.syncExecuteCommand(InsertColMutation.id, {
            unitId: 'test',
            subUnitId: 'sheet1',
            range: { startRow: 0, endRow: 999, startColumn: 0, endColumn: 0 },
        } as IInsertColMutationParams)).toBe(true);
        expect(sheetsFilterPanelService.filterByModel).toBe(model);
        expect(await model.apply()).toBe(false);
        expect(applyCriteria).toHaveBeenCalledWith(expect.objectContaining({ col: 0 }));
    });

    it('does not install an asynchronously created model after closing or switching modes', async () => {
        prepare(WithValuesFilterModelFactory());
        const filterModel = sheetsFilterService.activeFilterModel!;
        sheetsFilterPanelService.setupCol(filterModel, 0);
        sheetsFilterPanelService.changeFilterBy(FilterBy.CONDITIONS);
        const conditions = sheetsFilterPanelService.filterByModel;
        await awaitTime(0);
        expect(sheetsFilterPanelService.filterByModel).toBe(conditions);
        sheetsFilterPanelService.changeFilterBy(FilterBy.VALUES);
        sheetsFilterPanelService.terminate();
        await awaitTime(0);
        expect(sheetsFilterPanelService.filterByModel).toBeNull();
    });

    it('applies a month group without expanding current literals or inferring all', async () => {
        prepare(withDateGroups());
        const filterModel = sheetsFilterService.activeFilterModel!;
        sheetsFilterPanelService.setupCol(filterModel, 0);
        await awaitTime(0);
        const model = sheetsFilterPanelService.filterByModel as ByValuesModel;
        model.onCheckAllToggled(false);
        model.onFilterCheckToggled({ key: 'date:month:2024-1' } as IFilterByValueWithTreeItem);
        const locale = get(LocaleService);
        locale.load({ [LocaleType.FR_FR]: frFR });
        locale.setLocale(LocaleType.FR_FR);
        locale.setDirection('ltr');
        const month = model.rawFilterItems[0].children![0];
        const hour = month.children![0].children![0];
        const minute = hour.children![0];
        expect([month.title, hour.title, minute.title, minute.children![0].title]).toEqual([
            'Jan',
            'Heure 0',
            'Minute 0',
            'Seconde 0',
        ]);
        expect(await model.apply()).toBe(true);
        expect(filterModel.getFilterColumn(0)!.getColumnData().filters).toEqual({
            dateGroupItems: [{ dateTimeGrouping: 'month', year: 2024, month: 1 }],
        });
        expect([...filterModel.filteredOutRows]).toEqual([3]);
    });

    it('preserves original groups on search and unchanged confirmation, including zero-member groups', async () => {
        const groups: IDateGroupItem[] = [
            { dateTimeGrouping: 'month', year: 2024, month: 1 },
            { dateTimeGrouping: 'month', year: 2030, month: 3 },
        ];
        prepare(withDateGroups(groups));
        const filterModel = sheetsFilterService.activeFilterModel!;
        const before = filterModel.getFilterColumn(0)!.getColumnData();
        sheetsFilterPanelService.setupCol(filterModel, 0);
        await awaitTime(0);
        const model = sheetsFilterPanelService.filterByModel as ByValuesModel;
        model.setSearchString('no matching data');
        expect(await model.apply()).toBe(true);
        expect(filterModel.getFilterColumn(0)!.getColumnData()).toEqual(before);
        model.setSearchString('');
        model.onCheckAllToggled(false);
        sheetsFilterPanelService.terminate();
        expect(filterModel.getFilterColumn(0)!.getColumnData()).toEqual(before);
        expect(await model.apply()).toBe(false);
    });

    it('opens supported and unsupported columns with cached visibility and permits clearing the imported calendar', async () => {
        const data = withDateGroups();
        data.sheets.sheet1.cellData![1][1] = { v: 'Visible' };
        data.sheets.sheet1.cellData![2][1] = { v: 'Hidden', s: { bg: { rgb: '#ff0000' } } };
        data.sheets.sheet1.cellData![3][1] = { v: 'Hidden' };
        const unsupported = {
            colId: 0,
            filters: {
                dateGroupItems: [{ dateTimeGrouping: 'month', year: 2024, month: 1 }],
                calendarType: 'hijri',
            },
        };
        data.resources = [{ name: SHEET_FILTER_SNAPSHOT_ID, data: JSON.stringify({ sheet1: {
            ref: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 1 },
            filterColumns: [unsupported, { colId: 1, filters: { filters: ['Visible'] } }],
            cachedFilteredOut: [2, 3],
        } }) }];
        prepare(data);
        const filterModel = sheetsFilterService.activeFilterModel!;
        sheetsFilterPanelService.setupCol(filterModel, 1);
        await awaitTime(0);
        const supported = sheetsFilterPanelService.filterByModel as ByValuesModel;
        expect(supported.rawFilterItems.map((item) => item.title)).toEqual(['Visible']);
        sheetsFilterPanelService.changeFilterBy(FilterBy.COLORS);
        await awaitTime(0);
        const colors = sheetsFilterPanelService.filterByModel as ByColorsModel;
        expect(colors.cellFillColors).toEqual([{ color: null, checked: false }]);
        expect(await colors.clear()).toBe(true);
        expect(filterModel.getFilterColumn(0)!.getColumnData()).toEqual(unsupported);
        expect([...filterModel.filteredOutRows]).toEqual([2, 3]);

        sheetsFilterPanelService.setupCol(filterModel, 0);
        await awaitTime(0);
        const imported = sheetsFilterPanelService.filterByModel as ByValuesModel;
        expect(imported.isDateGroupReadOnly).toBe(true);
        expect(await imported.clear()).toBe(true);
        expect(filterModel.getFilterColumn(0)).toBeNull();
        expect([...filterModel.filteredOutRows]).toEqual([]);
    });

    it('ignores candidate RPC results after switching the source or closing the panel', async () => {
        prepare(WithValuesFilterModelFactory());
        const requests: { params: IGenerateFilterValuesParams; resolve: (value: IGeneratedFilterValues) => void }[] = [];
        univer.__getInjector().add([ISheetsGenerateFilterValuesService, { useValue: {
            getFilterValues: (params: IGenerateFilterValuesParams) => new Promise<IGeneratedFilterValues>((resolve) => requests.push({ params, resolve })),
        } }]);
        const filterModel = sheetsFilterService.activeFilterModel!;
        sheetsFilterPanelService.setupCol(filterModel, 0);
        sheetsFilterPanelService.setupCol(filterModel, 1);
        requests[1].resolve({ sourceVersion: requests[1].params.sourceVersion, dateGroupCandidates: [
            { key: 'value:latest', literal: 'latest', count: 1, hasData: true },
        ] });
        await awaitTime(0);
        const latest = sheetsFilterPanelService.filterByModel as ByValuesModel;
        expect(latest.col).toBe(1);
        expect(latest.rawFilterItems[0].title).toBe('latest');
        requests[0].resolve({ sourceVersion: requests[0].params.sourceVersion, dateGroupCandidates: [] });
        await awaitTime(0);
        expect(sheetsFilterPanelService.filterByModel).toBe(latest);
        sheetsFilterPanelService.setupCol(filterModel, 0);
        sheetsFilterPanelService.terminate();
        requests[2].resolve({ sourceVersion: requests[2].params.sourceVersion, dateGroupCandidates: [] });
        await awaitTime(0);
        expect(sheetsFilterPanelService.filterByModel).toBeNull();
    });

    it('limits search ancestor toggles to the matching month and replaces hidden selections only explicitly', async () => {
        vitest.useFakeTimers();
        try {
            prepare(withDateGroups([
                { dateTimeGrouping: 'month', year: 2024, month: 1 },
                { dateTimeGrouping: 'month', year: 2030, month: 3 },
            ]));
            const filterModel = sheetsFilterService.activeFilterModel!;
            sheetsFilterPanelService.setupCol(filterModel, 0);
            await tick();
            const model = sheetsFilterPanelService.filterByModel as ByValuesModel;
            model.setSearchString('January');
            await tick(600);
            model.onFilterCheckToggled({ key: 'date:year:2024' } as IFilterByValueWithTreeItem);
            model.onCheckAllToggled(true);
            model.applySearchSelection(false);
            expect(await model.apply()).toBe(true);
            expect(filterModel.getFilterColumn(0)!.getColumnData().filters).toEqual({
                dateGroupItems: [{ dateTimeGrouping: 'month', year: 2024, month: 1 }],
            });
            expect([...filterModel.filteredOutRows]).toEqual([3]);
        } finally {
            vitest.useRealTimers();
        }
    });

    it('distinguishes an explicitly empty positive selection from clearing the column filter', async () => {
        prepare(withDateGroups());
        const filterModel = sheetsFilterService.activeFilterModel!;
        sheetsFilterPanelService.setupCol(filterModel, 0);
        await awaitTime(0);
        const model = sheetsFilterPanelService.filterByModel as ByValuesModel;
        model.onCheckAllToggled(false);
        expect(await model.apply()).toBe(true);
        expect([...filterModel.filteredOutRows]).toEqual([1, 2, 3]);
        expect(filterModel.getFilterColumn(0)).not.toBeNull();
        model.onCheckAllToggled(true);
        expect(await model.apply()).toBe(true);
        expect(filterModel.getFilterColumn(0)).toBeNull();
        expect([...filterModel.filteredOutRows]).toEqual([]);
    });

    describe('test filter by conditions', () => {
        describe('test initialization behavior', () => {
            it('should initialize by conditional model when the filter column is by custom filters', () => {
                prepare(WithCustomFilterModelFactory());

                expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    col: 0,
                } as IOpenFilterPanelOperationParams)).toBe(true);

                expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.CONDITIONS);
                const filterByModel = sheetsFilterPanelService.filterByModel as ByConditionsModel;
                expect(filterByModel instanceof ByConditionsModel).toBeTruthy();
                expect(filterByModel.conditionItem.operator).toBe(FilterConditionItems.GREATER_THAN.operator);
                expect(filterByModel.filterConditionFormParams).toEqual({ operator1: CustomFilterOperator.GREATER_THAN, val1: '123' });
            });
        });

        describe('test behavior when changing the primary operator', () => {
            it('should update the filter condition item when the primary operator changes', () => {
                prepare(WithCustomFilterModelFactory());

                expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    col: 0,
                } as IOpenFilterPanelOperationParams)).toBe(true);

                const filterByModel = sheetsFilterPanelService.filterByModel as ByConditionsModel;

                filterByModel.onPrimaryConditionChange(ExtendCustomFilterOperator.BETWEEN);
                expect(filterByModel.conditionItem.operator).toBe(FilterConditionItems.BETWEEN.operator);
                expect(filterByModel.filterConditionFormParams).toEqual({
                    and: true,
                    operator1: CustomFilterOperator.GREATER_THAN_OR_EQUAL,
                    val1: '',
                    operator2: CustomFilterOperator.LESS_THAN_OR_EQUAL,
                    val2: '',
                } as IFilterConditionFormParams);

                filterByModel.onPrimaryConditionChange(ExtendCustomFilterOperator.ENDS_WITH);
                expect(filterByModel.conditionItem.operator).toBe(FilterConditionItems.ENDS_WITH.operator);
                expect(filterByModel.filterConditionFormParams).toEqual({
                    operator1: ExtendCustomFilterOperator.ENDS_WITH,
                    val1: '',
                } as IFilterConditionFormParams);
            });
        });

        describe('test behavior when changing the secondary operators', () => {
            it('should update primary operator when the secondary operator changes (in some conditions)', () => {
                prepare(WithCustomFilterModelFactory());

                expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    col: 0,
                } as IOpenFilterPanelOperationParams)).toBe(true);

                const filterByModel = sheetsFilterPanelService.filterByModel as ByConditionsModel;

                filterByModel.onConditionFormChange({ operator1: ExtendCustomFilterOperator.DOES_NOT_CONTAIN });
                expect(filterByModel.conditionItem.operator).toBe(FilterConditionItems.DOES_NOT_CONTAIN.operator);
                expect(filterByModel.filterConditionFormParams).toEqual({
                    operator1: ExtendCustomFilterOperator.DOES_NOT_CONTAIN,
                    val1: '123',
                } as IFilterConditionFormParams);

                filterByModel.onPrimaryConditionChange(ExtendCustomFilterOperator.BETWEEN);
                filterByModel.onConditionFormChange({ operator1: ExtendCustomFilterOperator.ENDS_WITH });
                expect(filterByModel.conditionItem.operator).toBe(FilterConditionItems.CUSTOM.operator);
                expect(filterByModel.filterConditionFormParams).toEqual({
                    and: true,
                    operator1: ExtendCustomFilterOperator.ENDS_WITH,
                    val1: '',
                    operator2: CustomFilterOperator.LESS_THAN_OR_EQUAL,
                    val2: '',
                } as IFilterConditionFormParams);
            });
        });

        it('should execute command when "apply" is called', async () => {
            prepare(WithCustomFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBe(true);

            const filterByModel = sheetsFilterPanelService.filterByModel as ByConditionsModel;
            filterByModel.onConditionFormChange({ val1: '5' });
            expect(await filterByModel.apply());

            const filterModel = sheetsFilterService.activeFilterModel;
            expect(filterModel!.filteredOutRows).toEqual(new Set([1, 2, 3, 4, 5]));
        });
    });

    describe('test filter type switching and color filters', () => {
        beforeEach(() => {
            vitest.useFakeTimers();
        });

        afterEach(() => {
            vitest.useRealTimers();
        });

        it('should switch the active panel model by filter type for the same filter column', async () => {
            prepare(WithValuesFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBe(true);
            await tick();

            expect(sheetsFilterPanelService.filterModel).toBe(sheetsFilterService.activeFilterModel);
            expect(sheetsFilterPanelService.col).toBe(0);
            expect(sheetsFilterPanelService.filterByModel).toBeInstanceOf(ByValuesModel);

            expect(sheetsFilterPanelService.changeFilterBy(FilterBy.CONDITIONS)).toBe(true);
            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.CONDITIONS);
            expect(sheetsFilterPanelService.filterByModel).toBeInstanceOf(ByConditionsModel);

            expect(sheetsFilterPanelService.changeFilterBy(FilterBy.COLORS)).toBe(true);
            await tick();
            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.COLORS);
            expect(sheetsFilterPanelService.filterByModel).toBeInstanceOf(ByColorsModel);

            expect(sheetsFilterPanelService.changeFilterBy(FilterBy.VALUES)).toBe(true);
            await tick();
            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.VALUES);
            expect(sheetsFilterPanelService.filterByModel).toBeInstanceOf(ByValuesModel);
        });

        it('should build and apply color filter options from cell fill and text colors', async () => {
            prepare(WithColorFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBe(true);
            expect(sheetsFilterPanelService.changeFilterBy(FilterBy.COLORS)).toBe(true);
            await tick();

            const filterByModel = sheetsFilterPanelService.filterByModel as ByColorsModel;
            expect(filterByModel).toBeInstanceOf(ByColorsModel);
            expect(filterByModel.cellFillColors).toEqual([
                { color: 'rgb(255,0,0)', checked: false },
                { color: null, checked: false },
            ]);
            expect(filterByModel.cellTextColors).toEqual([
                { color: 'rgb(0,0,0)', checked: false },
                { color: 'rgb(0,0,255)', checked: false },
            ]);

            filterByModel.onFilterCheckToggled({ color: 'rgb(255,0,0)', checked: false });
            expect(filterByModel.cellFillColors).toEqual([
                { color: 'rgb(255,0,0)', checked: true },
                { color: null, checked: false },
            ]);

            expect(await filterByModel.apply()).toBe(true);
            expect(sheetsFilterService.activeFilterModel!.getFilterColumn(0)!.getColumnData().colorFilters).toEqual({
                cellFillColors: ['rgb(255,0,0)'],
            });

            filterByModel.onFilterCheckToggled({ color: 'rgb(0,0,255)', checked: false }, false);
            expect(filterByModel.cellFillColors).toEqual([
                { color: 'rgb(255,0,0)', checked: false },
                { color: null, checked: false },
            ]);
            expect(filterByModel.cellTextColors).toEqual([
                { color: 'rgb(0,0,0)', checked: false },
                { color: 'rgb(0,0,255)', checked: true },
            ]);

            expect(await filterByModel.apply()).toBe(true);
            expect(sheetsFilterService.activeFilterModel!.getFilterColumn(0)!.getColumnData().colorFilters).toEqual({
                cellTextColors: ['rgb(0,0,255)'],
            });

            filterByModel.onFilterCheckToggled({ color: 'rgb(0,0,255)', checked: true }, false);
            expect(await filterByModel.apply()).toBe(true);
            expect(sheetsFilterService.activeFilterModel!.getFilterColumn(0)).toBeNull();
        });

        it('should keep the panel target column aligned when columns are inserted before the filter header', async () => {
            prepare(WithValuesFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBe(true);
            await tick();

            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            expect(filterByModel.col).toBe(0);

            expect(commandService.syncExecuteCommand(InsertColMutation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                range: {
                    startRow: 0,
                    endRow: 999,
                    startColumn: 0,
                    endColumn: 0,
                },
            } as IInsertColMutationParams)).toBe(true);

            expect(filterByModel.col).toBe(1);
            sheetsFilterPanelService.changeFilterBy(FilterBy.CONDITIONS);
            expect((sheetsFilterPanelService.filterByModel as ByConditionsModel).col).toBe(1);
        });
    });

    describe('test filter by values', () => {
        beforeEach(() => {
            vitest.useFakeTimers();
        });

        afterEach(() => {
            vitest.useRealTimers();
        });

        it('should initialize by filters when the filter column holds "filters"', async () => {
            prepare(WithValuesFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBeTruthy();
            await tick();

            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.VALUES);
            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            expect(filterByModel instanceof ByValuesModel).toBeTruthy();
            expect(countLeafNodesByCheckedStatus(filterByModel.filterItems, true)).toBe(10);
            expect(filterByModel.filterItems[0].group).toEqual({ dateTimeGrouping: 'year', year: 2022 });
        });

        it('should initialize with blank content', async () => {
            prepare(WithValuesAndEmptyFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBeTruthy();
            await tick();

            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.VALUES);
            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            expect(filterByModel instanceof ByValuesModel).toBeTruthy();
            expect(getAllLeafNodes(filterByModel.filterItems).filter((item) => item.checked).map((item) => item.title).sort())
                .toEqual(['(empty)', '1']);
        });

        it('should count empty cells', async () => {
            prepare(WithMultiEmptyCellsModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBeTruthy();
            await tick();

            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.VALUES);
            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            expect(filterByModel instanceof ByValuesModel).toBeTruthy();
            const filterItems = filterByModel.filterItems;
            const emptyItem = filterItems.find((item) => item.key === 'value:empty');
            expect(emptyItem).toMatchObject({
                title: '(empty)',
                count: 4,
                leaf: true,
                checked: true,
                key: 'value:empty',
            });
        });

        it('should filter out the items from the panel if its row is already filtered out by other column', async () => {
            prepare(WithTwoFilterColumnsFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 1,
            } as IOpenFilterPanelOperationParams)).toBeTruthy();
            await tick();

            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.VALUES);
            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            expect(filterByModel instanceof ByValuesModel).toBeTruthy();
            const filterItems = filterByModel.filterItems;
            expect(filterItems.map(({ title, count, checked }) => ({ title, count, checked })).sort((a, b) => a.title.localeCompare(b.title))).toEqual([
                {
                    title: 'a',
                    checked: true,
                    count: 1,
                },
                {
                    title: 'b',
                    checked: true,
                    count: 1,
                },
                {
                    title: 'c',
                    checked: true,
                    count: 1,
                },
                {
                    title: '(empty)',
                    count: 3,
                    checked: true,
                },
            ].sort((a, b) => a.title.localeCompare(b.title)));
        });

        it('merged cell should use value of the top left corner', async () => {
            prepare(WithMergedCellFilterFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 1,
            } as IOpenFilterPanelOperationParams)).toBeTruthy();
            await tick();

            expect(sheetsFilterPanelService.filterBy).toBe(FilterBy.VALUES);
            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            expect(filterByModel instanceof ByValuesModel).toBeTruthy();
            const filterItems = filterByModel.filterItems;
            expect(filterItems.map(({ title, count, checked }) => ({ title, count, checked })).sort((a, b) => a.title.localeCompare(b.title))).toEqual([
                {
                    title: '3',
                    checked: true,
                    count: 2,
                },
                {
                    title: 'e',
                    checked: true,
                    count: 1,
                },
                {
                    title: '(empty)',
                    count: 3,
                    checked: true,
                },
            ].sort((a, b) => a.title.localeCompare(b.title)));
        });

        it('should update the filter items when toggle checked status', async () => {
            prepare(WithValuesFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBe(true);
            await tick();

            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            filterByModel.onFilterOnly([filterByModel.filterItems.find((item) => item.title === 'Michael Jackson King of Pop')!.key]);
            expect(filterByModel.filterItems[0].checked).toBeFalsy();
            expect(filterByModel.filterItems[1].checked).toBeFalsy();
            expect(filterByModel.filterItems.find((item) => item.title === 'Michael Jackson King of Pop')!.checked).toBe(true);

            filterByModel.onCheckAllToggled(true);
            expect(countLeafNodesByCheckedStatus(filterByModel.filterItems, true)).toBe(10);

            filterByModel.onCheckAllToggled(false);
            expect(countLeafNodesByCheckedStatus(filterByModel.filterItems, true)).toBe(0);
        });

        it('should execute command when "apply" is called', async () => {
            prepare(WithValuesFilterModelFactory());

            expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                unitId: 'test',
                subUnitId: 'sheet1',
                col: 0,
            } as IOpenFilterPanelOperationParams)).toBe(true);
            await tick();

            const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;
            filterByModel.onFilterCheckToggled(filterByModel.filterItems[0]);
            expect(filterByModel.filterItems[0].checked).toBeFalsy();

            filterByModel.onFilterOnly([filterByModel.filterItems.find((item) => item.title === 'Michael Jackson King of Pop')!.key]);
            expect(await filterByModel.apply()).toBeTruthy();

            const filterModel = sheetsFilterService.activeFilterModel;
            expect(filterModel!.filteredOutRows).toEqual(new Set([1, 10, 2, 4, 5, 6, 7, 8, 9, 10]));
        });

        describe('with searching', async () => {
            // use fake timers
            // for performance reasons, search string are throttled to change the search results
            beforeEach(() => {
                vitest.useFakeTimers();
            });

            afterEach(() => {
                vitest.useRealTimers();
            });

            it('should update the filter items when searching', async () => {
                prepare(WithValuesFilterModelFactory());

                expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    col: 0,
                } as IOpenFilterPanelOperationParams)).toBe(true);
                await tick();

                const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;

                filterByModel.setSearchString('e');
                vitest.advanceTimersByTime(600);
                expect(filterByModel.filterItems.map((item) => item.title)).toEqual(['2022', 'Michael', 'Michael Jackson King of Pop']);
            });

            it('should toggle all applied to searched results', async () => {
                prepare(WithValuesFilterModelFactory());

                expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    col: 0,
                } as IOpenFilterPanelOperationParams)).toBe(true);
                await tick();

                const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;

                filterByModel.setSearchString('e');
                vitest.advanceTimersByTime(600);
                expect(filterByModel.filterItems.length).toBe(3);
                expect(getAllLeafNodes(filterByModel.filterItems).length).toBe(7);
                filterByModel.onCheckAllToggled(true);
                expect(countLeafNodesByCheckedStatus(filterByModel.filterItems, true)).toBe(7); // the original "1" should be checked as well
            });

            it('should filter only applied to searched results', async () => {
                prepare(WithValuesFilterModelFactory());

                expect(commandService.syncExecuteCommand(OpenFilterPanelOperation.id, {
                    unitId: 'test',
                    subUnitId: 'sheet1',
                    col: 0,
                } as IOpenFilterPanelOperationParams)).toBe(true);
                await tick();

                const filterByModel = sheetsFilterPanelService.filterByModel as ByValuesModel;

                filterByModel.setSearchString('e');
                vitest.advanceTimersByTime(600);
                expect(filterByModel.filterItems.length).toBe(3);
                filterByModel.onFilterOnly([filterByModel.filterItems[2].key]);
                expect(countLeafNodesByCheckedStatus(filterByModel.filterItems, true)).toBe(1); // the original "1" should be checked as well
            });
        });
    });
});

function tick(milliseconds: number = 0): Promise<void> {
    const result = awaitTime(milliseconds);
    vitest.advanceTimersByTime(milliseconds + 1);
    return result;
}

function WithColorFilterModelFactory(): IWorkbookData {
    return {
        id: 'test',
        sheetOrder: ['sheet1'],
        name: '',
        appVersion: '3.0.0-alpha',
        locale: LocaleType.ZH_CN,
        styles: {
            redFill: {
                bg: {
                    rgb: '#ff0000',
                },
            },
            blueText: {
                cl: {
                    rgb: '#0000ff',
                },
            },
        },
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                rowCount: 20,
                columnCount: 5,
                cellData: {
                    0: {
                        0: { v: 'Status' },
                    },
                    1: {
                        0: { v: 'Blocked', s: 'redFill' },
                    },
                    2: {
                        0: { v: 'Ready', s: 'blueText' },
                    },
                    3: {
                        0: { v: 'Backlog' },
                    },
                },
            },
        },
        resources: [
            {
                name: 'SHEET_FILTER_PLUGIN',
                data: JSON.stringify({
                    sheet1: {
                        ref: {
                            startRow: 0,
                            startColumn: 0,
                            endRow: 3,
                            endColumn: 0,
                        },
                        filterColumns: [],
                        cachedFilteredOut: [],
                    },
                }),
            },
        ],
    };
}

function withDateGroups(groups?: IDateGroupItem[]): IWorkbookData {
    const data = WithValuesFilterModelFactory();
    data.sheets.sheet1.cellData = {
        0: { 0: { v: 'Date' } },
        1: { 0: { v: 45292, s: { n: { pattern: 'yyyy-mm-dd' } } } },
        2: { 0: { v: 45293, s: { n: { pattern: 'yyyy-mm-dd' } } } },
        3: { 0: { v: 45323, s: { n: { pattern: 'yyyy-mm-dd' } } } },
    };
    data.resources = [{ name: SHEET_FILTER_SNAPSHOT_ID, data: JSON.stringify({ sheet1: {
        ref: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 0 },
        filterColumns: groups ? [{ colId: 0, filters: { dateGroupItems: groups } }] : [],
    } }) }];
    return data;
}
