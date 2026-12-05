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

import type { IDocSelectionInnerParam } from '@univerjs/engine-render';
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
// @vitest-environment jsdom
import {
    CommandService,
    ConfigService,
    ContextService,
    createParagraphId,
    DesktopLogService,
    DOCS_COMMENT_EDITOR_UNIT_ID_KEY,
    DocumentDataModel,
    EDITOR_ACTIVATED,
    FOCUSING_COMMENT_EDITOR,
    FOCUSING_EDITOR_STANDALONE,
    ICommandService,
    IConfigService,
    IContextService,
    ILogService,
    Injector,
    IUndoRedoService,
    IUniverInstanceService,
    LocalUndoRedoService,
    ThemeService,
    Univer,
    UniverInstanceService,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocLayoutExecutorService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateEmitService,
    RichTextEditingMutation,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DumbCanvasColorService,
    ICanvasColorService,
    IRenderManagerService,
    NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
    RenderManagerService,
} from '@univerjs/engine-render';
import { DesktopLayoutService, ILayoutService } from '@univerjs/ui';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReplaceSnapshotCommand } from '../../../commands/commands/replace-content.command';
import { DocsRenderService } from '../../docs-render.service';
import { DocSelectionRenderService } from '../../selection/doc-selection-render.service';
import { Editor } from '../editor';
import { EditorService, IEditorService } from '../editor-manager.service';
import { getEditorRuntimeConfig } from '../editor-runtime-config';

const EDITOR_ID = 'editor-1';

class TestDocSelectionRenderService {
    readonly onBlur$ = new Subject<never>();
    readonly onFocus$ = new Subject<never>();
    readonly onPaste$ = new Subject<{ event: Event; content?: string }>();
    readonly onInput$ = new Subject<{ event: Event; content?: string }>();
    readonly onKeydown$ = new Subject<{ event: KeyboardEvent; content?: string }>();
    readonly onCompositionupdate$ = new Subject<{ event: CompositionEvent; content?: string }>();
    readonly onCompositionend$ = new Subject<{ event: CompositionEvent; content?: string }>();
    readonly movingSelection$ = new Subject<IDocSelectionInnerParam>();
    isFocusing = true;
    focusCount = 0;
    blurCount = 0;

    private _activeTextRange = {
        startOffset: 0,
        endOffset: 0,
        collapsed: true,
        isActive: true,
    };

    getActiveTextRange() {
        return this._activeTextRange;
    }

    focus() {
        this.focusCount++;
    }

    blur() {
        this.blurCount++;
    }
}

class TestRender {
    constructor(private readonly _selectionRenderService: TestDocSelectionRenderService) {}

    with(service: typeof DocSelectionRenderService): TestDocSelectionRenderService;
    with(service: typeof DocSkeletonManagerService): { getViewModel: () => undefined };
    with(service: unknown) {
        if (service === DocSkeletonManagerService) {
            return { getViewModel: () => undefined };
        }
        if (service === DocSelectionRenderService) {
            return this._selectionRenderService;
        }

        throw new Error(`Unexpected render service: ${String(service)}`);
    }
}

class TestRegisterViewport {
    disposed = false;
    scrollVal: unknown;

    getScrollBar() {
        return {
            dispose: () => {
                this.disposed = true;
            },
        };
    }

    updateScrollVal(value: unknown) {
        this.scrollVal = value;
    }
}

class TestRegisterRender extends TestRender {
    readonly canvas = document.createElement('canvas');
    readonly viewport = new TestRegisterViewport();
    container: HTMLDivElement | null = null;
    resizeOnMount: boolean | undefined;
    readonly engine = {
        canvasColorService: {},
        mount: (container: HTMLDivElement, resize?: boolean) => {
            this.container = container;
            this.resizeOnMount = resize;
        },
        getCanvas: () => ({
            getCanvasEle: () => this.canvas,
        }),
    };

    readonly components = new Map();
    readonly mainComponent = {
        getScene: () => ({
            getViewports: () => [this.viewport],
        }),
    };
}

class TestRegisterRenderManagerService {
    static readonly renders = new Map<string, TestRegisterRender>();
    static readonly removedRenderIds: string[] = [];

    createRender(unitId: string) {
        const render = new TestRegisterRender(new TestDocSelectionRenderService());
        TestRegisterRenderManagerService.renders.set(unitId, render);
        return render;
    }

