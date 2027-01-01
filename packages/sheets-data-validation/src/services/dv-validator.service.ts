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
    DataValidationErrorStyle,
    DataValidationStatus,
    Disposable,
    getIntersectRange,
    ILogService,
    Inject,
    IUniverInstanceService,
    Range,
    Rectangle,
    Tools,
    trackRecovery,
    UniverInstanceType,
} from '@univerjs/core';
import { SheetInterceptorService, VALIDATE_CELL } from '@univerjs/sheets';
import { auditTime, Subject, tap } from 'rxjs';
import { SheetDataValidationModel } from '../models/sheet-data-validation-model';
import { getRangesInWorksheet } from '../utils/range';
import { DataValidationCacheService } from './dv-cache.service';

export class SheetsDataValidationValidatorService extends Disposable {
    private readonly _inputRejected$ = new Subject<string>();
    readonly inputRejected$ = this._inputRejected$.asObservable();

    constructor(
        @Inject(SheetInterceptorService) sheetInterceptorService: SheetInterceptorService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(SheetDataValidationModel) private readonly _sheetDataValidationModel: SheetDataValidationModel,
        @Inject(DataValidationCacheService) private readonly _dataValidationCacheService: DataValidationCacheService,
        @ILogService private readonly _logService: ILogService
    ) {
        super();
        this._initRecalculate();
        this.disposeWithMe(() => this._inputRejected$.complete());
        this.disposeWithMe(sheetInterceptorService.writeCellInterceptor.intercept(VALIDATE_CELL, {
            handler: async (previous, context, next) => {
                if (!await previous) {
                    return next(Promise.resolve(false))!;
                }
                const { unitId, subUnitId, row, col, workbook, worksheet } = context;
                let rule = this._sheetDataValidationModel.getRuleByLocation(unitId, subUnitId, row, col);
                while (rule?.errorStyle === DataValidationErrorStyle.STOP && rule.showErrorMessage !== false) {
                    let status: DataValidationStatus;
                    try {
                        status = await this._validatorByCell(workbook, worksheet, row, col);
                    } catch (error) {
                        // The editor rolls back a STOP write only when validation returns false.
                        this._reportValidationError(error);
                        return next(Promise.resolve(false))!;
                    }
                    if (!this._isCurrentSheet(worksheet)) {
                        return next(Promise.resolve(false))!;
                    }
                    // Even a cached result can be superseded while the interceptor awaits it.
                    const current = this._sheetDataValidationModel.getRuleByLocation(unitId, subUnitId, row, col);
                    if (current !== rule) {
                        rule = current;
                        continue;
                    }
                    if (status !== DataValidationStatus.INVALID) {
                        break;
                    }
                    const validator = this._sheetDataValidationModel.getValidator(rule.type);
                    if (validator) {
                        this._inputRejected$.next(validator.getRuleFinalError(rule, context));
                    }
                    return next(Promise.resolve(false))!;
                }
                return next(Promise.resolve(true))!;
            },
        }));
    }

    private _reportValidationError(error: unknown) {
        if (!(error instanceof Error && error.name === 'AbortError')) {
            trackRecovery({ operation: 'Sheet.validateCell', outcome: 'failed' }, this._logService.diagnostics);
        }
    }

