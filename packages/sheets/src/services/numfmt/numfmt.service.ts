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

import type { ICellDataForSheetInterceptor, IRange, Nullable, Workbook } from '@univerjs/core';
import {
    Disposable,
    ILogService,
    IResourceManagerService,
    IUniverInstanceService,
    Range,
    UniverInstanceType,
} from '@univerjs/core';
import type { ICellNumfmtLocation, INumfmtItemWithCache, INumfmtService } from './type';

export class NumfmtService extends Disposable implements INumfmtService {
    constructor(
        @IResourceManagerService private _resourceManagerService: IResourceManagerService,
        @IUniverInstanceService private _univerInstanceService: IUniverInstanceService,
        @ILogService private _logService: ILogService
    ) {
        super();
    }

    getValue(unitId: string, subUnitId: string, row: number, col: number) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            return;
        }
        const worksheet = workbook?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return;
        }
        const styles = workbook.getStyles();
        const cell = worksheet.getCellRaw(row, col);
        if (cell?.s) {
            const style = styles.get(cell.s);
            if (style?.n) {
                return style.n;
            }
        }
        return null;
    }

    /**
     * Resolve the effective runtime number format for an intercepted cell.
     * When `location.rawData` is supplied and `getValue` is not overridden, stored formats are read
     * from `location.rawData` instead of calling `worksheet.getCellRaw()` a second time.
     */
    getNumfmtValue(
        cell: Nullable<ICellDataForSheetInterceptor>,
        location: ICellNumfmtLocation
    ): Nullable<INumfmtItemWithCache> {
        if (!cell) {
            return null;
        }

        const workbook = location.workbook
            ?? this._univerInstanceService.getUnit<Workbook>(location.unitId, UniverInstanceType.UNIVER_SHEET);
        const styles = workbook?.getStyles();
        if (!styles) {
            return null;
        }

        const getStoredNumfmt = (): Nullable<INumfmtItemWithCache> => {
            if (location.rawData !== undefined && this.getValue === NumfmtService.prototype.getValue) {
                const rawCell = location.rawData;
                if (!rawCell || rawCell === cell || rawCell.s === cell.s || !rawCell.s) {
                    return null;
                }
                return styles.get(rawCell.s)?.n ?? null;
            }
            return this.getValue(location.unitId, location.subUnitId, location.row, location.col);
        };

        const tableDxfNumfmt = cell.themeStyle?.n;
        if (tableDxfNumfmt === undefined) {
            return styles.get(cell.s)?.n ?? getStoredNumfmt();
        }

        const directNumfmt = styles.getStyleByCell(cell)?.n;
        return directNumfmt !== undefined
            ? directNumfmt
            : getStoredNumfmt() ?? tableDxfNumfmt;
    }

    deleteValues(unitId: string, subUnitId: string, values: IRange[]) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            return;
        }
        const worksheet = workbook?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return;
        }
        const styles = workbook.getStyles();

        values.forEach((range) => {
            Range.foreach(range, (row, col) => {
                const cell = worksheet.getCellRaw(row, col);
                if (!cell) {
                    return;
                }
                const oldStyleId = cell?.s;
                const oldStyle = (oldStyleId && styles.get(oldStyleId)) || {};
                const newStyle = { ...oldStyle };
                delete newStyle.n;
                const newStyleId = styles.setValue(newStyle);
                cell.s = newStyleId;
            });
        });
    }

    setValues(
        unitId: string,
        subUnitId: string,
        values: Array<{ ranges: IRange[]; pattern: string }>
    ) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            return;
        }
        const worksheet = workbook?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return;
        }
        const styles = workbook.getStyles();
        const matrix = worksheet.getCellMatrix();

        values.forEach((value) => {
            value.ranges.forEach((range) => {
                Range.foreach(range, (row, col) => {
                    const cell = worksheet.getCellRaw(row, col);
                    if (!cell) {
                        const style = { n: { pattern: value.pattern } };
                        const styleId = styles.setValue(style);
                        styleId && matrix.setValue(row, col, { s: styleId });
                    } else {
                        const oldStyle = styles.getStyleByCell(cell) || {};
                        const newStyle = { ...oldStyle, n: { pattern: value.pattern } };
                        const styleId = styles.setValue(newStyle);
                        cell.s = styleId;
                    }
                });
            });
        });
    }
}
