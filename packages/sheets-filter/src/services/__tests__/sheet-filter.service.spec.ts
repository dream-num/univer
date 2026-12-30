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

import {
    CommandService,
    ConfigService,
    ContextService,
    DesktopLogService,
    ICommandService,
    IConfigService,
    IContextService,
    ILogService,
    Injector,
    IResourceManagerService,
    IUniverInstanceService,
    ResourceManagerService,
    UniverInstanceService,
    Workbook,
} from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReCalcSheetsFilterMutationId } from '../../common/const';
import { SHEET_FILTER_SNAPSHOT_ID, SheetsFilterService } from '../sheet-filter.service';

const injectors: Injector[] = [];

function createServiceContext() {
    const injector = new Injector();
    injectors.push(injector);
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([IConfigService, { useClass: ConfigService }]);
    injector.add([IContextService, { useClass: ContextService }]);
    injector.add([ICommandService, { useClass: CommandService }]);
    injector.add([IResourceManagerService, { useClass: ResourceManagerService }]);
    injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
    injector.add([SheetsFilterService]);
    const univerInstanceService = injector.get(IUniverInstanceService) as UniverInstanceService;
    const workbook = injector.createInstance(Workbook, {
        id: 'unit-1',
        sheets: { 'sheet-1': { id: 'sheet-1' } },
        sheetOrder: ['sheet-1'],
    });
    univerInstanceService.__addUnit(workbook);
    univerInstanceService.focusUnit('unit-1');

    return {
        service: injector.get(SheetsFilterService),
        resourceManager: injector.get(IResourceManagerService),
    };
}

function createService() {
    return createServiceContext().service;
}

function createServiceWithCapturedResource() {
    let resourceConfig: any;

    class TestResourceManagerService {
        registerPluginResource(config: unknown) {
            resourceConfig = config;
            return { dispose: () => undefined };
        }
    }

    class TestCommandService {
        onCommandExecuted = () => ({ dispose: () => undefined });
    }

    const injector = new Injector();
    injectors.push(injector);
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([IContextService, { useClass: ContextService }]);
    injector.add([IResourceManagerService, { useClass: TestResourceManagerService as never }]);
    injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
    injector.add([ICommandService, { useClass: TestCommandService as never }]);
    injector.add([SheetsFilterService]);

    const univerInstanceService = injector.get(IUniverInstanceService) as UniverInstanceService;
    const workbook = injector.createInstance(Workbook, {
        id: 'unit-1',
        sheets: { 'sheet-1': { id: 'sheet-1' } },
        sheetOrder: ['sheet-1'],
    });
    univerInstanceService.__addUnit(workbook);
    univerInstanceService.focusUnit('unit-1');

    return { service: injector.get(SheetsFilterService), getResourceConfig: () => resourceConfig };
}

afterEach(() => injectors.splice(0).forEach((injector) => injector.dispose()));