    getRenderUnitById(unitId: string) {
        return TestRegisterRenderManagerService.renders.get(unitId);
    }

    removeRender(unitId: string) {
        TestRegisterRenderManagerService.removedRenderIds.push(unitId);
        TestRegisterRenderManagerService.renders.delete(unitId);
    }
}

class TestMissingRenderManagerService {
    createRender() {
        return null;
    }

    getRenderUnitById() {
        return null;
    }

    removeRender() {}
}

class TestEditorRenderManagerService {
    static readonly skeleton = { unitId: EDITOR_ID };

    getRenderUnitById(unitId: string) {
        if (unitId !== EDITOR_ID) {
            return undefined;
        }

        return {
            with: (token: unknown) => {
                if (token === DocSkeletonManagerService) {
                    return {
                        getSkeleton: () => TestEditorRenderManagerService.skeleton,
                    };
                }

                throw new Error(`Unexpected render service: ${String(token)}`);
            },
        };
    }
}

function createService(renderManagerServiceClass: unknown = RenderManagerService) {
    vi.stubGlobal('window', new EventTarget());
    const injector = new Injector();
    injector.add([ILogService, { useClass: DesktopLogService }]);
    injector.add([IConfigService, { useClass: ConfigService }]);
    injector.add([IContextService, { useClass: ContextService }]);
    injector.add([ICommandService, { useClass: CommandService }]);
    injector.add([IUniverInstanceService, { useClass: UniverInstanceService }]);
    injector.add([IUndoRedoService, { useClass: LocalUndoRedoService }]);
    injector.add([ThemeService]);
    injector.add([IRenderManagerService, { useClass: renderManagerServiceClass as never }]);
    injector.add([DocSelectionManagerService]);
    injector.add([DocStateEmitService]);
    injector.add([IEditorService, { useClass: EditorService }]);
    const univerInstanceService = injector.get(IUniverInstanceService) as UniverInstanceService;
    univerInstanceService.__addUnit(new DocumentDataModel({
        id: EDITOR_ID,
        body: {
            dataStream: 'abc\r\n',
            paragraphs: [{ startIndex: 3, paragraphId: createParagraphId(new Set()) }],
            sectionBreaks: [{ sectionId: 'section_fixture_237', startIndex: 4 }],
            customRanges: [],
            tables: [],
            textRuns: [],
        },
    }));
    return {
        injector,
        service: injector.get(IEditorService),
        contextService: injector.get(IContextService),
        univerInstanceService,
    };
}

function createEditor(
    injector: Injector,
    univerInstanceService: IUniverInstanceService,
    commandService: ICommandService,
    editorUnitId: string,
    selectionRenderService: TestDocSelectionRenderService,
    config: Partial<ConstructorParameters<typeof Editor>[0]> = {}
) {
    const editorDom = config.editorDom ?? document.createElement('div');

    return injector.createInstance(Editor, {
        initialSnapshot: { id: editorUnitId },
        render: new TestRender(selectionRenderService),
        editorDom,
        canvasStyle: { backgroundColor: '#ffffff' },
        scrollBar: true,
        ...config,
    } as never, univerInstanceService, injector.get(DocSelectionManagerService), commandService, injector.get(IUndoRedoService), injector);
}

