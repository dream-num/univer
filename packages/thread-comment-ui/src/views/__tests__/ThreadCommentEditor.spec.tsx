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

import type {
    Dependency,
    ICommand,
    IDisposable,
    IDocumentBody,
    IDocumentData,
    Nullable,
} from '@univerjs/core';
import type { IReplaceSelectionCommandParams } from '@univerjs/docs-ui';
import type { ISuccinctDocRangeParam, ITextRangeWithStyle } from '@univerjs/engine-render';
import type { IShortcutItem } from '@univerjs/ui';
import type { FormEvent } from 'react';
import type { Root } from 'react-dom/client';
import {
    CommandService,
    CommandType,
    ConfigService,
    ContextService,
    createIdentifier,
    DesktopLogService,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    ICommandService,
    IConfigService,
    IContextService,
    ILogService,
    Injector,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    LogLevel,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import { IEditorService, ReplaceSelectionCommand } from '@univerjs/docs-ui';
import { ComponentManager, IShortcutService, ISidebarService, KeyCode, RediContext } from '@univerjs/ui';
import { act, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IThreadCommentEditorToolsProps } from '../thread-comment-host';
import { SetActiveCommentOperation } from '../../commands/operations/comment.operations';
import enUS from '../../locale/en-US';
import { ThreadCommentPanelService } from '../../services/thread-comment-panel.service';
import { THREAD_COMMENT_EDITOR_TOOLS_COMPONENT } from '../thread-comment-host';
import { ThreadCommentEditor } from '../ThreadCommentEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EDITOR_ID = 'thread-comment-editor';
const REPLY_LABEL = enUS['thread-comment-ui'].editor.reply;
const CANCEL_LABEL = enUS['thread-comment-ui'].editor.cancel;
const testInjectors: Injector[] = [];
const IRenderManagerService = createIdentifier<TestRenderManagerService>('engine-render.render-manager.service');

interface IEditorRecord {
    id: string;
    data: IDocumentData;
    selections: ISuccinctDocRangeParam[];
    focused: boolean;
    preserveHostFocus?: boolean;
    order: string[];
}

class TestState {
    static records = new Map<string, IEditorRecord>();
    static savedBodies: IDocumentBody[] = [];
    static submitCount = 0;
    static cancelCount = 0;
    static shortcuts: IShortcutItem[] = [];
    static editorCommandIds: string[] = [];
    static focusRender: (() => void) | undefined;
    static blurRender: (() => void) | undefined;

    static reset() {
        this.records = new Map();
        this.savedBodies = [];
        this.submitCount = 0;
        this.cancelCount = 0;
        this.shortcuts = [];
        this.editorCommandIds = [];
        this.focusRender = undefined;
        this.blurRender = undefined;
    }
}

class TestEditor {
    readonly input$ = new Subject<unknown>();
    readonly paste$ = new Subject<unknown>();
    readonly focus$ = new Subject<unknown>();
    readonly blur$ = new Subject<unknown>();
    readonly change$ = new Subject<unknown>();
    readonly selectionChange$ = new Subject<unknown>();

    readonly render = {
        isDisposed: () => false,
        with: () => ({
            getSkeleton: () => ({
                getActualSize: () => ({ actualWidth: 0, actualHeight: 0 }),
            }),
            getViewModel: () => ({
                getDataModel: () => ({
                    updateDocumentDataPageSize: () => undefined,
                }),
            }),
        }),
        scene: {
            transformByState: () => undefined,
            getViewport: () => undefined,
        },
        mainComponent: {
            resize: () => undefined,
            translate: () => undefined,
        },
        components: {
            get: () => undefined,
        },
    };

    constructor(private readonly _record: IEditorRecord) {
    }

    isFocus() {
        return this._record.focused;
    }

    get docSelectionRenderService() {
        return {
            isFocusing: this.isFocus(),
            getAllTextRanges: () => this.getSelectionRanges(),
            getAllRectRanges: () => [],
        };
    }

    focus(): void {
        this._record.focused = true;
        this._record.order.push('editor.focus');
        TestState.focusRender?.();
        this.focus$.next(undefined);
    }

    blur(): void {
        this._record.focused = false;
        this._record.order.push('editor.blur');
        TestState.blurRender?.();
        this.blur$.next(undefined);
    }

    select(): void {
    }

    setSelectionRanges(ranges: ISuccinctDocRangeParam[]): void {
        this._record.selections = ranges;
        this._record.order.push('editor.setSelectionRanges');
        this.selectionChange$.next(undefined);
    }

    getSelectionRanges() {
        return this._record.selections;
    }

    getEditorId() {
        return this._record.id;
    }

    getDocumentData() {
        return this._record.data;
    }

    setDocumentData(data: IDocumentData, ranges: ISuccinctDocRangeParam[] = []): void {
        this._record.data = data;
        this._record.selections = ranges;
        this._record.order.push('editor.setDocumentData');
        this.selectionChange$.next(undefined);
    }

    replaceText(value: string): void {
        this._record.data = {
            ...this._record.data,
            body: {
                dataStream: `${value}\r\n`,
            },
        };
        this._record.order.push('editor.replaceText');
        this.selectionChange$.next(undefined);
    }

    clearUndoRedoHistory(): void {
    }

    getValue() {
        return this._record.data.body?.dataStream ?? '';
    }

    isSheetEditor() {
        return false;
    }

    getBoundingClientRect() {
        return { width: 320, height: 64 };
    }
}

class TestEditorService {
    private readonly _editors = new Map<string, TestEditor>();
    private _focusId: Nullable<string>;
    readonly blur$ = new Subject<unknown>();
    readonly focus$ = new Subject<ISuccinctDocRangeParam>();

    getEditor(id?: string): Nullable<TestEditor> {
        return id ? this._editors.get(id) : undefined;
    }

    register(config: { initialSnapshot: IDocumentData; preserveHostFocus?: boolean }, _container: HTMLDivElement): IDisposable {
        const snapshot = config.initialSnapshot;
        const record: IEditorRecord = {
            id: snapshot.id,
            data: snapshot,
            selections: [],
            focused: false,
            preserveHostFocus: config.preserveHostFocus,
            order: [],
        };
        const editor = new TestEditor(record);
        this._editors.set(record.id, editor);
        TestState.records.set(record.id, record);

        return toDisposable(() => {
            this._editors.delete(record.id);
        });
    }

    getAllEditor() {
        return this._editors;
    }

    isEditor(editorUnitId: string) {
        return this._editors.has(editorUnitId);
    }

    getEditorRenderConfig() {
        return null;
    }

    isSheetEditor() {
        return false;
    }

    blur(): void {
        this.getFocusEditor()?.blur();
        this._focusId = null;
        this.blur$.next(undefined);
    }

    focus(editorUnitId: string): void {
        this._focusId = editorUnitId;
        this.getEditor(editorUnitId)?.focus();
        this.focus$.next({ startOffset: 0, endOffset: 0 });
    }

    getFocusId() {
        return this._focusId;
    }

    getFocusEditor() {
        return this._focusId ? this.getEditor(this._focusId) : undefined;
    }
}

class TestDocSelectionRenderService {
    readonly textSelectionInner$ = new BehaviorSubject({
        textRanges: [] as ITextRangeWithStyle[],
    });

    isFocusing = false;

    focus(): void {
        this.isFocusing = true;
        this.textSelectionInner$.next({
            textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true }],
        });
    }

    blur(): void {
        this.isFocusing = false;
        this.textSelectionInner$.next({ textRanges: [] });
    }

    getSkeleton() {
        return { getActualSize: () => ({ actualWidth: 0, actualHeight: 0 }) };
    }
}

