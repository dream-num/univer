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

import { Disposable, ILogService, UniverError, UniverErrorCode } from '@univerjs/core';
import { BehaviorSubject, filter, firstValueFrom, map, Subject, throwError, timeout } from 'rxjs';
import type { ISetFormulaCalculationResultMutation } from '../../commands/mutations/set-formula-calculation.mutation';
import type { IExecutionInProgressParams } from '../runtime.service';
import { FormulaExecutedStateType, FormulaExecuteStageType } from '../runtime.service';

export interface IFormulaCalculationSessionState {
    id: number;
    initialized: boolean;
    started: boolean;
    progress: IExecutionInProgressParams | null;
    stopped: boolean;
    completed: boolean;
    resultEmitted: boolean;
    resultApplied: boolean;
}

export enum FormulaResultApplicationType {
    SHEET = 'sheet',
    BASE = 'base',
    OTHER_FORMULA = 'other-formula',
}

interface IFormulaResultApplication {
    readonly pending: Set<FormulaResultApplicationType>;
    readonly sessionId: number;
}

const INITIAL_SESSION_STATE: IFormulaCalculationSessionState = {
    id: 0,
    initialized: false,
    started: false,
    progress: null,
    stopped: false,
    completed: false,
    resultEmitted: false,
    resultApplied: true,
};

export class FormulaCalculationSessionService extends Disposable {
    private readonly _state$ = new BehaviorSubject<IFormulaCalculationSessionState>(INITIAL_SESSION_STATE);
    private readonly _settled$ = new Subject<void>();
    private readonly _resultApplied$ = new Subject<{
        result: ISetFormulaCalculationResultMutation;
        sessionId: number | null;
    }>();

    private _calculationPending = false;
    private _preparations = 0;
    private _pendingWrites = 0;
    private readonly _applications = new WeakMap<ISetFormulaCalculationResultMutation, IFormulaResultApplication>();
    private readonly _completedResults = new WeakSet<ISetFormulaCalculationResultMutation>();
    private readonly _failedResults = new WeakSet<ISetFormulaCalculationResultMutation>();
    private _currentResult: ISetFormulaCalculationResultMutation | null = null;

    private readonly _preAppliedSessionTypes = new Set<FormulaResultApplicationType>();

    private readonly _earlyApplications = new WeakMap<
        ISetFormulaCalculationResultMutation,
        Set<FormulaResultApplicationType>
    >();

    readonly state$ = this._state$.asObservable();

    readonly resultApplied$ = this._resultApplied$.pipe(map(({ result }) => result));
    readonly appliedSession$ = this._resultApplied$.pipe(
        map(({ sessionId }) => sessionId),
        filter((sessionId): sessionId is number => sessionId !== null)
    );

    constructor(@ILogService private readonly _logService: ILogService) {
        super();
    }

    get state(): IFormulaCalculationSessionState {
        return this._state$.getValue();
    }

    override dispose(): void {
        this._currentResult = null;
        super.dispose();
        this._settled$.complete();
        this._state$.complete();
        this._resultApplied$.complete();
    }

    initialize(): void {
        this._emit({
            ...this.state,
            initialized: true,
        });
    }

    start(): void {
        this._currentResult = null;
        this._preAppliedSessionTypes.clear();
        this._emit({
            id: this.state.id + 1,
            initialized: this.state.initialized,
            started: true,
            progress: null,
            stopped: false,
            completed: false,
            resultEmitted: false,
            resultApplied: false,
        });
    }

    updateProgress(progress: IExecutionInProgressParams): void {
        if (!this.state.started) {
            this.start();
        }

        const noCalculation = (
            progress.stage === FormulaExecuteStageType.START_CALCULATION ||
            progress.stage === FormulaExecuteStageType.START_CALCULATION_ARRAY_FORMULA
        ) && progress.totalFormulasToCalculate + progress.totalArrayFormulasToCalculate === 0;

        this._emit({
            ...this.state,
            progress,
            completed: this.state.completed || progress.stage === FormulaExecuteStageType.CALCULATION_COMPLETED || noCalculation,
            resultApplied: this.state.resultApplied || noCalculation,
        });
    }

    markStopped(): void {
        this._emit({
            ...this.state,
            stopped: true,
            completed: true,
            resultApplied: true,
        });
    }

    markCompleted(state: FormulaExecutedStateType): void {
        // A successful execution publishes its result before the terminal notification.
        // Cancellation of that mutation must not leave the engine permanently awaiting a result.
        if (state === FormulaExecutedStateType.SUCCESS && this.state.started &&
            !this.state.resultEmitted && !this.state.resultApplied) {
            this._logService.error('[FormulaCalculationSessionService]', 'Formula calculation result was not published');
        }
        const noResultToApply = state === FormulaExecutedStateType.NOT_EXECUTED || state === FormulaExecutedStateType.INITIAL;
        this._emit({
            ...this.state,
            stopped: state === FormulaExecutedStateType.STOP_EXECUTION,
            completed: state !== FormulaExecutedStateType.INITIAL,
            resultApplied: this.state.resultApplied || noResultToApply || state === FormulaExecutedStateType.STOP_EXECUTION,
        });
    }

