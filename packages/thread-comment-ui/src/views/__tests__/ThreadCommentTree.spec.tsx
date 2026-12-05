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

import type { Dependency, ICommand, IDisposable, IDocumentData, Nullable } from '@univerjs/core';
import type { ISuccinctDocRangeParam } from '@univerjs/engine-render';
import type { IThreadComment } from '@univerjs/thread-comment';
import type { IShortcutItem, IUserInfoProps } from '@univerjs/ui';
import type { Root } from 'react-dom/client';
import {
    CommandService,
    CommandType,
    ConfigService,
    ContextService,
    createIdentifier,
    CustomRangeType,
    dateKit,
    DesktopLogService,
    ICommandService,
    IConfigService,
    IContextService,
    ILogService,
    Injector,
    IUniverInstanceService,
    LifecycleService,
    LifecycleStages,
    LOCALE_META,
    LocaleService,
    LocaleType,
    LogLevel,
    RegionService,
    toDisposable,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { IEditorService } from '@univerjs/docs-ui';
import {
    AddCommentCommand,
    AddCommentMutation,
    DeleteCommentCommand,
    DeleteCommentMutation,
    DeleteCommentTreeCommand,
    IThreadCommentAuthzService,
    IThreadCommentDataSourceService,
    ResolveCommentCommand,
    ResolveCommentMutation,
    ThreadCommentAuthzService,
    ThreadCommentDataSourceService,
    ThreadCommentModel,
    UpdateCommentCommand,
    UpdateCommentMutation,
} from '@univerjs/thread-comment';
import { ComponentManager, IShortcutService, ISidebarService, RediContext, USER_INFO_COMPONENT } from '@univerjs/ui';
import { act, forwardRef } from 'react';
import { createRoot } from 'react-dom/client';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { IThreadCommentEditorToolsProps, IThreadCommentItemFooterProps, IThreadCommentLinkProps } from '../thread-comment-host';
import type { IThreadCommentEditorInstance, IThreadCommentEditorProps } from '../ThreadCommentEditor';
import { SetActiveCommentOperation } from '../../commands/operations/comment.operations';
import enUS from '../../locale/en-US';
import { ThreadCommentPanelService } from '../../services/thread-comment-panel.service';
import { transformTextNodes2Document } from '../thread-comment-editor/util';
import { THREAD_COMMENT_EDITOR_TOOLS_COMPONENT, THREAD_COMMENT_ITEM_FOOTER_COMPONENT, THREAD_COMMENT_LINK_COMPONENT } from '../thread-comment-host';
import { THREAD_COMMENT_EDITOR_COMPONENT, ThreadCommentEditor } from '../ThreadCommentEditor';
import { ThreadCommentTree, ThreadCommentTreeLocation } from '../ThreadCommentTree';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNIT_ID = 'unit-1';
const SHEET_ID = 'sheet-1';
const REPLY_LABEL = 'thread-comment-ui.editor.reply';
const IRenderManagerService = createIdentifier<TestRenderManagerService>('engine-render.render-manager.service');

interface IEditorRecord {
    id: string;
    data: IDocumentData;
    selections: ISuccinctDocRangeParam[];
    focused: boolean;
}

class TestState {
    static addedComments: IThreadComment[] = [];
    static resolveStates: boolean[] = [];

    static reset() {
        this.addedComments = [];
        this.resolveStates = [];
    }
}

class TestLocaleService {
    private readonly _currentLocale$ = new BehaviorSubject<LocaleType>(LocaleType.ZH_CN);
    readonly currentLocale$ = this._currentLocale$.asObservable();
    private readonly _direction$ = new BehaviorSubject<'ltr' | 'rtl'>('ltr');
    readonly direction$ = this._direction$.asObservable();

    t(key: string) {
        return key;
    }

    setLocale(locale: LocaleType) {
        this._currentLocale$.next(locale);
    }

    getCurrentLocale() {
        return this._currentLocale$.getValue();
    }

    setDirection(direction: 'ltr' | 'rtl') {
        this._direction$.next(direction);
    }

    getDirection() {
        return this._direction$.getValue();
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
        this.focus$.next(undefined);
    }

    blur(): void {
        this._record.focused = false;
        this.blur$.next(undefined);
    }

    select(): void {
    }

    setSelectionRanges(ranges: ISuccinctDocRangeParam[]): void {
        this._record.selections = ranges;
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
        this.selectionChange$.next(undefined);
    }

    replaceText(value: string): void {
        this._record.data = {
            ...this._record.data,
            body: {
                dataStream: `${value}\r\n`,
            },
        };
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

    register(config: { initialSnapshot: IDocumentData }, _container: HTMLDivElement): IDisposable {
        const snapshot = config.initialSnapshot;
        const record: IEditorRecord = {
            id: snapshot.id,
            data: snapshot,
            selections: [],
            focused: false,
        };
        const editor = new TestEditor(record);
        this._editors.set(record.id, editor);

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

class TestRenderManagerService {
    readonly created$ = new Subject<unknown>();
    readonly disposed$ = new Subject<string>();
    readonly defaultEngine = {};

    addRender(): void {}
    createRender() { return undefined; }
    removeRender(): void {}
    getRenderUnitById() { return undefined; }
    getAllRenderersOfType() { return []; }
    getRenderAll() { return new Map(); }
    create(): void {}
    has() { return false; }
    registerRenderModule(): IDisposable { return toDisposable(() => undefined); }
    dispose(): void {}
}

class TestShortcutService {
    readonly shortcutChanged$ = new Subject<void>();
    readonly shortcuts: IShortcutItem[] = [];

    forceEscape(): IDisposable { return toDisposable(() => undefined); }
    forceDisable(): IDisposable { return toDisposable(() => undefined); }
    dispatch(): undefined { return undefined; }
    registerShortcut(shortcut: IShortcutItem): IDisposable {
        this.shortcuts.push(shortcut);
        return toDisposable(() => undefined);
    }

    getShortcutDisplay(): string | null { return null; }
    getShortcutDisplayOfCommand(): string | null { return null; }
    getAllShortcuts(): IShortcutItem[] { return this.shortcuts; }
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

    getUnitType() {
        return UniverInstanceType.UNIVER_SHEET;
    }

    setCurrentUnitForType(): void {
    }
}

const TestRichTextEditingMutation: ICommand = {
    id: 'doc.mutation.rich-text-editing',
    type: CommandType.MUTATION,
    handler: () => true,
};

function createComment(overrides: Partial<IThreadComment>): IThreadComment {
    const id = overrides.id ?? 'thread-1';

    return {
        id,
        threadId: overrides.threadId ?? id,
        ref: overrides.ref ?? 'A1',
        dT: overrides.dT ?? '2026-06-17T00:00:00.000Z',
        personId: overrides.personId ?? 'owner',
        authorName: overrides.authorName,
        text: overrides.text ?? transformTextNodes2Document([{ type: 'text', content: id }]),
        unitId: overrides.unitId ?? UNIT_ID,
        subUnitId: overrides.subUnitId ?? SHEET_ID,
        attachments: overrides.attachments,
        children: overrides.children,
        mentions: overrides.mentions,
        parentId: overrides.parentId,
        createTimestamp: overrides.createTimestamp,
        resolved: overrides.resolved,
        updateT: overrides.updateT,
        updated: overrides.updated,
    };
}

function createTreeTestBed(localeDependency: Dependency = [LocaleService, { useClass: TestLocaleService as never }]) {
    const injector = new Injector();
    onTestFinished(() => injector.dispose());
    const dependencies: Dependency[] = [
        [ICommandService, { useClass: CommandService }],
        [ILogService, { useClass: DesktopLogService }],
        [IContextService, { useClass: ContextService }],
        [IConfigService, { useClass: ConfigService }],
        localeDependency,
        [RegionService],
        [ComponentManager],
        [IEditorService, { useClass: TestEditorService as never }],
        [IRenderManagerService, { useClass: TestRenderManagerService as never }],
        [IShortcutService, { useClass: TestShortcutService as never }],
        [ISidebarService, { useClass: TestSidebarService as never }],
        [IUniverInstanceService, { useClass: TestUniverInstanceService as never }],
        [IThreadCommentAuthzService, { useClass: ThreadCommentAuthzService }],
        [IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }],
        [LifecycleService],
        [UserManagerService],
        [ThreadCommentModel],
        [ThreadCommentPanelService],
    ];

    dependencies.forEach((dependency) => injector.add(dependency));
    injector.get(ILogService).setLogLevel(LogLevel.SILENT);
    injector.get(LifecycleService).stage = LifecycleStages.Rendered;
    injector.get(UserManagerService).setCurrentUser({ userID: 'owner', name: 'Owner', avatar: 'owner.png' });

    const commandService = injector.get(ICommandService);
    [
        AddCommentCommand,
        AddCommentMutation,
        DeleteCommentCommand,
        DeleteCommentMutation,
        DeleteCommentTreeCommand,
        ResolveCommentCommand,
        ResolveCommentMutation,
        SetActiveCommentOperation,
        UpdateCommentCommand,
        UpdateCommentMutation,
        TestRichTextEditingMutation,
    ].forEach((command) => commandService.registerCommand(command));

    return {
        commandService,
        injector,
        editorService: injector.get(IEditorService),
        panelService: injector.get(ThreadCommentPanelService),
        threadCommentModel: injector.get(ThreadCommentModel),
    };
}

function renderTree(injector: Injector, element: React.ReactElement) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const rerender = (next: React.ReactElement) => {
        act(() => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    {next}
                </RediContext.Provider>
            );
        });
    };
    rerender(element);
    return { container, root, rerender };
}

