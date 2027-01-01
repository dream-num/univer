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

import type { ICommandInfo, IUnitRange, Nullable } from '@univerjs/core';
import {
    Disposable,
    getRegionLocale,
    ICommandService,
    ILogService,
    Inject,
    Optional,
    Rectangle,
    RegionService,
    trackRecovery,
} from '@univerjs/core';
import { distinctUntilChanged, map, skip } from 'rxjs';
import type { IDirtyUnitFeatureMap } from '../basics/common';
import type {
    ISetFormulaCalculationNotificationMutation,
} from '../commands/mutations/set-formula-calculation.mutation';
import type { IFormulaDirtyData } from './current-data.service';
import {
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationStartMutation,
    SetFormulaCalculationStopMutation,
    SetTriggerFormulaCalculationStartMutation,
} from '../commands/mutations/set-formula-calculation.mutation';
import { IActiveDirtyManagerService } from './active-dirty-manager.service';
import { FormulaCalculationSessionService } from './formula/formula-calculation-session.service';
import { FormulaExecutedStateType } from './runtime.service';

const LOCAL_ONLY = { onlyLocal: true };
const CALCULATION_DEBOUNCE_TIME = 10;

type IDirtyUnitStringMap = Record<string, Nullable<Record<string, string>>>;

/**
 * Converts commands registered in ActiveDirtyManagerService into one formula
 * calculation stream. Product packages register dirty conversions, while this
 * service owns batching and restart semantics for every unit type.
 */
export class FormulaCalculationTriggerService extends Disposable {
    private _waitingCommandQueue: ICommandInfo[] = [];
    private _pendingDirtyData = createEmptyDirtyData();
    private _runningDirtyData = createEmptyDirtyData();
    private _timer: ReturnType<typeof setTimeout> | undefined;
    private _started = false;
    private _executionInProgress = false;
    private _hasPendingCalculation = false;
    private _stopRequested = false;
    private _suppressed = false;

    constructor(
        @ICommandService private readonly _commandService: ICommandService,
        @IActiveDirtyManagerService private readonly _activeDirtyManagerService: IActiveDirtyManagerService,
        @Inject(FormulaCalculationSessionService) private readonly _session: FormulaCalculationSessionService,
        @ILogService private readonly _logService: ILogService,
        @Optional(RegionService) private readonly _regionService?: RegionService
    ) {
        super();
        this._registerGenericDirtyConversions();
        this._initialize();
    }

    start(): void {
        if (this._started) {
            return;
        }

        this._started = true;
        if (this._regionService) {
            this.disposeWithMe(this._regionService.currentRegion$.pipe(
                map((region) => getRegionLocale(region)?.baseName ?? region),
                distinctUntilChanged(),
                skip(1)
            ).subscribe(() => {
                if (this._suppressed) return;
                this._pendingDirtyData.dirtyCalculationRegion = true;
                this._hasPendingCalculation = true;
                this._scheduleFlush();
            }));
        }
        this._scheduleFlush();
    }

    /** Snapshot reconstruction calculates these synchronous mutations in its isolated runtime. */
    runWithoutTriggering<T>(operation: () => T): T {
        const previous = this._suppressed;
        this._suppressed = true;
        try {
            return operation();
        } finally {
            this._suppressed = previous;
        }
    }

    override dispose(): void {
        clearTimeout(this._timer);
        this._waitingCommandQueue = [];
        this._pendingDirtyData = createEmptyDirtyData();
        this._runningDirtyData = createEmptyDirtyData();
        this._session.setCalculationPending(false);
        super.dispose();
    }

    private _initialize(): void {
        this.disposeWithMe(this._commandService.onCommandExecuted((command, options) => {
            if (command.id === SetFormulaCalculationStartMutation.id) {
                this._executionInProgress = true;
                this._session.setCalculationPending(true);
                return;
            }

            if (command.id === SetFormulaCalculationNotificationMutation.id) {
                this._handleCalculationNotification(command.params as ISetFormulaCalculationNotificationMutation);
                return;
            }

            const conversion = this._activeDirtyManagerService.get(command.id);
            if (!conversion || this._suppressed) {
                return;
            }
            if (conversion.shouldTrigger?.(command, options) === false) {
                return;
            }

            this._waitingCommandQueue.push(command);
            this._scheduleFlush();
        }));
    }