    private _isCurrentSheet(sheet: Worksheet) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(sheet.getUnitId(), UniverInstanceType.UNIVER_SHEET);
        return !this._disposed && workbook?.getSheetBySheetId(sheet.getSheetId()) === sheet;
    }

    private _initRecalculate() {
        const bySheet = new Map<Worksheet, IRange[]>();
        // Bound each batch even under continuous edits. Headless workbooks never reach Rendered.
        this.disposeWithMe(this._dataValidationCacheService.dirtyRanges$.pipe(
            tap(({ unitId, subUnitId, ranges }) => {
                const sheet = this._univerInstanceService
                    .getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET)
                    ?.getSheetBySheetId(subUnitId);
                if (!sheet) {
                    return;
                }
                const batch = bySheet.get(sheet) ?? [];
                for (const range of getRangesInWorksheet(ranges, sheet)) {
                    batch.push(range);
                }
                bySheet.set(sheet, batch);
            }),
            auditTime(20)
        ).subscribe(() => {
            const batches = Array.from(bySheet);
            bySheet.clear();
            const active = this._univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)?.getActiveSheet();
            for (const [sheet, ranges] of batches) {
                const run = () => {
                    if (this._isCurrentSheet(sheet)) {
                        this.validatorRanges(sheet.getUnitId(), sheet.getSheetId(), Rectangle.mergeRanges(ranges))
                            .catch((error) => this._reportValidationError(error));
                    }
                };
                if (sheet === active || typeof requestIdleCallback !== 'function' || typeof cancelIdleCallback !== 'function') {
                    run();
                } else {
                    let id: number | undefined;
                    const cancel = this.disposeWithMe(() => {
                        if (id !== undefined) {
                            cancelIdleCallback(id);
                        }
                    });
                    id = requestIdleCallback(() => {
                        cancel.dispose();
                        run();
                    });
                }
            }
        }));
    }

    private async _validatorByCell(workbook: Workbook, worksheet: Worksheet, row: number, col: number): Promise<DataValidationStatus> {
        const unitId = workbook.getUnitId();
        const subUnitId = worksheet.getSheetId();
        if (!Tools.isDefine(row) || !Tools.isDefine(col)) {
            throw new Error(`row or col is not defined, row: ${row}, col: ${col}`);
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

        const status = await new Promise<DataValidationStatus>((resolve, reject) => {
            this._sheetDataValidationModel.validator(rule, { unitId, subUnitId, row: _row, col: _col, worksheet, workbook }, resolve, reject);
        });
        // A cached error resolves synchronously, but an edit may invalidate it before the reader resumes.
        if (status === DataValidationStatus.INVALID) {
            if (!this._isCurrentSheet(worksheet)) {
                return DataValidationStatus.VALID;
            }
            if (this._dataValidationCacheService.getValue(unitId, subUnitId, _row, _col) !== status) {
                return this._validatorByCell(workbook, worksheet, row, col);
            }
        }
        return status;
    }

    async validatorCell(unitId: string, subUnitId: string, row: number, col: number) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new Error(`cannot find current workbook, unitId: ${unitId}`);
        }

        const worksheet = workbook.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new Error(`cannot find current worksheet, sheetId: ${subUnitId}`);
        }

        return this._validatorByCell(workbook, worksheet, row, col);
    }

    async validatorRanges(unitId: string, subUnitId: string, ranges: IRange[]) {
        if (!ranges.length) {
            return Promise.resolve([]);
        }

        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new Error(`cannot find current workbook, unitId: ${unitId}`);
        }

        const worksheet = workbook.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new Error(`cannot find current worksheet, sheetId: ${subUnitId}`);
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

        return Promise.all(
            intersectRanges.map((range) => {
                const promises: Promise<DataValidationStatus>[] = [];
                for (let row = range.startRow; row <= range.endRow; row++) {
                    for (let col = range.startColumn; col <= range.endColumn; col++) {
                        promises.push(this._validatorByCell(workbook, worksheet, row, col));
                    }
                }
                return Promise.all(promises);
            })
        );
    }

    async validatorWorksheet(unitId: string, subUnitId: string) {
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            throw new Error(`cannot find current workbook, unitId: ${unitId}`);
        }

        const worksheet = workbook.getSheetBySheetId(subUnitId);
        if (!worksheet) {
            throw new Error(`cannot find current worksheet, sheetId: ${subUnitId}`);
        }
        // Keep this sheet's cache. A deletion while awaiting validation must not recreate it.
        const cache = this._dataValidationCacheService.ensureCache(unitId, subUnitId);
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

        return cache;
    }

    async validatorWorkbook(unitId: string) {
        const map: Record<string, ObjectMatrix<Nullable<DataValidationStatus>>> = Object.create(null);
        const workbook = this._univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        if (!workbook) {
            return map;
        }

        // The validation model can retain an empty entry for a deleted sheet.
        const sheets = this._sheetDataValidationModel.getSubUnitIds(unitId)
            .map((id) => workbook.getSheetBySheetId(id))
            .filter((sheet): sheet is Worksheet => !!sheet);
        const results = await Promise.all(sheets.map((sheet) => this.validatorWorksheet(unitId, sheet.getSheetId())));
        if (this._disposed || this._univerInstanceService.getUnit(unitId) !== workbook) {
            return map;
        }
        sheets.forEach((sheet, i) => {
            const id = sheet.getSheetId();
            if (workbook.getSheetBySheetId(id) === sheet) {
                map[id] = results[i];
            }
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
