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

import type { ICommandInfo, IExecutionOptions } from '@univerjs/core';
import { CommandType, CustomCommandExecutionError, ICommandService, Univer } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDirtyConversionManagerParams } from '../active-dirty-manager.service';
import {
    SetFormulaCalculationNotificationMutation,
    SetFormulaCalculationStartMutation,
    SetFormulaCalculationStopMutation,
    SetTriggerFormulaCalculationStartMutation,
} from '../../commands/mutations/set-formula-calculation.mutation';
import { ActiveDirtyManagerService, IActiveDirtyManagerService } from '../active-dirty-manager.service';
import { FormulaCalculationTriggerService } from '../formula-calculation-trigger.service';
import { FormulaCalculationSessionService } from '../formula/formula-calculation-session.service';
import { FormulaExecutedStateType } from '../runtime.service';

function createTestBed(start = true, firstStart?: Promise<boolean>) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    injector.add([IActiveDirtyManagerService, { useClass: ActiveDirtyManagerService }]);
    injector.add([FormulaCalculationSessionService]);
    injector.add([FormulaCalculationTriggerService]);
    const executed: Array<{ id: string; params: unknown; options: unknown }> = [];
    const activeDirtyManagerService = injector.get(IActiveDirtyManagerService);
    const conversions = activeDirtyManagerService.getDirtyConversionMap();
    const commandService = injector.get(ICommandService);
    for (const id of [SetFormulaCalculationStartMutation.id, SetFormulaCalculationStopMutation.id]) {
        commandService.registerCommand({ id, type: CommandType.MUTATION, handler: (_accessor, params, options) => {
            executed.push({ id, params, options });
            if (id === SetFormulaCalculationStartMutation.id && executed.length === 1 && firstStart) return firstStart;
            return true;
        } });
    }
    const service = injector.get(FormulaCalculationTriggerService);
    service.disposeWithMe(() => univer.dispose());
    if (start) {
        service.start();
    }

    return {
        service,
        session: injector.get(FormulaCalculationSessionService),
        executed,
        conversions,
        emit: (command: ICommandInfo, options?: IExecutionOptions) => {
            if (!commandService.hasCommand(command.id)) {
                commandService.registerCommand({ id: command.id, type: CommandType.MUTATION, handler: () => true });
            }
            commandService.syncExecuteCommand(command.id, command.params, options);
        },
    };
}