    private _registerGenericDirtyConversions(): void {
        this._activeDirtyManagerService.register(SetTriggerFormulaCalculationStartMutation.id, {
            commandId: SetTriggerFormulaCalculationStartMutation.id,
            getDirtyData: (command) => ({
                ...command.params,
            }),
        });
    }

    private _scheduleFlush(): void {
        if (this._waitingCommandQueue.length === 0 && !this._hasPendingCalculation) {
            return;
        }

        this._session.setCalculationPending(true);
        if (!this._started) {
            return;
        }

        clearTimeout(this._timer);
        this._timer = setTimeout(() => this._flush(), CALCULATION_DEBOUNCE_TIME);
    }

    private _flush(): void {
        const commands = this._waitingCommandQueue;
        const dirtyData = this._generateDirty(commands);
        this._waitingCommandQueue = [];
        this._timer = undefined;
        if (hasDirtyData(dirtyData) || commands.some(({ id }) => id === SetTriggerFormulaCalculationStartMutation.id)) {
            this._pendingDirtyData = mergeDirtyData(this._pendingDirtyData, dirtyData);
            this._hasPendingCalculation = true;
        }

        if (!this._hasPendingCalculation) {
            this._session.setCalculationPending(this._executionInProgress);
            return;
        }

        if (this._executionInProgress) {
            if (!this._stopRequested && dirtyDataIntersects(this._runningDirtyData, this._pendingDirtyData)) {
                this._stopRequested = true;
                this._commandService.executeCommand(SetFormulaCalculationStopMutation.id, {}, LOCAL_ONLY).then((stopped) => {
                    if (!stopped && !this._disposed) {
                        this._logService.warn('[FormulaCalculationTriggerService]', 'Formula calculation stop was cancelled');
                    }
                }, () => {
                    if (!this._disposed) {
                        trackRecovery({ operation: 'Formula.stopCalculation', outcome: 'failed' }, this._logService.diagnostics);
                    }
                });
            }
            return;
        }

        this._startCalculation();
    }

    private _startCalculation(): void {
        this._runningDirtyData = this._pendingDirtyData;
        this._pendingDirtyData = createEmptyDirtyData();
        this._hasPendingCalculation = false;
        this._executionInProgress = true;
        this._stopRequested = false;
        const region = this._regionService?.getCurrentRegion();
        this._commandService.executeCommand(
            SetFormulaCalculationStartMutation.id,
            { ...this._runningDirtyData, ...(region === undefined ? {} : { region }) },
            LOCAL_ONLY
        ).then((started) => {
            if (!started) this._dispatchFailed();
        }, (error) => this._dispatchFailed(error));
    }

    private _dispatchFailed(error?: unknown): void {
        if (this._disposed) return;
        if (error === undefined) {
            this._logService.warn('[FormulaCalculationTriggerService]', 'Formula calculation start was cancelled');
        } else {
            trackRecovery({ operation: 'Formula.startCalculation', outcome: 'failed' }, this._logService.diagnostics);
        }
        this._executionInProgress = false;
        this._stopRequested = false;
        this._runningDirtyData = createEmptyDirtyData();

        // A later edit may have already finished debouncing while dispatch was pending.
        if (this._timer !== undefined) return;
        if (this._hasPendingCalculation || this._waitingCommandQueue.length > 0) {
            this._scheduleFlush();
        } else {
            this._session.setCalculationPending(false);
        }
    }

    private _handleCalculationNotification(params: ISetFormulaCalculationNotificationMutation): void {
        if (params.stageInfo != null) {
            if (!this._executionInProgress) {
                this._executionInProgress = true;
                this._session.setCalculationPending(true);
            }
            return;
        }

        const state = params.functionsExecutedState;
        if (state == null) {
            return;
        }

        const calculationCompleted = state === FormulaExecutedStateType.STOP_EXECUTION ||
            state === FormulaExecutedStateType.SUCCESS ||
            state === FormulaExecutedStateType.NOT_EXECUTED;
        if (!calculationCompleted || !this._executionInProgress) {
            return;
        }

        this._executionInProgress = false;
        this._stopRequested = false;
        if (state === FormulaExecutedStateType.STOP_EXECUTION) {
            this._pendingDirtyData = mergeDirtyData(this._runningDirtyData, this._pendingDirtyData);
        }
        this._runningDirtyData = createEmptyDirtyData();

        if (this._hasPendingCalculation || this._waitingCommandQueue.length > 0) {
            this._scheduleFlush();
        } else {
            this._session.setCalculationPending(false);
        }
    }

