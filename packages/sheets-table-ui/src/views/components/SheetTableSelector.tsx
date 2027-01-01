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

import { IUniverInstanceService, LocaleService, Rectangle } from '@univerjs/core';
import { ActionRow, Button } from '@univerjs/design';
import { deserializeRangeWithSheet, serializeRange } from '@univerjs/engine-formula';
import { getSheetCommandTarget } from '@univerjs/sheets';
import { RangeSelector } from '@univerjs/sheets-formula-ui';
import { hasTableDataRows, TableManager } from '@univerjs/sheets-table';
import { useDependency } from '@univerjs/ui';
import { useState } from 'react';
import type { ITableSelectionInfo } from '../../commands/operations/open-table-selector.operation';
import type { LocaleKey } from '../../locale/types';

export interface ISheetTableSelectorProps extends ITableSelectionInfo {
    onConfirm: (info: ITableSelectionInfo) => void;
    onCancel: () => void;
    ActionRowComponent?: typeof ActionRow;
}

export const SheetTableSelector = (props: ISheetTableSelectorProps) => {
    const { unitId, subUnitId, range, onCancel, onConfirm, tableId, ActionRowComponent = ActionRow } = props;

    const tableManager = useDependency(TableManager);
    const [selectedRange, setSelectedRange] = useState(range);
    const [rangeError, setRangeError] = useState('');
    const localeService = useDependency(LocaleService);
    const univerInstanceService = useDependency(IUniverInstanceService);

    return (
        <>
            <RangeSelector
                maxRangeCount={1}
                unitId={unitId}
                subUnitId={subUnitId}
                initialValue={serializeRange(range)}
                onChange={(_, text) => {
                    const originValue = serializeRange(range);
                    const newRange = deserializeRangeWithSheet(text).range;
                    const target = getSheetCommandTarget(univerInstanceService, { unitId, subUnitId });
                    if (!target) {
                        return;
                    }
                    const worksheet = target.worksheet;
                    const merges = worksheet.getMergeData();
                    const hasOverlapWithMerge = merges.some((merge) => {
                        return Rectangle.intersects(newRange, merge);
                    });

                    if (hasOverlapWithMerge) {
                        setRangeError(localeService.t<LocaleKey>('sheets-table-ui.tableRangeWithMergeError'));
                        return;
                    }

                    const hasOverlapWithOtherTable = tableManager.getTablesBySubunitId(unitId, subUnitId).some((table) => {
                        if (table.getId() === tableId) {
                            return false;
                        }
                        const tableRange = table.getRange();
                        return Rectangle.intersects(newRange, tableRange);
                    });

                    if (hasOverlapWithOtherTable) {
                        setRangeError(localeService.t<LocaleKey>('sheets-table-ui.tableRangeWithOtherTableError'));
                        return;
                    }
                    const existingTable = tableId ? tableManager.getTableById(unitId, tableId) : undefined;
                    const showHeader = existingTable ? existingTable.isShowHeader() : true;
                    const showFooter = existingTable ? existingTable.isShowFooter() : false;
                    if (!hasTableDataRows(newRange, showHeader, showFooter)) {
                        setRangeError(localeService.t<LocaleKey>('sheets-table-ui.tableRangeSingleRowError'));
                        return;
                    }

                    if (originValue === text) {
                        return;
                    }

                    if (tableId) {
                        const table = tableManager.getTableById(unitId, tableId);
                        if (table) {
                            const oldRange = table.getRange();
                            if (Rectangle.intersects(newRange, oldRange) && oldRange.startRow === newRange.startRow) {
                                setSelectedRange(newRange);
                                setRangeError('');
                                onConfirm({
                                    unitId,
                                    subUnitId,
                                    range: newRange,
                                });
                                return;
                            } else {
                                setRangeError(localeService.t<LocaleKey>('sheets-table-ui.updateError'));
                                return;
                            }
                        }
                    }

                    setSelectedRange(newRange);
                    setRangeError('');
                }}
                supportAcrossSheet={false}
            />
            {rangeError && (
                <div className="univer-mt-1 univer-text-xs univer-text-red-500">
                    {rangeError}
                </div>
            )}

            <ActionRowComponent className="univer-mt-4 univer-flex univer-justify-end univer-gap-2">
                <Button onClick={onCancel}>{localeService.t<LocaleKey>('sheets-table-ui.cancel')}</Button>
                <Button
                    variant="primary"
                    onClick={() => {
                        if (rangeError) {
                            return;
                        }
                        onConfirm({
                            unitId,
                            subUnitId,
                            range: selectedRange,
                        });
                    }}
                >
                    {localeService.t<LocaleKey>('sheets-table-ui.confirm')}
                </Button>
            </ActionRowComponent>
        </>
    );
};
