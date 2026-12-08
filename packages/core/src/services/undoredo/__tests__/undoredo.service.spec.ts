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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ICommand } from '../../command/command.service';
import { DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY, DOCS_NORMAL_EDITOR_UNIT_ID_KEY } from '../../../common/const';
import { Injector } from '../../../common/di';
import { UniverInstanceType } from '../../../common/unit';
import { DocumentDataModel } from '../../../docs/data-model/document-data-model';
import { Univer } from '../../../univer';
import { CommandService, CommandType, ICommandService } from '../../command/command.service';
import { ConfigService, IConfigService } from '../../config/config.service';
import { EDITOR_ACTIVATED, FOCUSING_FX_BAR_EDITOR, FOCUSING_SHAPE_TEXT_EDITOR, FOCUSING_SHEET } from '../../context/context';
import { ContextService, IContextService } from '../../context/context.service';
import { IUniverInstanceService, UniverInstanceService } from '../../instance/instance.service';
import { DesktopLogService, ILogService, LogLevel } from '../../log/log.service';
import {
    DEFAULT_UNDO_REDO_HISTORY_LIMIT,
    IUndoRedoService,
    LocalUndoRedoService,
    RedoCommandId,
    UndoCommandId,
} from '../undoredo.service';

const MUTATION_ID = 'test.mutation';

describe('legacy history service providers', () => {
    it('keeps ordinary history synchronous and declines unsupported async history', async () => {
        const injector = new Injector([
            [ICommandService, { useClass: CommandService }],
            [ILogService, { useClass: DesktopLogService }],
            [IContextService, { useClass: ContextService }],
            [IConfigService, { useClass: ConfigService }],
            [IUniverInstanceService, { useClass: UniverInstanceService }],
            [LocalUndoRedoService],
            [IUndoRedoService, { useFactory: function createLegacyHistory(): IUndoRedoService {
                const history = injector.get(LocalUndoRedoService);
                return {
                    undoRedoStatus$: history.undoRedoStatus$,
                    getUndoRedoStatus: history.getUndoRedoStatus.bind(history),
                    pushUndoRedo: history.pushUndoRedo.bind(history),
                    beginUndoRedoGroup: history.beginUndoRedoGroup.bind(history),
                    pitchTopUndoElement: history.pitchTopUndoElement.bind(history),
                    pitchTopRedoElement: history.pitchTopRedoElement.bind(history),
                    popUndoToRedo: history.popUndoToRedo.bind(history),
                    popRedoToUndo: history.popRedoToUndo.bind(history),
                    rollback: history.rollback.bind(history),
                    clearUndoRedo: history.clearUndoRedo.bind(history),
                    __tempBatchingUndoRedo: history.__tempBatchingUndoRedo.bind(history),
                };
            } }],
        ]);
        try {
            const instances = injector.get(IUniverInstanceService);
            const unit = injector.createInstance(DocumentDataModel, { id: 'legacy-history' });
            instances.__addUnit(unit);
            instances.focusUnit(unit.getUnitId());
            const warning = vi.spyOn(injector.get(ILogService), 'warn');
            const history = injector.get(IUndoRedoService);
            const commands = injector.get(ICommandService);
            const applied: string[] = [];
            commands.registerCommand({
                id: MUTATION_ID,
                type: CommandType.MUTATION,
                handler: () => {
                    applied.push('mutation');
                    return true;
                },
            });
            const item = { unitID: unit.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] };
            history.pushUndoRedo(item);
            expect(commands.syncExecuteCommand(UndoCommandId)).toBe(true);
            expect(commands.syncExecuteCommand(RedoCommandId)).toBe(true);
            history.pushUndoRedo({ ...item, requiresAsync: true });
            expect(commands.syncExecuteCommand(UndoCommandId)).toBe(false);
            await expect(commands.executeCommand(UndoCommandId)).resolves.toBe(false);
            history.popUndoToRedo();
            expect(commands.syncExecuteCommand(RedoCommandId)).toBe(false);
            await expect(commands.executeCommand(RedoCommandId)).resolves.toBe(false);
            expect(warning).toHaveBeenCalledWith('[UndoRedoService]', expect.stringContaining('executeAsyncHistory'));
            expect(applied).toEqual(['mutation', 'mutation']);
            expect(history.getUndoRedoStatus(unit.getUnitId())).toEqual({ undos: 1, redos: 1 });
        } finally {
            injector.dispose();
        }
    });
});

