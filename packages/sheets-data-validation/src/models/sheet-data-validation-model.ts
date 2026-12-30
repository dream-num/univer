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

import type { ISheetDataValidationRule, Worksheet } from '@univerjs/core';
import type { IRuleChange } from '@univerjs/data-validation';
import type { IRemoveSheetMutationParams, ISheetLocation } from '@univerjs/sheets';
import { CellValueType, DataValidationStatus, DataValidationType, Disposable, ICommandService, Inject, isRealNum, IUniverInstanceService } from '@univerjs/core';
import { DataValidationModel, DataValidatorRegistryService, UpdateRuleType } from '@univerjs/data-validation';
import { FormulaDataModel, strip } from '@univerjs/engine-formula';
import { RemoveSheetMutation } from '@univerjs/sheets';
import { Subject } from 'rxjs';
import { DataValidationCacheService } from '../services/dv-cache.service';
import { DataValidationCustomFormulaService } from '../services/dv-custom-formula.service';
import { DataValidationFormulaService } from '../services/dv-formula.service';
import { getCellValueOrigin, usesSpillValue } from '../utils/get-cell-data-origin';
import { RuleMatrix } from './rule-matrix';

export interface IValidStatusChange {
    unitId: string;
    subUnitId: string;
    row: number;
    col: number;
    ruleId: string;
    status: DataValidationStatus;
}

interface IValidationReader {
    complete: (status: DataValidationStatus, changed: boolean) => void;
    reject?: (error: unknown) => void;
}

interface IPendingValidation {
    pos: ISheetLocation;
    ruleId: string;
    readers: IValidationReader[];
}

export class SheetDataValidationModel extends Disposable {
    private readonly _pending = new Map<Worksheet, Map<string, IPendingValidation>>();
    private readonly _ruleMatrixMap = new Map<string, Map<string, RuleMatrix>>();
    private readonly _validStatusChange$ = new Subject<IValidStatusChange>();
    private readonly _ruleChange$ = new Subject<IRuleChange>();

    readonly ruleChange$ = this._ruleChange$.asObservable();
    readonly validStatusChange$ = this._validStatusChange$.asObservable();

    constructor(
        @Inject(DataValidationModel) private readonly _dataValidationModel: DataValidationModel,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(DataValidatorRegistryService) private _dataValidatorRegistryService: DataValidatorRegistryService,
        @Inject(FormulaDataModel) private readonly _formulaDataModel: FormulaDataModel,
        @Inject(DataValidationCacheService) private _dataValidationCacheService: DataValidationCacheService,
        @Inject(DataValidationFormulaService) private _dataValidationFormulaService: DataValidationFormulaService,
        @Inject(DataValidationCustomFormulaService) private _dataValidationCustomFormulaService: DataValidationCustomFormulaService,
        @ICommandService private readonly _commandService: ICommandService
    ) {
        super();
        this._initRuleUpdateListener();

        this.disposeWithMe(() => {
            this._resetPending();
            this._ruleMatrixMap.clear();
            this._ruleChange$.complete();
            this._validStatusChange$.complete();
        });

        this._initUniverInstanceListener();
    }

    private _initUniverInstanceListener() {
        this.disposeWithMe(
            this._univerInstanceService.unitDisposed$.subscribe((unit) => {
                this._resetPending(unit.getUnitId());
                this._ruleMatrixMap.delete(unit.getUnitId());
            })
        );

        this.disposeWithMe(
            this._commandService.onCommandExecuted((command) => {
                if (command.id === RemoveSheetMutation.id) {
                    const { unitId, subUnitId } = command.params as IRemoveSheetMutationParams;
                    this._resetPending(unitId, subUnitId);
                    const subUnitMap = this._ruleMatrixMap.get(unitId);
                    if (subUnitMap) {
                        subUnitMap.delete(subUnitId);
                    }
                }
            })
        );
    }

    private _initRuleUpdateListener() {
        const allRules = this._dataValidationModel.getAll();
        for (const [unitId, subUnitMap] of allRules) {
            for (const [subUnitId, rules] of subUnitMap) {
                for (const rule of rules) {
                    this._addRule(unitId, subUnitId, rule);

                    this._ruleChange$.next({
                        type: 'add',
                        unitId,
                        subUnitId,
                        rule,
                        source: 'patched',
                    });
                }
            }
        }

        this.disposeWithMe(
            this._dataValidationModel.ruleChange$.subscribe((ruleChange) => {
                switch (ruleChange.type) {
                    case 'add':
                        this._addRule(ruleChange.unitId, ruleChange.subUnitId, ruleChange.rule);
                        break;
                    case 'update':
                        this._updateRule(ruleChange);
                        break;
                    case 'remove':
                        this._removeRule(ruleChange.unitId, ruleChange.subUnitId, ruleChange.rule);
                        break;
                }

                this._ruleChange$.next(ruleChange);
            })
        );
    }

