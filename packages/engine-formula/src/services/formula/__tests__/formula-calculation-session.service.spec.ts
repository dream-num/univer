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

import { DesktopLogService, ICommandService, ILogService, Injector, Univer, UniverInstanceType } from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
    ISetFormulaCalculationResultMutation,
} from '../../../commands/mutations/set-formula-calculation.mutation';
import { SetFormulaCalculationStartMutation } from '../../../commands/mutations/set-formula-calculation.mutation';
import { SetOtherFormulaMutation } from '../../../commands/mutations/set-other-formula.mutation';
import { UniverFormulaEnginePlugin } from '../../../plugin';
import { RegisterOtherFormulaService } from '../../register-other-formula.service';
import { FormulaExecutedStateType, FormulaExecuteStageType } from '../../runtime.service';
import { FormulaCalculationSessionService, FormulaResultApplicationType } from '../formula-calculation-session.service';

function createService(): FormulaCalculationSessionService {
    const injector = new Injector();
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([FormulaCalculationSessionService]);
    return injector.get(FormulaCalculationSessionService);
}

describe('FormulaCalculationSessionService', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it.skipIf(typeof (globalThis as { gc?: () => void }).gc !== 'function')(
        'releases the completed result after every model acknowledges it',
        async () => {
            const service = createService();
            service.initialize();
            service.start();
            let applications = 0;
            const subscription = service.resultApplied$.subscribe(() => applications++);
            const reference = (() => {
                const result = { unitData: { book: { sheet: { 0: { 0: { v: 42 } } } } }, unitOtherData: {} };
                const reference = new WeakRef(result);
                service.markResultEmitted(result, [
                    FormulaResultApplicationType.SHEET,
                    FormulaResultApplicationType.BASE,
                    FormulaResultApplicationType.OTHER_FORMULA,
                ]);
                service.markResultApplied(FormulaResultApplicationType.SHEET, result);
                service.markResultApplied(FormulaResultApplicationType.BASE, result);
                expect(applications).toBe(0);
                expect(service.state.resultApplied).toBe(false);
                service.markResultApplied(FormulaResultApplicationType.OTHER_FORMULA, result);
                return reference;
            })();
            expect(applications).toBe(1);
            expect(service.state.resultApplied).toBe(true);
            const collect = (globalThis as { gc?: () => void }).gc;
            expect(collect).toBeTypeOf('function');
            for (let attempt = 0; attempt < 20; attempt++) {
                await new Promise((resolve) => setTimeout(resolve, 0));
                collect!();
                if (reference.deref() == null) break;
            }
            expect(reference.deref()).toBeUndefined();
            expect(applications).toBe(1);
            expect(service.state.resultApplied).toBe(true);
            subscription.unsubscribe();
            service.dispose();
        }
    );

    it('ignores repeated acknowledgements without pre-applying a later result', () => {
        const service = createService();
        const first = { unitData: {}, unitOtherData: {} };
        const second = { unitData: {}, unitOtherData: {} };
        let applications = 0;
        const subscription = service.resultApplied$.subscribe(() => applications++);
        service.start();
        service.markResultEmitted(first, true);
        service.markResultApplied(FormulaResultApplicationType.SHEET, first);
        service.markResultApplied();
        service.markResultApplied(FormulaResultApplicationType.SHEET, first);
        service.markResultEmitted(first, true);
        service.markResultApplied(FormulaResultApplicationType.SHEET, first);
        expect(applications).toBe(1);
        service.markResultEmitted(second, true);
        expect(service.state.resultApplied).toBe(false);
        service.markResultApplied(FormulaResultApplicationType.SHEET, second);
        expect(applications).toBe(2);
        subscription.unsubscribe();
    });

    it('keeps every reader waiting for a newer result after an older write fails', async () => {
        vi.useFakeTimers();
        const service = createService();
        const first = { unitData: {}, unitOtherData: {} };
        const second = { unitData: {}, unitOtherData: {} };
        const applied: ISetFormulaCalculationResultMutation[] = [];
        service.resultApplied$.subscribe((result) => applied.push(result));
        service.start();
        service.markResultEmitted(first, true);
        const firstRead = service.waitForLatestApplied().then(() => applied.slice());
        service.start();
        service.markResultEmitted(second, true);
        const both = service.waitForLatestApplied().then(() => applied.slice());

        service.markResultApplicationFailed(first, FormulaResultApplicationType.SHEET);
        await vi.advanceTimersByTimeAsync(0);
        service.markResultApplied(FormulaResultApplicationType.SHEET, second);
        await expect(firstRead).resolves.toEqual([second]);
        await expect(both).resolves.toEqual([second]);
        expect(applied[0]).toBe(second);
        service.dispose();
    });

    it.each([false, true])('waits for Base after a failed sheet write without publishing success (early: %s)', async (early) => {
        vi.useFakeTimers();
        const service = createService();
        const result = { unitData: {}, unitOtherData: {} };
        const applied: ISetFormulaCalculationResultMutation[] = [];
        service.resultApplied$.subscribe((value) => applied.push(value));
        service.start();
        const fail = () => service.markResultApplicationFailed(result, FormulaResultApplicationType.SHEET);
        if (early) fail();
        service.markResultEmitted(result, [FormulaResultApplicationType.SHEET, FormulaResultApplicationType.BASE]);
        let settled = false;
        const read = service.waitForLatestApplied().then(() => {
            settled = true;
        });
        if (!early) fail();
        await vi.advanceTimersByTimeAsync(0);
        expect(settled).toBe(false);
        service.markResultApplied(FormulaResultApplicationType.BASE, result);
        await read;
        expect(service.state.resultApplied).toBe(false);
        expect(applied).toEqual([]);
        service.dispose();
    });

    it('keeps a reentrant next session pending when the previous result is released', () => {
        const service = createService();
        const first = { unitData: {}, unitOtherData: {} };
        const second = { unitData: {}, unitOtherData: {} };
        const applied: ISetFormulaCalculationResultMutation[] = [];
        const subscription = service.resultApplied$.subscribe((result) => {
            applied.push(result);
            if (result === first) {
                service.start();
                service.markResultEmitted(second, true);
            }
        });
        service.start();
        service.markResultEmitted(first, true);
        service.markResultApplied(FormulaResultApplicationType.SHEET, first);
        expect(service.state.id).toBe(2);
        expect(service.state.resultApplied).toBe(false);
        service.markResultApplied(FormulaResultApplicationType.SHEET, first);
        expect(service.state.resultApplied).toBe(false);
        service.markResultApplied(FormulaResultApplicationType.SHEET, second);
        expect(applied).toEqual([first, second]);
        expect(service.state.resultApplied).toBe(true);
        subscription.unsubscribe();
    });

    it.each(['emit', 'ack'] as const)('keeps a session started by the %s state notification pending', async (phase) => {
        const service = createService();
        const first = { unitData: {}, unitOtherData: {} };
        const second = { unitData: {}, unitOtherData: {} };
        const applied: ISetFormulaCalculationResultMutation[] = [];
        const resultSubscription = service.resultApplied$.subscribe((result) => applied.push(result));
        service.start();
        let restarted = false;
        const stateSubscription = service.state$.subscribe((state) => {
            if (!restarted && state.id === 1 && state.resultEmitted && state.resultApplied) {
                restarted = true;
                service.start();
                service.markResultEmitted(second, true);
            }
        });
        const firstApplied = service.waitForLatestApplied(1_000);
        service.markResultEmitted(first, phase === 'ack');
        if (phase === 'ack') service.markResultApplied(FormulaResultApplicationType.SHEET, first);
        await Promise.resolve();
        expect(restarted).toBe(true);
        expect(service.state.id).toBe(2);
        expect(service.state.resultApplied).toBe(false);
        expect(applied).toEqual([]);
        service.markResultApplied(FormulaResultApplicationType.SHEET, second);
        await firstApplied;
        expect(applied).toEqual([second]);
        expect(service.state.resultApplied).toBe(true);
        stateSubscription.unsubscribe();
        resultSubscription.unsubscribe();
        service.dispose();
    });

    it('keeps a different result emitted reentrantly in the same session pending', () => {
        const service = createService();
        const first = { unitData: {}, unitOtherData: {} };
        const second = { unitData: {}, unitOtherData: {} };
        const applied: ISetFormulaCalculationResultMutation[] = [];
        const subscription = service.resultApplied$.subscribe((result) => {
            applied.push(result);
            if (result === first) service.markResultEmitted(second, true);
        });
        service.start();
        service.markResultEmitted(first, true);
        service.markResultApplied(FormulaResultApplicationType.SHEET, first);
        expect(service.state.id).toBe(1);
        expect(service.state.resultApplied).toBe(false);
        expect(applied).toEqual([first]);
        service.markResultApplied(FormulaResultApplicationType.SHEET, second);
        expect(applied).toEqual([first, second]);
        expect(service.state.resultApplied).toBe(true);
        subscription.unsubscribe();
        service.dispose();
    });

    it('stores lifecycle flags and progress for the active session', () => {
        const service = createService();
        service.initialize();

        service.start();
        const progress = {
            stage: FormulaExecuteStageType.START_CALCULATION,
            totalFormulasToCalculate: 2,
            completedFormulasCount: 0,
            totalArrayFormulasToCalculate: 0,
            completedArrayFormulasCount: 0,
            formulaCycleIndex: 0,
        };

        service.updateProgress(progress);
        expect(service.state).toMatchObject({
            started: true,
            progress,
            stopped: false,
            completed: false,
            resultApplied: false,
        });

        service.markCompleted(FormulaExecutedStateType.SUCCESS);
        expect(service.state).toMatchObject({
            completed: true,
            stopped: false,
            resultApplied: false,
        });
    });

    it('resolves at an applied session even if another calculation starts immediately afterwards', async () => {
        const service = createService();
        service.initialize();
        service.start();
        service.markResultEmitted({ unitData: {}, unitOtherData: {} }, false);
        const applied = service.waitForLatestApplied();

        service.start();
        await applied;
        expect(service.state.resultApplied).toBe(false);
    });

    it('emits result applied when value application is observed', async () => {
        const service = createService();
        service.initialize();
        const result = {
            unitData: {
                unit1: {
                    sheet1: {
                        0: {
                            0: { v: 1 },
                        },
                    },
                },
            },
            unitOtherData: {},
        };
        const appliedResults: unknown[] = [];
        const subscription = service.resultApplied$.subscribe((value) => appliedResults.push(value));

        service.start();
        service.markResultEmitted(result, true);
        expect(appliedResults).toEqual([]);

        service.markResultApplied();
        expect(appliedResults).toEqual([result]);

        subscription.unsubscribe();
    });

    it('emits result applied only once for repeated value application notifications', () => {
        const service = createService();
        service.initialize();
        const result = {
            unitData: {
                unit1: {
                    sheet1: {
                        0: {
                            0: { v: 1 },
                        },
                    },
                },
            },
            unitOtherData: {},
        };
        const appliedResults: unknown[] = [];
        const subscription = service.resultApplied$.subscribe((value) => appliedResults.push(value));

        service.start();
        service.markResultEmitted(result, true);
        service.markResultApplied();
        service.markResultApplied();

        expect(appliedResults).toEqual([result]);

        subscription.unsubscribe();
    });

    it('emits result applied once when result arrives after an application notification', () => {
        const service = createService();
        service.initialize();
        const result = {
            unitData: {
                unit1: {
                    sheet1: {
                        0: {
                            0: { v: 1 },
                        },
                    },
                },
            },
            unitOtherData: {},
        };
        const appliedResults: unknown[] = [];
        const subscription = service.resultApplied$.subscribe((value) => appliedResults.push(value));

        service.start();
        service.markResultApplied();
        service.markResultEmitted(result, true);
        service.markResultApplied();

        expect(appliedResults).toEqual([result]);

        subscription.unsubscribe();
    });

    it('emits result applied immediately when there is no sheet value to apply', () => {
        const service = createService();
        service.initialize();
        const result: ISetFormulaCalculationResultMutation = {
            unitData: {},
            unitOtherData: {},
        };
        const appliedResults: unknown[] = [];
        const subscription = service.resultApplied$.subscribe((value) => appliedResults.push(value));

        service.start();
        service.markResultEmitted(result, false);

        expect(appliedResults).toEqual([result]);

        subscription.unsubscribe();
    });

    it('waits until sheet and other-formula results are both applied', () => {
        const service = createService();
        const result: ISetFormulaCalculationResultMutation = {
            unitData: {},
            unitOtherData: {},
        };
        const appliedResults: ISetFormulaCalculationResultMutation[] = [];
        const subscription = service.resultApplied$.subscribe((value) => appliedResults.push(value));

        service.start();
        service.markResultEmitted(result, [
            FormulaResultApplicationType.SHEET,
            FormulaResultApplicationType.OTHER_FORMULA,
        ]);
        service.markResultApplied(FormulaResultApplicationType.OTHER_FORMULA, result);

        expect(appliedResults).toEqual([]);

        service.markResultApplied(FormulaResultApplicationType.SHEET);

        expect(appliedResults).toEqual([result]);
        subscription.unsubscribe();
    });

    it('correlates ten consecutive mixed sheet and other-formula application cycles', async () => {
        const service = createService();
        service.initialize();
        const inputValues = [10, 3, 77, -5, 1000, 0, 42, 8.5, 999, -1200];
        const appliedResults: ISetFormulaCalculationResultMutation[] = [];
        const subscription = service.resultApplied$.subscribe((result) => appliedResults.push(result));

        for (const [index, value] of inputValues.entries()) {
            const result: ISetFormulaCalculationResultMutation = {
                unitData: {
                    book: {
                        sheet: {
                            0: {
                                0: { v: value },
                            },
                        },
                    },
                },
                unitOtherData: {
                    book: {
                        sheet: {
                            'formula.shape-1': {
                                0: {
                                    0: [[{ v: value * 2 }]],
                                },
                            },
                        },
                    },
                },
            };

            service.start();
            const resultApplied = service.waitForLatestApplied(1_000);
            service.markResultEmitted(result, [
                FormulaResultApplicationType.SHEET,
                FormulaResultApplicationType.OTHER_FORMULA,
            ]);

            if (index % 2 === 0) {
                service.markResultApplied(FormulaResultApplicationType.SHEET, result);
                service.markResultApplied(FormulaResultApplicationType.OTHER_FORMULA, result);
            } else {
                service.markResultApplied(FormulaResultApplicationType.OTHER_FORMULA, result);
                service.markResultApplied(FormulaResultApplicationType.SHEET, result);
            }

            await resultApplied;
            expect(appliedResults.at(-1)).toBe(result);
        }

        expect(appliedResults).toHaveLength(inputValues.length);
        subscription.unsubscribe();
    });

    it('correlates other-formula application observed before result emission', () => {
        const service = createService();
        const result: ISetFormulaCalculationResultMutation = {
            unitData: {},
            unitOtherData: {},
        };
        const appliedResults: ISetFormulaCalculationResultMutation[] = [];
        const subscription = service.resultApplied$.subscribe((value) => appliedResults.push(value));

        service.start();
        service.markResultApplied(FormulaResultApplicationType.OTHER_FORMULA, result);
        service.markResultEmitted(result, [FormulaResultApplicationType.OTHER_FORMULA]);

        expect(appliedResults).toEqual([result]);
        subscription.unsubscribe();
    });

    it.each([SetOtherFormulaMutation.id, SetFormulaCalculationStartMutation.id])(
        'logs a failed deferred host command at %s and settles without rejecting',
        async (commandId) => {
            const univer = new Univer();
            try {
                univer.registerPlugin(UniverFormulaEnginePlugin);
                univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
                    id: 'book',
                    sheetOrder: ['sheet'],
                    sheets: { sheet: { id: 'sheet', name: 'Sheet' } },
                });
                const injector = univer.__getInjector();
                const session = injector.get(FormulaCalculationSessionService);
                const registrations = injector.get(RegisterOtherFormulaService);
                const log = vi.spyOn(injector.get(ILogService).diagnostics!, 'onRecovery');
                const error = new Error('Formula command failed');
                injector.get(ICommandService).beforeCommandExecuted((command) => {
                    if (command.id === commandId) throw error;
                });

                session.scheduleFormulaRegistration(() => {
                    registrations.registerFormulaWithRange('book', 'sheet', '=1');
                });
                await expect(session.waitForLatestApplied(1_000)).resolves.toBeUndefined();
                expect(log).toHaveBeenCalledWith({ operation: expect.stringMatching(/^Formula\./), outcome: 'failed' });
            } finally {
                univer.dispose();
            }
        }
    );

    it('settles pending and subsequent waits when the session is disposed', async () => {
        const service = createService();
        service.start();
        const applied = service.waitForLatestApplied();

        service.dispose();
        await expect(applied).resolves.toBeUndefined();
        await expect(service.waitForLatestApplied()).resolves.toBeUndefined();
    });

    it('observes deferred registrations without running them or missing nested work', async () => {
        const service = createService();
        const order: string[] = [];
        service.scheduleFormulaRegistration(() => {
            order.push('register');
            service.scheduleFormulaRegistration(() => {
                service.start();
                order.push('nested');
            });
        });
        const applied = service.waitForLatestApplied().then(() => order.push('applied'));
        expect(order).toEqual([]);
        await Promise.resolve();
        await Promise.resolve();
        expect(order).toEqual(['register', 'nested']);
        service.markCompleted(FormulaExecutedStateType.NOT_EXECUTED);
        await applied;
        expect(order).toEqual(['register', 'nested', 'applied']);
        service.dispose();
    });

    it('does not reject long-running calculations unless a timeout is provided', async () => {
        vi.useFakeTimers();

        const service = createService();
        service.initialize();
        service.start();

        const waitForApplied = service.waitForLatestApplied();
        let settled = false;
        waitForApplied.then(() => {
            settled = true;
        });

        await vi.advanceTimersByTimeAsync(60_000);
        await Promise.resolve();

        expect(settled).toBe(false);

        service.markResultEmitted({ unitData: {}, unitOtherData: {} }, false);

        await expect(waitForApplied).resolves.toBeUndefined();
    });

    it('rejects long-running calculations when a timeout is provided', async () => {
        vi.useFakeTimers();

        const service = createService();
        service.initialize();
        service.start();

        const waitForApplied = expect(service.waitForLatestApplied(1000)).rejects.toThrow('Calculation end timeout');

        await vi.advanceTimersByTimeAsync(1000);

        await waitForApplied;
    });
});
