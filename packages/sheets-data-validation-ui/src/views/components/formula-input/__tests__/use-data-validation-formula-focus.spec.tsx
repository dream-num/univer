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

import { Univer } from '@univerjs/core';
import {
    ContextMenuHostService,
    DesktopSidebarService,
    IContextMenuHostService,
    ISidebarService,
    RediContext,
} from '@univerjs/ui';
import { act, useImperativeHandle, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { DataValidationPanelService } from '../../../../services/data-validation-panel.service';
import { useDataValidationFormulaFocus } from '../use-data-validation-formula-focus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function FormulaField() {
    const { formulaEditorRef, setIsFocusFormulaEditor } = useDataValidationFormulaFocus('source');
    const input = useRef<HTMLInputElement>(null);
    useImperativeHandle(formulaEditorRef, () => ({
        isClickOutSide: (event: MouseEvent) => event.target !== input.current,
    }));

    return <input ref={input} onFocus={() => setIsFocusFormulaEditor(true)} />;
}

it('retains the source during sheet interaction and releases it on sidebar clicks and unmount', () => {
    const univer = new Univer();
    const injector = univer.__getInjector();
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injector.add([DataValidationPanelService]);
    const panel = injector.get(DataValidationPanelService);
    const sidebar = document.createElement('div');
    document.body.appendChild(sidebar);
    injector.get(ISidebarService).setContainer(sidebar);
    const root = createRoot(sidebar);

    try {
        act(() => root.render(<RediContext.Provider value={{ injector }}><FormulaField /></RediContext.Provider>));
        const input = sidebar.querySelector('input')!;
        act(() => input.focus());
        act(() => {
            document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
            input.blur();
        });
        expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBe('source');

        act(() => {
            sidebar.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        });
        expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBeNull();

        act(() => input.focus());
        expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBe('source');
        act(() => root.render(null));
        expect(panel.getFocusFormulaEditorActiveRuleSubUnitId()).toBeNull();
    } finally {
        act(() => root.unmount());
        sidebar.remove();
        univer.dispose();
    }
});
