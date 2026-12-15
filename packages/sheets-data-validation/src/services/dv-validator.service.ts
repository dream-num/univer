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

import type { IDataValidationRule, IRange, Nullable, ObjectMatrix, Workbook, Worksheet } from '@univerjs/core';
import {
    bufferDebounceTime,
    DataValidationStatus,
    Disposable,
    getIntersectRange,
    Inject,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    Range,
    Tools,
    UniverError,
    UniverErrorCode,
    UniverInstanceType,
} from '@univerjs/core';
import { bufferWhen, filter, skip } from 'rxjs';
import { SheetDataValidationModel } from '../models/sheet-data-validation-model';
import { getRangesInWorksheet } from '../utils/range';
import { DataValidationCacheService } from './dv-cache.service';

export class SheetsDataValidationValidatorService extends Disposable {
    constructor(
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(SheetDataValidationModel) private readonly _sheetDataValidationModel: SheetDataValidationModel,
        @Inject(DataValidationCacheService) private readonly _dataValidationCacheService: DataValidationCacheService,
        @Inject(LifecycleService) private readonly _lifecycleService: LifecycleService
    ) {
        super();
        this._initRecalculate();
    }

    private _initRecalculate() {
        const handleDirtyRanges = (ranges: { unitId: string; subUnitId: string; ranges: IRange[] }[]) => {
            if (ranges.length === 0) {
                return;
            }

            const workbook = this._univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
            const worksheet = workbook?.getActiveSheet();

            const map: Record<string, Record<string, IRange[]>> = Object.create(null);

            ranges.flat().forEach((range) => {
                if (!map[range.unitId]) {
                    map[range.unitId] = Object.create(null);
                }
                if (!map[range.unitId][range.subUnitId]) {
                    map[range.unitId][range.subUnitId] = [];
                }
                const workbook = this._univerInstanceService.getUnit<Workbook>(range.unitId, UniverInstanceType.UNIVER_SHEET);
                const worksheet = workbook?.getSheetBySheetId(range.subUnitId);
                if (!worksheet) {
                    return;
                }
                map[range.unitId][range.subUnitId].push(...getRangesInWorksheet(range.ranges, worksheet));
            });

            Object.entries(map).forEach(([unitId, subUnitMap]) => {
                Object.entries(subUnitMap).forEach(([subUnitId, ranges]) => {
                    if (workbook?.getUnitId() === unitId && worksheet?.getSheetId() === subUnitId) {
                        this.validatorRanges(unitId, subUnitId, ranges).catch(console.error);
                    } else {
                        let idleCallback: number;
                        const disposeIdleCallback = this.disposeWithMe(() => cancelIdleCallback(idleCallback));
                        idleCallback = requestIdleCallback(() => {
                            disposeIdleCallback.dispose();
                            this.validatorRanges(unitId, subUnitId, ranges).catch(console.error);
                        });
                    }
                });
            });
        };

        this.disposeWithMe(this._dataValidationCacheService.dirtyRanges$.pipe(bufferWhen(() => this._lifecycleService.lifecycle$.pipe(skip(1), filter((stage) => stage === LifecycleStages.Rendered)))).subscribe(handleDirtyRanges));
        this.disposeWithMe(this._dataValidationCacheService.dirtyRanges$.pipe(filter(() => this._lifecycleService.stage >= LifecycleStages.Rendered), bufferDebounceTime(20)).subscribe(handleDirtyRanges));
    }

    private async _validatorByCell(workbook: Workbook, worksheet: Worksheet, row: number, col: number) {
        const unitId = workbook.getUnitId();
        const subUnitId = worksheet.getSheetId();
        if (!Tools.isDefine(row) || !Tools.isDefine(col)) {
            throw new UniverError(UniverErrorCode.INVALID_RANGE, `row or col is not defined, row: ${row}, col: ${col}`);
        }

        let _row = row;
        let _col = col;

        const mergedCell = worksheet.getMergedCell(row, col);
        if (mergedCell) {
            _row = mergedCell.startRow;
            _col = mergedCell.startColumn;
        }

        const rule = this._sheetDataValidationModel.getRuleByLocation(unitId, subUnitId, _row, _col);
        if (!rule) {
            return DataValidationStatus.VALID;
        }

        return new Promise<DataValidationStatus>((resolve) => {
            this._sheetDataValidationModel.validator(rule, { unitId, subUnitId, row: _row, col: _col, worksheet, workbook }, (status) => {
                resolve(status);
            });
        });
    }

