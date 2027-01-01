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

import type { ICommandInfo } from '@univerjs/core';
import { FOCUSING_DOC, FOCUSING_UNIVER_EDITOR, ICommandService, IContextService, LocaleType, Univer } from '@univerjs/core';
import { UniverDocsPlugin } from '@univerjs/docs';
import { UniverRenderEnginePlugin } from '@univerjs/engine-render';
import { ILayoutService, IShortcutService, KeyCode, UniverMobileUIPlugin } from '@univerjs/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EnterCommand, TabCommand } from '../commands/commands/auto-format.command';
import { BreakLineCommand } from '../commands/commands/break-line.command';
import { DeleteLeftCommand, DeleteRightCommand } from '../commands/commands/doc-delete.command';
import { SetInlineFormatBoldCommand } from '../commands/commands/inline-format.command';
import { MoveCursorOperation, MoveSelectionOperation } from '../commands/operations/doc-cursor.operation';
import { UniverDocsMobileUIPlugin } from '../mobile-plugin';
import { createDocEditingShortcuts, DOC_FORMAT_SHORTCUTS } from '../shortcuts/doc-shortcuts';

describe('UniverDocsMobileUIPlugin', () => {
    const disposables: Array<() => void> = [];

    afterEach(() => disposables.splice(0).reverse().forEach((dispose) => dispose()));

    function createMobileDocs() {
        const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
        disposables.push(() => univer.dispose());
        const container = document.createElement('div');
        const input = document.createElement('div');
        input.tabIndex = 0;
        container.appendChild(input);
        document.body.appendChild(container);
        disposables.push(() => container.remove());
        univer.registerPlugins([
            [UniverRenderEnginePlugin],
            [UniverMobileUIPlugin],
            [UniverDocsPlugin],
            [UniverDocsMobileUIPlugin],
        ]);
        const injector = univer.__getInjector();
        disposables.push(vi.spyOn(injector.get(ILayoutService), 'checkElementInCurrentContainers').mockReturnValue(true).mockRestore);
        const executed: string[] = [];
        vi.spyOn(injector.get(ICommandService), 'executeCommand').mockImplementation(async (id: ICommandInfo['id']) => {
            executed.push(id);
            return true as never;
        });
        const press = (key: string, keyCode: KeyCode, init: KeyboardEventInit = {}) => {
            const event = new KeyboardEvent('keydown', { ...init, key, keyCode, bubbles: true, cancelable: true });
            input.dispatchEvent(event);
            return event.defaultPrevented;
        };
        const setFocused = (focused: boolean) => {
            const context = injector.get(IContextService);
            context.setContextValue(FOCUSING_DOC, true);
            context.setContextValue(FOCUSING_UNIVER_EDITOR, focused);
        };

        return { injector, executed, press, setFocused };
    }

    it('deletes and breaks paragraphs from the software keyboard', () => {
        const { executed, press, setFocused } = createMobileDocs();
        setFocused(true);

        expect(press('Backspace', KeyCode.BACKSPACE)).toBe(true);
        expect(press('Enter', KeyCode.ENTER)).toBe(true);
        expect(executed).toEqual([DeleteLeftCommand.id, EnterCommand.id]);
    });

    it('leaves both keys alone while reading and while an input method is composing', () => {
        const { executed, press, setFocused } = createMobileDocs();
        setFocused(false);
        expect(press('Backspace', KeyCode.BACKSPACE)).toBe(false);
        expect(press('Enter', KeyCode.ENTER)).toBe(false);

        setFocused(true);
        expect(press('Backspace', KeyCode.BACKSPACE, { isComposing: true })).toBe(false);
        expect(press('Enter', KeyCode.ENTER, { isComposing: true })).toBe(false);
        expect(executed).toEqual([]);
    });

    it('moves, selects, deletes and formats from a hardware keyboard', () => {
        const { executed, press, setFocused } = createMobileDocs();
        setFocused(true);

        press('ArrowLeft', KeyCode.ARROW_LEFT);
        press('ArrowRight', KeyCode.ARROW_RIGHT, { shiftKey: true });
        press('Delete', KeyCode.DELETE);
        press('Enter', KeyCode.ENTER, { shiftKey: true });
        press('Tab', KeyCode.TAB);
        press('b', KeyCode.B, { ctrlKey: true });
        expect(executed).toEqual([
            MoveCursorOperation.id,
            MoveSelectionOperation.id,
            DeleteRightCommand.id,
            BreakLineCommand.id,
            TabCommand.id,
            SetInlineFormatBoldCommand.id,
        ]);
    });

    it('has a command for every key it binds and releases them when disposed', () => {
        const { injector } = createMobileDocs();
        const shortcuts = injector.get(IShortcutService);
        const commands = injector.get(ICommandService);
        const ids = new Set([...createDocEditingShortcuts(injector), ...DOC_FORMAT_SHORTCUTS].map(({ id }) => id));
        const bound = () => new Set(shortcuts.getAllShortcuts().map(({ id }) => id).filter((id) => ids.has(id)));
        expect([...ids].filter((id) => !commands.hasCommand(id))).toEqual([]);
        expect(bound()).toEqual(ids);

        disposables.shift()!();
        expect(bound().size).toBe(0);
    });
});