describe('asynchronous history items', () => {
    it('waits for marked history and keeps ordinary undo synchronous', async () => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        const instances = injector.get(IUniverInstanceService);
        const commands = injector.get(ICommandService);
        const history = injector.get(IUndoRedoService);
        const unit = injector.createInstance(DocumentDataModel, { id: 'async-history' });
        instances.__addUnit(unit);
        instances.focusUnit(unit.getUnitId());
        let finish: (() => void) | undefined;
        let applied = false;
        const registration = commands.registerCommand({
            id: 'test.async-history',
            type: CommandType.COMMAND,
            handler: async () => {
                await new Promise<void>((resolve) => {
                    finish = resolve;
                });
                applied = true;
                return true;
            },
        });
        try {
            history.pushUndoRedo({ unitID: unit.getUnitId(), requiresAsync: true, undoMutations: [{ id: 'test.async-history', params: {} }], redoMutations: [{ id: 'test.async-history', params: {} }] });
            expect(commands.syncExecuteCommand(UndoCommandId)).toBe(false);
            expect(finish).toBeUndefined();
            const pending = commands.executeCommand(UndoCommandId);
            await Promise.resolve();
            expect(applied).toBe(false);
            expect(history.getUndoRedoStatus(unit.getUnitId())).toEqual({ undos: 1, redos: 0 });
            finish?.();
            expect(await pending).toBe(true);
            expect(applied).toBe(true);
            expect(history.getUndoRedoStatus(unit.getUnitId())).toEqual({ undos: 0, redos: 1 });
        } finally {
            registration.dispose();
            univer.dispose();
        }
    });
});

describe('unit-specific undo redo status', () => {
    it('tracks an unfocused unit without changing focus or consuming either history', () => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        const instanceService = injector.get(IUniverInstanceService);
        const historyService = injector.get(IUndoRedoService);
        const host = injector.createInstance(DocumentDataModel, { id: 'host' });
        const child = injector.createInstance(DocumentDataModel, { id: 'child' });
        instanceService.__addUnit(host);
        instanceService.__addUnit(child);
        instanceService.focusUnit(host.getUnitId());
        const focusedStatuses: Array<{ undos: number; redos: number }> = [];
        const subscription = historyService.undoRedoStatus$.subscribe((status) => focusedStatuses.push(status));
        try {
            expect(historyService.getUndoRedoStatus('missing')).toEqual({ undos: 0, redos: 0 });
            historyService.pushUndoRedo({ unitID: host.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] });
            historyService.pushUndoRedo({ unitID: child.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] });
            historyService.pushUndoRedo({ unitID: child.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] });
            const notificationCount = focusedStatuses.length;
            expect(historyService.getUndoRedoStatus(child.getUnitId())).toEqual({ undos: 2, redos: 0 });
            expect(historyService.getUndoRedoStatus(host.getUnitId())).toEqual({ undos: 1, redos: 0 });
            expect(instanceService.getFocusedUnit()).toBe(host);
            expect(focusedStatuses).toHaveLength(notificationCount);
            expect(focusedStatuses[notificationCount - 1]).toEqual({ undos: 1, redos: 0 });

            instanceService.focusUnit(child.getUnitId());
            historyService.popUndoToRedo();
            instanceService.focusUnit(host.getUnitId());
            expect(historyService.getUndoRedoStatus(child.getUnitId())).toEqual({ undos: 1, redos: 1 });
            historyService.clearUndoRedo(child.getUnitId());
            expect(historyService.getUndoRedoStatus(child.getUnitId())).toEqual({ undos: 0, redos: 0 });
            expect(historyService.getUndoRedoStatus(host.getUnitId())).toEqual({ undos: 1, redos: 0 });
            expect(instanceService.getFocusedUnit()).toBe(host);
            historyService.pushUndoRedo({ unitID: child.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] });
            historyService.pushUndoRedo({ unitID: child.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] });
            instanceService.focusUnit(child.getUnitId());
            historyService.popUndoToRedo();
            instanceService.focusUnit(host.getUnitId());
            const oldGroup = historyService.beginUndoRedoGroup(child.getUnitId(), 'old-group');
            expect(instanceService.disposeUnit(child.getUnitId())).toBe(true);
            expect(historyService.getUndoRedoStatus(child.getUnitId())).toEqual({ undos: 0, redos: 0 });
            const replacement = injector.createInstance(DocumentDataModel, { id: child.getUnitId() });
            instanceService.__addUnit(replacement);
            instanceService.focusUnit(replacement.getUnitId());
            expect(injector.get(ICommandService).syncExecuteCommand(UndoCommandId)).toBe(false);
            expect(injector.get(ICommandService).syncExecuteCommand(RedoCommandId)).toBe(false);
            const replacementGroup = historyService.beginUndoRedoGroup(replacement.getUnitId(), 'new-group');
            historyService.pushUndoRedo({ unitID: replacement.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] });
            oldGroup.dispose();
            historyService.pushUndoRedo({ unitID: replacement.getUnitId(), undoMutations: [{ id: MUTATION_ID, params: {} }], redoMutations: [{ id: MUTATION_ID, params: {} }] });
            replacementGroup.dispose();
            expect(historyService.getUndoRedoStatus(replacement.getUnitId())).toEqual({ undos: 1, redos: 0 });
            expect(historyService.getUndoRedoStatus(host.getUnitId())).toEqual({ undos: 1, redos: 0 });
        } finally {
            subscription.unsubscribe();
            univer.dispose();
        }
    });
});