describe('SheetsFilterService', () => {
    it('creates and removes filter models for workbook sheets', () => {
        const service = createService();

        const model = service.ensureFilterModel('unit-1', 'sheet-1');

        expect(service.getFilterModel('unit-1', 'sheet-1')).toBe(model);
        expect(service.removeFilterModel('unit-1', 'sheet-1')).toBe(true);
        expect(service.getFilterModel('unit-1', 'sheet-1')).toBeNull();
        expect(service.removeFilterModel('unit-1', 'sheet-1')).toBe(false);
    });

    it('throws when creating filter models for missing workbook or worksheet', () => {
        const service = createService();

        expect(() => service.ensureFilterModel('missing', 'sheet-1')).toThrow('non-existing workbook missing');
        expect(() => service.ensureFilterModel('unit-1', 'missing')).toThrow('non-existing worksheet missing');
    });

    it('publishes filter error messages for UI consumers', () => {
        const service = createService();
        const messages: unknown[] = [];
        const sub = service.errorMsg$.subscribe((message) => messages.push(message));

        service.setFilterErrorMsg('Invalid filter range');

        expect(messages).toEqual([null, 'Invalid filter range']);
        sub.unsubscribe();
    });

    it('disposes cached filter models and completes state streams', () => {
        const service = createService();
        const model = service.ensureFilterModel('unit-1', 'sheet-1');
        const completions: string[] = [];

        service.loadedUnitId$.subscribe({ complete: () => completions.push('loaded') });
        service.errorMsg$.subscribe({ complete: () => completions.push('error') });
        service.activeFilterModel$.subscribe({ complete: () => completions.push('active') });

        service.dispose();

        expect(service.getFilterModel('unit-1', 'sheet-1')).toBeNull();
        expect((model as never as { _disposed: boolean })._disposed).toBe(true);
        expect(completions).toEqual(['loaded', 'error', 'active']);
    });

    it('tracks whether remote filter mutations are suppressed per worksheet', () => {
        const service = createService();

        expect(service.isRemoteFilterMutationsSuppressed('unit-1', 'sheet-1')).toBe(false);
        service.setRemoteFilterMutationsSuppressed('unit-1', 'sheet-1', true);
        expect(service.isRemoteFilterMutationsSuppressed('unit-1', 'sheet-1')).toBe(true);
        expect(service.isRemoteFilterMutationsSuppressed('unit-1', 'sheet-2')).toBe(false);
        service.setRemoteFilterMutationsSuppressed('unit-1', 'sheet-1', false);
        expect(service.isRemoteFilterMutationsSuppressed('unit-1', 'sheet-1')).toBe(false);
    });

    it('tracks personal filter mode per worksheet', () => {
        const service = createService();

        expect(service.isPersonalFilterMode('unit-1', 'sheet-1')).toBe(false);
        service.enablePersonalFilterMode('unit-1', 'sheet-1');
        expect(service.isPersonalFilterMode('unit-1', 'sheet-1')).toBe(true);
        expect(service.isPersonalFilterMode('unit-1', 'sheet-2')).toBe(false);
        service.disablePersonalFilterMode('unit-1', 'sheet-1');
        expect(service.isPersonalFilterMode('unit-1', 'sheet-1')).toBe(false);
    });

    it('tracks the initial shared-filter catch-up separately from personal mode', () => {
        const service = createService();

        service.beginInitialFilterCatchUp('unit-1');
        expect(service.isInitialFilterCatchUp('unit-1')).toBe(true);
        service.completeInitialFilterCatchUp('unit-1');
        expect(service.isInitialFilterCatchUp('unit-1')).toBe(false);
    });

    it('defers remote filter recalculation until the changeset is fully applied', () => {
        const service = createService();
        service.ensureFilterModel('unit-1', 'sheet-1');
        const commandService = (service as unknown as { _commandService: ICommandService })._commandService;
        const execute = vi.spyOn(commandService, 'syncExecuteCommand').mockReturnValue(true);

        service.markRemoteFilterRecalc('unit-1', 'sheet-1');
        expect(execute).not.toHaveBeenCalled();

        service.flushRemoteFilterRecalc();
        expect(execute).toHaveBeenCalledWith(
            ReCalcSheetsFilterMutationId,
            { unitId: 'unit-1', subUnitId: 'sheet-1' },
            { onlyLocal: true }
        );
    });

    it('removes a filter model when its worksheet is disposed', () => {
        const service = createService();
        service.ensureFilterModel('unit-1', 'sheet-1');
        const invalidated = vi.fn();
        service.filterHistoryInvalidated$.subscribe(invalidated);
        const workbook = (service as unknown as { _univerInstanceService: IUniverInstanceService })
            ._univerInstanceService
            .getUnit<Workbook>('unit-1')!;

        workbook.removeSheet('sheet-1');

        expect(service.getFilterModel('unit-1', 'sheet-1')).toBeNull();
        // Local delete/undo/redo must not rewrite the redo stack while the command is running.
        expect(invalidated).not.toHaveBeenCalled();
    });

    it('loads and unloads filter models from snapshot resources and updates active model', () => {
        const { service, getResourceConfig } = createServiceWithCapturedResource();
        const loaded: unknown[] = [];
        const active: unknown[] = [];
        service.loadedUnitId$.subscribe((unitId) => loaded.push(unitId));
        service.activeFilterModel$.subscribe((model) => active.push(model));

        expect(getResourceConfig().toJson('unit-1')).toBe('{}');

        getResourceConfig().onLoad('unit-1', {
            'sheet-1': {
                ref: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 2 },
                filterColumns: [],
            },
        });

        expect(loaded).toEqual([null, 'unit-1']);
        expect(service.getFilterModel('unit-1', 'sheet-1')).toBe(service.activeFilterModel);
        expect(active.at(-1)).toBe(service.activeFilterModel);
        expect(JSON.parse(getResourceConfig().toJson('unit-1'))['sheet-1']).toMatchObject({
            ref: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 2 },
        });

        getResourceConfig().onUnLoad('unit-1');
        expect(service.getFilterModel('unit-1', 'sheet-1')).toBeNull();
        expect(JSON.stringify(getResourceConfig().parseJson('{"sheet-1":{"filterColumns":[]}}'))).toBe('{"sheet-1":{"filterColumns":[]}}');
    });

    it('disposes the replaced filter model on reload under the same key and notifies after removal', () => {
        const { service, resourceManager } = createServiceContext();
        const initialModel = service.ensureFilterModel('unit-1', 'sheet-1');
        const events: Array<{ unitId: string; subUnitId: string; hasModel: boolean }> = [];
        const sub = service.filterRowsChanged$.subscribe((event) => {
            events.push({
                ...event,
                hasModel: service.getFilterModel(event.unitId, event.subUnitId) !== null,
            });
        });

        try {
            // Replaying snapshot resources replaces the cached FilterModel under the same key without removing first.
            events.length = 0;
            resourceManager.loadResources('unit-1', [{
                name: SHEET_FILTER_SNAPSHOT_ID,
                data: JSON.stringify({
                    'sheet-1': {
                        ref: { startRow: 0, endRow: 3, startColumn: 0, endColumn: 2 },
                        filterColumns: [],
                    },
                }),
            }]);

            const replacedModel = service.getFilterModel('unit-1', 'sheet-1')!;
            expect(replacedModel).not.toBe(initialModel);
            expect(events).toEqual([{ unitId: 'unit-1', subUnitId: 'sheet-1', hasModel: true }]);

            // Updating the replaced old model must no longer invalidate the worksheet cache.
            events.length = 0;
            initialModel.filteredOutRows = new Set([2]);
            expect(events).toEqual([]);

            // Updating the new replacement model continues to invalidate the worksheet cache.
            replacedModel.filteredOutRows = new Set([3]);
            expect(events).toEqual([{ unitId: 'unit-1', subUnitId: 'sheet-1', hasModel: true }]);

            // Removing the model deletes it before notifying listeners and stops future emissions.
            events.length = 0;
            expect(service.removeFilterModel('unit-1', 'sheet-1')).toBe(true);
            expect(events).toEqual([{ unitId: 'unit-1', subUnitId: 'sheet-1', hasModel: false }]);

            events.length = 0;
            replacedModel.filteredOutRows = new Set([4]);
            expect(events).toEqual([]);
        } finally {
            sub.unsubscribe();
        }
    });
});