class TestRenderManagerService {
    readonly created$ = new Subject<unknown>();
    readonly disposed$ = new Subject<string>();
    readonly defaultEngine = {};
    private readonly _renderService = new TestDocSelectionRenderService();
    private readonly _renderer = { with: () => this._renderService };

    constructor() {
        TestState.focusRender = () => this._renderService.focus();
        TestState.blurRender = () => this._renderService.blur();
    }

    addRender(): void {}
    createRender() { return undefined; }
    removeRender(): void {}
    getRenderUnitById() { return this._renderer; }
    getAllRenderersOfType() { return []; }
    getRenderAll() { return new Map(); }
    create(): void {}
    has() { return false; }
    registerRenderModule(): IDisposable { return toDisposable(() => undefined); }
    dispose(): void {}
}

class TestShortcutService {
    readonly shortcutChanged$ = new Subject<void>();

    forceEscape(): IDisposable { return toDisposable(() => undefined); }
    forceDisable(): IDisposable { return toDisposable(() => undefined); }
    dispatch(): undefined { return undefined; }
    registerShortcut(shortcut: IShortcutItem): IDisposable {
        TestState.shortcuts.push(shortcut);
        return toDisposable(() => undefined);
    }

    getShortcutDisplay(): string | null { return null; }
    getShortcutDisplayOfCommand(): string | null { return null; }
    getAllShortcuts(): IShortcutItem[] { return TestState.shortcuts; }
}