function renderDefaultTree(injector: Injector, commentId?: string) {
    return renderTree(
        injector,
        <ThreadCommentTree
            id={commentId}
            unitId={UNIT_ID}
            subUnitId={SHEET_ID}
            refStr="A1"
            type={UniverInstanceType.UNIVER_SHEET}
            getSubUnitName={(subUnitId) => subUnitId}
            location={ThreadCommentTreeLocation.PANEL}
            onAddComment={(comment) => {
                TestState.addedComments.push(comment);
                return true;
            }}
            onResolve={(resolved) => {
                TestState.resolveStates.push(resolved);
            }}
        />
    );
}

function getTree(container: HTMLElement, commentId: string) {
    const item = container.querySelector(`#PANEL-${UNIT_ID}-${SHEET_ID}-${commentId}`);
    if (!item) {
        throw new Error(`Tree item "${commentId}" was not found.`);
    }

    return item as HTMLElement;
}

function getButton(container: HTMLElement, text: string): HTMLButtonElement {
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
    if (!button) {
        throw new Error(`Button "${text}" was not found.`);
    }

    return button as HTMLButtonElement;
}

function getResolveAction(container: HTMLElement, commentId: string) {
    const tree = getTree(container, commentId);
    const action = tree.querySelector<HTMLButtonElement>(
        'button[aria-label="thread-comment-ui.item.markResolved"], button[aria-label="thread-comment-ui.item.markUnresolved"]'
    );
    if (!action) {
        throw new Error('Resolve action was not found.');
    }

    return action;
}

function getRootCommentItem(container: HTMLElement, commentId: string) {
    const scroller = getTree(container, commentId).children[1];
    const item = scroller?.firstElementChild;
    if (!item) {
        throw new Error('Root comment item was not found.');
    }

    return item as HTMLElement;
}

function getReplyAction(container: HTMLElement, commentId: string) {
    const item = container.querySelector(`[data-comment-id="${commentId}"]`);
    const action = item?.querySelector('button[aria-label="thread-comment-ui.item.reply"]');
    if (!action) {
        throw new Error('Reply action was not found.');
    }

    return action as HTMLElement;
}

function getMoreAction(container: HTMLElement, commentId: string) {
    const item = getRootCommentItem(container, commentId);
    const nameRow = item.children[1] as HTMLElement | undefined;
    const controls = nameRow?.lastElementChild as HTMLElement | undefined;
    const action = controls?.lastElementChild;
    if (!action) {
        throw new Error('More action was not found.');
    }

    return action as HTMLElement;
}

function AttachFile({ onAttachmentsChange }: IThreadCommentEditorToolsProps) {
    return <button type="button" onClick={() => onAttachmentsChange(['image', 'file'])}>Attach</button>;
}

async function selectReply(container: HTMLElement, commentId: string) {
    act(() => getReplyAction(container, commentId).click());
    await act(async () => {
        await new Promise(requestAnimationFrame);
    });
}