    markResultEmitted(
        result: ISetFormulaCalculationResultMutation,
        pendingApplications: boolean | Iterable<FormulaResultApplicationType>
    ): void {
        if (this._completedResults.has(result) || this._applications.has(result)) return;
        const pending = typeof pendingApplications === 'boolean'
            ? new Set(pendingApplications ? [FormulaResultApplicationType.SHEET] : [])
            : new Set(pendingApplications);
        this._preAppliedSessionTypes.forEach((type) => pending.delete(type));
        this._preAppliedSessionTypes.clear();
        const early = this._earlyApplications.get(result);
        early?.forEach((type) => pending.delete(type));
        this._earlyApplications.delete(result);

        const application = { pending, sessionId: this.state.id };
        this._applications.set(result, application);
        this._pendingWrites++;
        this._currentResult = result;
        const applied = !pending.size && !this._failedResults.has(result);
        this._emit({ ...this.state, resultEmitted: true, resultApplied: applied });
        if (!pending.size) {
            this._finishApplication(result, application, applied && this._currentResult === result);
        }
    }

    markResultApplied(
        type = FormulaResultApplicationType.SHEET,
        result?: ISetFormulaCalculationResultMutation
    ): void {
        const target = result ?? this._currentResult;
        if (!target) {
            if (!this.state.resultEmitted) this._preAppliedSessionTypes.add(type);
            return;
        }
        this._settleApplication(target, type, true);
    }

    /** A failed writer must still wait for the other models, without publishing a successful result. */
    markResultApplicationFailed(result: ISetFormulaCalculationResultMutation, type: FormulaResultApplicationType): void {
        this._settleApplication(result, type, false);
    }

    private _settleApplication(
        result: ISetFormulaCalculationResultMutation,
        type: FormulaResultApplicationType,
        applied: boolean
    ): void {
        if (this._completedResults.has(result)) return;
        const application = this._applications.get(result);
        if (application && !application.pending.delete(type)) return;
        if (!applied) this._failedResults.add(result);
        if (!application) {
            // A synchronous model writer can finish before the result listener runs.
            const types = this._earlyApplications.get(result) ?? new Set<FormulaResultApplicationType>();
            types.add(type);
            this._earlyApplications.set(result, types);
            return;
        }
        if (application.pending.size) return;

        const current = this._currentResult === result;
        const success = !this._failedResults.has(result);
        if (current && success) this._emit({ ...this.state, resultApplied: true });
        this._finishApplication(result, application, success && (!current || this._currentResult === result));
    }

    /** Snapshot replay has already written this result in its own calculation runtime. */
    reportReplayedResultApplied(result: ISetFormulaCalculationResultMutation): void {
        if (this._completedResults.has(result)) return;
        this._completedResults.add(result);
        this._resultApplied$.next({ result, sessionId: null });
    }

    /** The trigger owns batching, including the gap between a stop and its replacement. */
    setCalculationPending(pending: boolean): void {
        this._calculationPending = pending;
        if (!pending) this._notifyIfIdle();
    }

    /** A value change listener can run before the trigger sees the same mutation. */
    runWithPendingMutation(notify: () => void): void {
        this._preparations++;
        try {
            notify();
        } finally {
            this._finishPreparation();
        }
    }

    /** Track asynchronous registration until the trigger has observed its dirty command. */
    trackCalculationPreparation(preparation: Promise<void | boolean>): void {
        this._preparations++;
        preparation.then((submitted) => {
            if (submitted === false && !this._disposed) {
                this._logService.warn('[FormulaCalculationSessionService]', 'Formula calculation request was cancelled');
            }
            this._finishPreparation();
        }, (error) => {
            if (!this._disposed) {
                this._logService.error('[FormulaCalculationSessionService]', 'Formula preparation failed', error);
            }
            this._finishPreparation();
        });
    }

    private _finishPreparation(): void {
        this._preparations--;
        this._notifyIfIdle();
    }

    scheduleFormulaRegistration(register: () => void | Promise<boolean>): void {
        this.trackCalculationPreparation(Promise.resolve().then<void | boolean>(() => {
            if (!this._disposed) return register();
        }));
    }

    /**
     * Resolves at idle without flushing pending work. The legacy start watchdog is ignored.
     * Call after submitting the operation that may schedule calculation.
     */
    waitForLatestApplied(timeoutMs?: number, _startWatchdog?: number): Promise<void> {
        if (this._disposed || this._isIdle()) return Promise.resolve();

        const settled$ = timeoutMs == null
            ? this._settled$
            : this._settled$.pipe(timeout({
                first: timeoutMs,
                with: () => throwError(() => new UniverError(UniverErrorCode.CALCULATION_TIMEOUT, 'Calculation end timeout')),
            }));
        // Disposal completes the stream even when the current calculation never finished.
        return firstValueFrom(settled$, { defaultValue: undefined });
    }

    private _isIdle(): boolean {
        const state = this.state;
        return !this._calculationPending && !this._preparations && !this._pendingWrites &&
            (!state.started || state.resultEmitted || state.completed);
    }

    private _notifyIfIdle(): void {
        if (!this._settled$.observed || !this._isIdle()) return;
        // A state listener may synchronously enqueue another calculation or start a model write.
        queueMicrotask(() => {
            if (!this._disposed && this._isIdle()) this._settled$.next();
        });
    }

    private _emit(state: IFormulaCalculationSessionState): void {
        this._state$.next(state);
        this._notifyIfIdle();
    }

    private _finishApplication(
        result: ISetFormulaCalculationResultMutation,
        application: IFormulaResultApplication,
        notify: boolean
    ): void {
        if (this._completedResults.has(result)) return;
        this._applications.delete(result);
        this._completedResults.add(result);
        this._pendingWrites--;
        if (this._currentResult === result) this._currentResult = null;
        if (notify) this._resultApplied$.next({ result, sessionId: application.sessionId });
        this._notifyIfIdle();
    }
}