class TestSidebarService {
    readonly sidebarOptions$ = new BehaviorSubject({ visible: true });
    readonly scrollEvent$ = new Subject<Event>();
    private _container: HTMLElement | undefined;
    private _width: number | undefined;

    open(): IDisposable { return toDisposable(() => undefined); }
    close(): void {
        this.sidebarOptions$.next({ visible: false });
    }

    get visible() { return this.sidebarOptions$.getValue().visible; }
    get options() { return this.sidebarOptions$.getValue(); }
    getContainer() { return this._container; }
    setContainer(element?: HTMLElement): void { this._container = element; }
    get width() { return this._width; }
    setWidth(value: number): void { this._width = value; }
}

class TestUniverInstanceService {
    getCurrentTypeOfUnit$() {
        return new BehaviorSubject({ id: 'workbook' });
    }

    setCurrentUnitForType(): void {
    }
}

const BreakLineCommand: ICommand = {
    id: 'doc.command.editor-break-line',
    type: CommandType.COMMAND,
    handler: () => true,
};
const DeleteLeftCommand: ICommand = {
    id: 'doc.command.delete-left',
    type: CommandType.COMMAND,
    handler: () => {
        TestState.editorCommandIds.push(DeleteLeftCommand.id);
        const record = TestState.records.get(EDITOR_ID);
        if (record) {
            record.data = { ...record.data, body: { dataStream: '\r\n' } };
        }
        return true;
    },
};
const DeleteRightCommand: ICommand = {
    id: 'doc.command.delete-right',
    type: CommandType.COMMAND,
    handler: () => {
        TestState.editorCommandIds.push(DeleteRightCommand.id);
        return true;
    },
};

function createEditorTestBed() {
    const injector = new Injector();
    testInjectors.push(injector);
    const dependencies: Dependency[] = [
        [ICommandService, { useClass: CommandService }],
        [ILogService, { useClass: DesktopLogService }],
        [IContextService, { useClass: ContextService }],
        [IConfigService, { useClass: ConfigService }],
        [LocaleService],
        [IEditorService, { useClass: TestEditorService as never }],
        [IRenderManagerService, { useClass: TestRenderManagerService as never }],
        [IShortcutService, { useClass: TestShortcutService as never }],
        [ISidebarService, { useClass: TestSidebarService as never }],
        [IUniverInstanceService, { useClass: TestUniverInstanceService as never }],
        [ThreadCommentPanelService],
    ];

    dependencies.forEach((dependency) => injector.add(dependency));
    injector.get(ILogService).setLogLevel(LogLevel.SILENT);
    const localeService = injector.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: enUS });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');

    const commandService = injector.get(ICommandService);
    [SetActiveCommentOperation, BreakLineCommand, DeleteLeftCommand, DeleteRightCommand]
        .forEach((command) => commandService.registerCommand(command));

    return {
        injector,
        commandService,
        panelService: injector.get(ThreadCommentPanelService),
    };
}

