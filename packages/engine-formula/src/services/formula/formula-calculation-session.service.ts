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

import type { IDisposable } from '@univerjs/core';
import type { Observable } from 'rxjs';
import { RxDisposable, toDisposable } from '@univerjs/core';
import {
    AsyncSubject,
    BehaviorSubject,
    filter,
    firstValueFrom,
    forkJoin,
    from,
    map,
    merge,
    mergeMap,
    of,
    Subject,
    switchMap,
    take,
    takeLast,
    takeUntil,
    throwError,
    throwIfEmpty,
    timeout,
} from 'rxjs';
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
    readonly applied$: AsyncSubject<void>;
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

export class FormulaCalculationSessionService extends RxDisposable {
    private _capturePendingDispatch?: (restarting: boolean) => Observable<void> | undefined;
    private readonly _pendingPreparations = new Set<Promise<void>>();
    private readonly _scheduledRegistrations = new Set<() => void>();

    private readonly _state$ = new BehaviorSubject<IFormulaCalculationSessionState>(INITIAL_SESSION_STATE);
    private readonly _emittedApplications$ = new Subject<Observable<void>>();

    private readonly _resultApplied$ = new Subject<{ result: ISetFormulaCalculationResultMutation; sessionId: number | null }>();
    private readonly _applications = new WeakMap<ISetFormulaCalculationResultMutation, IFormulaResultApplication>();
    private readonly _pendingApplications = new Set<AsyncSubject<void>>();
    private readonly _completedResults = new WeakSet<ISetFormulaCalculationResultMutation>();
    private readonly _applicationErrors = new WeakMap<ISetFormulaCalculationResultMutation, Error>();
    private _currentResult: ISetFormulaCalculationResultMutation | null = null;
    private _currentApplication$?: AsyncSubject<void>;

    private _preAppliedSessionTypes = new Set<FormulaResultApplicationType>();

    private readonly _preAppliedResultTypes = new WeakMap<
        ISetFormulaCalculationResultMutation,
        Set<FormulaResultApplicationType>
    >();

    readonly state$ = this._state$.asObservable();

    readonly resultApplied$ = this._resultApplied$.pipe(map(({ result }) => result));
    readonly appliedSession$ = this._resultApplied$.pipe(
        map(({ sessionId }) => sessionId),
        filter((sessionId): sessionId is number => sessionId !== null)
    );

    get state(): IFormulaCalculationSessionState {
        return this._state$.getValue();
    }