    private _ensureRuleMatrix(unitId: string, subUnitId: string) {
        let unitMap = this._ruleMatrixMap.get(unitId);

        if (!unitMap) {
            unitMap = new Map();
            this._ruleMatrixMap.set(unitId, unitMap);
        }

        let matrix = unitMap.get(subUnitId);
        if (!matrix) {
            matrix = new RuleMatrix(new Map(), unitId, subUnitId, this._univerInstanceService);
            unitMap.set(subUnitId, matrix);
        }

        return matrix;
    }

    private _addRuleSideEffect(unitId: string, subUnitId: string, rule: ISheetDataValidationRule) {
        const ruleMatrix = this._ensureRuleMatrix(unitId, subUnitId);
        ruleMatrix.addRule(rule);
        this._dataValidationCacheService.addRule(unitId, subUnitId, rule);
        this._dataValidationFormulaService.addRule(unitId, subUnitId, rule);
        this._dataValidationCustomFormulaService.addRule(unitId, subUnitId, rule);
    }

    private _addRule(unitId: string, subUnitId: string, rule: ISheetDataValidationRule | ISheetDataValidationRule[]): void {
        const rules = Array.isArray(rule) ? rule : [rule];

        rules.forEach((item) => {
            this._addRuleSideEffect(unitId, subUnitId, item);
        });
    }

    private _updateRule(change: IRuleChange) {
        const { unitId, subUnitId, rule: newRule, updatePayload } = change;
        const oldRule = change.oldRule!;
        const ruleId = newRule.uid;
        if (updatePayload?.type === UpdateRuleType.RANGE || updatePayload?.type === UpdateRuleType.ALL) {
            this._ensureRuleMatrix(unitId, subUnitId).updateRange(ruleId, newRule.ranges);
        }
        this._dataValidationCacheService.removeRule(unitId, subUnitId, oldRule);
        this._dataValidationCacheService.addRule(unitId, subUnitId, newRule);
        this._dataValidationFormulaService.removeRule(unitId, subUnitId, ruleId);
        this._dataValidationCustomFormulaService.deleteByRuleId(unitId, subUnitId, ruleId);
        this._dataValidationFormulaService.addRule(unitId, subUnitId, newRule);
        this._dataValidationCustomFormulaService.addRule(unitId, subUnitId, newRule);
        this._resetPending(unitId, subUnitId, ruleId);
    }

    private _removeRule(unitId: string, subUnitId: string, oldRule: ISheetDataValidationRule): void {
        const ruleMatrix = this._ensureRuleMatrix(unitId, subUnitId);
        ruleMatrix.removeRule(oldRule);
        this._resetPending(unitId, subUnitId, oldRule.uid);
        this._dataValidationFormulaService.removeRule(unitId, subUnitId, oldRule.uid);
        this._dataValidationCacheService.removeRule(unitId, subUnitId, oldRule);
        this._dataValidationCustomFormulaService.deleteByRuleId(unitId, subUnitId, oldRule.uid);
    }

    getValidator(type: DataValidationType | string) {
        return this._dataValidatorRegistryService.getValidatorItem(type);
    }

    getRuleIdByLocation(unitId: string, subUnitId: string, row: number, col: number): string | undefined {
        const ruleMatrix = this._ensureRuleMatrix(unitId, subUnitId);
        return ruleMatrix.getValue(row, col)!;
    }

    getRuleByLocation(unitId: string, subUnitId: string, row: number, col: number): ISheetDataValidationRule | undefined {
        const ruleId = this.getRuleIdByLocation(unitId, subUnitId, row, col);
        if (!ruleId) {
            return undefined;
        }

        return this._dataValidationModel.getRuleById(unitId, subUnitId, ruleId);
    }

    private _resetPending(unitId?: string, subUnitId?: string, ruleId?: string) {
        const interrupted: IPendingValidation[] = [];
        for (const [sheet, pending] of this._pending) {
            if ((unitId && sheet.getUnitId() !== unitId) || (subUnitId && sheet.getSheetId() !== subUnitId)) {
                continue;
            }
            for (const [key, entry] of pending) {
                if (!ruleId || entry.ruleId === ruleId) {
                    pending.delete(key);
                    interrupted.push(entry);
                }
            }
            if (!pending.size) {
                this._pending.delete(sheet);
            }
        }
        if (!interrupted.length) {
            return;
        }

        // A replacement can shrink/remove one rule and add another in the same command.
        // The removed formula may never resolve, so resume its readers after all mutations finish.
        queueMicrotask(() => {
            for (const { pos, readers } of interrupted) {
                const live = ruleId && !this._disposed
                    && this._univerInstanceService.getUnit(pos.unitId) === pos.workbook
                    && pos.workbook.getSheetBySheetId(pos.subUnitId) === pos.worksheet;
                const current = live && this.getRuleByLocation(pos.unitId, pos.subUnitId, pos.row, pos.col);
                if (current) {
                    readers.forEach(({ complete, reject }) => this.validator(current, pos, complete, reject));
                } else {
                    readers.forEach(({ complete }) => complete(DataValidationStatus.VALID, false));
                }
            }
        });
    }