    async validatorCell(unitId: string, subUnitId: string, row: number, col: number) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new UniverError(UniverErrorCode.UNIT_UNAVAILABLE, `cannot find current workbook, unitId: ${unitId}`);
        }

        const worksheet = workbook.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new UniverError(UniverErrorCode.WORKSHEET_NOT_FOUND, `cannot find current worksheet, sheetId: ${subUnitId}`);
        }

        return this._validatorByCell(workbook, worksheet, row, col);
    }

    async validatorRanges(unitId: string, subUnitId: string, ranges: IRange[]) {
        if (!ranges.length) {
            return Promise.resolve([]);
        }

        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new UniverError(UniverErrorCode.UNIT_UNAVAILABLE, `cannot find current workbook, unitId: ${unitId}`);
        }

        const worksheet = workbook.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new UniverError(UniverErrorCode.WORKSHEET_NOT_FOUND, `cannot find current worksheet, sheetId: ${subUnitId}`);
        }

        const effectiveRanges = getRangesInWorksheet(ranges, worksheet);
        const ruleRanges = getRangesInWorksheet(
            this._sheetDataValidationModel.getRules(unitId, subUnitId).flatMap((rule) => rule.ranges),
            worksheet
        );

        const intersectRanges: IRange[] = [];
        for (const range of effectiveRanges) {
            for (const ruleRange of ruleRanges) {
                const intersect = getIntersectRange(range, ruleRange);
                if (intersect) {
                    intersectRanges.push(intersect);
                }
            }
        }

        const mergeCells: Array<{
            resultRowIndex: number;
            resultColIndex: number;
            row: number;
            col: number;
        }> = [];

        const result = await Promise.all(
            intersectRanges.map((range, resultRowIndex) => {
                const promises: Promise<DataValidationStatus>[] = [];
                for (let row = range.startRow; row <= range.endRow; row++) {
                    for (let col = range.startColumn; col <= range.endColumn; col++) {
                        promises.push(this._validatorByCell(workbook, worksheet, row, col));

                        const mergedCell = worksheet.getMergedCell(row, col);
                        if (mergedCell) {
                            mergeCells.push({
                                resultRowIndex,
                                resultColIndex: promises.length - 1,
                                row: mergedCell.startRow,
                                col: mergedCell.startColumn,
                            });
                        }
                    }
                }
                return Promise.all(promises);
            })
        );

        /**
         * If this range has merged cells, the validation status of merged cells should be the same as the main cell, so we need to update the status of merged cells here after all validations are done.
         * Because during the validation process, merged cells are all marked as VALIDATING status in cache.
         */
        if (mergeCells.length) {
            mergeCells.forEach(({ resultRowIndex, resultColIndex, row, col }) => {
                if (result[resultRowIndex][resultColIndex] === DataValidationStatus.VALIDATING) {
                    result[resultRowIndex][resultColIndex] = this._dataValidationCacheService.getValue(unitId, subUnitId, row, col) ?? DataValidationStatus.VALID;
                }
            });
        }

        return result;
    }

    async validatorWorksheet(unitId: string, subUnitId: string) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new UniverError(UniverErrorCode.UNIT_UNAVAILABLE, `cannot find current workbook, unitId: ${unitId}`);
        }

        const worksheet = workbook.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new UniverError(UniverErrorCode.WORKSHEET_NOT_FOUND, `cannot find current worksheet, sheetId: ${subUnitId}`);
        }
        const ranges = getRangesInWorksheet(
            this._sheetDataValidationModel.getRules(unitId, subUnitId).flatMap((rule) => rule.ranges),
            worksheet
        );
        await Promise.all(
            ranges.map((range) => {
                const promises: Promise<DataValidationStatus>[] = [];
                Range.foreach(range, (row, col) => {
                    promises.push(this._validatorByCell(workbook, worksheet, row, col));
                });
                return Promise.all(promises);
            })
        );

        return this._dataValidationCacheService.ensureCache(unitId, subUnitId);
    }

    async validatorWorkbook(unitId: string) {
        const sheetIds = this._sheetDataValidationModel.getSubUnitIds(unitId);
        const results = await Promise.all(sheetIds.map((id) => this.validatorWorksheet(unitId, id)));

        const map: Record<string, ObjectMatrix<Nullable<DataValidationStatus>>> = Object.create(null);

        results.forEach((result, i) => {
            map[sheetIds[i]] = result;
        });

        return map;
    }

    getDataValidations(unitId: string, subUnitId: string, ranges: IRange[]): IDataValidationRule[] {
        const worksheet = this._univerInstanceService
            .getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)
            ?.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            return [];
        }

        const ruleMatrix = this._sheetDataValidationModel.getRuleObjectMatrix(unitId, subUnitId);
        const ruleIdSet = new Set<string>();
        getRangesInWorksheet(ranges, worksheet).forEach((range) => {
            Range.foreach(range, (row, col) => {
                const ruleId = ruleMatrix.getValue(row, col);
                if (ruleId) {
                    ruleIdSet.add(ruleId);
                }
            });
        });

        const rules: IDataValidationRule[] = [];
        for (const id of ruleIdSet) {
            const rule = this._sheetDataValidationModel.getRuleById(unitId, subUnitId, id);
            if (rule) {
                rules.push(rule);
            }
        }
        return rules;
    }

    getDataValidation(unitId: string, subUnitId: string, ranges: IRange[]): Nullable<IDataValidationRule> {
        return this.getDataValidations(unitId, subUnitId, ranges)[0];
    }
}