    private _generateDirty(commands: ICommandInfo[]): IFormulaDirtyData {
        const result = createEmptyDirtyData();
        const rangeKeys = new Set<string>();
        for (const command of commands) {
            const conversion = this._activeDirtyManagerService.get(command.id);
            if (conversion) {
                appendDirtyData(result, conversion.getDirtyData(command), rangeKeys);
            }
        }
        return result;
    }
}

function createEmptyDirtyData(): IFormulaDirtyData {
    return {
        forceCalculation: false,
        dirtyRanges: [],
        dirtyNameMap: Object.create(null),
        dirtyDefinedNameMap: Object.create(null),
        dirtySuperTableMap: Object.create(null),
        dirtyUnitFeatureMap: Object.create(null),
        dirtyUnitOtherFormulaMap: Object.create(null),
        clearDependencyTreeCache: Object.create(null),
    };
}

export function mergeDirtyData(left: Partial<IFormulaDirtyData>, right: Partial<IFormulaDirtyData>): IFormulaDirtyData {
    const result = createEmptyDirtyData();
    const rangeKeys = new Set<string>();
    appendDirtyData(result, left, rangeKeys);
    appendDirtyData(result, right, rangeKeys);
    return result;
}

// The accumulator owns its nested maps; command payloads and running sessions stay unchanged.
function appendDirtyData(target: IFormulaDirtyData, source: Partial<IFormulaDirtyData>, rangeKeys: Set<string>): void {
    if (source.dirtyCalculationRegion) target.dirtyCalculationRegion = true;
    if (source.dirtyIterationUnits?.length) {
        target.dirtyIterationUnits = Array.from(new Set([...(target.dirtyIterationUnits ?? []), ...source.dirtyIterationUnits]));
    }
    if (source.dirtyReferenceUnits?.length) {
        target.dirtyReferenceUnits = Array.from(new Set([...(target.dirtyReferenceUnits ?? []), ...source.dirtyReferenceUnits]));
    }
    mergeDirtyRanges(target.dirtyRanges, source.dirtyRanges ?? [], rangeKeys);
    mergeDirtyUnitStringMap(target.dirtyNameMap, source.dirtyNameMap);
    mergeDirtyUnitStringMap(target.dirtyDefinedNameMap, source.dirtyDefinedNameMap);
    mergeDirtyUnitStringMap(target.dirtySuperTableMap ??= Object.create(null), source.dirtySuperTableMap);
    mergeDirtyUnitNestedMap(target.dirtyUnitFeatureMap, source.dirtyUnitFeatureMap);
    mergeDirtyUnitNestedMap(target.dirtyUnitOtherFormulaMap, source.dirtyUnitOtherFormulaMap);
    mergeDirtyUnitStringMap(target.clearDependencyTreeCache, source.clearDependencyTreeCache);
    target.forceCalculation = target.forceCalculation || Boolean(source.forceCalculation);
}

function mergeDirtyRanges(target: IUnitRange[], source: IUnitRange[], keys: Set<string>): void {
    source.forEach((range) => {
        const key = getDirtyRangeKey(range);
        if (!keys.has(key)) {
            keys.add(key);
            target.push(range);
        }
    });
}

function getDirtyRangeKey({ unitId, sheetId, range }: IUnitRange): string {
    return JSON.stringify([unitId, sheetId, range.startRow, range.startColumn, range.endRow, range.endColumn, range.rangeType]);
}

function mergeDirtyUnitStringMap(target: IDirtyUnitStringMap, right?: IDirtyUnitStringMap): void {
    Object.entries(right ?? {}).forEach(([unitId, values]) => {
        Object.assign(target[unitId] ??= Object.create(null), values);
    });
}

