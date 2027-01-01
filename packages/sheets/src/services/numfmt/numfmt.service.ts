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

import type { IRange, IStyleData, Nullable, Styles, Workbook } from '@univerjs/core';
import {
    Disposable,
    ILogService,
    IResourceManagerService,
    IUniverInstanceService,
    Range,
    UniverInstanceType,
} from '@univerjs/core';
import type { INumfmtService } from './type';
import { MAX_BATCH_STYLE_IDS } from '../../basics/cell-style';

// Only reuse a result within one pattern group. Overlapping ranges must still
// read the cell's current style after each preceding write.
function createNumfmtStyleResolver(styles: Styles, format: { pattern: string } | null) {
    const ids = new Map<Nullable<IStyleData>, string>();
    return (base: Nullable<IStyleData>) => {
        const existing = ids.get(base);
        if (existing !== undefined) return existing;

        const next: IStyleData = { ...base };
        if (format) {
            next.n = { pattern: format.pattern };
        } else {
            delete next.n;
        }
        const id = styles.setValue(next);
        if (ids.size < MAX_BATCH_STYLE_IDS && id != null) ids.set(base, id);
        return id;
    };
}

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

        const resolveStyle = createNumfmtStyleResolver(styles, null);
        values.forEach((range) => {
            Range.foreach(range, (row, col) => {
                const cell = worksheet.getCellRaw(row, col);
                if (!cell) {
                    return;
                }
                cell.s = resolveStyle(cell.s ? styles.get(cell.s) : undefined);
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
            const resolveStyle = createNumfmtStyleResolver(styles, value);
            value.ranges.forEach((range) => {
                Range.foreach(range, (row, col) => {
                    const cell = worksheet.getCellRaw(row, col);
                    const styleId = resolveStyle(styles.getStyleByCell(cell));
                    if (cell) {
                        cell.s = styleId;
                    } else if (styleId) {
                        matrix.setValue(row, col, { s: styleId });
                    }
                });
            });
        });
    }
}