function getOnlyEditor(testBed: ReturnType<typeof createTreeTestBed>) {
    const editors = Array.from(testBed.editorService.getAllEditor().values());
    if (editors.length !== 1) {
        throw new Error(`Expected one editor, received ${editors.length}.`);
    }

    return editors[0];
}

function addRootComment(model: ThreadCommentModel, comment: IThreadComment) {
    model.addComment(comment.unitId, comment.subUnitId, comment);
}

function waitForTreeRefresh() {
    return new Promise((resolve) => setTimeout(resolve, 40));
}

function waitForFrame() {
    return new Promise((resolve) => setTimeout(resolve, 16));
}

const HostEditor = forwardRef<IThreadCommentEditorInstance, IThreadCommentEditorProps>((props, ref) => (
    <div data-host-editor><ThreadCommentEditor {...props} ref={ref} /></div>
));

describe('ThreadCommentTree', () => {
    let root: Root | undefined;
    let container: HTMLElement | undefined;

    beforeEach(() => {
        document.body.innerHTML = '';
        TestState.reset();
    });

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
        }
        container?.remove();
        root = undefined;
        container = undefined;
    });

    it('exposes each saved comment to the host footer and the active draft to a wrapped editor', async () => {
        const bed = createTreeTestBed();
        const components = bed.injector.get(ComponentManager);
        function Footer({ actionsContainer, ...props }: IThreadCommentItemFooterProps) {
            return <output data-footer={props.commentId} data-actions={actionsContainer?.closest('[data-comment-id]')?.getAttribute('data-comment-id')}>{JSON.stringify(props)}</output>;
        }
        function Tools({ unitId, subUnitId, threadId, commentId, attachments }: IThreadCommentEditorToolsProps) {
            return <output data-tools>{JSON.stringify({ unitId, subUnitId, threadId, commentId, attachments })}</output>;
        }
        components.register(THREAD_COMMENT_EDITOR_COMPONENT, HostEditor);
        components.register(THREAD_COMMENT_ITEM_FOOTER_COMPONENT, Footer);
        components.register(THREAD_COMMENT_EDITOR_TOOLS_COMPONENT, Tools);
        addRootComment(bed.threadCommentModel, createComment({ id: 'root', threadId: 'thread', attachments: ['image'] }));
        bed.threadCommentModel.addComment(UNIT_ID, SHEET_ID, createComment({
            id: 'reply',
            parentId: 'root',
            threadId: 'thread',
            personId: 'other-author',
            attachments: ['video', 'file'],
        }));
        const rendered = renderDefaultTree(bed.injector, 'root');
        root = rendered.root;
        container = rendered.container;
        const read = (selector: string) => JSON.parse(container!.querySelector(selector)!.textContent!);
        const context = { unitId: UNIT_ID, subUnitId: SHEET_ID, threadId: 'thread' };
        expect(container.querySelector('[data-footer="root"]')?.getAttribute('data-actions')).toBe('root');
        expect(container.querySelector('[data-footer="reply"]')?.getAttribute('data-actions')).toBe('reply');
        expect(read('[data-footer="root"]')).toEqual({ ...context, commentId: 'root', text: 'root', attachments: ['image'], canReply: true, resolved: false });
        expect(read('[data-footer="reply"]')).toEqual({ ...context, commentId: 'reply', text: 'reply', attachments: ['video', 'file'], canReply: true, resolved: false });
        expect(read('[data-host-editor] [data-tools]')).toEqual({ ...context, attachments: [] });
        act(() => getMoreAction(container!, 'root').click());
        await act(async () => {
            getButton(document.body, 'thread-comment-ui.item.edit').click();
            await waitForFrame();
        });
        expect(read('[data-host-editor] [data-tools]')).toEqual({ ...context, commentId: 'root', attachments: ['image'] });
    });

    it('shows resolved comment attachments with a read-only host footer', () => {
        const bed = createTreeTestBed();
        function Footer({ attachments, canReply, resolved }: IThreadCommentItemFooterProps) {
            return <output data-can-reply={canReply} data-resolved={resolved}>{attachments.join(',')}</output>;
        }
        bed.injector.get(ComponentManager).register(THREAD_COMMENT_ITEM_FOOTER_COMPONENT, Footer);
        addRootComment(bed.threadCommentModel, createComment({ id: 'resolved', resolved: true, attachments: ['file'] }));
        const rendered = renderDefaultTree(bed.injector, 'resolved');
        root = rendered.root;
        container = rendered.container;
        expect(container.querySelector('[data-can-reply="false"][data-resolved="true"]')?.textContent).toBe('file');
    });

    it('can focus Reply before the target body arrives and fills the preview on sync', async () => {
        const bed = createTreeTestBed();
        const comment = createComment({ id: 'root' });
        // A snapshot can omit the remote body until the first list request completes.
        const snapshot = { ...comment };
        Reflect.deleteProperty(snapshot, 'text');
        addRootComment(bed.threadCommentModel, snapshot);
        let release!: () => void;
        const waiting = new Promise<void>((resolve) => {
            release = resolve;
        });
        vi.spyOn(bed.injector.get(IThreadCommentDataSourceService), 'listThreadComments').mockImplementationOnce(async () => {
            await waiting;
            return [comment];
        });
        const sync = bed.threadCommentModel.syncThreadComments(UNIT_ID, SHEET_ID, ['root']);
        const rendered = renderDefaultTree(bed.injector, 'root');
        root = rendered.root;
        container = rendered.container;

        const action = getReplyAction(container, 'root');
        act(() => action.focus());
        expect(document.activeElement).toBe(action);
        await selectReply(container, 'root');
        expect(bed.editorService.getFocusEditor()).toBe(getOnlyEditor(bed));
        expect(container.querySelector('blockquote')?.textContent).toBe('Owner');
        await act(async () => {
            release();
            await sync;
            await waitForTreeRefresh();
        });
        expect(container.querySelector('blockquote')?.textContent).toBe('Owner · root');
    });

    it.each([
        { handled: false, remount: true, target: 'second', text: 'Second answer' },
        { handled: true, remount: true, target: 'second', text: 'Second answer' },
        { handled: false, remount: false, target: 'second', text: 'Second answer' },
        { handled: true, remount: false, target: 'second', text: 'Second answer' },
        { handled: false, remount: false, target: 'root', text: 'Second answer' },
        { handled: true, remount: false, target: 'second', text: 'First answer' },
    ])('keeps "$text" targeting $target after a delayed send (remount $remount, handled $handled)', async ({ handled, remount, target, text }) => {
        const bed = createTreeTestBed();
        addRootComment(bed.threadCommentModel, createComment({ id: 'root' }));
        bed.threadCommentModel.addComment(UNIT_ID, SHEET_ID, createComment({ id: 'second', parentId: 'root', threadId: 'root' }));
        let release!: () => void;
        const waiting = new Promise<void>((resolve) => {
            release = resolve;
        });
        function thread(showEdit: boolean) {
            return (
                <ThreadCommentTree
                    id="root"
                    unitId={UNIT_ID}
                    subUnitId={SHEET_ID}
                    type={UniverInstanceType.UNIVER_SHEET}
                    getSubUnitName={() => ''}
                    location={ThreadCommentTreeLocation.PANEL}
                    showEdit={showEdit}
                    onAddComment={async (comment) => {
                        TestState.addedComments.push(comment);
                        await waiting;
                        return !handled;
                    }}
                />
            );
        }
        const rendered = renderTree(bed.injector, thread(true));
        root = rendered.root;
        container = rendered.container;
        await selectReply(container, 'root');
        act(() => getOnlyEditor(bed).replaceText('First answer'));
        act(() => getButton(container!, REPLY_LABEL).click());
        if (remount) {
            rendered.rerender(thread(false));
            rendered.rerender(thread(true));
        }
        if (target !== 'root') {
            await selectReply(container, target);
        }
        act(() => getOnlyEditor(bed).replaceText(text));
        await act(async () => {
            release();
            await waitForTreeRefresh();
        });
        expect(getOnlyEditor(bed).getDocumentData().body?.dataStream).toBe(`${text}\r\n`);
        expect(container.querySelector(`[data-reply-to-comment-id="${target}"]`)).toBeTruthy();
        await act(async () => {
            getButton(container!, REPLY_LABEL).click();
            await waitForTreeRefresh();
        });
        expect(TestState.addedComments.map(({ replyToCommentId, text }) => [replyToCommentId, text.dataStream])).toEqual([
            ['root', 'First answer\r\n'],
            [target, `${text}\r\n`],
        ]);
    });

    it.each([
        { action: 'create', label: 'thread-comment-ui.panel.addComment' },
        { action: 'reply', label: REPLY_LABEL },
        { action: 'edit', label: 'thread-comment-ui.editor.save' },
    ])('keeps the $action draft after a network failure until an explicit retry', async ({ action, label }) => {
        const bed = createTreeTestBed();
        bed.injector.get(ComponentManager).register(THREAD_COMMENT_EDITOR_TOOLS_COMPONENT, AttachFile);
        const source = bed.injector.get(IThreadCommentDataSourceService);
        const write = action === 'edit' ? vi.spyOn(source, 'updateComment') : vi.spyOn(source, 'addComment');
        let fail!: (error: Error) => void;
        write.mockReturnValueOnce(new Promise<never>((_resolve, reject) => {
            fail = reject;
        }));
        if (action !== 'create') {
            addRootComment(bed.threadCommentModel, createComment({ id: 'root' }));
        }
        if (action === 'reply') {
            bed.threadCommentModel.addComment(UNIT_ID, SHEET_ID, createComment({ id: 'child', parentId: 'root', threadId: 'root' }));
        }
        const rendered = renderDefaultTree(bed.injector, action === 'create' ? undefined : 'root');
        root = rendered.root;
        container = rendered.container;
        if (action === 'reply') {
            await selectReply(container, 'child');
        } else if (action === 'edit') {
            act(() => getMoreAction(container!, 'root').click());
            await act(async () => {
                getButton(document.body, 'thread-comment-ui.item.edit').click();
                await waitForFrame();
            });
        }
        act(() => getButton(container!, 'Attach').click());
        act(() => getOnlyEditor(bed).replaceText('Keep this draft'));
        const before = structuredClone(bed.threadCommentModel.getUnit(UNIT_ID));
        await act(async () => {
            const submit = getButton(container!, label);
            submit.click();
            submit.click();
        });
        expect(getButton(container, label).disabled).toBe(true);
        await act(async () => {
            fail(new TypeError('Failed to fetch'));
            await waitForTreeRefresh();
        });
        expect(write).toHaveBeenCalledTimes(1);
        expect(bed.threadCommentModel.getUnit(UNIT_ID)).toEqual(before);
        expect(getOnlyEditor(bed).getDocumentData().body?.dataStream).toBe('Keep this draft\r\n');
        expect(container.querySelector('[role="alert"]')?.textContent).toBe('thread-comment-ui.editor.saveUnconfirmed');
        expect(getButton(container, label).disabled).toBe(false);
        if (action === 'reply') {
            expect(container.querySelector('blockquote')?.textContent).toContain('child');
        }

        await act(async () => {
            getButton(container!, label).click();
            await waitForTreeRefresh();
        });
        expect(write).toHaveBeenCalledTimes(2);
        expect(container.querySelector('[role="alert"]')).toBeNull();
        const threads = bed.threadCommentModel.getUnit(UNIT_ID);
        expect(threads).toHaveLength(1);
        const [thread] = threads;
        expect(thread.children).toHaveLength(action === 'reply' ? 2 : 0);
        const saved = action === 'reply' ? thread.children.find((comment) => comment.id !== 'child') : thread.root;
        expect(saved).toMatchObject({
            text: { dataStream: 'Keep this draft\r\n' },
            attachments: ['image', 'file'],
            ...(action === 'reply' && { parentId: 'root', replyToCommentId: 'child' }),
        });
    });

    it('retains text and attachments when switching between replies by an unavailable author', async () => {
        const testBed = createTreeTestBed();
        testBed.injector.get(ComponentManager).register(THREAD_COMMENT_EDITOR_TOOLS_COMPONENT, AttachFile);
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root' }));
        for (const id of ['first', 'second']) {
            testBed.threadCommentModel.addComment(UNIT_ID, SHEET_ID, createComment({
                id,
                parentId: 'root',
                threadId: 'root',
                personId: 'missing',
                authorName: 'Imported author',
            }));
        }
        const rendered = renderDefaultTree(testBed.injector, 'root');
        root = rendered.root;
        container = rendered.container;

        await selectReply(container, 'first');
        act(() => getButton(container!, 'Attach').click());
        act(() => getOnlyEditor(testBed).replaceText('Draft survives'));
        await selectReply(container, 'second');

        expect(getOnlyEditor(testBed).getDocumentData().body?.dataStream).toBe('Draft survives\r\n');
        expect(container.querySelector('blockquote')?.textContent).toContain('second');
        await act(async () => {
            getButton(container!, REPLY_LABEL).click();
            await waitForTreeRefresh();
        });
        expect(TestState.addedComments[0]).toMatchObject({
            replyToCommentId: 'second',
            attachments: ['image', 'file'],
            text: { dataStream: 'Draft survives\r\n' },
        });
    });

    it('changes only the automatic mention and clears the target without discarding rich text', async () => {
        const testBed = createTreeTestBed();
        testBed.injector.get(UserManagerService).addUser({ userID: 'b', name: 'Bea' });
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root' }));
        testBed.threadCommentModel.addComment(UNIT_ID, SHEET_ID, createComment({
            id: 'child',
            parentId: 'root',
            threadId: 'root',
            personId: 'b',
        }));
        const rendered = renderDefaultTree(testBed.injector, 'root');
        root = rendered.root;
        container = rendered.container;
        const editor = getOnlyEditor(testBed);
        await selectReply(container, 'root');
        expect(editor.getDocumentData().body?.dataStream).toBe('@Owner \r\n');
        const draft = transformTextNodes2Document([
            { type: 'mention', content: { id: 'owner', label: '@Owner' } },
            { type: 'text', content: ' Please ask ' },
            { type: 'mention', content: { id: 'friend', label: '@Friend' } },
        ]);
        act(() => editor.setDocumentData({ ...editor.getDocumentData(), body: draft }));
        await selectReply(container, 'child');
        expect(editor.getDocumentData().body?.dataStream).toBe('@Bea Please ask @Friend\r\n');
        expect(editor.getDocumentData().body?.customRanges?.map((range) => range.rangeId)).toEqual(['b', 'friend']);

        const clear = container.querySelector<HTMLButtonElement>('button[aria-label="thread-comment-ui.editor.cancelReply"]');
        act(() => clear!.click());
        expect(container.querySelector('blockquote')).toBeNull();
        expect(editor.getDocumentData().body?.dataStream).toBe('Please ask @Friend\r\n');
        await act(async () => {
            getButton(container!, REPLY_LABEL).click();
            await waitForTreeRefresh();
        });
        expect(TestState.addedComments[0].replyToCommentId).toBeUndefined();
        expect(TestState.addedComments[0].text.customRanges).toMatchObject([{ rangeId: 'friend', startIndex: 11 }]);
    });

    it('replies to the selected child after its prefilled mention is replaced', async () => {
        const testBed = createTreeTestBed();
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread', ref: 'A1' }));

        for (const [id, createTimestamp] of [['second', 1001], ['first', 1000]] as const) {
            testBed.threadCommentModel.addComment(UNIT_ID, SHEET_ID, createComment({ id, createTimestamp, parentId: 'root-thread', threadId: 'root-thread' }));
        }
        const rendered = renderDefaultTree(testBed.injector, 'root-thread');
        root = rendered.root;
        container = rendered.container;

        expect(Array.from(container.querySelectorAll<HTMLElement>('[data-comment-id]'), (row) => row.dataset.commentId)).toEqual(['root-thread', 'first', 'second']);
        await selectReply(container, 'second');

        act(() => {
            getOnlyEditor(testBed).replaceText('Reply from tree');
        });

        await act(async () => {
            getButton(container!, REPLY_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await waitForTreeRefresh();
        });

        const thread = testBed.threadCommentModel.getCommentWithChildren(UNIT_ID, SHEET_ID, 'root-thread');
        expect(thread?.children).toHaveLength(3);
        expect(thread?.children[2]).toMatchObject({
            parentId: 'root-thread',
            threadId: 'root-thread',
            replyToCommentId: 'second',
            personId: 'owner',
            text: { dataStream: 'Reply from tree\r\n' },
        });
        const quote = container.querySelector<HTMLElement>('[data-reply-to-comment-id="second"]')!;
        expect(quote.textContent).toContain('second');
        const jump = quote.querySelector<HTMLButtonElement>('[data-reply-jump]')!;
        const target = container.querySelector<HTMLElement>('[data-comment-id="second"]')!;
        const first = container.querySelector<HTMLElement>('[data-comment-id="first"]')!;
        target.scrollIntoView = vi.fn();
        jump.scrollIntoView = vi.fn();
        const rect = jump.getBoundingClientRect();
        vi.spyOn(jump, 'getBoundingClientRect').mockReturnValueOnce({ ...rect, top: 500 }).mockReturnValue(rect);
        act(() => jump.click());
        expect(target.scrollIntoView).toHaveBeenLastCalledWith(expect.objectContaining({ block: 'center' }));
        expect(target.dataset.replyHighlight).toBe('true');
        expect(first.dataset.replyHighlight).toBeUndefined();
        act(() => target.querySelector<HTMLButtonElement>('[data-reply-return]')!.click());
        expect(jump.scrollIntoView).toHaveBeenCalledOnce();
        expect(target.dataset.replyHighlight).toBeUndefined();
        await act(async () => {
            testBed.threadCommentModel.deleteComment(UNIT_ID, SHEET_ID, 'second');
            await waitForTreeRefresh();
        });
        expect(container.querySelector('[data-reply-to-comment-id="second"]')?.textContent).toBe('thread-comment-ui.item.deletedComment');
        expect(container.querySelector('[data-reply-jump]')).toBeNull();
        expect(container.textContent).toContain('Reply from tree');
        expect(TestState.addedComments).toHaveLength(1);
        expect(TestState.addedComments[0].parentId).toBe('root-thread');
    });

    it.each(['submit', 'collapse', 'edit'])('scopes the selected reply to the active composer across %s', async (action) => {
        const testBed = createTreeTestBed();
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread' }));
        const HostEditor = forwardRef<IThreadCommentEditorInstance, IThreadCommentEditorProps>(({ onSave, onCancel }) => (
            <div>
                <button type="button" onClick={() => onSave?.({ text: { dataStream: 'Generic reply\r\n' } })}>Send draft</button>
                <button type="button" onClick={onCancel}>Cancel draft</button>
            </div>
        ));
        let rendered: ReturnType<typeof renderTree>;
        function renderComposer(showEdit: boolean): React.ReactElement {
            return (
                <ThreadCommentTree
                    id="root-thread"
                    unitId={UNIT_ID}
                    subUnitId={SHEET_ID}
                    type={UniverInstanceType.UNIVER_SHEET}
                    getSubUnitName={() => ''}
                    location={ThreadCommentTreeLocation.PANEL}
                    EditorComponent={HostEditor}
                    showEdit={showEdit}
                    onClick={() => rendered.rerender(renderComposer(true))}
                />
            );
        }
        rendered = renderTree(testBed.injector, renderComposer(false));
        root = rendered.root;
        container = rendered.container;
        const row = getRootCommentItem(container, 'root-thread');
        await selectReply(container, 'root-thread');
        if (action === 'collapse') {
            rendered.rerender(renderComposer(false));
            act(() => row.click());
        } else if (action === 'edit') {
            act(() => getMoreAction(container!, 'root-thread').click());
            await act(async () => {
                getButton(document.body, 'thread-comment-ui.item.edit').click();
                await waitForFrame();
            });
            expect(container!.querySelector('button[aria-label="thread-comment-ui.item.reply"]')).toBeNull();
            act(() => getButton(container!, 'Cancel draft').click());
        }

        await act(async () => {
            getButton(container!, 'Send draft').click();
            await waitForTreeRefresh();
        });
        const children = testBed.threadCommentModel.getThread(UNIT_ID, SHEET_ID, 'root-thread')?.children;
        expect(children).toHaveLength(1);
        expect(children?.[0].replyToCommentId).toBe(action === 'submit' ? 'root-thread' : undefined);
    });

    it('keeps timestamps left-to-right inside RTL comment rows', () => {
        const testBed = createTreeTestBed();
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread', ref: 'A1', dT: '2026/07/07 20:35' }));

        const rendered = renderDefaultTree(testBed.injector, 'root-thread');
        root = rendered.root;
        container = rendered.container;

        const item = getRootCommentItem(container, 'root-thread');
        const time = item.querySelector('time');

        expect(time?.querySelector('bdo')?.getAttribute('dir')).toBe('ltr');
    });

    it('right-aligns the comment action menu in RTL', () => {
        const testBed = createTreeTestBed();
        const localeService = testBed.injector.get(LocaleService);
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread', ref: 'A1' }));

        const rendered = renderDefaultTree(testBed.injector, 'root-thread');
        root = rendered.root;
        container = rendered.container;

        act(() => localeService.setDirection('rtl'));
        act(() => getMoreAction(container!, 'root-thread').click());

        const menu = document.body.querySelector('[data-slot="popover-content"] ul');

        expect(menu).not.toBeNull();
        expect(menu?.parentElement?.getAttribute('dir')).toBe('rtl');
    });

    it.each([LocaleType.EN_US, 'x-univer'])('formats comment timestamps for the current region %s', (region) => {
        const testBed = createTreeTestBed();
        const rawDate = '2026/07/07 20:35';
        testBed.injector.get(LocaleService).setLocale(LocaleType.ZH_CN);
        testBed.injector.get(RegionService).setRegion(region);
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread', ref: 'A1', dT: rawDate }));

        const rendered = renderDefaultTree(testBed.injector, 'root-thread');
        root = rendered.root;
        container = rendered.container;

        const time = getRootCommentItem(container, 'root-thread').querySelector('time');
        const expected = dateKit(rawDate).formatIntl(LOCALE_META[LocaleType.EN_US].tag, {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        });

        expect(time?.textContent).toBe(expected);
        expect(time?.textContent).not.toBe(rawDate);
    });

    it.each([LocaleType.AR_SA, LocaleType.FA_IR])('uses Latin digits for %s comment timestamps', (region) => {
        const testBed = createTreeTestBed();
        const rawDate = '2026/07/07 20:35';
        testBed.injector.get(RegionService).setRegion(region);
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread', ref: 'A1', dT: rawDate }));

        const rendered = renderDefaultTree(testBed.injector, 'root-thread');
        root = rendered.root;
        container = rendered.container;

        const dateText = getRootCommentItem(container, 'root-thread').querySelector('time')?.textContent ?? '';

        expect(dateText).toMatch(/[0-9]/);
        expect(dateText).not.toMatch(/[\u0660-\u0669\u06F0-\u06F9]/u);
    });

    it('opens an anonymous draft without displaying an author or timestamp before submission', () => {
        const testBed = createTreeTestBed([LocaleService]);
        const locale = testBed.injector.get(LocaleService);
        locale.load({ [LocaleType.EN_US]: enUS });
        locale.setLocale(LocaleType.EN_US);
        locale.setDirection('ltr');
        testBed.injector.get(UserManagerService).setCurrentUser({ userID: '', name: '' });
        testBed.injector.get(ComponentManager).register(USER_INFO_COMPONENT, OpaqueAuthor, { override: true });

        const rendered = renderDefaultTree(testBed.injector);
        root = rendered.root;
        container = rendered.container;

        expect(container.textContent).toContain(enUS['thread-comment-ui'].panel.addComment);
        expect(container.querySelector('[data-part="avatar"]')).toBeNull();
        expect(container.querySelector('time')).toBeNull();
    });

    it('keeps bare URLs as text when the host has no inline link component', () => {
        const bed = createTreeTestBed();
        const content = 'See https://docs.example';
        addRootComment(bed.threadCommentModel, createComment({ id: 'plain-url', text: transformTextNodes2Document([{ type: 'text', content }]) }));
        const rendered = renderDefaultTree(bed.injector, 'plain-url');
        root = rendered.root;
        container = rendered.container;
        expect(container.textContent).toContain(content);
        expect(container.querySelector('a')).toBeNull();
    });

    it('passes safe hyperlinks and typed URLs to the inline host with the source comment IDs', () => {
        const bed = createTreeTestBed();
        function Link(props: IThreadCommentLinkProps) {
            return <a data-link={JSON.stringify(props)} href={props.url}>{props.label}</a>;
        }
        bed.injector.get(ComponentManager).register(THREAD_COMMENT_LINK_COMPONENT, Link);
        const content = 'See docs and https://example.com/guide, then skip.';
        const text = {
            dataStream: content,
            customRanges: [
                { rangeId: 'one', rangeType: CustomRangeType.HYPERLINK, startIndex: 4, endIndex: 7, properties: { url: 'https://docs.example/' } },
                { rangeId: 'two', rangeType: CustomRangeType.HYPERLINK, startIndex: content.indexOf('skip'), endIndex: content.length - 2, properties: { url: 'javascript:alert(1)' } },
            ],
        };
        addRootComment(bed.threadCommentModel, createComment({ id: 'source', threadId: 'discussion', text }));
        bed.threadCommentModel.addComment(UNIT_ID, SHEET_ID, {
            ...createComment({ id: 'reply', parentId: 'source', threadId: 'discussion' }),
            replyToCommentId: 'source',
        });
        const rendered = renderDefaultTree(bed.injector, 'source');
        root = rendered.root;
        container = rendered.container;
        const context = { unitId: UNIT_ID, subUnitId: SHEET_ID, threadId: 'discussion', commentId: 'source' };
        for (const selector of ['[data-comment-id="source"]', '[data-reply-to-comment-id="source"]']) {
            const row = container.querySelector(selector)!;
            expect(row.textContent).toContain(content);
            expect(Array.from(row.querySelectorAll('[data-link]'), (node) => JSON.parse(node.getAttribute('data-link')!))).toEqual([
                { ...context, url: 'https://docs.example/', label: 'docs' },
                { ...context, url: 'https://example.com/guide', label: 'https://example.com/guide' },
            ]);
        }
    });

    it('treats HTML-looking comment content as text instead of DOM', () => {
        const testBed = createTreeTestBed();
        addRootComment(testBed.threadCommentModel, createComment({
            id: 'untrusted-thread',
            text: { dataStream: '<img src=x onerror=alert(1)><script>alert(2)</script>\r\n' },
        }));

        const rendered = renderDefaultTree(testBed.injector, 'untrusted-thread');
        root = rendered.root;
        container = rendered.container;

        expect(container.querySelector('img[src="x"]')).toBeNull();
        expect(container.querySelector('script')).toBeNull();
    });

    it.each([
        ['https://univer.ai', true],
        ['mailto:review@example.com', true],
        ['javascript:alert(1)', false],
        ['data:text/html,test', false],
        ['', false],
    ])('renders the comment URL %s as a navigable link only when safe', (url, navigable) => {
        const testBed = createTreeTestBed([LocaleService]);
        const localeService = testBed.injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: enUS });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        const text = 'Open website';
        addRootComment(testBed.threadCommentModel, createComment({
            id: 'link-thread',
            text: {
                dataStream: `${text}\r\n`,
                paragraphs: [{ startIndex: text.length, paragraphId: 'para_comment_link' }],
                customRanges: [{
                    rangeId: 'comment-link',
                    rangeType: CustomRangeType.HYPERLINK,
                    startIndex: 0,
                    endIndex: text.length - 1,
                    properties: { url },
                }],
            },
        }));
        const onActivate = vi.fn();
        const rendered = renderTree(
            testBed.injector,
            <ThreadCommentTree
                id="link-thread"
                unitId={UNIT_ID}
                subUnitId={SHEET_ID}
                type={UniverInstanceType.UNIVER_SHEET}
                getSubUnitName={() => ''}
                location={ThreadCommentTreeLocation.PANEL}
                showEdit={false}
                onClick={onActivate}
            />
        );
        root = rendered.root;
        container = rendered.container;

        const link = container.querySelector('a');
        if (!navigable) {
            expect(link).toBeNull();
            expect(container.textContent).toContain(text);
            return;
        }
        expect(link?.getAttribute('href')).toBe(url);
        expect(link?.target).toBe('_blank');
        expect(link?.rel).toContain('noopener');
        link!.addEventListener('click', (event) => event.preventDefault());
        act(() => link!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
        expect(onActivate).not.toHaveBeenCalled();
    });

    it('keeps selected comment text focused without activating its document anchor', () => {
        const testBed = createTreeTestBed([LocaleService]);
        const localeService = testBed.injector.get(LocaleService);
        localeService.load({ [LocaleType.EN_US]: enUS });
        localeService.setLocale(LocaleType.EN_US);
        localeService.setDirection('ltr');
        addRootComment(testBed.threadCommentModel, createComment({ id: 'selection-thread' }));
        const onActivate = vi.fn();
        const rendered = renderTree(
            testBed.injector,
            <ThreadCommentTree
                id="selection-thread"
                unitId={UNIT_ID}
                subUnitId={SHEET_ID}
                type={UniverInstanceType.UNIVER_SHEET}
                getSubUnitName={() => ''}
                location={ThreadCommentTreeLocation.PANEL}
                showEdit={false}
                onClick={onActivate}
            />
        );
        root = rendered.root;
        container = rendered.container;
        const paragraph = container.querySelector('.univer-break-words')!;
        const content = paragraph.parentElement!;
        const selection = document.getSelection()!;
        content.focus();
        expect(document.activeElement).toBe(content);
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        selection.removeAllRanges();
        selection.addRange(range);

        act(() => paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true })));
        expect(onActivate).not.toHaveBeenCalled();
        expect(selection.toString()).toBe('selection-thread');

        selection.removeAllRanges();
        act(() => paragraph.dispatchEvent(new MouseEvent('click', { bubbles: true })));
        expect(onActivate).toHaveBeenCalledOnce();
    });

    it('keeps comment content visible when its author is no longer in the user directory', () => {
        const testBed = createTreeTestBed();
        addRootComment(testBed.threadCommentModel, createComment({
            id: 'removed-author-thread',
            personId: 'removed-user',
            authorName: 'Imported author',
            text: transformTextNodes2Document([{ type: 'text', content: 'kept after user removal' }]),
        }));

        const rendered = renderDefaultTree(testBed.injector, 'removed-author-thread');
        root = rendered.root;
        container = rendered.container;

        expect(container.textContent).toContain('kept after user removal');
        expect(container.textContent).toContain('Imported author');
        const users = testBed.injector.get(UserManagerService);
        act(() => users.addUser({ userID: 'removed-user', name: 'Resolved author' }));
        expect(container.textContent).toContain('Resolved author');
        expect(container.textContent).not.toContain('Imported author');
        act(() => users.delete('removed-user'));
        expect(container.textContent).toContain('Imported author');
    });

    it('exposes distinct author and mention identities to the host renderer', () => {
        const testBed = createTreeTestBed();
        testBed.injector.get(ComponentManager).register(USER_INFO_COMPONENT, OpaqueAuthor, { override: true });
        addRootComment(testBed.threadCommentModel, createComment({
            id: 'opaque-thread',
            personId: 'opaque-author',
            text: transformTextNodes2Document([
                { type: 'mention', content: { id: 'first', label: '@Lee' } },
                { type: 'text', content: ' and ' },
                { type: 'mention', content: { id: 'second', label: '@Lee' } },
            ]),
        }));
        const rendered = renderDefaultTree(testBed.injector, 'opaque-thread');
        root = rendered.root;
        container = rendered.container;
        expect(container.querySelector('[data-part="name"]')?.textContent).toBe('opaque-author');
        expect(container.querySelector('[data-part="avatar"]')?.textContent).toBe('opaque-author');
        expect(Array.from(container.querySelectorAll('[data-scene="comment-mention"]'), (entry) => entry.textContent))
            .toEqual(['first', 'second']);
    });

    it('adds a reply through a registered editor wrapping the default editor', async () => {
        const testBed = createTreeTestBed();
        testBed.injector.get(ComponentManager).register(THREAD_COMMENT_EDITOR_COMPONENT, HostEditor);
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread', ref: 'A1' }));

        const rendered = renderDefaultTree(testBed.injector, 'root-thread');
        root = rendered.root;
        container = rendered.container;

        await selectReply(container, 'root-thread');

        expect(container.querySelector('[data-host-editor]')).not.toBeNull();
        expect(getOnlyEditor(testBed).getDocumentData().body?.customRanges).toMatchObject([
            { rangeType: CustomRangeType.MENTION, rangeId: 'owner' },
        ]);

        act(() => {
            getOnlyEditor(testBed).replaceText('Reply from tree');
        });

        await act(async () => {
            getButton(container!, REPLY_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await waitForTreeRefresh();
        });

        const thread = testBed.threadCommentModel.getCommentWithChildren(UNIT_ID, SHEET_ID, 'root-thread');
        expect(thread?.children).toHaveLength(1);
        expect(thread?.children[0].parentId).toBe('root-thread');
        expect(thread?.children[0].threadId).toBe('root-thread');
        expect(thread?.children[0].personId).toBe('owner');
        expect(thread?.children[0].text.dataStream).toBe('Reply from tree\r\n');
        expect(thread?.children[0].authorName).toBe('Owner');
        expect(TestState.addedComments).toHaveLength(1);
        expect(TestState.addedComments[0].parentId).toBe('root-thread');
    });

    it('awaits a product-handled root add and closes the temporary thread without adding it twice', async () => {
        const testBed = createTreeTestBed();
        let closeCount = 0;
        const handledComments: IThreadComment[] = [];
        const rendered = renderTree(
            testBed.injector,
            <ThreadCommentTree
                unitId={UNIT_ID}
                subUnitId={SHEET_ID}
                refStr="A1"
                type={UniverInstanceType.UNIVER_SHEET}
                getSubUnitName={() => ''}
                location={ThreadCommentTreeLocation.PANEL}
                onAddComment={async (comment) => {
                    await Promise.resolve();
                    handledComments.push(comment);
                    return false;
                }}
                onClose={() => {
                    closeCount += 1;
                }}
            />
        );
        root = rendered.root;
        container = rendered.container;

        await act(async () => {
            const editorMouseTarget = container!.lastElementChild?.lastElementChild?.firstElementChild?.firstElementChild;
            if (!editorMouseTarget) {
                throw new Error('Editor mouse target was not found.');
            }
            editorMouseTarget.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            const editor = getOnlyEditor(testBed);
            editor.replaceText('Handled by host');
            await testBed.commandService.executeCommand(TestRichTextEditingMutation.id, { unitId: editor.getEditorId() });
            await waitForFrame();
        });
        await act(async () => {
            getButton(container!, 'thread-comment-ui.panel.addComment').dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await waitForTreeRefresh();
        });

        expect(handledComments).toHaveLength(1);
        expect(testBed.threadCommentModel.getUnit(UNIT_ID)).toEqual([]);
        expect(closeCount).toBe(1);
    });

    it('toggles the resolved state and updates the active comment target', async () => {
        const testBed = createTreeTestBed();
        addRootComment(testBed.threadCommentModel, createComment({ id: 'root-thread', ref: 'A1' }));
        testBed.panelService.setActiveComment({
            unitId: UNIT_ID,
            subUnitId: SHEET_ID,
            commentId: 'root-thread',
        });

        const rendered = renderDefaultTree(testBed.injector, 'root-thread');
        root = rendered.root;
        container = rendered.container;

        await act(async () => {
            getResolveAction(container!, 'root-thread').dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await waitForTreeRefresh();
        });

        expect(testBed.threadCommentModel.getComment(UNIT_ID, SHEET_ID, 'root-thread')?.resolved).toBe(true);
        expect(testBed.panelService.activeCommentId).toBeUndefined();
        expect(TestState.resolveStates).toEqual([true]);

        await act(async () => {
            getResolveAction(container!, 'root-thread').dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await waitForTreeRefresh();
        });

        expect(testBed.threadCommentModel.getComment(UNIT_ID, SHEET_ID, 'root-thread')?.resolved).toBe(false);
        expect(testBed.panelService.activeCommentId).toEqual({
            unitId: UNIT_ID,
            subUnitId: SHEET_ID,
            commentId: 'root-thread',
        });
        expect(TestState.resolveStates).toEqual([true, false]);
    });
});

function OpaqueAuthor({ user, part, context }: IUserInfoProps) {
    return <span data-part={part} data-scene={context.scene}>{user.userId}</span>;
}