describe('EditorService', () => {
    it('keeps an embedded renderer color scope separate from ordinary Docs during dark mode changes', () => {
        const univer = new Univer();
        const injector = univer.__getInjector();
        injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
        injector.add([IEditorService, { useClass: EditorService }]);
        injector.add([DocLayoutExecutorService]);
        injector.add([DocSelectionManagerService]);
        injector.add([DocsRenderService]);
        const renderManager = injector.get(IRenderManagerService);
        renderManager.registerRenderModule(UniverInstanceType.UNIVER_DOC, [DocSkeletonManagerService]);
        renderManager.registerRenderModule(UniverInstanceType.UNIVER_DOC, [DocSelectionRenderService]);
        injector.get(DocsRenderService);
        const scope = injector.createChild([[ICanvasColorService, { useClass: DumbCanvasColorService }]]);
        const root = document.createElement('div');
        document.body.appendChild(root);
        injector.get(ILayoutService).registerRootContainerElement(root);
        const service = injector.get(IEditorService);
        const registrations = ['pdf-editor', 'ordinary-doc-editor'].map((id) => service.register({
            initialSnapshot: { id, body: { dataStream: 'Ink\r\n' }, documentStyle: {} },
            cancelDefaultResizeListener: true,
            renderConfig: id === 'pdf-editor' ? { workbenchHostUnitId: 'pdf', ...{ renderParentInjector: scope } } : undefined,
        }, root));
        try {
            for (const dark of [false, true, false]) {
                injector.get(ThemeService).setDarkMode(dark);
                const pdf = renderManager.getRenderUnitById('pdf-editor')!;
                const ordinary = renderManager.getRenderUnitById('ordinary-doc-editor')!;
                pdf.engine.getCanvas().getContext().fillStyle = '#000000';
                ordinary.engine.getCanvas().getContext().fillStyle = '#000000';
                expect(pdf.engine.getCanvas().getContext().fillStyle).toBe('#000000');
                expect(ordinary.engine.getCanvas().getContext().fillStyle).toBe(dark ? '#ffffff' : '#000000');
            }
        } finally {
            registrations.forEach((registration) => registration.dispose());
            scope.dispose();
            univer.dispose();
            root.remove();
        }
    });
    it('lets an external editor layout host own the engine resize listener', () => {
        const { service } = createService(TestRegisterRenderManagerService);
        service.register({
            cancelDefaultResizeListener: true,
            initialSnapshot: {
                id: EDITOR_ID,
                body: {
                    dataStream: 'abc\r\n',
                    paragraphs: [{ startIndex: 0, paragraphId: createParagraphId(new Set()) }],
                },
                documentStyle: {},
            },
        }, document.createElement('div'));

        expect(TestRegisterRenderManagerService.renders.get(EDITOR_ID)?.resizeOnMount).toBe(false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        TestRegisterRenderManagerService.renders.clear();
        TestRegisterRenderManagerService.removedRenderIds.length = 0;
    });

    it('focuses the requested editor, emits caret position, and clears editor contexts on blur', () => {
        const { service, contextService, univerInstanceService } = createService();
        const focusRanges: unknown[] = [];
        const blurs: unknown[] = [];
        let editorFocused = 0;
        let editorBlurred = 0;
        service.focus$.subscribe((range) => focusRanges.push(range));
        service.blur$.subscribe((value) => blurs.push(value));
        service.getAllEditor().set('editor-1', {
            getDocumentData: () => ({ body: { dataStream: 'abc\r\n' } }),
            focus: () => editorFocused++,
            blur: () => editorBlurred++,
            isSheetEditor: () => false,
        } as never);

        service.focus('editor-1');
        expect(service.getFocusId()).toBe('editor-1');
        expect(univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)?.getUnitId()).toBe('editor-1');
        expect(editorFocused).toBe(1);
        expect(focusRanges).toEqual([{ startOffset: 3, endOffset: 3 }]);
        expect(service.getEditor()).toBe(service.getEditor('editor-1'));

        service.focus('editor-1');
        expect(editorFocused).toBe(1);
        expect(service.getFocusId()).toBe('editor-1');

        service.blur();
        expect(service.getFocusId()).toBeNull();
        expect(editorBlurred).toBe(1);
        expect(blurs).toEqual([null]);
        expect(contextService.getContextValue(EDITOR_ACTIVATED)).toBe(false);

        service.focus('missing-editor');
        expect(service.getFocusId()).toBeNull();
        expect(editorFocused).toBe(1);
    });

    it.each([false, true])('publishes drag selection only when configured (%s)', async (emitSelectionWhileDragging) => {
        const { injector, univerInstanceService } = createService();
        const commandService = injector.get(ICommandService);
        commandService.registerCommand(ReplaceSnapshotCommand);
        commandService.registerCommand(RichTextEditingMutation);
        commandService.registerCommand(SetTextSelectionsOperation);
        const selectionRenderService = new TestDocSelectionRenderService();
        const editor = injector.createInstance(Editor, {
            initialSnapshot: { id: EDITOR_ID },
            emitSelectionWhileDragging,
            render: new TestRender(selectionRenderService),
            editorDom: document.createElement('div'),
        } as never, univerInstanceService, injector.get(DocSelectionManagerService), commandService, injector.get(IUndoRedoService), injector);
        const selectionManagerService = injector.get(DocSelectionManagerService);
        const inputs: string[] = [];
        const pastes: string[] = [];
        const focusEvents: unknown[] = [];
        const blurEvents: unknown[] = [];
        const changeEvents: string[] = [];
        const selections: string[] = [];
        const refreshSelections: string[] = [];
        editor.focus$.subscribe((event) => focusEvents.push(event));
        editor.blur$.subscribe((event) => blurEvents.push(event));
        editor.change$.subscribe(({ data }) => {
            changeEvents.push(data.body?.dataStream ?? '');
        });
        editor.input$.subscribe(({ content, isComposing }) => {
            inputs.push(`${content}:${isComposing}`);
        });
        editor.paste$.subscribe(({ content }) => {
            pastes.push(content ?? '');
        });
        editor.selectionChange$.subscribe(({ textRanges }) => {
            for (const range of textRanges) {
                selections.push(`${range.startOffset}:${range.endOffset}:${range.collapsed}`);
            }
        });
        selectionManagerService.refreshSelection$.subscribe((selection) => {
            if (!selection) {
                return;
            }

            for (const range of selection.docRanges) {
                refreshSelections.push(`${range.startOffset}:${range.endOffset}`);
            }
        });

        selectionRenderService.onFocus$.next({ type: 'focus' } as never);
        selectionRenderService.onInput$.next({ event: new InputEvent('input'), content: 'd' });
        selectionRenderService.onKeydown$.next({ event: { type: 'keydown', ctrlKey: true, keyCode: 88 } as KeyboardEvent, content: 'cut' });
        selectionRenderService.onKeydown$.next({ event: { type: 'keydown', keyCode: 8 } as KeyboardEvent, content: '' });
        selectionRenderService.onCompositionupdate$.next({ event: new CompositionEvent('compositionupdate'), content: '拼' });
        selectionRenderService.onPaste$.next({ event: new Event('paste'), content: 'paste-text' });
        selectionRenderService.onBlur$.next({ type: 'blur' } as never);
        selectionManagerService.__TEST_ONLY_setCurrentSelection({ unitId: EDITOR_ID, subUnitId: EDITOR_ID });
        selectionManagerService.__replaceTextRangesWithNoRefresh({
            textRanges: [{
                startOffset: 1,
                endOffset: 2,
                collapsed: false,
                isActive: true,
            }],
            rectRanges: [],
            segmentId: '',
            segmentPage: -1,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            isEditing: true,
        }, { unitId: EDITOR_ID, subUnitId: EDITOR_ID });
        selectionRenderService.movingSelection$.next({
            textRanges: [{
                startOffset: 2,
                endOffset: 4,
                collapsed: false,
                isActive: true,
            }],
            rectRanges: [],
            segmentId: '',
            segmentPage: -1,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            isEditing: false,
        });
        expect(editor.getSelectionRanges().map((range) => [range.startOffset, range.endOffset])).toEqual(emitSelectionWhileDragging ? [[2, 4]] : [[1, 2]]);
        editor.replaceText('quarterly');
        await Promise.resolve();

        expect(focusEvents).toEqual([{ type: 'focus' }]);
        expect(blurEvents).toEqual([{ type: 'blur' }]);
        expect(changeEvents).toEqual(['abc\r\n']);
        expect(inputs).toEqual(['d:false', 'cut:false', ':false', '拼:true', 'paste-text:false']);
        expect(pastes).toEqual(['paste-text']);
        expect(selections).toEqual(emitSelectionWhileDragging ? ['1:2:false', '2:4:false'] : ['1:2:false']);
        expect(editor.getDocumentData().body?.dataStream).toBe('quarterly\r\n');
        expect(refreshSelections.at(-1)).toBe('9:9');
        expect(univerInstanceService.getUnit<DocumentDataModel>(EDITOR_ID)?.getBody()?.dataStream).toBe('quarterly\r\n');

        editor.dispose();
    });

    it('exposes editor state and selection APIs used by host UI', () => {
        const { injector, univerInstanceService } = createService(TestEditorRenderManagerService);
        const commandService = injector.get(ICommandService);
        commandService.registerCommand(SetTextSelectionsOperation);
        const selectionRenderService = new TestDocSelectionRenderService();
        const editorDom = document.createElement('div');
        const editor = createEditor(
            injector,
            univerInstanceService,
            commandService,
            EDITOR_ID,
            selectionRenderService,
            {
                cancelDefaultResizeListener: true,
                editorDom,
                readonly: true,
                visible: false,
            } as never
        );
        const selectionManagerService = injector.get(DocSelectionManagerService);
        const refreshedSelections: string[] = [];
        selectionManagerService.refreshSelection$.subscribe((selection) => {
            if (!selection) {
                return;
            }

            for (const range of selection.docRanges) {
                refreshedSelections.push(`${range.startOffset}:${range.endOffset}`);
            }
        });

        expect(editor.docSelectionRenderService).toBe(selectionRenderService);
        expect(editor.isFocus()).toBe(true);
        selectionRenderService.isFocusing = false;
        expect(editor.isFocus()).toBe(false);

        editor.setSelectionRanges([{ startOffset: 1, endOffset: 2 }], false);
        selectionManagerService.__TEST_ONLY_setCurrentSelection({ unitId: EDITOR_ID, subUnitId: EDITOR_ID });
        selectionManagerService.__replaceTextRangesWithNoRefresh({
            textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true, isActive: true }],
            rectRanges: [],
            segmentId: '',
            segmentPage: -1,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            isEditing: true,
        }, { unitId: EDITOR_ID, subUnitId: EDITOR_ID });

        expect(refreshedSelections.at(-1)).toBe('1:2');
        expect(editor.getSelectionRanges()[0].startOffset).toBe(2);
        expect(editor.getCursorPosition()).toBe(2);

        editor.select();
        expect(refreshedSelections.at(-1)).toBe('0:3');
        expect(editor.getDocumentDataModel()).toBe(univerInstanceService.getUnit<DocumentDataModel>(EDITOR_ID));
        expect(editor.cancelDefaultResizeListener).toBe(true);
        expect(editor.isReadOnly()).toBe(true);
        expect(editor.getBoundingClientRect()).toEqual(editorDom.getBoundingClientRect());
        expect(editor.editorDOM).toBe(editorDom);
        expect(editor.isVisible()).toBe(false);
        expect(editor.getSkeleton()).toBe(TestEditorRenderManagerService.skeleton);
        expect(editor.isSheetEditor()).toBe(false);
    });

    it('tracks editor focus context when moving between standalone and comment editors', () => {
        const { injector, service, contextService, univerInstanceService } = createService();
        const commandService = injector.get(ICommandService);
        const commentEditorId = `${DOCS_COMMENT_EDITOR_UNIT_ID_KEY}_comment-1`;
        univerInstanceService.__addUnit(new DocumentDataModel({
            id: commentEditorId,
            body: {
                dataStream: 'note\r\n',
                paragraphs: [{ startIndex: 0, paragraphId: createParagraphId(new Set()) }],
                sectionBreaks: [],
                customRanges: [],
                tables: [],
                textRuns: [],
            },
        }));
        const standaloneSelection = new TestDocSelectionRenderService();
        const commentSelection = new TestDocSelectionRenderService();
        const standaloneEditor = createEditor(injector, univerInstanceService, commandService, EDITOR_ID, standaloneSelection);
        const commentEditor = createEditor(injector, univerInstanceService, commandService, commentEditorId, commentSelection);
        const selectionRefreshes: number[] = [];
        injector.get(DocSelectionManagerService).refreshSelection$.subscribe((selection) => {
            if (selection) {
                selectionRefreshes.push(selection.docRanges.length);
            }
        });
        service.getAllEditor().set(EDITOR_ID, standaloneEditor);
        service.getAllEditor().set(commentEditorId, commentEditor);

        service.focus(EDITOR_ID);
        expect(service.getFocusEditor()).toBe(standaloneEditor);
        expect(service.getEditorRenderConfig(EDITOR_ID)).toEqual({
            canvasStyle: { backgroundColor: '#ffffff' },
            scrollBar: true,
        });
        expect(contextService.getContextValue(EDITOR_ACTIVATED)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_EDITOR_STANDALONE)).toBe(true);
        expect(contextService.getContextValue(FOCUSING_COMMENT_EDITOR)).toBe(false);
        expect(standaloneSelection.focusCount).toBe(1);

        service.focus(commentEditorId);
        expect(service.getFocusId()).toBe(commentEditorId);
        expect(contextService.getContextValue(FOCUSING_EDITOR_STANDALONE)).toBe(false);
        expect(contextService.getContextValue(FOCUSING_COMMENT_EDITOR)).toBe(true);
        expect(standaloneSelection.blurCount).toBe(1);
        expect(commentSelection.focusCount).toBe(1);

        service.blur(true);
        expect(service.getFocusId()).toBeNull();
        expect(contextService.getContextValue(EDITOR_ACTIVATED)).toBe(false);
        expect(selectionRefreshes.at(-1)).toBe(0);

        standaloneEditor.dispose();
        commentEditor.dispose();
    });

    it('registers an editor render and cleans it up with the returned disposable', () => {
        const { service, univerInstanceService } = createService(TestRegisterRenderManagerService);
        const editorUnitId = EDITOR_ID;
        const container = document.createElement('div');
        const disposable = service.register({
            initialSnapshot: {
                id: editorUnitId,
                body: {
                    dataStream: 'draft\r\n',
                    paragraphs: [{ startIndex: 0, paragraphId: createParagraphId(new Set()) }],
                    sectionBreaks: [],
                    customRanges: [],
                    tables: [],
                    textRuns: [],
                },
                documentStyle: {},
            },
            canvasStyle: { backgroundColor: '#ffffff' },
            scrollBar: false,
            backScrollOffset: 12,
            preserveHostFocus: true,
        }, container);
        const render = TestRegisterRenderManagerService.renders.get(editorUnitId)!;

        expect(service.isEditor(editorUnitId)).toBe(true);
        expect(service.getEditor(editorUnitId)?.getEditorId()).toBe(editorUnitId);
        expect(service.getEditorRenderConfig(editorUnitId)).toEqual({
            canvasStyle: { backgroundColor: '#ffffff' },
            scrollBar: false,
            backScrollOffset: 12,
            preserveHostFocus: true,
        });
        expect(render.container).toBe(container);
        expect(render.resizeOnMount).toBe(true);
        expect(render.viewport.disposed).toBe(true);
        expect(render.viewport.scrollVal).toEqual({
            scrollX: 0,
            scrollY: 0,
            viewportScrollX: 0,
            viewportScrollY: 0,
        });
        expect(univerInstanceService.getUnit<DocumentDataModel>(editorUnitId)?.getBody()?.dataStream).toBe('abc\r\n');
        service.focus(editorUnitId);
        expect(service.getFocusId()).toBe(editorUnitId);

        disposable.dispose();

        expect(service.isEditor(editorUnitId)).toBe(false);
        expect(service.getFocusId()).toBeNull();
        expect(TestRegisterRenderManagerService.removedRenderIds).toEqual([editorUnitId]);
        expect(univerInstanceService.getUnit<DocumentDataModel>(editorUnitId)).toBeUndefined();
    });

    it.each([false, true])('keeps replacement resources and releases old listeners (old container disposed first: %s)', (previousFirst) => {
        const { service, univerInstanceService } = createService(TestRegisterRenderManagerService);
        const snapshot = univerInstanceService.getUnit<DocumentDataModel>(EDITOR_ID)!.getSnapshot();
        const previousLease = service.register({ initialSnapshot: snapshot, renderConfig: { disableSelectionAutoScroll: true } }, document.createElement('div'));
        const previousEditor = service.getEditor(EDITOR_ID)!;
        const oldInputs: string[] = [];
        previousEditor.input$.subscribe(({ content }) => oldInputs.push(content));
        service.focus(EDITOR_ID);
        const currentContainer = document.createElement('div');
        const currentLease = service.register({ initialSnapshot: snapshot, renderConfig: { inheritParagraphStartStyle: true } }, currentContainer);
        const currentEditor = service.getEditor(EDITOR_ID)!;
        expect(currentEditor).not.toBe(previousEditor);
        const model = univerInstanceService.getUnit<DocumentDataModel>(EDITOR_ID)!;
        const currentInputs: string[] = [];
        currentEditor.input$.subscribe(({ content }) => currentInputs.push(content));
        const render = TestRegisterRenderManagerService.renders.get(EDITOR_ID)!;
        render.with(DocSelectionRenderService).onInput$.next({ event: new InputEvent('input'), content: 'new input' });
        expect(oldInputs).toEqual([]);
        expect(currentInputs).toEqual(['new input']);
        if (previousFirst) {
            previousLease.dispose();
        }
        expect(getEditorRuntimeConfig(model)).toEqual({ inheritParagraphStartStyle: true });
        expect(service.getEditor(EDITOR_ID)).toBe(currentEditor);
        expect(univerInstanceService.getUnit(EDITOR_ID)).toBe(model);
        expect(model.getSnapshot()).toEqual(snapshot);
        expect(TestRegisterRenderManagerService.renders.get(EDITOR_ID)?.container).toBe(currentContainer);
        expect(TestRegisterRenderManagerService.removedRenderIds).toEqual([]);
        service.focus(EDITOR_ID);
        expect(service.getFocusEditor()).toBe(currentEditor);
        currentLease.dispose();
        previousLease.dispose();
        currentLease.dispose();
        expect(getEditorRuntimeConfig(model)).toBeUndefined();
        expect(service.getEditor(EDITOR_ID)).toBeUndefined();
        expect(univerInstanceService.getUnit(EDITOR_ID)).toBeUndefined();
        expect(TestRegisterRenderManagerService.removedRenderIds).toEqual([EDITOR_ID]);
    });

    it('releases registered editor listeners and units when the service is disposed', () => {
        const { injector, univerInstanceService } = createService(TestRegisterRenderManagerService);
        const service = injector.get(IEditorService) as EditorService;
        const snapshot = univerInstanceService.getUnit<DocumentDataModel>(EDITOR_ID)!.getSnapshot();
        const lease = service.register({ initialSnapshot: snapshot }, document.createElement('div'));
        const editor = service.getEditor(EDITOR_ID)!;
        let completed = false;
        editor.input$.subscribe({
            complete: () => {
                completed = true;
            },
        });

        service.dispose();
        service.dispose();
        lease.dispose();

        expect(completed).toBe(true);
        expect(service.getAllEditor().size).toBe(0);
        expect(univerInstanceService.getUnit(EDITOR_ID)).toBeUndefined();
        expect(TestRegisterRenderManagerService.removedRenderIds).toEqual([EDITOR_ID]);
        expect(() => service.register({ initialSnapshot: snapshot }, document.createElement('div'))).toThrow('disposed');
    });

    it('restores the host document when a focused embedded editor is disposed', () => {
        const { service, univerInstanceService } = createService(TestRegisterRenderManagerService);
        const hostUnitId = EDITOR_ID;
        const commentEditorId = `${DOCS_COMMENT_EDITOR_UNIT_ID_KEY}_comment-1`;
        const commentSnapshot = {
            id: commentEditorId,
            documentStyle: {},
            body: {
                dataStream: 'comment\r\n',
                paragraphs: [{ startIndex: 7, paragraphId: createParagraphId(new Set()) }],
            },
        };
        univerInstanceService.__addUnit(new DocumentDataModel(commentSnapshot));
        univerInstanceService.setCurrentUnitForType(hostUnitId);
        const disposable = service.register({
            initialSnapshot: commentSnapshot,
            preserveHostFocus: true,
        }, document.createElement('div'));

        service.focus(commentEditorId);
        expect(univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)?.getUnitId())
            .toBe(commentEditorId);

        disposable.dispose();

        expect(service.getFocusId()).toBeNull();
        expect(univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)?.getUnitId())
            .toBe(hostUnitId);
    });

    it('keeps render config without an editor when no render is available and removes it on dispose', () => {
        const { service } = createService(TestMissingRenderManagerService);
        const disposable = service.register({
            initialSnapshot: {
                id: EDITOR_ID,
                body: {
                    dataStream: 'abc\r\n',
                    paragraphs: [{ startIndex: 0, paragraphId: createParagraphId(new Set()) }],
                    sectionBreaks: [],
                    customRanges: [],
                    tables: [],
                    textRuns: [],
                },
                documentStyle: {},
            },
            canvasStyle: { fontSize: 14 },
            scrollBar: true,
        }, document.createElement('div'));

        expect(service.getEditor(EDITOR_ID)).toBeUndefined();
        expect(service.isEditor(EDITOR_ID)).toBe(true);
        expect(service.getEditorRenderConfig(EDITOR_ID)).toEqual({
            canvasStyle: { fontSize: 14 },
            scrollBar: true,
        });

        disposable.dispose();

        expect(service.isEditor(EDITOR_ID)).toBe(false);
        expect(service.getEditorRenderConfig(EDITOR_ID)).toBeNull();
    });

    it('blurs a focused non-sheet editor when focus moves outside editor-owned DOM', () => {
        const { service } = createService();
        let blurred = 0;
        service.getAllEditor().set(EDITOR_ID, {
            getDocumentData: () => ({ body: { dataStream: 'abc\r\n' } }),
            focus: () => {},
            blur: () => blurred++,
            isSheetEditor: () => false,
        } as never);
        service.focus(EDITOR_ID);

        const externalTarget = document.createElement('button');
        const externalFocusEvent = new Event('focusin');
        Object.defineProperty(externalFocusEvent, 'target', { value: externalTarget });
        window.dispatchEvent(externalFocusEvent);

        expect(blurred).toBe(1);
        expect(service.getFocusId()).toBeNull();
    });

    it('keeps editor focus when focus moves within editor-owned DOM or the active editor is a sheet editor', () => {
        const { service } = createService();
        let standaloneBlurred = 0;
        service.getAllEditor().set(EDITOR_ID, {
            getDocumentData: () => ({ body: { dataStream: 'abc\r\n' } }),
            focus: () => {},
            blur: () => standaloneBlurred++,
            isSheetEditor: () => false,
        } as never);
        service.focus(EDITOR_ID);

        const editorTarget = document.createElement('div');
        editorTarget.dataset.uComp = 'editor';
        const editorFocusEvent = new Event('focusin');
        Object.defineProperty(editorFocusEvent, 'target', { value: editorTarget });
        window.dispatchEvent(editorFocusEvent);

        expect(standaloneBlurred).toBe(0);
        expect(service.getFocusId()).toBe(EDITOR_ID);

        service.getAllEditor().set(EDITOR_ID, {
            getDocumentData: () => ({ body: { dataStream: 'cell\r\n' } }),
            focus: () => {},
            blur: () => standaloneBlurred++,
            isSheetEditor: () => true,
        } as never);

        const externalTarget = document.createElement('button');
        const externalFocusEvent = new Event('focusin');
        Object.defineProperty(externalFocusEvent, 'target', { value: externalTarget });
        window.dispatchEvent(externalFocusEvent);

        expect(service.isSheetEditor('missing-editor')).toBe(false);
        expect(standaloneBlurred).toBe(0);
        expect(service.getFocusId()).toBe(EDITOR_ID);
    });

    it('clears registered editor state when the service is disposed', () => {
        const { service } = createService(TestMissingRenderManagerService);
        service.register({
            initialSnapshot: {
                id: EDITOR_ID,
                body: {
                    dataStream: 'abc\r\n',
                    paragraphs: [{ startIndex: 0, paragraphId: createParagraphId(new Set()) }],
                    sectionBreaks: [],
                    customRanges: [],
                    tables: [],
                    textRuns: [],
                },
                documentStyle: {},
            },
            canvasStyle: { fontSize: 12 },
            scrollBar: true,
        }, document.createElement('div'));

        expect(service.isEditor(EDITOR_ID)).toBe(true);

        (service as EditorService).dispose();

        expect(service.isEditor(EDITOR_ID)).toBe(false);
        expect(service.getEditorRenderConfig(EDITOR_ID)).toBeNull();
    });
});
describe('EditorService preserved host focus regression', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('restores the focused host document after disposing the current comment editor', () => {
        vi.stubGlobal('window', new EventTarget());
        const editorUnitId = '__INTERNAL_EDITOR__COMMENT_EDITOR_PANEL_doc-1';
        const hostUnitId = 'doc-1';
        let currentUnitId: string | null = editorUnitId;
        const setCurrentUnitForType = vi.fn((unitId: string) => {
            currentUnitId = unitId;
        });
        const instanceService = {
            getCurrentUnitOfType: vi.fn(() => currentUnitId == null ? null : { getUnitId: () => currentUnitId }),
            getFocusedUnit: vi.fn(() => ({ getUnitId: () => hostUnitId })),
            getUnitType: vi.fn(() => UniverInstanceType.UNIVER_DOC),
            disposeUnit: vi.fn(() => {
                currentUnitId = null;
                return true;
            }),
            setCurrentUnitForType,
        };
        const removeRender = vi.fn();
        const editorDispose = vi.fn();
        const service = new EditorService(
            instanceService as never,
            { removeRender } as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never
        );
        (service as unknown as { _editors: Map<string, unknown> })._editors.set(editorUnitId, {
            dispose: editorDispose,
        });
        (service as unknown as { _editorRenderConfigs: Map<string, unknown> })._editorRenderConfigs.set(editorUnitId, {
            preserveHostFocus: true,
        });

        (service as unknown as { _unRegister: (unitId: string) => void })._unRegister(editorUnitId);

        expect(removeRender).toHaveBeenCalledWith(editorUnitId);
        expect(editorDispose).toHaveBeenCalledTimes(1);
        expect(instanceService.disposeUnit).toHaveBeenCalledWith(editorUnitId);
        expect(setCurrentUnitForType).toHaveBeenCalledWith(hostUnitId);
        expect(currentUnitId).toBe(hostUnitId);

        service.dispose();
    });
});