describe('FormulaCalculationTriggerService', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('batches reference context changes and preserves explicit full calculation on restart', async () => {
        const bed = createTestBed();
        bed.conversions.set('structure', {
            commandId: 'structure',
            getDirtyData: (command) => command.params as ReturnType<IDirtyConversionManagerParams['getDirtyData']>,
        });
        try {
            bed.emit({ id: 'structure', params: { dirtyReferenceUnits: ['first'] } });
            bed.emit({ id: 'structure', params: { dirtyReferenceUnits: ['first', 'second'] } });
            await vi.advanceTimersByTimeAsync(10);
            expect(bed.executed[0].params).toMatchObject({ dirtyReferenceUnits: ['first', 'second'], forceCalculation: false, dirtyRanges: [] });
            bed.emit({ id: SetTriggerFormulaCalculationStartMutation.id, params: { forceCalculation: true } });
            await vi.advanceTimersByTimeAsync(10);
            expect(bed.executed[1].id).toBe(SetFormulaCalculationStopMutation.id);
            bed.emit({ id: SetFormulaCalculationNotificationMutation.id, params: { functionsExecutedState: FormulaExecutedStateType.STOP_EXECUTION } });
            await vi.advanceTimersByTimeAsync(10);
            expect(bed.executed[2].params).toMatchObject({ dirtyReferenceUnits: ['first', 'second'], forceCalculation: true });
        } finally { bed.service.dispose(); }
    });

    it('batches iteration settings changes and preserves them when restarting an active calculation', async () => {
        const bed = createTestBed();
        bed.conversions.set('iteration-settings', {
            commandId: 'iteration-settings',
            getDirtyData: (command) => command.params as ReturnType<IDirtyConversionManagerParams['getDirtyData']>,
        });
        try {
            bed.emit({ id: 'iteration-settings', params: { dirtyIterationUnits: ['first'] } });
            bed.emit({ id: 'iteration-settings', params: { dirtyIterationUnits: ['first', 'second'] } });
            await vi.advanceTimersByTimeAsync(10);
            expect(bed.executed[0].params).toMatchObject({ dirtyIterationUnits: ['first', 'second'], dirtyRanges: [] });
            bed.emit({ id: SetTriggerFormulaCalculationStartMutation.id, params: { dirtyRanges: [{
                unitId: 'first',
                sheetId: 'sheet',
                range: { startRow: 0, endRow: 0, startColumn: 0, endColumn: 0 },
            }] } });
            await vi.advanceTimersByTimeAsync(10);
            expect(bed.executed[1].id).toBe(SetFormulaCalculationStopMutation.id);
            bed.emit({ id: SetFormulaCalculationNotificationMutation.id, params: {
                functionsExecutedState: FormulaExecutedStateType.STOP_EXECUTION,
            } });
            await vi.advanceTimersByTimeAsync(10);
            expect(bed.executed[2].params).toMatchObject({ dirtyIterationUnits: ['first', 'second'] });
        } finally {
            bed.service.dispose();
        }
    });

    it('does not debounce reconstructed snapshot inputs and resumes for subsequent local edits', async () => {
        const testBed = createTestBed();
        try {
            testBed.service.runWithoutTriggering(() => testBed.emit({
                id: SetTriggerFormulaCalculationStartMutation.id,
                params: { forceCalculation: true },
            }));
            await vi.advanceTimersByTimeAsync(10);
            expect(testBed.executed).toEqual([]);
            expect(() => testBed.service.runWithoutTriggering(() => {
                throw new Error('load failed');
            })).toThrow('load failed');
            testBed.emit({
                id: SetTriggerFormulaCalculationStartMutation.id,
                params: { dirtyRanges: [{ unitId: 'unit', sheetId: 'sheet', range: {
                    startRow: 0,
                    endRow: 0,
                    startColumn: 1,
                    endColumn: 1,
                } }] },
            });
            await vi.advanceTimersByTimeAsync(10);
            expect(testBed.executed).toHaveLength(1);
            expect(testBed.executed[0].params).toMatchObject({ dirtyRanges: [{ unitId: 'unit' }] });
            expect(testBed.executed[0].params).not.toHaveProperty('preserveCircularUnits');
        } finally {
            testBed.service.dispose();
        }
    });

    it('batches formula registrations without changing payloads or completed session maps', async () => {
        const testBed = createTestBed();
        const payload = Object.freeze({
            dirtyUnitOtherFormulaMap: Object.freeze({
                unit: Object.freeze({ sheet: Object.freeze({ first: true }) }),
            }),
        });
        testBed.conversions.set('register-formula', {
            commandId: 'register-formula',
            getDirtyData: (command) => command.params as ReturnType<IDirtyConversionManagerParams['getDirtyData']>,
        });
        testBed.emit({ id: 'register-formula', params: payload });
        for (let index = 0; index < 2000; index++) {
            testBed.emit({ id: 'register-formula', params: {
                dirtyUnitOtherFormulaMap: { unit: { sheet: { [`formula-${index}`]: true } } },
            } });
        }
        await vi.advanceTimersByTimeAsync(10);
        const first = testBed.executed[0].params;
        expect(first).toMatchObject(payload);
        expect(first).toHaveProperty('dirtyUnitOtherFormulaMap.unit.sheet.formula-1999', true);
        testBed.emit({ id: SetFormulaCalculationNotificationMutation.id, params: {
            functionsExecutedState: FormulaExecutedStateType.SUCCESS,
        } });
        testBed.emit({ id: 'register-formula', params: {
            dirtyUnitOtherFormulaMap: { unit: { sheet: { next: true } } },
        } });
        await vi.advanceTimersByTimeAsync(10);
        expect(first).not.toHaveProperty('dirtyUnitOtherFormulaMap.unit.sheet.next');
        expect(testBed.executed[1].params).toHaveProperty('dirtyUnitOtherFormulaMap.unit.sheet', { next: true });
        testBed.service.dispose();
    });

    it('collects changeset dirty data before start and merges it with the initial trigger', async () => {
        const testBed = createTestBed(false);
        testBed.conversions.set('sheet-dirty', {
            commandId: 'sheet-dirty',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'sheet-unit', sheetId: 'sheet-1', range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 } }],
            }),
        });
        testBed.emit({ id: 'sheet-dirty' } as ICommandInfo, { fromChangeset: true });
        await vi.advanceTimersByTimeAsync(10);
        expect(testBed.executed).toEqual([]);

        testBed.service.start();
        testBed.emit({
            id: SetTriggerFormulaCalculationStartMutation.id,
            type: CommandType.MUTATION,
            params: { forceCalculation: true },
        });
        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executed).toHaveLength(1);
        expect(testBed.executed[0]).toMatchObject({
            id: SetFormulaCalculationStartMutation.id,
            params: {
                forceCalculation: true,
                dirtyRanges: [{ unitId: 'sheet-unit', sheetId: 'sheet-1' }],
            },
        });
        testBed.service.dispose();
    });

    it('queues Other Formula dirty data before start and flushes it after start', async () => {
        const testBed = createTestBed(false);
        testBed.conversions.set('other-formula-dirty', {
            commandId: 'other-formula-dirty',
            getDirtyData: () => ({
                dirtyUnitOtherFormulaMap: {
                    'doc-unit': { 'shape-unit': { 'formula-1': true } },
                },
            }),
        });

        testBed.emit({ id: 'other-formula-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);
        expect(testBed.executed).toEqual([]);

        testBed.service.start();
        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executed).toHaveLength(1);
        expect(testBed.executed[0]).toMatchObject({
            id: SetFormulaCalculationStartMutation.id,
            params: {
                dirtyUnitOtherFormulaMap: {
                    'doc-unit': { 'shape-unit': { 'formula-1': true } },
                },
            },
        });
        testBed.service.dispose();
    });

    it('merges dirty data from different unit types into one calculation', async () => {
        const testBed = createTestBed();
        testBed.conversions.set('sheet-dirty', {
            commandId: 'sheet-dirty',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'sheet-unit', sheetId: 'sheet-1', range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 } }],
            }),
        });
        testBed.conversions.set('base-dirty', {
            commandId: 'base-dirty',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'base-unit', sheetId: 'table-1', range: { startRow: 1, startColumn: 2, endRow: 1, endColumn: 2 } }],
            }),
        });

        testBed.emit({ id: 'sheet-dirty' } as ICommandInfo);
        testBed.emit({ id: 'base-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executed).toHaveLength(1);
        expect(testBed.executed[0]).toMatchObject({
            id: SetFormulaCalculationStartMutation.id,
            options: { onlyLocal: true },
            params: {
                dirtyRanges: [
                    { unitId: 'sheet-unit', sheetId: 'sheet-1' },
                    { unitId: 'base-unit', sheetId: 'table-1' },
                ],
            },
        });
        testBed.service.dispose();
    });

    it('stops once and requeues running dirty data when ranges intersect', async () => {
        const testBed = createTestBed();
        testBed.conversions.set('initial-dirty', {
            commandId: 'initial-dirty',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'unit', sheetId: 'sheet', range: { startRow: 0, startColumn: 0, endRow: 1, endColumn: 1 } }],
            }),
        });
        testBed.conversions.set('overlapping-dirty', {
            commandId: 'overlapping-dirty',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'unit', sheetId: 'sheet', range: { startRow: 1, startColumn: 1, endRow: 2, endColumn: 2 } }],
            }),
        });

        testBed.emit({ id: 'initial-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);
        testBed.executed.length = 0;

        testBed.emit({ id: 'overlapping-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executed[0]).toMatchObject({ id: SetFormulaCalculationStopMutation.id });

        testBed.emit({ id: 'overlapping-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);
        expect(testBed.executed).toHaveLength(1);

        testBed.emit({
            id: SetFormulaCalculationNotificationMutation.id,
            params: { functionsExecutedState: FormulaExecutedStateType.STOP_EXECUTION },
        } as ICommandInfo);

        expect(testBed.executed).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(10);
        expect(testBed.executed[1]).toMatchObject({
            id: SetFormulaCalculationStartMutation.id,
            params: {
                dirtyRanges: [
                    { unitId: 'unit', sheetId: 'sheet', range: { startRow: 0, startColumn: 0, endRow: 1, endColumn: 1 } },
                    { unitId: 'unit', sheetId: 'sheet', range: { startRow: 1, startColumn: 1, endRow: 2, endColumn: 2 } },
                ],
            },
        });
        testBed.service.dispose();
    });

    it('waits for success when dirty data does not intersect and only starts pending data', async () => {
        const testBed = createTestBed();
        testBed.conversions.set('initial-dirty', {
            commandId: 'initial-dirty',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'unit', sheetId: 'sheet', range: { startRow: 0, startColumn: 0, endRow: 0, endColumn: 0 } }],
            }),
        });
        testBed.conversions.set('non-overlapping-dirty', {
            commandId: 'non-overlapping-dirty',
            getDirtyData: () => ({
                dirtyRanges: [{ unitId: 'unit', sheetId: 'sheet', range: { startRow: 10, startColumn: 10, endRow: 10, endColumn: 10 } }],
            }),
        });

        testBed.emit({ id: 'initial-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);
        testBed.executed.length = 0;

        testBed.emit({ id: 'non-overlapping-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executed).toEqual([]);

        testBed.emit({
            id: SetFormulaCalculationNotificationMutation.id,
            params: { functionsExecutedState: FormulaExecutedStateType.SUCCESS },
        } as ICommandInfo);

        expect(testBed.executed).toEqual([]);
        await vi.advanceTimersByTimeAsync(10);
        expect(testBed.executed[0]).toMatchObject({
            id: SetFormulaCalculationStartMutation.id,
            params: {
                dirtyRanges: [{ unitId: 'unit', sheetId: 'sheet', range: { startRow: 10, startColumn: 10, endRow: 10, endColumn: 10 } }],
            },
        });
        testBed.service.dispose();
    });

    it.each([
        { error: new CustomCommandExecutionError('cancelled'), elapsed: 10, remaining: 10 },
        { error: new Error('rejected'), elapsed: 10, remaining: 10 },
        { error: new Error('rejected'), elapsed: 5, remaining: 5 },
    ])('preserves a later edit when the first start is $error.message after $elapsed ms', async ({ error, elapsed, remaining }) => {
        let failStart!: (error: Error) => void;
        const firstStart = new Promise<boolean>((_, reject) => {
            failStart = reject;
        });
        const bed = createTestBed(true, firstStart);
        const edit = (row: number) => bed.emit({
            id: SetTriggerFormulaCalculationStartMutation.id,
            params: { dirtyRanges: [{
                unitId: 'unit',
                sheetId: 'sheet',
                range: { startRow: row, endRow: row, startColumn: 0, endColumn: 0 },
            }] },
        });
        try {
            edit(0);
            await vi.advanceTimersByTimeAsync(10);
            edit(1);
            let settled = false;
            const read = bed.session.waitForLatestApplied().then(() => {
                settled = true;
            });
            await vi.advanceTimersByTimeAsync(elapsed);
            failStart(error);
            // Keep an existing debounce deadline, or schedule the edit if it has already been flushed.
            await vi.advanceTimersByTimeAsync(remaining);
            expect(settled).toBe(false);
            expect(bed.executed).toHaveLength(2);
            expect(bed.executed[1]).toMatchObject({
                id: SetFormulaCalculationStartMutation.id,
                params: { dirtyRanges: [{ range: { startRow: 1 } }] },
            });
            bed.emit({
                id: SetFormulaCalculationNotificationMutation.id,
                params: { functionsExecutedState: FormulaExecutedStateType.SUCCESS },
            });
            await read;
        } finally {
            bed.service.dispose();
        }
    });

    it('honors conversion trigger predicates before scheduling', async () => {
        const testBed = createTestBed();
        testBed.conversions.set('local-result', {
            commandId: 'local-result',
            shouldTrigger: () => false,
            getDirtyData: () => ({ forceCalculation: true }),
        });

        testBed.emit({ id: 'local-result' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executed).toEqual([]);
        testBed.service.dispose();
    });

    it('only runs empty dirty data for an explicit trigger', async () => {
        const testBed = createTestBed();
        testBed.conversions.set('empty-dirty', {
            commandId: 'empty-dirty',
            getDirtyData: () => ({}),
        });
        testBed.emit({ id: 'empty-dirty' } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);
        expect(testBed.executed).toEqual([]);

        testBed.emit({ id: SetTriggerFormulaCalculationStartMutation.id } as ICommandInfo);
        await vi.advanceTimersByTimeAsync(10);

        expect(testBed.executed).toHaveLength(1);
        expect(testBed.executed[0]).toMatchObject({ id: SetFormulaCalculationStartMutation.id });
        testBed.service.dispose();
    });
});
