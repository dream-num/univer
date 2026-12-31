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

import type { Workbook } from '@univerjs/core';
import { Disposable, Inject, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { ISheetRowFilteredService } from '@univerjs/engine-formula';
import {
    getSheetCommandTarget,
    SheetInterceptorService,
    ZebraCrossingCacheController,
} from '@univerjs/sheets';
import { filter, switchMap } from 'rxjs';
import { TableManager } from '../models/table-manager';

const EMPTY_ROW_SET: ReadonlySet<number> = new Set();

export class TableFilterController extends Disposable {
    private readonly _tableFilteredOutRows = new Map<string, Map<string, Set<number>>>();

    constructor(
        @Inject(TableManager) private _tableManager: TableManager,
        @Inject(SheetInterceptorService) private readonly _sheetInterceptorService: SheetInterceptorService,
        @Inject(IUniverInstanceService) private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(ISheetRowFilteredService) private readonly _sheetRowFilteredService: ISheetRowFilteredService,
        @Inject(ZebraCrossingCacheController) private readonly _zebraCrossingCacheController: ZebraCrossingCacheController
    ) {
        super();
        this.registerFilterChangeEvent();
        this.initTableHiddenRowIntercept();
        this._registerFormulaRowFiltered();
        this._initFilteredOutRows();
    }

    private _registerFormulaRowFiltered(): void {
        this.disposeWithMe(this._sheetRowFilteredService.register((unitId, subUnitId, row) => {
            return this._getTableFilteredOutRows(unitId, subUnitId).has(row);
        }, { rowIndependent: true }));
    }

    initTableHiddenRowIntercept() {
        this.disposeWithMe(this._sheetInterceptorService.interceptRowFiltered({
            // Priority must be higher than sheet filtering, because filtering has no next, and those below filtering will not trigger interceptor
            priority: 100,
            mayFilterRows: (unitId, subUnitId) => this._getTableFilteredOutRows(unitId, subUnitId).size > 0,
            rowIndependent: true,
            handler: (filtered, rowLocation, next) => {
                if (filtered) {
                    return true;
                }
                const isTableFiltered = this._getTableFilteredOutRows(rowLocation.unitId, rowLocation.subUnitId).has(rowLocation.row);
                return isTableFiltered ? true : next(isTableFiltered);
            },
        }));
    }

    private _initFilteredOutRows() {
        this.disposeWithMe(this._tableManager.tableInitStatus$.pipe(
            filter((initialized) => initialized),
            switchMap(() => {
                return this._univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET);
            }),
            filter((workbook) => workbook !== null && workbook !== undefined),
            switchMap((workbook) => workbook.activeSheet$),
            filter((sheet) => sheet !== null && sheet !== undefined)
        ).subscribe(() => {
            const target = getSheetCommandTarget(this._univerInstanceService);
            if (!target) {
                return;
            }
            const { unitId, subUnitId } = target;
            this._refreshTableFilteredOutRows(unitId, subUnitId);
        }));
    }

    registerFilterChangeEvent() {
        this.disposeWithMe(this._tableManager.tableDelete$.subscribe(({ unitId, subUnitId }) => {
            this._refreshTableFilteredOutRows(unitId, subUnitId);
            this._zebraCrossingCacheController.updateZebraCrossingCache(unitId, subUnitId);
        }));
        this.disposeWithMe(
            this._tableManager.tableFilterChanged$.subscribe((event) => {
                const { unitId, subUnitId, tableId, oldSubUnitId } = event;
                const workbook = this._univerInstanceService.getUnit<Workbook>(unitId);
                const worksheet = workbook?.getSheetBySheetId(subUnitId);
                const table = this._tableManager.getTable(unitId, tableId);
                if (!worksheet || !table) {
                    return;
                }

                const tableFilter = table.getTableFilters();
                const dataRange = table.getValidDataRange();
                if (dataRange) {
                    tableFilter.doFilter(worksheet, dataRange, workbook?.getDateSystem());
                } else {
                    tableFilter.setFilterOutRows([]);
                }

                this._refreshTableFilteredOutRows(unitId, subUnitId);

                this._zebraCrossingCacheController.updateZebraCrossingCache(unitId, subUnitId);
                if (oldSubUnitId && oldSubUnitId !== subUnitId) {
                    this._refreshTableFilteredOutRows(unitId, oldSubUnitId);
                    this._zebraCrossingCacheController.updateZebraCrossingCache(unitId, oldSubUnitId);
                }
            })
        );
    }

    private _refreshTableFilteredOutRows(unitId: string, subUnitId: string): void {
        const filteredOutRows = new Set<number>();
        const tables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        tables.forEach((table) => {
            const tableFilteredRows = table.getTableFilters().getFilterOutRows();
            if (!tableFilteredRows) {
                return;
            }
            for (const row of tableFilteredRows) {
                filteredOutRows.add(row);
            }
        });

        let rowsBySubUnit = this._tableFilteredOutRows.get(unitId);
        if (!rowsBySubUnit) {
            rowsBySubUnit = new Map();
            this._tableFilteredOutRows.set(unitId, rowsBySubUnit);
        }
        rowsBySubUnit.set(subUnitId, filteredOutRows);
    }

    private _getTableFilteredOutRows(unitId: string, subUnitId: string): ReadonlySet<number> {
        const rows = this._tableFilteredOutRows.get(unitId)?.get(subUnitId);
        if (rows) {
            return rows;
        }
        this._refreshTableFilteredOutRows(unitId, subUnitId);
        return this._tableFilteredOutRows.get(unitId)?.get(subUnitId) ?? EMPTY_ROW_SET;
    }

    override dispose(): void {
        super.dispose();
        this._tableFilteredOutRows.clear();
    }
}