    override dispose(): void {
        this._scheduledRegistrations.clear();
        this._pendingPreparations.clear();
        this._pendingApplications.clear();
        this._currentResult = null;
        this._currentApplication$ = undefined;
        super.dispose();
        this._emittedApplications$.complete();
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
        this._currentApplication$ = undefined;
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
        this._preAppliedResultTypes.get(result)?.forEach((type) => pending.delete(type));
        this._preAppliedResultTypes.delete(result);

        const application = { pending, applied$: new AsyncSubject<void>(), sessionId: this.state.id };
        this._applications.set(result, application);
        this._pendingApplications.add(application.applied$);
        this._currentResult = result;
        this._currentApplication$ = application.applied$;
        // Bind existing readers before a state subscriber can start a different calculation.
        this._emittedApplications$.next(application.applied$);
        this._emit({ ...this.state, resultEmitted: true, resultApplied: !pending.size && !this._applicationErrors.has(result) });
        const error = this._applicationErrors.get(result);
        if (error) {
            this.markResultApplicationFailed(result, error);
        } else if (!pending.size) {
            this._finishApplication(result, application, this._currentResult === result);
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
        if (this._completedResults.has(target)) return;
        const application = this._applications.get(target);
        if (!application) {
            const types = this._preAppliedResultTypes.get(target) ?? new Set<FormulaResultApplicationType>();
            types.add(type);
            this._preAppliedResultTypes.set(target, types);
            return;
        }
        if (!application.pending.delete(type) || application.pending.size) return;

        const current = this._currentResult === target;
        if (current) this._emit({ ...this.state, resultApplied: true });
        this._finishApplication(target, application, !current || this._currentResult === target);
    }

    /** Reject readers of the exact result whose model write failed, including an acknowledgement before emission. */
    markResultApplicationFailed(result: ISetFormulaCalculationResultMutation, error: Error): void {
        if (this._completedResults.has(result)) return;
        this._applicationErrors.set(result, error);
        const application = this._applications.get(result);
        if (!application) return;
        this._applications.delete(result);
        this._completedResults.add(result);
        this._pendingApplications.delete(application.applied$);
        if (this._currentResult === result) this._currentResult = null;
        application.applied$.error(error);
    }

    /** Snapshot replay has already written this result in its own calculation runtime. */
    reportReplayedResultApplied(result: ISetFormulaCalculationResultMutation): void {
        if (this._completedResults.has(result)) return;
        this._completedResults.add(result);
        this._resultApplied$.next({ result, sessionId: null });
    }

    /** Register the scheduler that seals the current queue and emits once for each captured batch at dispatch. */
    registerPendingDispatch(provider: (restarting: boolean) => Observable<void> | undefined): IDisposable {
        if (this._capturePendingDispatch) {
            throw new Error('Formula calculation dispatch provider is already registered');
        }
        this._capturePendingDispatch = provider;
        return toDisposable(() => {
            if (this._capturePendingDispatch === provider) {
                this._capturePendingDispatch = undefined;
            }
        });
    }

    /** Track work already requested that will submit a calculation command after asynchronous preparation. */
    trackCalculationPreparation(preparation: Promise<void>): void {
        this._pendingPreparations.add(preparation);
        const remove = () => this._pendingPreparations.delete(preparation);
        preparation.then(remove, remove);
    }

    /**
     * Schedule deferred formula registration or dirty marking caused by a host mutation.
     * A result waiter runs the callback before capturing pending work, so the callback must submit
     * its dirty command or register its pending calculation work before returning.
     */
    scheduleFormulaRegistration(register: () => void): void {
        const run = () => {
            if (this._scheduledRegistrations.delete(run)) register();
        };
        this._scheduledRegistrations.add(run);
        queueMicrotask(run);
    }

    /** Rejects on timeout, on a reported registration, dispatch, or write error, or on disposal while waiting. */
    async waitForLatestApplied(timeoutMs?: number): Promise<void> {
        const disposedError = () => new Error('Formula calculation runtime disposed');
        if (this._disposed) throw disposedError();
        this._scheduledRegistrations.forEach((register) => register());
        const applied$ = this._pendingPreparations.size
            ? from(Promise.all(this._pendingPreparations)).pipe(switchMap(() => this._waitForQueuedCalculation()))
            : this._waitForQueuedCalculation();

        const result$ = applied$.pipe(takeUntil(this.dispose$), throwIfEmpty(disposedError));
        if (timeoutMs == null) return firstValueFrom(result$);
        return firstValueFrom(result$.pipe(timeout({
            first: timeoutMs,
            with: () => throwError(() => new Error('Calculation end timeout')),
        })));
    }

    private _waitForQueuedCalculation(restarting = false): Observable<void> {
        const dispatches = this._capturePendingDispatch?.(restarting);
        const current = this._waitForSessionResult();
        if (!dispatches && !this._pendingApplications.size) return current;
        // Capture earlier writes once. Each dispatch then contributes only its own result.
        const applications = new Set<Observable<void>>(restarting ? [] : this._pendingApplications);
        applications.add(current);
        if (dispatches) {
            applications.add(dispatches.pipe(mergeMap(() => this._waitForSessionResult()), takeLast(1)));
        }
        return forkJoin([...applications]).pipe(map(() => undefined));
    }

    private _waitForSessionResult(): Observable<void> {
        if (this._currentApplication$) return this._currentApplication$;
        if (!this.state.started || this._isAppliedTerminalState(this.state)) return of(undefined);
        return merge(
            this._emittedApplications$,
            this.state$.pipe(
                filter((state) => this._isAppliedTerminalState(state)),
                map((state) => state.stopped ? this._waitForQueuedCalculation(true) : of(undefined))
            )
        ).pipe(
            take(1),
            switchMap((application) => application)
        );
    }

    private _emit(state: IFormulaCalculationSessionState): void {
        this._state$.next(state);
    }

    private _finishApplication(
        result: ISetFormulaCalculationResultMutation,
        application: IFormulaResultApplication,
        notify: boolean
    ): void {
        if (this._completedResults.has(result)) return;
        this._applications.delete(result);
        this._completedResults.add(result);
        this._pendingApplications.delete(application.applied$);
        if (this._currentResult === result) this._currentResult = null;
        if (notify) this._resultApplied$.next({ result, sessionId: application.sessionId });
        application.applied$.next();
        application.applied$.complete();
    }

    private _isAppliedTerminalState(state: IFormulaCalculationSessionState): boolean {
        if (!state.started || !state.resultApplied) {
            return false;
        }

        return state.stopped || state.completed || state.resultEmitted;
    }
}