function mergeDirtyUnitNestedMap(target: IDirtyUnitFeatureMap, right?: IDirtyUnitFeatureMap): void {
    Object.entries(right ?? {}).forEach(([unitId, sheets]) => {
        const unitResult = target[unitId] ??= Object.create(null);
        Object.entries(sheets ?? {}).forEach(([sheetId, values]) => {
            Object.assign(unitResult[sheetId] ??= Object.create(null), values);
        });
    });
}

function hasDirtyData(dirtyData: IFormulaDirtyData): boolean {
    return dirtyData.forceCalculation || dirtyData.dirtyCalculationRegion ||
        Boolean(dirtyData.dirtyIterationUnits?.length) ||
        Boolean(dirtyData.dirtyReferenceUnits?.length) ||
        dirtyData.dirtyRanges.length > 0 ||
        hasNestedValue(dirtyData.dirtyNameMap) ||
        hasNestedValue(dirtyData.dirtyDefinedNameMap) ||
        hasNestedValue(dirtyData.dirtySuperTableMap) ||
        hasNestedValue(dirtyData.dirtyUnitFeatureMap) ||
        hasNestedValue(dirtyData.dirtyUnitOtherFormulaMap) ||
        hasNestedValue(dirtyData.clearDependencyTreeCache);
}

function hasNestedValue(value: unknown): boolean {
    if (value == null) {
        return false;
    }
    if (typeof value !== 'object') {
        return true;
    }
    return Object.values(value as Record<string, unknown>).some(hasNestedValue);
}

function dirtyDataIntersects(left: IFormulaDirtyData, right: IFormulaDirtyData): boolean {
    if (left.dirtyCalculationRegion || right.dirtyCalculationRegion || left.forceCalculation || right.forceCalculation || left.dirtyReferenceUnits?.length || right.dirtyReferenceUnits?.length || left.dirtyIterationUnits?.length || right.dirtyIterationUnits?.length) {
        return true;
    }

    const rangesIntersect = left.dirtyRanges.some((leftRange) => right.dirtyRanges.some((rightRange) =>
        leftRange.unitId === rightRange.unitId &&
        leftRange.sheetId === rightRange.sheetId &&
        Rectangle.intersects(leftRange.range, rightRange.range)
    ));
    if (rangesIntersect || clearedSheetIntersects(left, right) || clearedSheetIntersects(right, left)) {
        return true;
    }

    return [
        [left.dirtyNameMap, right.dirtyNameMap],
        [left.dirtyDefinedNameMap, right.dirtyDefinedNameMap],
        [left.dirtySuperTableMap, right.dirtySuperTableMap],
        [left.dirtyUnitFeatureMap, right.dirtyUnitFeatureMap],
        [left.dirtyUnitOtherFormulaMap, right.dirtyUnitOtherFormulaMap],
        [left.clearDependencyTreeCache, right.clearDependencyTreeCache],
    ].some(([leftMap, rightMap]) => hasSameNestedKey(leftMap, rightMap));
}

function clearedSheetIntersects(cleared: IFormulaDirtyData, dirty: IFormulaDirtyData): boolean {
    return Object.entries(cleared.clearDependencyTreeCache).some(([unitId, sheets]) =>
        Object.keys(sheets ?? {}).some((sheetId) =>
            dirty.dirtyRanges.some((range) => range.unitId === unitId && range.sheetId === sheetId) ||
            dirty.dirtyNameMap[unitId]?.[sheetId] != null ||
            dirty.dirtyUnitFeatureMap[unitId]?.[sheetId] != null ||
            dirty.dirtyUnitOtherFormulaMap[unitId]?.[sheetId] != null
        )
    );
}

function hasSameNestedKey(left: unknown, right: unknown): boolean {
    if (left == null || right == null || typeof left !== 'object' || typeof right !== 'object') {
        return left != null && right != null;
    }

    const rightRecord = right as Record<string, unknown>;
    return Object.entries(left as Record<string, unknown>).some(([key, value]) =>
        Object.prototype.hasOwnProperty.call(rightRecord, key) && hasSameNestedKey(value, rightRecord[key])
    );
}