function renderEditor(injector: Injector, element: React.ReactElement) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
        root.render(
            <RediContext.Provider value={{ injector }}>
                {element}
            </RediContext.Provider>
        );
    });

    return { container, root };
}

function getButton(container: HTMLElement, text: string): HTMLButtonElement {
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
    if (!button) {
        throw new Error(`Button "${text}" was not found.`);
    }

    return button as HTMLButtonElement;
}

function body(dataStream: string): IDocumentBody {
    return { dataStream };
}

describe('ThreadCommentEditor', () => {
    let root: Root | undefined;
    let container: HTMLElement | undefined;

    beforeEach(() => {
        TestState.reset();
    });

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
        }
        container?.remove();
        testInjectors.splice(0).forEach((injector) => injector.dispose());
        root = undefined;
        container = undefined;
    });

    it('submits ordered attachments without text, retains failed saves and ignores a previous draft', async () => {
        const bed = createEditorTestBed();
        const saved: Array<string[] | undefined> = [];
        let finishUpload: () => void = () => {
            throw new Error('No upload started');
        };
        function Tools(props: IThreadCommentEditorToolsProps) {
            return (
                <button
                    type="button"
                    onClick={() => {
                        props.setPending(true);
                        finishUpload = () => {
                            props.onAttachmentsChange(['video', 'image']);
                            props.setPending(false);
                        };
                    }}
                >
                    {props.attachments.join(',') || 'Attach'}
                </button>
            );
        }
        bed.injector.add([ComponentManager]);
        bed.injector.get(ComponentManager).register(THREAD_COMMENT_EDITOR_TOOLS_COMPONENT, Tools);
        const rendered = renderEditor(
            bed.injector,
            <ThreadCommentEditor
                unitId="unit"
                subUnitId="sheet"
                type={UniverInstanceType.UNIVER_SHEET}
                editorId={EDITOR_ID}
                onSave={(comment) => {
                    saved.push(comment.attachments);
                    return saved.length > 1;
                }}
            />
        );
        root = rendered.root;
        container = rendered.container;
        act(() => getButton(container!, 'Attach').click());
        expect(getButton(container, REPLY_LABEL).disabled).toBe(true);
        act(finishUpload);
        expect(getButton(container, REPLY_LABEL).disabled).toBe(false);
        await act(async () => getButton(container!, REPLY_LABEL).click());
        expect(getButton(container, 'video,image')).toBeDefined();
        expect(container.querySelector('[role="alert"]')?.textContent).toBe(enUS['thread-comment-ui'].editor.saveUnconfirmed);
        await act(async () => getButton(container!, REPLY_LABEL).click());
        expect(container.querySelector('[role="alert"]')).toBeNull();
        expect(saved).toEqual([['video', 'image'], ['video', 'image']]);
        act(finishUpload);
        expect(getButton(container, 'Attach')).toBeDefined();
        expect(container.textContent).not.toContain(REPLY_LABEL);
    });

    it('inserts host emoji through the targeted editor selection command', async () => {
        const bed = createEditorTestBed();
        let inserted: IReplaceSelectionCommandParams | undefined;
        const replace: ICommand<IReplaceSelectionCommandParams> = {
            id: ReplaceSelectionCommand.id,
            type: ReplaceSelectionCommand.type,
            handler: (_accessor, params) => {
                inserted = params;
                return true;
            },
        };
        bed.commandService.registerCommand(replace);
        function Tools(props: IThreadCommentEditorToolsProps) {
            return <button type="button" onClick={() => props.insertText('😄')}>Emoji</button>;
        }
        bed.injector.add([ComponentManager]);
        bed.injector.get(ComponentManager).register(THREAD_COMMENT_EDITOR_TOOLS_COMPONENT, Tools);
        const rendered = renderEditor(
            bed.injector,
            <ThreadCommentEditor unitId="unit" subUnitId="sheet" type={UniverInstanceType.UNIVER_SHEET} editorId={EDITOR_ID} />
        );
        root = rendered.root;
        container = rendered.container;
        const record = TestState.records.get(EDITOR_ID)!;
        record.data.body = body('A B\r\n');
        record.selections = [{ startOffset: 1, endOffset: 2, collapsed: false }];
        await act(async () => getButton(container!, 'Emoji').click());
        expect(inserted).toMatchObject({
            unitId: EDITOR_ID,
            selection: { startOffset: 1, endOffset: 2 },
            segmentId: '',
            body: { dataStream: '😄' },
        });
        record.selections = [];
        await act(async () => getButton(container!, 'Emoji').click());
        expect(inserted?.selection).toMatchObject({ startOffset: 3, endOffset: 3, collapsed: true });
    });

    it('enters editing mode from an inserted reply and keeps action buttons out of outer form submission', () => {
        const testBed = createEditorTestBed();
        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        const rendered = renderEditor(
            testBed.injector,
            <form
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    TestState.submitCount += 1;
                }}
            >
                <ThreadCommentEditor
                    ref={editorRef}
                    autoFocus={false}
                    editorId={EDITOR_ID}
                    subUnitId="subUnit"
                    type={UniverInstanceType.UNIVER_SHEET}
                    unitId="unit"
                />
            </form>
        );
        root = rendered.root;
        container = rendered.container;

        expect(container.querySelectorAll('button')).toHaveLength(0);

        act(() => {
            editorRef.current?.reply(body('draft reply\r\n'));
        });

        expect(getButton(container, CANCEL_LABEL).type).toBe('button');
        expect(getButton(container, REPLY_LABEL).type).toBe('button');
        expect(getButton(container, REPLY_LABEL).disabled).toBe(false);
        expect(TestState.submitCount).toBe(0);
    });

    it('preserves the sheet host focus while editing a comment', () => {
        const testBed = createEditorTestBed();
        const rendered = renderEditor(
            testBed.injector,
            <ThreadCommentEditor
                autoFocus={false}
                editorId={EDITOR_ID}
                subUnitId="subUnit"
                type={UniverInstanceType.UNIVER_SHEET}
                unitId="unit"
            />
        );
        root = rendered.root;
        container = rendered.container;

        expect(TestState.records.get(EDITOR_ID)?.preserveHostFocus).toBe(true);
    });

    it('routes Backspace and Delete to the comment editor commands while preserving host focus', async () => {
        const testBed = createEditorTestBed();
        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        const rendered = renderEditor(
            testBed.injector,
            <ThreadCommentEditor
                ref={editorRef}
                autoFocus={false}
                editorId={EDITOR_ID}
                subUnitId="subUnit"
                type={UniverInstanceType.UNIVER_SLIDE}
                unitId="unit"
            />
        );
        root = rendered.root;
        container = rendered.container;

        act(() => editorRef.current?.reply(body('draft reply\r\n')));

        const backspace = TestState.shortcuts.find((shortcut) => shortcut.binding === KeyCode.BACKSPACE)!;
        const deleteRight = TestState.shortcuts.find((shortcut) => shortcut.binding === KeyCode.DELETE)!;
        expect(backspace).toBeDefined();
        expect(deleteRight).toBeDefined();

        await act(async () => {
            await testBed.commandService.executeCommand(backspace.id, backspace.staticParameters);
            await testBed.commandService.executeCommand(deleteRight.id, deleteRight.staticParameters);
            await Promise.resolve();
        });

        expect(TestState.editorCommandIds).toEqual([DeleteLeftCommand.id, DeleteRightCommand.id]);
        expect(TestState.records.get(EDITOR_ID)?.preserveHostFocus).toBe(true);
        expect(getButton(container, REPLY_LABEL).disabled).toBe(true);
    });

    it('saves reply content, clears the editor, and does not submit an outer form', async () => {
        const testBed = createEditorTestBed();
        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        const rendered = renderEditor(
            testBed.injector,
            <form
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    TestState.submitCount += 1;
                }}
            >
                <ThreadCommentEditor
                    ref={editorRef}
                    autoFocus={false}
                    editorId={EDITOR_ID}
                    onSave={(comment) => {
                        TestState.records.get(EDITOR_ID)?.order.push('onSave');
                        TestState.savedBodies.push(comment.text);
                    }}
                    subUnitId="subUnit"
                    type={UniverInstanceType.UNIVER_SHEET}
                    unitId="unit"
                />
            </form>
        );
        root = rendered.root;
        container = rendered.container;

        act(() => {
            editorRef.current?.reply(body('@Owner reply body\r\n'));
        });

        expect(getButton(container, REPLY_LABEL).disabled).toBe(false);

        await act(async () => {
            getButton(container!, REPLY_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(TestState.savedBodies).toEqual([body('@Owner reply body\r\n')]);
        expect(TestState.submitCount).toBe(0);

        const record = TestState.records.get(EDITOR_ID)!;
        expect(record.data.body?.dataStream).toBe('\r\n');
        expect(record.selections).toEqual([]);
        expect(record.order.indexOf('onSave')).toBeLessThan(record.order.indexOf('editor.blur'));
        expect(record.order.indexOf('editor.blur')).toBeLessThan(record.order.indexOf('editor.replaceText'));
    });

    it('preserves a reply draft and prevents duplicate submits when permission is revoked during save', async () => {
        const testBed = createEditorTestBed();
        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        let saveCount = 0;
        let failSave: ((error: Error) => void) | undefined;
        const rendered = renderEditor(
            testBed.injector,
            <ThreadCommentEditor
                ref={editorRef}
                autoFocus={false}
                editorId={EDITOR_ID}
                onSave={() => {
                    saveCount += 1;
                    return new Promise<boolean>((_resolve, reject) => {
                        failSave = reject;
                    });
                }}
                subUnitId="subUnit"
                type={UniverInstanceType.UNIVER_SHEET}
                unitId="unit"
            />
        );
        root = rendered.root;
        container = rendered.container;

        act(() => {
            editorRef.current?.reply(body('retry this reply\r\n'));
        });

        await act(async () => {
            const replyButton = getButton(container!, REPLY_LABEL);
            replyButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            replyButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        expect(saveCount).toBe(1);
        expect(getButton(container, REPLY_LABEL).disabled).toBe(true);

        await act(async () => {
            failSave?.(new Error('forbidden'));
        });

        expect(TestState.records.get(EDITOR_ID)?.data.body?.dataStream).toBe('retry this reply\r\n');
        expect(getButton(container, REPLY_LABEL).disabled).toBe(false);
        expect(container.querySelector('[role="alert"]')).not.toBeNull();
        act(() => getButton(container!, CANCEL_LABEL).click());
        expect(container.querySelector('[role="alert"]')).toBeNull();
    });

    it('does not carry a failed save alert to a different reply with identical text', async () => {
        const bed = createEditorTestBed();
        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        let finish!: (success: boolean) => void;
        const rendered = renderEditor(
            bed.injector,
            <ThreadCommentEditor
                ref={editorRef}
                editorId={EDITOR_ID}
                onSave={() => new Promise<boolean>((resolve) => {
                    finish = resolve;
                })}
                subUnitId="subUnit"
                type={UniverInstanceType.UNIVER_SHEET}
                unitId="unit"
            />
        );
        root = rendered.root;
        container = rendered.container;
        const selectReply = () => act(() => editorRef.current?.reply(body('same text\r\n')));
        selectReply();
        act(() => getButton(container!, REPLY_LABEL).click());
        await act(async () => finish(false));
        expect(container.querySelector('[role="alert"]')).not.toBeNull();
        selectReply();
        expect(container.querySelector('[role="alert"]')).toBeNull();

        act(() => getButton(container!, REPLY_LABEL).click());
        selectReply();
        await act(async () => finish(false));
        expect(container.querySelector('[role="alert"]')).toBeNull();
        expect(getButton(container, REPLY_LABEL).disabled).toBe(false);
    });

    it('does not mutate a disposed editor when a pending save finishes', async () => {
        const testBed = createEditorTestBed();
        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        let finishSave: ((success: boolean) => void) | undefined;
        const rendered = renderEditor(
            testBed.injector,
            <ThreadCommentEditor
                ref={editorRef}
                autoFocus={false}
                editorId={EDITOR_ID}
                onSave={() => new Promise<boolean>((resolve) => {
                    finishSave = resolve;
                })}
                subUnitId="subUnit"
                type={UniverInstanceType.UNIVER_SHEET}
                unitId="unit"
            />
        );
        root = rendered.root;
        container = rendered.container;

        act(() => editorRef.current?.reply(body('pending reply\r\n')));
        await act(async () => {
            getButton(container!, REPLY_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        const record = TestState.records.get(EDITOR_ID)!;

        act(() => root!.unmount());
        root = undefined;
        await act(async () => {
            finishSave?.(true);
            await Promise.resolve();
        });

        expect(record.order).not.toContain('editor.blur');
        expect(record.data.body?.dataStream).toBe('pending reply\r\n');
    });

    it('cancels editing by clearing content and resetting the active comment', () => {
        const testBed = createEditorTestBed();
        testBed.panelService.setActiveComment({ unitId: 'unit', subUnitId: 'subUnit', commentId: 'comment-1' });

        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        const rendered = renderEditor(
            testBed.injector,
            <ThreadCommentEditor
                ref={editorRef}
                autoFocus={false}
                editorId={EDITOR_ID}
                onCancel={() => {
                    TestState.cancelCount += 1;
                }}
                subUnitId="subUnit"
                type={UniverInstanceType.UNIVER_SHEET}
                unitId="unit"
            />
        );
        root = rendered.root;
        container = rendered.container;

        act(() => {
            editorRef.current?.reply(body('draft reply\r\n'));
        });

        act(() => {
            getButton(container!, CANCEL_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        const record = TestState.records.get(EDITOR_ID)!;
        expect(record.data.body?.dataStream).toBe('\r\n');
        expect(record.selections).toEqual([]);
        expect(TestState.cancelCount).toBe(1);
        expect(testBed.panelService.activeCommentId).toBeUndefined();
        expect(container.querySelectorAll('button')).toHaveLength(0);
    });

    it('uses the normal document editor as the click-outside focus target for document comments', async () => {
        const testBed = createEditorTestBed();
        const editorRef = createRef<{ reply: (text: IDocumentBody) => void }>();
        const rendered = renderEditor(
            testBed.injector,
            <ThreadCommentEditor
                ref={editorRef}
                autoFocus={false}
                editorId={EDITOR_ID}
                subUnitId="subUnit"
                type={UniverInstanceType.UNIVER_DOC}
                unitId="docUnit"
            />
        );
        root = rendered.root;
        container = rendered.container;

        act(() => {
            editorRef.current?.reply(body('doc reply\r\n'));
        });

        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 120));
            document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await new Promise((resolve) => setTimeout(resolve, 40));
        });

        expect(testBed.injector.get(IEditorService).getFocusId()).toBe(DOCS_NORMAL_EDITOR_UNIT_ID_KEY);
    });
});