describe('shape editor undo routing', () => {
    it.each([UniverInstanceType.UNIVER_DOC, UniverInstanceType.UNIVER_SHEET])(
        'uses the active shape history and returns to host history after editing in unit type %s',
        (hostType) => {
            const univer = new Univer();
            const injector = univer.__getInjector();
            const host = univer.createUnit(hostType, { id: 'host' });
            const editor = univer.createUnit(UniverInstanceType.UNIVER_DOC, { id: 'shape-editor' });
            const instances = injector.get(IUniverInstanceService);
            const context = injector.get(IContextService);
            const history = injector.get(IUndoRedoService);
            const commands = injector.get(ICommandService);
            const mutations: string[] = [];
            commands.registerCommand({
                id: MUTATION_ID,
                type: CommandType.MUTATION,
                handler: (_accessor, params?: { label: string }) => {
                    mutations.push(params!.label);
                    return true;
                },
            });
            try {
                instances.focusUnit(host.getUnitId());
                instances.setCurrentUnitForType(editor.getUnitId());
                for (const unitID of [host.getUnitId(), editor.getUnitId(), DOCS_NORMAL_EDITOR_UNIT_ID_KEY, DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY]) {
                    history.pushUndoRedo({
                        unitID,
                        undoMutations: [{ id: MUTATION_ID, params: { label: `${unitID}-undo` } }],
                        redoMutations: [{ id: MUTATION_ID, params: { label: `${unitID}-redo` } }],
                    });
                }
                context.setContextValue(EDITOR_ACTIVATED, true);
                context.setContextValue(FOCUSING_SHAPE_TEXT_EDITOR, true);
                // Shape text takes precedence over the sheet editor and formula-bar contexts.
                for (const formulaBarFocused of [false, true]) {
                    context.setContextValue(FOCUSING_FX_BAR_EDITOR, formulaBarFocused);
                    expect(history.pitchTopUndoElement()?.unitID).toBe(editor.getUnitId());
                    expect(commands.syncExecuteCommand(UndoCommandId)).toBe(true);
                    expect(history.pitchTopRedoElement()?.unitID).toBe(editor.getUnitId());
                    expect(commands.syncExecuteCommand(RedoCommandId)).toBe(true);
                }
                expect(mutations).toEqual(['shape-editor-undo', 'shape-editor-redo', 'shape-editor-undo', 'shape-editor-redo']);
                expect(history.getUndoRedoStatus(host.getUnitId())).toEqual({ undos: 1, redos: 0 });
                expect(instances.getFocusedUnit()).toBe(host);

                context.setContextValue(EDITOR_ACTIVATED, false);
                expect(history.pitchTopUndoElement()?.unitID).toBe(host.getUnitId());
                context.setContextValue(FOCUSING_SHAPE_TEXT_EDITOR, false);
                expect(commands.syncExecuteCommand(UndoCommandId)).toBe(true);
                expect(commands.syncExecuteCommand(RedoCommandId)).toBe(true);
                expect(mutations.slice(-2)).toEqual(['host-undo', 'host-redo']);
            } finally {
                univer.dispose();
            }
        }
    );
});

