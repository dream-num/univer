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
    DocumentDataModel,
    ICommandService,
    IConfigService,
    IContextService,
    ILogService,
    Injector,
    IUndoRedoService,
    IUniverInstanceService,
    LocalUndoRedoService,
    UniverInstanceService,
} from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocStateChangeManagerService, IDocStateChangeInterceptorService } from '../doc-state-change-manager.service';
import { DocStateEmitService } from '../doc-state-emit.service';

class DropDocStateChangeInterceptorService {
    transformChangeStateInfo() {
        return null;
    }
}

function createService(intercept = false) {
    const injector = new Injector();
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
        expect(vi.getTimerCount()).toBe(2);

        service.dispose();

        expect(vi.getTimerCount()).toBe(0);
        expect(service.getStateCache('doc-1')).toEqual({ history: [], collaboration: [] });
        vi.advanceTimersByTime(300);
        expect(undoRedoService.pitchTopUndoElement()).toBeNull();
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

    it('can restore pre-existing state caches for a document', () => {
        const { service } = createService();
        const state = createChange();

        service.setStateCache('doc-1', {
            history: [state],
            collaboration: [state],
        });

        expect(service.getStateCache('doc-1')).toEqual({
            history: [state],
            collaboration: [state],
        });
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