    validator(
        rule: ISheetDataValidationRule,
        pos: ISheetLocation,
        onComplete?: IValidationReader['complete'],
        onError?: IValidationReader['reject']
    ): DataValidationStatus {
        const { col, row, unitId, subUnitId, worksheet } = pos;
        const validator = this.getValidator(rule.type);
        if (!validator) {
            onComplete?.(DataValidationStatus.VALID, false);
            return DataValidationStatus.VALID;
        }

        const cache = this._dataValidationCacheService.ensureCache(unitId, subUnitId);
        const current = cache.getValue(row, col);
        if (current === DataValidationStatus.INVALID) {
            onComplete?.(current, false);
            return current;
        }

        // Carry readers over if a new edit superseded a validation already in flight.
        const key = `${row}:${col}`;
        const pending = this._pending.get(worksheet) ?? new Map<string, IPendingValidation>();
        const previous = pending.get(key);
        const readers = previous?.readers ?? [];
        if (onComplete) {
            readers.push({ complete: onComplete, reject: onError });
        }
        if (current === DataValidationStatus.VALIDATING && previous) {
            return current;
        }
        const entry: IPendingValidation = { pos, ruleId: rule.uid, readers };
        this._pending.set(worksheet, pending);
        pending.set(key, entry);
        cache.setValue(row, col, DataValidationStatus.VALIDATING);
        const finish = (valid: boolean | { error: unknown }) => {
            if (pending.get(key) !== entry) {
                return;
            }
            pending.delete(key);
            if (!pending.size) {
                this._pending.delete(worksheet);
            }
            if (cache.getValue(row, col) !== DataValidationStatus.VALIDATING) {
                // An edit or a formula result invalidated the value while we were waiting.
                readers.forEach(({ complete, reject }) => this.validator(rule, pos, complete, reject));
                return;
            }
            // A cancelled or failed check has no verdict. The next read must retry the same value.
            if (typeof valid !== 'boolean') {
                cache.realDeleteValue(row, col);
                for (const { complete, reject } of readers) {
                    if (reject) {
                        reject(valid.error);
                    } else {
                        // Completion-only callers have no error channel. Fail closed without publishing or caching a verdict.
                        complete(DataValidationStatus.INVALID, false);
                    }
                }
                return;
            }
            const status = valid ? DataValidationStatus.VALID : DataValidationStatus.INVALID;
            if (valid) {
                cache.realDeleteValue(row, col);
            } else {
                cache.setValue(row, col, status);
            }
            readers.forEach(({ complete }) => complete(status, true));
            this._validStatusChange$.next({ unitId, subUnitId, ruleId: rule.uid, status, row, col });
        };
        try {
            validator.validator(this._getValidationData(pos, rule), rule).then(finish, (error) => finish({ error }));
        } catch (error) {
            finish({ error });
        }
        return DataValidationStatus.VALIDATING;
    }

    private _getValidationData({ worksheet, workbook, unitId, subUnitId, row, col }: ISheetLocation, rule: ISheetDataValidationRule) {
        const cell = worksheet.getCellValueOnly(row, col);
        const useSpillValue = cell?.isInArrayFormulaRange === true && usesSpillValue(rule);
        let validationCell = worksheet.getCellRaw(row, col);
        if (useSpillValue) {
            // Both display formats and the array interceptor can round away significant digits.
            const spill = this._formulaDataModel.getArrayFormulaCellData()[unitId]?.[subUnitId]?.[row]?.[col];
            validationCell = spill?.t == null && spill?.v == null ? cell : spill;
        }
        let value = getCellValueOrigin(validationCell);
        if (useSpillValue && validationCell?.t === CellValueType.NUMBER && isRealNum(value)) {
            // Numeric validators need the original value for integrality or comparison with their bounds.
            const { type } = rule;
            const numeric = type === DataValidationType.WHOLE || type === DataValidationType.DECIMAL || type === DataValidationType.TIME;
            value = numeric ? Number(value) : strip(Number(value));
        }
        return {
            value,
            unitId,
            subUnitId,
            row,
            column: col,
            worksheet,
            workbook,
            interceptValue: getCellValueOrigin(cell),
            t: validationCell?.t,
            isInArrayFormulaRange: useSpillValue,
        };
    }

    getRuleObjectMatrix(unitId: string, subUnitId: string) {
        return this._ensureRuleMatrix(unitId, subUnitId);
    }

    getRuleById(unitId: string, subUnitId: string, ruleId: string): ISheetDataValidationRule | undefined {
        return this._dataValidationModel.getRuleById(unitId, subUnitId, ruleId);
    }

    getRuleIndex(unitId: string, subUnitId: string, ruleId: string) {
        return this._dataValidationModel.getRuleIndex(unitId, subUnitId, ruleId);
    }

    getRules(unitId: string, subUnitId: string): ISheetDataValidationRule[] {
        return [...this._dataValidationModel.getRules(unitId, subUnitId)];
    }

    getUnitRules(unitId: string): [string, ISheetDataValidationRule[]][] {
        return this._dataValidationModel.getUnitRules(unitId);
    }

    deleteUnitRules(unitId: string) {
        return this._dataValidationModel.deleteUnitRules(unitId);
    }

    getSubUnitIds(unitId: string) {
        return this._dataValidationModel.getSubUnitIds(unitId);
    }

    getAll() {
        return this._dataValidationModel.getAll();
    }
}