describe('LocalUndoRedoService', () => {
    let injector: Injector;
    let commandService: ICommandService;
    let contextService: ContextService;
    let logService: DesktopLogService;
    let undoRedoService: LocalUndoRedoService;
    let mutationLog: string[];

    beforeEach(() => {
        injector = new Injector();
        injector.add([ICommandService, { useClass: CommandService }]);
        injector.add([ILogService, { useClass: DesktopLogService }]);
        injector.add([IContextService, { useClass: ContextService }]);
        injector.add([IConfigService, { useClass: ConfigService }]);

        commandService = injector.get(ICommandService);
        contextService = injector.get(IContextService) as ContextService;
        logService = injector.get(ILogService) as DesktopLogService;
        logService.setLogLevel(LogLevel.SILENT);

        injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
        const instanceService = injector.get(IUniverInstanceService);
        const document = injector.createInstance(DocumentDataModel, { id: 'unit-1' });
        instanceService.__addUnit(document);
        instanceService.focusUnit(document.getUnitId());
        injector.add([IUndoRedoService, { useClass: LocalUndoRedoService }]);
        undoRedoService = injector.get(IUndoRedoService) as LocalUndoRedoService;

        mutationLog = [];
        commandService.registerCommand({
            id: MUTATION_ID,
            type: CommandType.MUTATION,
            handler: (_accessor, params?: { label: string; fail?: boolean }) => {
                mutationLog.push(params?.label ?? 'unknown');
                return !params?.fail;
            },
        } as ICommand);
    });

    afterEach(() => {
        injector.dispose();
    });

    it.each(['failure', 'veto', 'async'])('retains rollback history on %s', (mode) => {
        commandService.registerCommand({
            id: 'rollback-failure',
            type: CommandType.MUTATION,
            canExecuteSync: () => mode !== 'veto',
            handler: () => {
                mutationLog.push('applied');
                return mode !== 'failure';
            },
        });
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            id: 'rollback',
            requiresAsync: mode === 'async',
            undoMutations: [{ id: 'rollback-failure', params: {} }],
            redoMutations: [],
        });
        undoRedoService.rollback('rollback');
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('rollback');
        if (mode !== 'failure') {
            expect(mutationLog).toEqual([]);
        }
    });

    it('does not start async history if the dynamic requirement changes after preflight', () => {
        let checks = 0;
        commandService.registerCommand({
            id: 'history-start',
            type: CommandType.COMMAND,
            handler: async () => {
                mutationLog.push('started');
                return true;
            },
        });
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            requiresAsync: () => ++checks > 1,
            undoMutations: [{ id: 'history-start', params: {} }],
            redoMutations: [],
        });
        expect(commandService.syncExecuteCommand(UndoCommandId)).toBe(false);
        expect(mutationLog).toEqual([]);
        expect(undoRedoService.getUndoRedoStatus('unit-1').undos).toBe(1);
    });

    it.each(['undo', 'redo'] as const)('consumes a successfully applied async %s entry when a new edit arrives', async (direction) => {
        let finish!: () => void;
        commandService.registerCommand({
            id: 'delayed-history',
            type: CommandType.COMMAND,
            handler: async () => {
                await new Promise<void>((resolve) => {
                    finish = resolve;
                });
                return true;
            },
        });
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            id: 'old',
            requiresAsync: true,
            undoMutations: [{ id: 'delayed-history', params: {} }],
            redoMutations: [{ id: 'delayed-history', params: {} }],
        });
        if (direction === 'redo') {
            undoRedoService.popUndoToRedo();
        }
        const pending = commandService.executeCommand(direction === 'undo' ? UndoCommandId : RedoCommandId);
        undoRedoService.pushUndoRedo({ unitID: 'unit-1', id: 'new', undoMutations: [], redoMutations: [] });
        finish();
        expect(await pending).toBe(true);
        expect(undoRedoService.getUndoRedoStatus('unit-1')).toEqual({ undos: 1, redos: 0 });
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('new');
    });

    it('keeps a new grouped edit separate from an entry already being undone', async () => {
        let finish!: () => void;
        commandService.registerCommand({
            id: 'grouped-delayed-history',
            type: CommandType.COMMAND,
            handler: async () => {
                await new Promise<void>((resolve) => {
                    finish = resolve;
                });
                return true;
            },
        });
        const group = undoRedoService.beginUndoRedoGroup('unit-1', 'pending', 'append');
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            requiresAsync: true,
            undoMutations: [{ id: 'grouped-delayed-history', params: {} }],
            redoMutations: [],
        });
        const pending = commandService.executeCommand(UndoCommandId);
        undoRedoService.pushUndoRedo({ unitID: 'unit-1', id: 'new', undoMutations: [], redoMutations: [] });
        group.dispose();
        finish();
        expect(await pending).toBe(true);
        expect(undoRedoService.getUndoRedoStatus('unit-1')).toEqual({ undos: 1, redos: 0 });
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('new');
    });

    it('does not restore history after its unit is disposed and recreated while awaiting', async () => {
        let finish!: () => void;
        commandService.registerCommand({
            id: 'disposed-delayed-history',
            type: CommandType.COMMAND,
            handler: async () => {
                await new Promise<void>((resolve) => {
                    finish = resolve;
                });
                return true;
            },
        });
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            requiresAsync: true,
            undoMutations: [{ id: 'disposed-delayed-history', params: {} }],
            redoMutations: [],
        });
        const pending = commandService.executeCommand(UndoCommandId);
        const instances = injector.get(IUniverInstanceService);
        expect(instances.disposeUnit('unit-1')).toBe(true);
        instances.__addUnit(injector.createInstance(DocumentDataModel, { id: 'unit-1' }));
        instances.focusUnit('unit-1');
        undoRedoService.pushUndoRedo({ unitID: 'unit-1', id: 'replacement', undoMutations: [], redoMutations: [] });
        finish();
        expect(await pending).toBe(false);
        expect(undoRedoService.getUndoRedoStatus('unit-1')).toEqual({ undos: 1, redos: 0 });
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('replacement');
    });

    it('should push undo items, clear redo stack and expose focused status', () => {
        const statuses: Array<{ undos: number; redos: number }> = [];
        undoRedoService.undoRedoStatus$.subscribe((status) => {
            statuses.push(status);
        });

        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-1' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-1' } }],
            id: 'item-1',
        });

        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('item-1');
        expect(undoRedoService.pitchTopRedoElement()).toBeNull();

        undoRedoService.popUndoToRedo();
        expect(undoRedoService.pitchTopUndoElement()).toBeNull();
        expect(undoRedoService.pitchTopRedoElement()?.id).toBe('item-1');

        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-2' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-2' } }],
            id: 'item-2',
        });

        expect(undoRedoService.pitchTopRedoElement()).toBeNull();
        expect(statuses.at(-1)).toEqual({ undos: 1, redos: 0 });
    });

    it('should retain 50 undo items by default', () => {
        expect(DEFAULT_UNDO_REDO_HISTORY_LIMIT).toBe(50);

        for (let i = 0; i <= DEFAULT_UNDO_REDO_HISTORY_LIMIT; i++) {
            undoRedoService.pushUndoRedo({
                unitID: 'unit-1',
                undoMutations: [],
                redoMutations: [],
                id: `item-${i}`,
            });
        }

        const itemIds: string[] = [];
        for (let i = 0; i < DEFAULT_UNDO_REDO_HISTORY_LIMIT; i++) {
            const item = undoRedoService.pitchTopUndoElement();
            if (item?.id) {
                itemIds.push(item.id);
            }
            undoRedoService.popUndoToRedo();
        }

        expect(itemIds).toHaveLength(DEFAULT_UNDO_REDO_HISTORY_LIMIT);
        expect(itemIds.at(-1)).toBe('item-1');
        expect(undoRedoService.pitchTopUndoElement()).toBeNull();
    });

    it('should group consecutive scopes without exposing the group on history items', () => {
        const replaceGroup = undoRedoService.beginUndoRedoGroup('unit-1', 'property');
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-first' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-first' } }],
        });
        replaceGroup.dispose();

        const nextReplaceGroup = undoRedoService.beginUndoRedoGroup('unit-1', 'property');
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-latest' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-latest' } }],
        });
        nextReplaceGroup.dispose();

        expect(undoRedoService.pitchTopUndoElement()).toEqual(expect.objectContaining({
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-first' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-latest' } }],
        }));

        const appendGroup = undoRedoService.beginUndoRedoGroup('unit-1', 'compound', 'append');
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-text' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-text' } }],
        });
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-size' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-size' } }],
        });
        appendGroup.dispose();

        expect(undoRedoService.pitchTopUndoElement()).toEqual(expect.objectContaining({
            undoMutations: [
                { id: MUTATION_ID, params: { label: 'undo-size' } },
                { id: MUTATION_ID, params: { label: 'undo-text' } },
            ],
            redoMutations: [
                { id: MUTATION_ID, params: { label: 'redo-text' } },
                { id: MUTATION_ID, params: { label: 'redo-size' } },
            ],
        }));
    });

    it('should start a new group after undo and redo', () => {
        const group = undoRedoService.beginUndoRedoGroup('unit-1', 'property');
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-first' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-first' } }],
        });
        group.dispose();

        undoRedoService.popUndoToRedo();
        undoRedoService.popRedoToUndo();

        const nextGroup = undoRedoService.beginUndoRedoGroup('unit-1', 'property');
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-second' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-second' } }],
        });
        nextGroup.dispose();

        undoRedoService.popUndoToRedo();
        expect(undoRedoService.pitchTopUndoElement()?.redoMutations).toEqual([
            { id: MUTATION_ID, params: { label: 'redo-first' } },
        ]);
    });

    it('should execute undo and redo commands against registered mutations', () => {
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-run' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-run' } }],
            id: 'run',
        });

        expect(commandService.syncExecuteCommand(UndoCommandId)).toBe(true);
        expect(mutationLog).toEqual(['undo-run']);
        expect(undoRedoService.pitchTopRedoElement()?.id).toBe('run');

        expect(commandService.syncExecuteCommand(RedoCommandId)).toBe(true);
        expect(mutationLog).toEqual(['undo-run', 'redo-run']);
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('run');
    });

    it('should rollback the latest undo item and support batching', () => {
        const batching = undoRedoService.__tempBatchingUndoRedo('unit-1');

        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-batch-1' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-batch-1' } }],
            id: 'batch',
        });
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-batch-2' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-batch-2' } }],
            id: 'batch',
        });

        batching.dispose();

        const top = undoRedoService.pitchTopUndoElement();
        expect(top?.undoMutations).toHaveLength(2);
        expect(top?.redoMutations).toHaveLength(2);

        undoRedoService.rollback('batch');
        expect(mutationLog).toEqual(['undo-batch-1', 'undo-batch-2']);
        expect(undoRedoService.pitchTopUndoElement()).toBeNull();
    });

    it('should resolve focused unit id from sheet editor contexts and clear unit stacks', () => {
        contextService.setContextValue(FOCUSING_SHEET, true);
        contextService.setContextValue(FOCUSING_FX_BAR_EDITOR, true);
        contextService.setContextValue(EDITOR_ACTIVATED, true);
        undoRedoService.pushUndoRedo({
            unitID: DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY,
            undoMutations: [{ id: MUTATION_ID, params: { label: 'fx-undo' } }],
            redoMutations: [],
            id: 'fx',
        });
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('fx');

        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'sheet-undo' } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'sheet-redo' } }],
        });
        // Committing a formula ends editing even if its focus context outlives the editor.
        contextService.setContextValue(EDITOR_ACTIVATED, false);
        expect(commandService.syncExecuteCommand(UndoCommandId)).toBe(true);
        expect(commandService.syncExecuteCommand(RedoCommandId)).toBe(true);
        expect(mutationLog).toEqual(['sheet-undo', 'sheet-redo']);

        contextService.setContextValue(FOCUSING_FX_BAR_EDITOR, false);
        contextService.setContextValue(EDITOR_ACTIVATED, true);
        undoRedoService.pushUndoRedo({
            unitID: DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
            undoMutations: [{ id: MUTATION_ID, params: { label: 'doc-undo' } }],
            redoMutations: [],
            id: 'doc',
        });
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('doc');

        undoRedoService.clearUndoRedo(DOCS_NORMAL_EDITOR_UNIT_ID_KEY);
        expect(undoRedoService.pitchTopUndoElement()).toBeNull();
    });

    it('should still move stacks on failed undo or redo execution and reject nested batching', () => {
        undoRedoService.pushUndoRedo({
            unitID: 'unit-1',
            undoMutations: [{ id: MUTATION_ID, params: { label: 'undo-fail', fail: true } }],
            redoMutations: [{ id: MUTATION_ID, params: { label: 'redo-fail', fail: true } }],
            id: 'fail',
        });

        expect(commandService.syncExecuteCommand(UndoCommandId)).toBe(false);
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('fail');
        expect(undoRedoService.pitchTopRedoElement()).toBeNull();

        expect(commandService.syncExecuteCommand(RedoCommandId)).toBe(false);
        expect(undoRedoService.pitchTopRedoElement()).toBeNull();
        expect(undoRedoService.pitchTopUndoElement()?.id).toBe('fail');

        const batching = undoRedoService.__tempBatchingUndoRedo('unit-1');
        expect(() => undoRedoService.__tempBatchingUndoRedo('unit-1')).toThrow(/cannot batching undo redo twice/);
        batching.dispose();
    });
});
