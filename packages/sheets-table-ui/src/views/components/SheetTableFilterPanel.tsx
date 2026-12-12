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

import type { ISortRangeCommandParams } from '@univerjs/sheets-sort';
import type { ITableFilterItem } from '@univerjs/sheets-table';
import { generateRandomId, ICommandService, IPermissionService, IUndoRedoService, LocaleService } from '@univerjs/core';
import { ActionRow, Button, ButtonGroup, Segmented } from '@univerjs/design';
import {
    AscendingIcon,
    DeleteColumnDoubleIcon,
    DescendingIcon,
    LeftInsertColumnDoubleIcon,
    RightInsertColumnDoubleIcon,
} from '@univerjs/icons';
import { WorkbookEditablePermission } from '@univerjs/sheets';
import { SheetsSortService, SortRangeCommand, SortType } from '@univerjs/sheets-sort';
import {
    SetSheetTableSortStateCommand,
    SheetsTableSortStateEnum,
    SheetTableInsertColumnAtCommand,
    SheetTableRemoveColumnAtCommand,
    TableColumnFilterTypeEnum,
    TableDateCompareTypeEnum,
    TableManager,
} from '@univerjs/sheets-table';
import { SheetsUIPart } from '@univerjs/sheets-ui';
import {
    ComponentContainer,
    ILayoutService,
    useComponentsOfPart,
    useDependency,
    useObservable,
} from '@univerjs/ui';
import { useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import type { ITableFilterColorList } from '../../types';
import type { IConditionInfo } from './type';
import { SheetsTableComponentController } from '../../controllers/sheet-table-component.controller';
import { SheetsTableUiService } from '../../services/sheets-table-ui.service';
import { FilterByEnum } from '../../types';
import { SheetTableColorFilterPanel } from './SheetTableColorFilterPanel';
import { SheetTableConditionPanel } from './SheetTableConditionPanel';
import { SheetTableItemsFilterPanel } from './SheetTableItemsFilterPanel';
import { TableDateGroupFilterPanel } from './TableDateGroupFilterPanel';
import { getInitConditionInfo } from './util';

const FILTER_BY_OPTIONS: Array<{ label: LocaleKey; value: FilterByEnum }> = [
    { label: 'sheets-table-ui.filter.by-values', value: FilterByEnum.Items },
    { label: 'sheets-table-ui.filter.by-colors', value: FilterByEnum.Color },
    { label: 'sheets-table-ui.filter.by-conditions', value: FilterByEnum.Condition },
];

export function SheetTableFilterPanel() {
    const filterPanelEmbedPointPart = useComponentsOfPart(SheetsUIPart.FILTER_PANEL_EMBED_POINT);
    const localeService = useDependency(LocaleService);
    const layoutService = useDependency(ILayoutService);
    const filterByItems = FILTER_BY_OPTIONS.map((option) => ({ ...option, label: localeService.t(option.label) }));
    const tableUiService = useDependency(SheetsTableUiService);
    const tableManager = useDependency(TableManager);
    const commandService = useDependency(ICommandService);
    const permissionService = useDependency(IPermissionService);
    const undoRedoService = useDependency(IUndoRedoService);
    const sortService = useDependency(SheetsSortService);
    useObservable(sortService.sortGuardsChanged$);
    const sheetsTableComponentController = useDependency(SheetsTableComponentController);

    const tableFilterPanelInfo = sheetsTableComponentController.getCurrentTableFilterInfo()!;
    const panelProps = tableUiService.getTableFilterPanelInitProps(
        tableFilterPanelInfo.unitId,
        tableFilterPanelInfo.subUnitId,
        tableFilterPanelInfo.tableId,
        tableFilterPanelInfo.column
    );

    const { unitId, subUnitId, tableId, tableFilter, currentFilterBy, columnIndex } = panelProps;

    const { data } = tableUiService.getTableFilterItems(unitId, subUnitId, tableId, columnIndex);
    const checkedItems = tableUiService.getTableFilterCheckedItems(unitId, tableId, columnIndex);

    const [checkedItemSet, setCheckedItemSet] = useState<Set<string>>(() => new Set(
        tableFilter?.filterType === TableColumnFilterTypeEnum.manual || tableFilter?.filterType === TableColumnFilterTypeEnum.record
            ? checkedItems
            : data.map((item) => item.valueKey ?? item.title)
    ));
    const [selectAllRequested, setSelectAllRequested] = useState(false);
    const [dateDraft, setDateDraft] = useState(() => tableUiService.createDateGroupDraft(unitId, subUnitId, tableId, columnIndex));
    const [filterBy, setFilterBy] = useState(currentFilterBy || FilterByEnum.Items);

    const [conditionInfo, setConditionInfo] = useState<IConditionInfo>(() => {
        const tableFilter = panelProps.tableFilter;
        return getInitConditionInfo(tableFilter) as IConditionInfo;
    });
    const [colors, setColors] = useState<ITableFilterColorList>(
        () => tableUiService.getTableFilterColors(unitId, subUnitId, tableId, columnIndex)
    );

    const table = tableManager.getTable(unitId, tableId);
    if (!table) return null;

    const tableRange = table.getRange();
    const canSort = sortService.canSort({ unitId, subUnitId, range: table.getTableFilterRange() });
    const absoluteColumn = tableFilterPanelInfo.column;
    const canDeleteColumn = tableRange.endColumn > tableRange.startColumn;

    const closeDialog = (): void => {
        if (sheetsTableComponentController.getCurrentTableFilterInfo() === tableFilterPanelInfo) {
            sheetsTableComponentController.closeFilterPanel();
            layoutService.focus(unitId);
        }
    };
    const onCancel = () => {
        closeDialog();
    };

    const applySort = async (asc: boolean) => {
        const range = table.getTableFilterRange();
        const undoRedoGroup = undoRedoService.beginUndoRedoGroup(unitId, generateRandomId(), 'append');
        try {
            const success = await commandService.executeCommand<ISortRangeCommandParams>(SortRangeCommand.id, {
                unitId,
                subUnitId,
                range,
                orderRules: [{ colIndex: columnIndex + range.startColumn, type: asc ? SortType.ASC : SortType.DESC }],
                hasTitle: false,
            });
            if (!success) {
                return;
            }

            const sortStateSet = await commandService.executeCommand(SetSheetTableSortStateCommand.id, {
                unitId,
                tableId,
                sortInfo: {
                    columnIndex,
                    sortState: asc ? SheetsTableSortStateEnum.Asc : SheetsTableSortStateEnum.Desc,
                },
            });
            if (sortStateSet) {
                closeDialog();
            }
        } finally {
            undoRedoGroup.dispose();
        }
    };

    const insertColumn = async (side: 'left' | 'right') => {
        const success = await commandService.executeCommand(SheetTableInsertColumnAtCommand.id, {
            unitId,
            subUnitId,
            tableId,
            index: side === 'left' ? absoluteColumn : absoluteColumn + 1,
            count: 1,
        });
        if (success) {
            closeDialog();
        }
    };

    const deleteColumn = async () => {
        if (!canDeleteColumn) {
            return;
        }

        const success = await commandService.executeCommand(SheetTableRemoveColumnAtCommand.id, {
            unitId,
            subUnitId,
            tableId,
            index: absoluteColumn,
            count: 1,
        });
        if (success) {
            closeDialog();
        }
    };

    const onApply = async () => {
        if (sheetsTableComponentController.getCurrentTableFilterInfo() !== tableFilterPanelInfo) {
            return;
        }
        let filter: ITableFilterItem | undefined;
        if (filterBy === FilterByEnum.Items) {
            filter = dateDraft.legacyExclude
                ? tableUiService.createItemFilter(
                    unitId,
                    tableId,
                    columnIndex,
                    tableUiService.getTableFilterItems(unitId, subUnitId, tableId, columnIndex),
                    checkedItemSet,
                    selectAllRequested
                )
                : tableUiService.serializeDateGroupDraft(dateDraft);
            if (!dateDraft.legacyExclude && !dateDraft.reselected && !dateDraft.selection.dirty && currentFilterBy === FilterByEnum.Items) {
                closeDialog();
                return;
            }
        } else if (filterBy === FilterByEnum.Color) {
            const cellFillColors = colors.cellFillColors.filter((item) => item.checked).map((item) => item.color);
            const cellTextColors = colors.cellTextColors.filter((item) => item.checked).map((item) => item.color);
            if (cellFillColors.length) {
                filter = { filterType: TableColumnFilterTypeEnum.color, cellFillColors };
            } else if (cellTextColors.length) {
                filter = { filterType: TableColumnFilterTypeEnum.color, cellTextColors };
            }
        } else {
            let filterInfo;
            if (conditionInfo.compare === TableDateCompareTypeEnum.Quarter || conditionInfo.compare === TableDateCompareTypeEnum.Month) {
                filterInfo = {
                    conditionType: conditionInfo.type,
                    compareType: Object.values(conditionInfo.info)[0],
                };
            } else {
                filterInfo = {
                    conditionType: conditionInfo.type,
                    compareType: conditionInfo.compare,
                    expectedValue: Object.values(conditionInfo.info)[0],
                };
            }
            filter = {
                filterType: TableColumnFilterTypeEnum.condition,
                // @ts-ignore
                filterInfo,
            };
        }
        const success = await tableUiService.setTableFilter(unitId, tableId, columnIndex, filter);
        if (success) {
            closeDialog();
        }
    };
    const onClearFilter = async () => {
        const success = await tableUiService.setTableFilter(unitId, tableId, columnIndex, undefined);
        if (success) {
            closeDialog();
        }
    };

    const workbookEditableId = new WorkbookEditablePermission(unitId).id;
    const editable = permissionService.getPermissionPoint(workbookEditableId)?.value;

    return (
        <div
            role="dialog"
            aria-label={localeService.t<LocaleKey>('sheets-table-ui.filter.title')}
            onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.stopPropagation();
                    closeDialog();
                }
            }}
            className={`
              univer-box-border univer-flex univer-max-h-[calc(100vh-1rem)] univer-w-[400px]
              univer-max-w-[calc(100vw-1rem)] univer-flex-col univer-overflow-auto univer-rounded-md univer-bg-gray-0
              univer-p-4 univer-shadow-md
              dark:!univer-border-gray-600 dark:!univer-bg-gray-700
            `}
        >
            <ComponentContainer
                components={filterPanelEmbedPointPart}
                sharedProps={{ range: tableRange, colIndex: absoluteColumn, unitId, subUnitId, tableId, onClose: closeDialog }}
            />
            {editable && (
                <>
                    <div
                        className={`
                          -univer-mx-4 -univer-mt-2 univer-mb-3 univer-border-0 univer-border-b univer-border-solid
                          univer-border-gray-200 univer-py-1
                        `}
                    >
                        <button
                            type="button"
                            className={`
                              univer-box-border univer-flex univer-h-10 univer-w-full univer-cursor-pointer
                              univer-items-center univer-gap-3 univer-border-none univer-bg-transparent univer-px-4
                              univer-text-start univer-text-sm univer-text-gray-900
                              hover:univer-bg-gray-100
                              disabled:univer-cursor-not-allowed disabled:univer-text-gray-400
                              dark:!univer-text-gray-0
                              dark:hover:!univer-bg-gray-600
                            `}
                            onClick={() => insertColumn('left').catch(() => undefined)}
                        >
                            <LeftInsertColumnDoubleIcon className="univer-size-5" extend={{ colorChannel1: 'var(--univer-primary-600)' }} />
                            <span>{localeService.t<LocaleKey>('sheets-table-ui.columnMenu.insert-left')}</span>
                        </button>
                        <button
                            type="button"
                            className={`
                              univer-box-border univer-flex univer-h-10 univer-w-full univer-cursor-pointer
                              univer-items-center univer-gap-3 univer-border-none univer-bg-transparent univer-px-4
                              univer-text-start univer-text-sm univer-text-gray-900
                              hover:univer-bg-gray-100
                              disabled:univer-cursor-not-allowed disabled:univer-text-gray-400
                              dark:!univer-text-gray-0
                              dark:hover:!univer-bg-gray-600
                            `}
                            onClick={() => insertColumn('right').catch(() => undefined)}
                        >
                            <RightInsertColumnDoubleIcon className="univer-size-5" extend={{ colorChannel1: 'var(--univer-primary-600)' }} />
                            <span>{localeService.t<LocaleKey>('sheets-table-ui.columnMenu.insert-right')}</span>
                        </button>
                        <button
                            type="button"
                            className={`
                              univer-box-border univer-flex univer-h-10 univer-w-full univer-cursor-pointer
                              univer-items-center univer-gap-3 univer-border-none univer-bg-transparent univer-px-4
                              univer-text-start univer-text-sm univer-text-gray-900
                              hover:univer-bg-gray-100
                              disabled:univer-cursor-not-allowed disabled:univer-text-gray-400
                              dark:!univer-text-gray-0
                              dark:hover:!univer-bg-gray-600
                            `}
                            disabled={!canDeleteColumn}
                            onClick={() => deleteColumn().catch(() => undefined)}
                        >
                            <DeleteColumnDoubleIcon className="univer-size-5" extend={{ colorChannel1: 'var(--univer-primary-600)' }} />
                            <span>{localeService.t<LocaleKey>('sheets-table-ui.columnMenu.delete')}</span>
                        </button>
                    </div>
                    <div className="univer-mb-3 univer-flex">
                        <ButtonGroup className="univer-mb-3 !univer-flex univer-w-full">
                            <Button className="univer-w-1/2" disabled={!canSort} onClick={() => applySort(true).catch(() => undefined)}>
                                <AscendingIcon className="univer-mr-1" />
                                {localeService.t<LocaleKey>('sheets-table-ui.sort.sort-asc')}
                            </Button>
                            <Button className="univer-w-1/2" disabled={!canSort} onClick={() => applySort(false).catch(() => undefined)}>
                                <DescendingIcon className="univer-mr-1" />
                                {localeService.t<LocaleKey>('sheets-table-ui.sort.sort-desc')}
                            </Button>
                        </ButtonGroup>
                    </div>
                </>
            )}
            <div className="univer-w-full">
                <Segmented
                    value={filterBy}
                    items={filterByItems}
                    onChange={(value) => setFilterBy(value as FilterByEnum)}
                />
            </div>
            <div className="univer-z-10 univer-h-60">
                <div className="univer-mt-3 univer-size-full">
                    {filterBy === FilterByEnum.Items && (
                        <TableDateGroupFilterPanel draft={dateDraft} onChange={setDateDraft}>
                            <SheetTableItemsFilterPanel
                                tableFilter={tableFilter}
                                unitId={unitId}
                                subUnitId={subUnitId}
                                tableId={tableId}
                                columnIndex={columnIndex}
                                checkedItemSet={checkedItemSet}
                                setCheckedItemSet={setCheckedItemSet}
                                onSelectAllChange={setSelectAllRequested}
                                onItemChange={() => setSelectAllRequested(false)}
                            />
                        </TableDateGroupFilterPanel>
                    )}
                    {filterBy === FilterByEnum.Color && (
                        <SheetTableColorFilterPanel colors={colors} onChange={setColors} />
                    )}
                    {filterBy === FilterByEnum.Condition && (
                        <SheetTableConditionPanel
                            tableFilter={tableFilter}
                            unitId={unitId}
                            subUnitId={subUnitId}
                            tableId={tableId}
                            columnIndex={columnIndex}
                            conditionInfo={conditionInfo}
                            onChange={setConditionInfo}
                        />
                    )}
                </div>
            </div>
            <ActionRow
                className={`
                  univer-mt-4 univer-inline-flex univer-flex-shrink-0 univer-flex-grow-0 univer-flex-nowrap
                  univer-justify-between univer-gap-6 univer-overflow-hidden
                `}
            >
                <Button
                    disabled={tableFilter === undefined}
                    onClick={() => onClearFilter().catch(() => undefined)}
                >
                    {localeService.t<LocaleKey>('sheets-table-ui.filter.clear-filter')}
                </Button>
                <ActionRow className="univer-flex univer-flex-1 univer-gap-x-2">
                    <Button onClick={onCancel}>{localeService.t<LocaleKey>('sheets-table-ui.filter.cancel')}</Button>
                    <Button variant="primary" onClick={() => onApply().catch(() => undefined)}>
                        {localeService.t<LocaleKey>('sheets-table-ui.filter.confirm')}
                    </Button>
                </ActionRow>
            </ActionRow>
        </div>
    );
}
