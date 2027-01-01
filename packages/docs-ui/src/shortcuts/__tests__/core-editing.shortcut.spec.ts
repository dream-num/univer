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

import { BooleanNumber, FOCUSING_DOC, FOCUSING_UNIVER_EDITOR, IContextService, LocaleService, LocaleType } from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { DocumentEditArea } from '@univerjs/engine-render';
import {
    ComponentManager,
    ContextMenuHostService,
    DesktopSidebarService,
    IconManager,
    IContextMenuHostService,
    IPlatformService,
    IShortcutService,
    ISidebarService,
    IUIRuntimeScopeService,
    KeyCode,
    MetaKeys,
    PlatformService,
    RediContext,
    ShortcutService,
    Sidebar,
    UIRuntimeScopeService,
} from '@univerjs/ui';
import enUS from '@univerjs/ui/locale/en-US';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { createDocsEditorTestBed } from '../../__tests__/create-docs-editor-test-bed';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import { BreakLineCommand } from '../../commands/commands/break-line.command';
import { CloseHeaderFooterCommand } from '../../commands/commands/doc-header-footer.command';
import { createCloseHeaderFooterShortcut, SoftBreakLineShortcut } from '../core-editing.shortcut';

describe('docs core editing shortcuts', () => {
    it.each(['mobile', 'desktop'] as const)('edits the text by key on %s', async (platform) => {
        const { dispose, getBody, press } = await createDocsEditorTestBed(platform);
        try {
            await press('Backspace');
            expect(getBody().dataStream).toBe('hell\r\n');

            await press('ArrowLeft');
            await press('Enter');
            expect(getBody().dataStream).toBe('hel\rl\r\n');

            await press('Delete');
            expect(getBody().dataStream).toBe('hel\r\r\n');

            await press('Backspace');
            await press('ArrowLeft', { shiftKey: true });
            await press('b', { ctrlKey: true });
            expect(getBody().dataStream).toBe('hel\r\n');
            expect(getBody().textRuns).toMatchObject([{ st: 2, ed: 3, ts: { bl: BooleanNumber.TRUE } }]);
        } finally {
            dispose();
        }
    });

    it('leaves the text alone on mobile while an input method is composing and after editing ends', async () => {
        const { dispose, getBody, press, selectionRenderService } = await createDocsEditorTestBed('mobile');
        try {
            await press('Backspace', { isComposing: true });
            await press('Enter', { isComposing: true });
            expect(getBody().dataStream).toBe('hello\r\n');

            selectionRenderService.blur();
            await press('Backspace');
            await press('Enter');
            expect(getBody().dataStream).toBe('hello\r\n');
        } finally {
            dispose();
        }
    });

    it('registers Shift+Enter as a soft line break', () => {
        expect(SoftBreakLineShortcut).toMatchObject({
            id: BreakLineCommand.id,
            binding: KeyCode.ENTER | MetaKeys.SHIFT,
        });
    });

    it('lets Escape dismiss a contextual sidebar from the body while reserving it for header and footer editing', () => {
        const { univer, injector } = createCommandTestBed(undefined, [
            [ComponentManager],
            [IconManager],
            [IPlatformService, { useClass: PlatformService }],
            [IUIRuntimeScopeService, { useClass: UIRuntimeScopeService }],
            [IShortcutService, { useClass: ShortcutService }],
            [IContextMenuHostService, { useClass: ContextMenuHostService }],
            [ISidebarService, { useClass: DesktopSidebarService }],
        ]);
        const container = document.createElement('div');
        document.body.appendChild(container);
        const root = createRoot(container);
        try {
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            const context = injector.get(IContextService);
            context.setContextValue(FOCUSING_DOC, true);
            context.setContextValue(FOCUSING_UNIVER_EDITOR, true);
            const shortcuts = injector.get(IShortcutService);
            shortcuts.registerShortcut(createCloseHeaderFooterShortcut(injector));
            const sidebar = injector.get(ISidebarService);
            const viewModel = injector.get(DocSkeletonManagerService).getViewModel();
            const escape = (isComposing = false) => injector.createInstance(KeyboardEvent, 'keydown', {
                key: 'Escape',
                keyCode: KeyCode.ESC,
                bubbles: true,
                cancelable: true,
                isComposing,
            });

            const editorElement = createElement('div', { contentEditable: true });
            act(() => {
                root.render(createElement(RediContext.Provider, { value: { injector } }, editorElement, createElement(Sidebar)));
            });
            const editor = container.querySelector<HTMLElement>('[contenteditable]')!;
            editor.focus();
            act(() => {
                sidebar.open({ autoFocus: false, header: { title: 'Comments' } });
            });
            expect(document.activeElement).toBe(editor);
            act(() => {
                editor.dispatchEvent(escape(true));
            });
            expect(sidebar.visible).toBe(true);

            act(() => {
                editor.dispatchEvent(escape());
            });
            expect(sidebar.visible).toBe(false);
            expect(document.activeElement).toBe(editor);

            for (const area of [DocumentEditArea.HEADER, DocumentEditArea.FOOTER]) {
                viewModel.setEditArea(area);
                expect(shortcuts.dispatch(escape())?.id).toBe(CloseHeaderFooterCommand.id);
                expect(shortcuts.dispatch(escape(true))).toBeUndefined();
            }
        } finally {
            act(() => root.unmount());
            container.remove();
            univer.dispose();
        }
    });
});
