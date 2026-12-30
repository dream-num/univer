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

import type { IDocumentData } from '@univerjs/core';
import {
    CommandService,
    ConfigService,
    ContextService,
    DesktopLogService,
    DocumentDataModel,
    ICommandService,
    IConfigService,
    IContextService,
    ILogService,
    Injector,
    IUndoRedoService,
    IUniverInstanceService,
    JSONX,
    LocalUndoRedoService,
    RedoCommand,
    UndoCommand,
    UniverInstanceService,
    UniverInstanceType,
} from '@univerjs/core';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IDocStateChangeParams } from '../doc-state-emit.service';
import { InsertTextCommand } from '../../commands/commands/core-editing.command';
import { createDocumentData, createTestBed } from '../../facade/__tests__/create-test-bed';
import { DocStateChangeManagerService, IDocStateChangeInterceptorService } from '../doc-state-change-manager.service';
import { DocStateEmitService } from '../doc-state-emit.service';

class DropDocStateChangeInterceptorService {
    transformChangeStateInfo() {
        return null;
    }
}

function createService(intercept = false) {
    const injector = new Injector();
    onTestFinished(() => injector.dispose());
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([IConfigService, { useClass: ConfigService }]);
    injector.add([IContextService, { useClass: ContextService }]);
    injector.add([ICommandService, { useClass: CommandService }]);
    injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
    injector.add([IUndoRedoService, { useClass: LocalUndoRedoService }]);
    injector.add([DocStateEmitService]);
    if (intercept) {
        injector.add([IDocStateChangeInterceptorService, { useClass: DropDocStateChangeInterceptorService }]);
    }
    injector.add([DocStateChangeManagerService]);
    return {
        service: injector.get(DocStateChangeManagerService),
        emitter: injector.get(DocStateEmitService),
        undoRedoService: injector.get(IUndoRedoService),
        univerInstanceService: injector.get(IUniverInstanceService) as UniverInstanceService,
    };
}

function collectChanges(service: DocStateChangeManagerService) {
    const changes: IDocStateChangeParams[] = [];
    service.docStateChange$.subscribe((change) => {
        if (change) changes.push(change);
    });
    return changes;
}

