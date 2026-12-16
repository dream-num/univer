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

import type { ICommandService, IConfigService, IContextService, Injector, IUniverInstanceService } from '@univerjs/core';
import type { IRenderManagerService } from '@univerjs/engine-render';
import type { ILayoutService, IMenuManagerService, IShortcutItem, IShortcutService, IUIPartsService } from '@univerjs/ui';
import { DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY, DOCS_NORMAL_EDITOR_UNIT_ID_KEY } from '@univerjs/core';
import { DocSelectAllCommand } from '@univerjs/docs-ui';
import { KeyCode, MetaKeys, NativeTextEditorShortcutBehavior } from '@univerjs/ui';
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { IEditorBridgeService } from '../../../services/editor-bridge.service';
import { SheetUIMobileController } from '../ui-mobile.controller';

function createController() {
    const disposable = () => ({ dispose: vi.fn() });
    const shortcuts: IShortcutItem[] = [];
    const shortcutService = {
        registerShortcut: vi.fn((item: IShortcutItem) => {
            shortcuts.push(item);
            return disposable();
        }),
    } as unknown as IShortcutService;

    const controller = new SheetUIMobileController(
        {} as Injector,
        { registerFocusHandler: vi.fn(disposable) } as unknown as ILayoutService,
        { registerCommand: vi.fn(disposable) } as unknown as ICommandService,
        { mergeMenu: vi.fn() } as unknown as IMenuManagerService,
        { registerComponent: vi.fn(disposable) } as unknown as IUIPartsService,
        shortcutService,
        {} as IConfigService,
        { visible$: new BehaviorSubject({ visible: false }) } as unknown as IEditorBridgeService,
        { setContextValue: vi.fn(), getContextValue: vi.fn() } as unknown as IContextService,
        {} as IRenderManagerService,
        {} as IUniverInstanceService
    );

    return { controller, shortcuts };
}

function keydownOn(target: EventTarget | null) {
    return { target } as unknown as KeyboardEvent;
}

describe('SheetUIMobileController formula bar shortcuts', () => {
    it('routes Select All in the mobile formula editor to the whole-document docs command', () => {
        const { controller, shortcuts } = createController();

        try {
            const selectAll = shortcuts.find((item) => item.id === DocSelectAllCommand.id);

            expect(selectAll).toMatchObject({
                binding: KeyCode.A | MetaKeys.CTRL_COMMAND,
                priority: 1000,
                nativeTextEditorBehavior: NativeTextEditorShortcutBehavior.OVERRIDE_NATIVE,
                staticParameters: { segmentId: '', wholeDocument: true },
            });
        } finally {
            controller.dispose();
        }
    });

    it('only handles Select All for the mobile formula editor input', () => {
        const { controller, shortcuts } = createController();
        const formulaInput = document.createElement('div');
        formulaInput.id = `__editor_${DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY}`;
        const cellInput = document.createElement('div');
        cellInput.id = `__editor_${DOCS_NORMAL_EDITOR_UNIT_ID_KEY}`;
        const searchInput = document.createElement('input');

        try {
            const selectAll = shortcuts.find((item) => item.id === DocSelectAllCommand.id)!;

            expect(selectAll.eventPreconditions?.(keydownOn(formulaInput))).toBe(true);
            expect(selectAll.eventPreconditions?.(keydownOn(cellInput))).toBe(false);
            expect(selectAll.eventPreconditions?.(keydownOn(searchInput))).toBe(false);
            expect(selectAll.eventPreconditions?.(keydownOn(null))).toBe(false);
        } finally {
            controller.dispose();
        }
    });
});