describe('DocStateChangeManagerService', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    function createChange(overrides = {}) {
        return {
            commandId: 'doc.rich-text-editing',
            unitId: 'doc-1',
            trigger: 'keyboard',
            redoState: { actions: null as never, textRanges: [{ startOffset: 1, endOffset: 1, collapsed: true }] },
            undoState: { actions: null as never, textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true }] },
            ...overrides,
        };
    }

    it('cancels pending history and collaboration callbacks when disposed', () => {
        vi.useFakeTimers();
        const { service, emitter, undoRedoService } = createService();
        const changes: unknown[] = [];
        const completed = vi.fn();
        service.docStateChange$.subscribe({ next: (value) => changes.push(value), complete: completed });
        emitter.emitStateChangeInfo(createChange({ debounce: true }));
        emitter.emitStateChangeInfo(createChange({ unitId: 'doc-2', debounce: true }));

        service.dispose();

        expect(vi.getTimerCount()).toBe(0);
        expect(service.getStateCache('doc-1')).toEqual({ history: [], collaboration: [] });
        expect(service.getStateCache('doc-2')).toEqual({ history: [], collaboration: [] });
        vi.advanceTimersByTime(300);
        expect(undoRedoService.getUndoRedoStatus('doc-1').undos).toBe(0);
        expect(undoRedoService.getUndoRedoStatus('doc-2').undos).toBe(0);
        expect(changes).toEqual([null]);
        expect(completed).toHaveBeenCalledOnce();
    });

    it('turns emitted document edits into history items and collaboration change events', () => {
        const { service, emitter, undoRedoService, univerInstanceService } = createService();
        const changes: unknown[] = [];
        const sub = service.docStateChange$.subscribe((value) => changes.push(value));
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-1' }));
        univerInstanceService.focusUnit('doc-1');
        const change = createChange();

        emitter.emitStateChangeInfo(change);

        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            unitID: 'doc-1',
            undoMutations: [{ id: 'doc.rich-text-editing', params: { trigger: 'univer.command.undo' } }],
            redoMutations: [{ id: 'doc.rich-text-editing', params: { trigger: 'univer.command.redo' } }],
        });
        expect(changes.at(-1)).toMatchObject({
            commandId: 'doc.rich-text-editing',
            unitId: 'doc-1',
            trigger: 'keyboard',
        });

        sub.unsubscribe();
    });

    it('keeps host layout history local and excludes it from collaborative change events', () => {
        const { service, emitter, undoRedoService, univerInstanceService } = createService();
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-1' }));
        univerInstanceService.focusUnit('doc-1');
        const changes: unknown[] = [];
        const subscription = service.docStateChange$.subscribe((value) => changes.push(value));
        const base = createChange();
        const change = {
            ...base,
            undoState: { ...base.undoState, layoutState: { glyph: 'before' } },
            redoState: { ...base.redoState, layoutState: { glyph: 'after' } },
        };
        emitter.emitStateChangeInfo(change);
        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            undoMutations: [{ params: { layoutState: { glyph: 'before' } } }],
            redoMutations: [{ params: { layoutState: { glyph: 'after' } } }],
        });
        expect(changes).toHaveLength(2);
        expect(changes[1]).not.toHaveProperty('undoState.layoutState');
        expect(changes[1]).not.toHaveProperty('redoState.layoutState');
        subscription.unsubscribe();
    });

    it('filters sync or intercepted state changes without changing caches', () => {
        const synced = createService();
        synced.emitter.emitStateChangeInfo(createChange({ isSync: true }));
        expect(synced.service.getStateCache('doc-1')).toEqual({ history: [], collaboration: [] });

        const intercepted = createService(true);
        intercepted.emitter.emitStateChangeInfo(createChange());
        expect(intercepted.service.getStateCache('doc-1')).toEqual({ history: [], collaboration: [] });
    });

    it('keeps no-history changes out of undo and collaboration streams', () => {
        const { service, emitter, undoRedoService } = createService();
        const changes: unknown[] = [];
        const sub = service.docStateChange$.subscribe((value) => changes.push(value));

        emitter.emitStateChangeInfo(createChange({ noHistory: true }));

        expect(undoRedoService.pitchTopUndoElement()).toBeNull();
        expect(changes.at(-1)).toBeNull();
        sub.unsubscribe();
    });

    it.each([false, true])('skips manually owned history and publishes only local edits (sync: %s)', (isSync) => {
        const { service, emitter, undoRedoService } = createService();
        const changes: unknown[] = [];
        const subscription = service.docStateChange$.subscribe((value) => changes.push(value));
        emitter.emitStateChangeInfo(createChange({ skipHistory: true, isSync }));
        expect(undoRedoService.getUndoRedoStatus('doc-1')).toEqual({ undos: 0, redos: 0 });
        expect(changes).toHaveLength(isSync ? 1 : 2);
        if (!isSync) {
            expect(changes[1]).toMatchObject({ unitId: 'doc-1', commandId: 'doc.rich-text-editing' });
        }
        subscription.unsubscribe();
        service.dispose();
        emitter.dispose();
    });

    it('debounces history and collaboration flushing for composed edits', () => {
        vi.useFakeTimers();
        const { service, emitter } = createService();
        const changes: unknown[] = [];
        const sub = service.docStateChange$.subscribe((value) => changes.push(value));

        emitter.emitStateChangeInfo(createChange({ debounce: true }));
        expect(service.getStateCache('doc-1').history).toHaveLength(1);
        expect(changes.at(-1)).toBeNull();

        vi.advanceTimersByTime(300);

        expect(service.getStateCache('doc-1')).toEqual({ history: [], collaboration: [] });
        expect(changes.at(-1)).toMatchObject({ unitId: 'doc-1', debounce: true });
        sub.unsubscribe();
    });

    it('flushes background typing while another document keeps typing and groups undo per document', () => {
        vi.useFakeTimers();
        const emptyDoc = (id: string) => createDocumentData(id, { dataStream: '\r\n' });
        const bed = createTestBed(emptyDoc('doc-1'), { render: false });
        onTestFinished(() => bed.univer.dispose());
        const second = bed.univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, emptyDoc('doc-2'));
        const instances = bed.get(IUniverInstanceService);
        const commands = bed.get(ICommandService);
        const history = bed.get(IUndoRedoService);
        const changes = collectChanges(bed.get(DocStateChangeManagerService));
        const insertText = (unitId: string, dataStream: string, offset: number) => {
            instances.focusUnit(unitId);
            expect(commands.syncExecuteCommand(InsertTextCommand.id, {
                unitId,
                body: { dataStream },
                range: { startOffset: offset, endOffset: offset, collapsed: true },
            })).toBe(true);
        };

        const gap = 80;
        insertText('doc-1', 'A', 0);
        vi.advanceTimersByTime(gap);
        insertText('doc-2', 'B', 0);
        vi.advanceTimersByTime(gap);
        insertText('doc-2', 'C', 1);
        vi.advanceTimersByTime(300 - 2 * gap);

        expect(history.getUndoRedoStatus('doc-1').undos).toBe(1);
        expect(history.getUndoRedoStatus('doc-2').undos).toBe(0);
        expect(changes).toMatchObject([{ unitId: 'doc-1' }]);
        vi.advanceTimersByTime(2 * gap);
        expect(changes.map(({ unitId, redoState }) => JSONX.apply(emptyDoc(unitId), redoState.actions))).toMatchObject([
            { id: 'doc-1', body: { dataStream: 'A\r\n' } },
            { id: 'doc-2', body: { dataStream: 'BC\r\n' } },
        ]);
        expect(history.getUndoRedoStatus('doc-2').undos).toBe(1);
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(second.getBody()?.dataStream).toBe('\r\n');
        expect(bed.doc.getBody()?.dataStream).toBe('A\r\n');
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(second.getBody()?.dataStream).toBe('BC\r\n');
    });

    it('keeps collaboration pending when clearing history and flushing another document', () => {
        vi.useFakeTimers();
        const { service, emitter, undoRedoService } = createService();
        const changes = collectChanges(service);
        emitter.emitStateChangeInfo(createChange({ debounce: true }));
        emitter.emitStateChangeInfo(createChange({ unitId: 'doc-2', debounce: true }));

        service.flushPendingChanges('doc-2');
        service.clearHistory('doc-1');
        expect(changes).toMatchObject([{ unitId: 'doc-2' }]);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(300);
        expect(changes).toMatchObject([{ unitId: 'doc-2' }, { unitId: 'doc-1' }]);
        expect(undoRedoService.getUndoRedoStatus('doc-1').undos).toBe(0);
        expect(undoRedoService.getUndoRedoStatus('doc-2').undos).toBe(1);
    });

    it('drops pending edits only for the disposed document before its ID is reused', () => {
        vi.useFakeTimers();
        const emptyDoc = (id: string) => createDocumentData(id, { dataStream: '\r\n' });
        const bed = createTestBed(emptyDoc('doc-1'), { render: false });
        onTestFinished(() => bed.univer.dispose());
        bed.univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, emptyDoc('doc-2'));
        const service = bed.get(DocStateChangeManagerService);
        const instances = bed.get(IUniverInstanceService);
        const commands = bed.get(ICommandService);
        const undoRedoService = bed.get(IUndoRedoService);
        const changes = collectChanges(service);
        const insertDebounced = (unitId: string, dataStream: string) => {
            instances.focusUnit(unitId);
            expect(commands.syncExecuteCommand(InsertTextCommand.id, {
                unitId,
                body: { dataStream },
                range: { startOffset: 0, endOffset: 0, collapsed: true },
            })).toBe(true);
        };

        insertDebounced('doc-2', 'B');
        insertDebounced('doc-1', 'A');
        expect(instances.disposeUnit('doc-1')).toBe(true);
        const replacement = bed.univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, emptyDoc('doc-1'));

        expect(replacement.getBody()?.dataStream).toBe('\r\n');
        expect(service.getStateCache('doc-1')).toEqual({ history: [], collaboration: [] });
        vi.advanceTimersByTime(300);
        expect(changes).toMatchObject([{ unitId: 'doc-2' }]);
        expect(undoRedoService.getUndoRedoStatus('doc-1').undos).toBe(0);
        expect(undoRedoService.getUndoRedoStatus('doc-2').undos).toBe(1);
    });

    it('merges local createdLockedSdts across debounced undo entries without leaking them to collaboration', () => {
        vi.useFakeTimers();
        const bed = createTestBed(createDocumentData('doc-1', { dataStream: '\r\n' }), { render: false });
        onTestFinished(() => bed.univer.dispose());
        const service = bed.get(DocStateChangeManagerService);
        const emitter = bed.get(DocStateEmitService);
        const undoRedoService = bed.get(IUndoRedoService);
        bed.get(IUniverInstanceService).focusUnit('doc-1');
        const changes = collectChanges(service);

        emitter.emitStateChangeInfo(createChange({
            debounce: true,
            undoState: {
                actions: null as never,
                textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true }],
                createdLockedSdts: [{ segmentId: '', rangeId: 'sdt-1', lock: 'sdtLocked' }],
            },
        }));
        emitter.emitStateChangeInfo(createChange({
            debounce: true,
            undoState: {
                actions: null as never,
                textRanges: [{ startOffset: 1, endOffset: 1, collapsed: true }],
                createdLockedSdts: [{ segmentId: '', rangeId: 'sdt-2', lock: 'sdtContentLocked' }],
            },
        }));

        vi.advanceTimersByTime(300);

        const topUndo = undoRedoService.pitchTopUndoElement()!;
        expect(topUndo.undoMutations[0].params).toMatchObject({
            createdLockedSdts: [
                { segmentId: '', rangeId: 'sdt-1', lock: 'sdtLocked' },
                { segmentId: '', rangeId: 'sdt-2', lock: 'sdtContentLocked' },
            ],
        });
        expect(topUndo.redoMutations[0].params).not.toHaveProperty('createdLockedSdts');
        expect(changes).toHaveLength(1);
        expect(changes[0].undoState).not.toHaveProperty('createdLockedSdts');
        expect(changes[0].redoState).not.toHaveProperty('createdLockedSdts');
    });

    it('preserves segment and whole-document selection state in undo and redo mutations', () => {
        const { emitter, undoRedoService, univerInstanceService } = createService();
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-1' }));
        univerInstanceService.focusUnit('doc-1');

        emitter.emitStateChangeInfo(createChange({
            segmentId: 'header-1',
            redoState: {
                actions: null as never,
                textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true }],
                options: { wholeDocument: false },
                isEditing: true,
            },
            undoState: {
                actions: null as never,
                textRanges: [{ startOffset: 0, endOffset: 4, collapsed: false }],
                options: { wholeDocument: true },
                isEditing: false,
            },
        }));

        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            undoMutations: [{
                params: {
                    segmentId: 'header-1',
                    options: { wholeDocument: true },
                    isEditing: false,
                },
            }],
            redoMutations: [{
                params: {
                    segmentId: 'header-1',
                    options: { wholeDocument: false },
                    isEditing: true,
                },
            }],
        });
    });

    it('flushes debounced history before switching document segments', () => {
        vi.useFakeTimers();
        const { service, emitter, undoRedoService, univerInstanceService } = createService();
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-1' }));
        univerInstanceService.focusUnit('doc-1');

        emitter.emitStateChangeInfo(createChange({ segmentId: 'header-1', debounce: true }));
        emitter.emitStateChangeInfo(createChange({ segmentId: '', debounce: true }));

        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            undoMutations: [{ params: { segmentId: 'header-1' } }],
            redoMutations: [{ params: { segmentId: 'header-1' } }],
        });
        expect(service.getStateCache('doc-1').history).toEqual([
            expect.objectContaining({ segmentId: '' }),
        ]);

        vi.advanceTimersByTime(300);
        expect(service.getStateCache('doc-1')).toEqual({ history: [], collaboration: [] });
    });

    it('uses the replaced state caches at the original debounce deadline', () => {
        vi.useFakeTimers();
        const { service, emitter, undoRedoService, univerInstanceService } = createService();
        const changes = collectChanges(service);
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-1' }));
        univerInstanceService.focusUnit('doc-1');
        emitter.emitStateChangeInfo(createChange({ debounce: true }));
        vi.advanceTimersByTime(100);

        const state = createChange({ segmentId: 'header-1', debounce: true });
        const replacement = { history: [state], collaboration: [state] };
        service.setStateCache('doc-1', replacement);

        expect(service.getStateCache('doc-1')).toEqual(replacement);
        expect(changes).toEqual([]);
        vi.advanceTimersByTime(200);
        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            undoMutations: [{ params: { segmentId: 'header-1' } }],
        });
        expect(changes).toMatchObject([{ segmentId: 'header-1' }]);
    });

    it('splits debounced body typing from document-level header creation and preserves noNeedSetTextRange symmetrically', () => {
        vi.useFakeTimers();
        const { emitter, undoRedoService, univerInstanceService } = createService();
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-1' }));
        univerInstanceService.focusUnit('doc-1');

        // Body typing (segmentId: '') followed within 300ms by header creation (segmentId: undefined) must not coalesce.
        emitter.emitStateChangeInfo(createChange({ segmentId: '', trigger: 'doc.command.insert-text', debounce: true }));
        emitter.emitStateChangeInfo(createChange({ segmentId: undefined, trigger: 'doc.command.create-header-footer', debounce: true }));
        vi.advanceTimersByTime(300);

        expect(undoRedoService.getUndoRedoStatus('doc-1')).toEqual({ undos: 2, redos: 0 });
        const top = undoRedoService.pitchTopUndoElement()!;
        expect(top.undoMutations[0].params).not.toHaveProperty('segmentId');
        expect(top.redoMutations[0].params).not.toHaveProperty('segmentId');

        // Consecutive margin edits (noNeedSetTextRange: true, same trigger) coalesce and preserve noNeedSetTextRange symmetrically.
        emitter.emitStateChangeInfo(createChange({
            segmentId: undefined,
            trigger: 'doc.command.create-header-footer',
            debounce: true,
            redoState: { actions: null as never, textRanges: null, noNeedSetTextRange: true },
            undoState: { actions: null as never, textRanges: [{ startOffset: 4, endOffset: 4, collapsed: true }], noNeedSetTextRange: true },
        }));
        emitter.emitStateChangeInfo(createChange({
            segmentId: undefined,
            trigger: 'doc.command.create-header-footer',
            debounce: true,
            redoState: { actions: null as never, textRanges: null, noNeedSetTextRange: true },
            undoState: { actions: null as never, textRanges: [{ startOffset: 4, endOffset: 4, collapsed: true }], noNeedSetTextRange: true },
        }));
        vi.advanceTimersByTime(300);

        expect(undoRedoService.getUndoRedoStatus('doc-1')).toEqual({ undos: 3, redos: 0 });
        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            undoMutations: [{ params: { noNeedSetTextRange: true } }],
            redoMutations: [{ params: { noNeedSetTextRange: true } }],
        });

        // A selection-updating edit arriving within 300ms after a selection-suppressing edit must split the group.
        emitter.emitStateChangeInfo(createChange({
            segmentId: undefined,
            trigger: 'doc.command.create-header-footer',
            debounce: true,
            redoState: { actions: null as never, textRanges: null, noNeedSetTextRange: true },
            undoState: { actions: null as never, textRanges: [{ startOffset: 4, endOffset: 4, collapsed: true }], noNeedSetTextRange: true },
        }));
        emitter.emitStateChangeInfo(createChange({
            segmentId: undefined,
            trigger: 'doc.command.create-header-footer',
            debounce: true,
            redoState: { actions: null as never, textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true }] },
            undoState: { actions: null as never, textRanges: [{ startOffset: 4, endOffset: 4, collapsed: true }] },
        }));
        vi.advanceTimersByTime(300);

        expect(undoRedoService.getUndoRedoStatus('doc-1')).toEqual({ undos: 5, redos: 0 });
        const latest = undoRedoService.pitchTopUndoElement()!;
        expect(latest.undoMutations[0].params).not.toHaveProperty('noNeedSetTextRange');
        expect(latest.redoMutations[0].params).not.toHaveProperty('noNeedSetTextRange');
    });

    it('flushes pending debounced edits before a discrete non-debounced edit in the same segment so undo selections stay separate', () => {
        vi.useFakeTimers();
        const { service, emitter, undoRedoService, univerInstanceService } = createService();
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-1' }));
        univerInstanceService.focusUnit('doc-1');
        const collabEvents: Array<{ trigger?: string }> = [];
        const sub = service.docStateChange$.subscribe((value) => {
            if (value) {
                collabEvents.push({ trigger: value.trigger ?? undefined });
            }
        });

        // Debounced typing in header-1 followed immediately (<300ms) by a discrete inline drawing move in header-1.
        emitter.emitStateChangeInfo(createChange({
            segmentId: 'header-1',
            trigger: 'doc.command.insert-text',
            debounce: true,
            undoState: { actions: null as never, textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: 'header-1' }] },
            redoState: { actions: null as never, textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, segmentId: 'header-1' }] },
        }));
        emitter.emitStateChangeInfo(createChange({
            segmentId: 'header-1',
            trigger: 'doc.command.move-inline-drawing',
            debounce: false,
            undoState: { actions: null as never, textRanges: [{ startOffset: 0, endOffset: 1, collapsed: false, segmentId: 'header-1' }] },
            redoState: { actions: null as never, textRanges: [{ startOffset: 4, endOffset: 5, collapsed: false, segmentId: 'header-1' }] },
        }));

        expect(undoRedoService.getUndoRedoStatus('doc-1')).toEqual({ undos: 2, redos: 0 });
        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            undoMutations: [{ params: { segmentId: 'header-1', textRanges: [{ startOffset: 0, endOffset: 1, collapsed: false, segmentId: 'header-1' }] } }],
            redoMutations: [{ params: { segmentId: 'header-1', textRanges: [{ startOffset: 4, endOffset: 5, collapsed: false, segmentId: 'header-1' }] } }],
        });
        undoRedoService.popUndoToRedo();
        expect(undoRedoService.pitchTopUndoElement()).toMatchObject({
            undoMutations: [{ params: { segmentId: 'header-1', textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: 'header-1' }] } }],
            redoMutations: [{ params: { segmentId: 'header-1', textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, segmentId: 'header-1' }] } }],
        });
        expect(collabEvents).toEqual([
            { trigger: 'doc.command.insert-text' },
            { trigger: 'doc.command.move-inline-drawing' },
        ]);
        expect(vi.getTimerCount()).toBe(0);

        // Flushing another unit must not cancel a still-pending debounce timer belonging to doc-2.
        univerInstanceService.__addUnit(new DocumentDataModel({ id: 'doc-2' }));
        emitter.emitStateChangeInfo(createChange({
            unitId: 'doc-2',
            segmentId: '',
            trigger: 'doc.command.insert-text',
            debounce: true,
        }));
        emitter.emitStateChangeInfo(createChange({
            unitId: 'doc-1',
            segmentId: '',
            trigger: 'doc.command.move-inline-drawing',
            debounce: false,
        }));
        expect(undoRedoService.getUndoRedoStatus('doc-2')).toEqual({ undos: 0, redos: 0 });
        expect(vi.getTimerCount()).toBeGreaterThan(0);

        vi.advanceTimersByTime(300);
        expect(undoRedoService.getUndoRedoStatus('doc-2')).toEqual({ undos: 1, redos: 0 });
        expect(vi.getTimerCount()).toBe(0);
        sub.unsubscribe();
    });
});
