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

import type { IWorkbookData, Workbook } from '@univerjs/core';
import type { Editor } from '@univerjs/docs-ui';
import type { IFunctionInfo } from '@univerjs/engine-formula';
import type { Root } from 'react-dom/client';
import {
    CommandType,
    ICommandService,
    LifecycleService,
    LifecycleStages,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { ConfigProvider } from '@univerjs/design';
import { IEditorService } from '@univerjs/docs-ui';
import {
    FunctionType,
    IDefinedNamesService,
    IDescriptionService,
    sequenceNodeType,
    SetDefinedNameMutation,
} from '@univerjs/engine-formula';
import { DeviceInputEventType } from '@univerjs/engine-render';
import { CalculationMode, UniverSheetsFormulaPlugin } from '@univerjs/sheets-formula';
import {
    IPlatformService,
    IShortcutService,
    ISidebarService,
    IUIRuntimeScopeService,
    KeyCode,
    PlatformService,
    RediContext,
    ShortcutService,
    UIRuntimeScopeService,
} from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { MobileSearchFunction } from '../../../mobile/formula-editor/search-function/MobileSearchFunction';
import { SearchFunction } from '../SearchFunction';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sumInfo: IFunctionInfo = {
    functionName: 'SUM',
    functionType: FunctionType.Math,
    description: 'Adds selected values.',
    abstract: 'Adds values.',
    functionParameter: [],
};

const subtotalInfo: IFunctionInfo = {
    functionName: 'SUBTOTAL',
    functionType: FunctionType.Math,
    description: 'Returns a subtotal in a list.',
    abstract: 'Returns subtotal.',
    functionParameter: [],
};

class TestSidebarService {
    readonly scrollEvent$ = new Subject<Event>();
}

class TestEditorService {
    getEditor(): unknown {
        return SearchFunctionState.editor;
    }
}

class TestResizeObserver {
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
}

class SearchFunctionState {
    static editor: unknown;
    static selected: Array<{ text: string; offset: number }> = [];
    static focused = 0;
    static closed = 0;

    static reset(): void {
        this.editor = undefined;
        this.selected = [];
        this.focused = 0;
        this.closed = 0;
    }
}

function createEditor(): Editor {
    const input$ = new Subject<void>();
    const selectionRanges = [{ startOffset: 2, endOffset: 2, collapsed: true }];
    return {
        input$,
        getEditorId: () => 'formula-editor-test',
        getSelectionRanges: () => selectionRanges,
        focus: () => {
            SearchFunctionState.focused += 1;
        },
        getBoundingClientRect: () => ({ left: 10, top: 20, right: 130, bottom: 44 }),
        getDocumentData: () => ({ documentStyle: { marginTop: 0, marginBottom: 0 } }),
        getSkeleton: () => ({
            getSkeletonData: () => ({
                pages: [{ height: 24 }],
            }),
        }),
    } as unknown as Editor;
}

function createSearchFunctionTestBed() {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
    onTestFinished(() => univer.dispose());
    const injector = univer.__getInjector();
    univer.registerPlugin(UniverSheetsFormulaPlugin, {
        initialFormulaComputing: CalculationMode.NO_CALCULATION,
    });
    injector.add([IPlatformService, { useClass: PlatformService }]);
    injector.add([IUIRuntimeScopeService, { useClass: UIRuntimeScopeService }]);
    injector.add([IShortcutService, { useClass: ShortcutService }]);
    injector.add([ISidebarService, { useClass: TestSidebarService as never }]);
    injector.add([IEditorService, { useClass: TestEditorService as never }]);

    const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, {
        id: 'search-unit',
        sheetOrder: ['sheet1'],
        sheets: { sheet1: { id: 'sheet1', name: 'Sheet1', cellData: {} } },
    });
    injector.get(LifecycleService).stage = LifecycleStages.Rendered;
    // Keep the SU keyboard fixture independent of the order of built-in functions.
    const descriptions = injector.get(IDescriptionService);
    descriptions.unregisterDescriptions(descriptions.getSearchListByNameFirstLetter('SU').map((item) => item.name));
    descriptions.registerDescriptions([sumInfo, subtotalInfo]);
    const editor = createEditor();
    SearchFunctionState.editor = editor;

    return { injector, editor, workbook, commandService: injector.get(ICommandService) };
}

async function waitForSearchList(editor: Editor): Promise<void> {
    await act(async () => {
        (editor.input$ as unknown as Subject<void>).next();
        await new Promise((resolve) => setTimeout(resolve, 350));
    });
}

async function runFormulaSearchKeyboardCommand(commandService: ICommandService, editor: Editor, keyCode: KeyCode): Promise<void> {
    await act(async () => {
        await commandService.executeCommand(`sheet.formula-embedding-editor.search_function.${editor.getEditorId()}`, {
            eventType: DeviceInputEventType.Keyboard,
            keyCode,
        });
        await Promise.resolve();
    });
}

describe('SearchFunction', () => {
    let container: HTMLDivElement;
    let popupRoot: HTMLDivElement;
    let root: Root;
    let resizeObserver: typeof ResizeObserver | undefined;
    let scrollToDescriptor: PropertyDescriptor | undefined;

    beforeEach(() => {
        SearchFunctionState.reset();
        resizeObserver = globalThis.ResizeObserver;
        globalThis.ResizeObserver = TestResizeObserver as typeof ResizeObserver;
        scrollToDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
        Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
            configurable: true,
            value() {},
        });
        container = document.createElement('div');
        popupRoot = document.createElement('div');
        popupRoot.id = 'univer-popup-portal';
        document.body.appendChild(container);
        document.body.appendChild(popupRoot);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
        popupRoot.remove();
        if (resizeObserver) {
            globalThis.ResizeObserver = resizeObserver;
        } else {
            delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
        }
        if (scrollToDescriptor) {
            Object.defineProperty(HTMLElement.prototype, 'scrollTo', scrollToDescriptor);
        } else {
            delete (HTMLElement.prototype as { scrollTo?: unknown }).scrollTo;
        }
    });

    it.each([
        { Search: SearchFunction, key: KeyCode.TAB },
        { Search: MobileSearchFunction, key: KeyCode.ENTER },
    ])('refreshes an open list and accepts only a remaining visible name with key $key', async ({ Search, key }) => {
        const { injector, editor, workbook, commandService } = createSearchFunctionTestBed();
        const unitId = workbook.getUnitId();
        const names = injector.get(IDefinedNamesService);
        const first = { id: 'first', name: 'DemoFirst', formulaOrRefString: 'Sheet1!$A$1' };
        const second = { id: 'second', name: 'DemoSecond', formulaOrRefString: 'Sheet1!$B$1' };
        names.registerDefinedNames(unitId, { first, second });
        let submitted = false;
        if (Search === MobileSearchFunction) {
            // The mobile workbench provides a mount container without the desktop popup root.
            popupRoot.removeAttribute('id');
            // The mobile formula bar registers its Enter action before the popup opens.
            const submitId = 'test.mobile-formula-submit';
            commandService.registerCommand({
                id: submitId,
                type: CommandType.OPERATION,
                handler: () => {
                    submitted = true;
                    return true;
                },
            });
            injector.get(IShortcutService).registerShortcut({ id: submitId, binding: KeyCode.ENTER, priority: 1000 });
        }
        act(() => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <ConfigProvider mountContainer={popupRoot}>
                        <Search
                            isFocus
                            editor={editor}
                            sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'Demo', startIndex: 0, endIndex: 3 }]}
                            onSelect={(result) => SearchFunctionState.selected.push(result)}
                        />
                    </ConfigProvider>
                </RediContext.Provider>
            );
        });
        await waitForSearchList(editor);
        expect(popupRoot.textContent).toContain(second.name);
        await runFormulaSearchKeyboardCommand(commandService, editor, KeyCode.ARROW_DOWN);
        await act(async () => {
            names.registerDefinedName('another-unit', { ...second, hidden: true });
        });
        expect(popupRoot.querySelectorAll('li')[1].textContent).toContain(second.name);

        await act(async () => {
            await commandService.executeCommand(SetDefinedNameMutation.id, { ...second, unitId, hidden: true });
        });
        expect(popupRoot.textContent).not.toContain(second.name);
        expect(popupRoot.textContent).toContain(first.name);
        const pressKey = () => act(async () => {
            container.dispatchEvent(new KeyboardEvent('keydown', { keyCode: key, bubbles: true, cancelable: true }));
        });
        await pressKey();
        expect(submitted).toBe(false);
        expect(SearchFunctionState.selected).toEqual([{ text: first.name, offset: 'Demo'.length - first.name.length }]);
        if (Search === MobileSearchFunction) {
            await pressKey();
            expect(submitted).toBe(true);
        }
    });

    it('releases shortcuts when the last name is hidden and respects Escape on subsequent changes', async () => {
        const { injector, editor, workbook, commandService } = createSearchFunctionTestBed();
        const names = injector.get(IDefinedNamesService);
        const item = { id: 'demo', name: 'DemoVisible', formulaOrRefString: 'Sheet1!$A$1' };
        const unitId = workbook.getUnitId();
        names.registerDefinedName(unitId, item);
        act(() => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <SearchFunction
                        isFocus
                        editor={editor}
                        sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'Demo', startIndex: 0, endIndex: 3 }]}
                        onSelect={(result) => SearchFunctionState.selected.push(result)}
                    />
                </RediContext.Provider>
            );
        });
        await waitForSearchList(editor);
        const operationId = `sheet.formula-embedding-editor.search_function.${editor.getEditorId()}`;
        expect(popupRoot.textContent).toContain(item.name);
        await act(async () => {
            names.registerDefinedName(unitId, { ...item, hidden: true });
            // Tab can arrive before React has committed the updated popup.
            await commandService.executeCommand(operationId, {
                eventType: DeviceInputEventType.Keyboard,
                keyCode: KeyCode.TAB,
            });
        });
        expect(SearchFunctionState.selected).toEqual([]);
        expect(popupRoot.querySelector('li')).toBeNull();
        expect(commandService.hasCommand(operationId)).toBe(false);
        await act(async () => {
            names.registerDefinedName(unitId, item);
        });
        expect(popupRoot.textContent).toContain(item.name);
        await runFormulaSearchKeyboardCommand(commandService, editor, KeyCode.ESC);
        await act(async () => {
            names.registerDefinedName(unitId, { ...item, name: 'DemoRenamed' });
        });
        expect(popupRoot.querySelector('li')).toBeNull();
        expect(SearchFunctionState.selected).toEqual([]);
    });

    it('replaces the typed function token and refocuses the editor when a search result is selected', async () => {
        const { injector, editor } = createSearchFunctionTestBed();

        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <SearchFunction
                        isFocus
                        editor={editor}
                        sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'SU' } as never]}
                        onSelect={(result) => SearchFunctionState.selected.push(result)}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await waitForSearchList(editor);

        const sumItem = Array.from(document.body.querySelectorAll('li'))
            .find((node) => node.textContent?.includes('SUM')) as HTMLElement | undefined;
        expect(sumItem).toBeDefined();

        await act(async () => {
            sumItem!.click();
            await Promise.resolve();
        });

        expect(SearchFunctionState.selected).toEqual([{ text: 'SUM(', offset: -2 }]);
        expect(SearchFunctionState.focused).toBe(1);
        expect(document.body.textContent).not.toContain(sumInfo.abstract);
    });

    it('accepts the highlighted formula suggestion from the registered keyboard command', async () => {
        const { injector, editor, commandService } = createSearchFunctionTestBed();

        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <SearchFunction
                        isFocus
                        editor={editor}
                        sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'SU' } as never]}
                        onSelect={(result) => SearchFunctionState.selected.push(result)}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await waitForSearchList(editor);
        expect(document.body.textContent).toContain('SUM');

        await runFormulaSearchKeyboardCommand(commandService, editor, KeyCode.ENTER);

        expect(SearchFunctionState.selected).toEqual([{ text: 'SUM(', offset: -2 }]);
        expect(document.body.textContent).not.toContain(sumInfo.abstract);
    });

    it('accepts the next formula suggestion after keyboard navigation moves the highlight', async () => {
        const { injector, editor, commandService } = createSearchFunctionTestBed();

        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <SearchFunction
                        isFocus
                        editor={editor}
                        sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'SU' } as never]}
                        onSelect={(result) => SearchFunctionState.selected.push(result)}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await waitForSearchList(editor);
        expect(document.body.textContent).toContain('SUM');
        expect(document.body.textContent).toContain('SUBTOTAL');

        await runFormulaSearchKeyboardCommand(commandService, editor, KeyCode.ARROW_DOWN);
        await runFormulaSearchKeyboardCommand(commandService, editor, KeyCode.ENTER);

        expect(SearchFunctionState.selected).toEqual([{ text: 'SUBTOTAL(', offset: -7 }]);
        expect(document.body.textContent).not.toContain(subtotalInfo.abstract);
    });

    it('accepts the highlighted formula suggestion when tab completes the function token', async () => {
        const { injector, editor, commandService } = createSearchFunctionTestBed();

        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <SearchFunction
                        isFocus
                        editor={editor}
                        sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'SU' } as never]}
                        onSelect={(result) => SearchFunctionState.selected.push(result)}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await waitForSearchList(editor);
        expect(document.body.textContent).toContain('SUM');

        await runFormulaSearchKeyboardCommand(commandService, editor, KeyCode.TAB);

        expect(SearchFunctionState.selected).toEqual([{ text: 'SUM(', offset: -2 }]);
        expect(document.body.textContent).not.toContain(sumInfo.abstract);
    });

    it.each([KeyCode.TAB, KeyCode.ENTER])('keeps the hovered suggestion selected after leaving the panel for key %s', async (keyCode) => {
        const { injector, editor, commandService } = createSearchFunctionTestBed();

        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <SearchFunction
                        isFocus
                        editor={editor}
                        sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'SU' } as never]}
                        onSelect={(result) => SearchFunctionState.selected.push(result)}
                    />
                </RediContext.Provider>
            );
        });

        await waitForSearchList(editor);
        const items = Array.from(popupRoot.querySelectorAll('li'));
        expect(items).toHaveLength(2);

        await act(async () => {
            items[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
            items[0].dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: items[1] }));
            items[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: items[0] }));
        });
        expect(items[1].classList.contains('univer-bg-gray-200')).toBe(true);
        expect(items[0].classList.contains('univer-bg-gray-200')).toBe(false);

        await act(async () => {
            items[1].dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
        });
        expect(items[1].classList.contains('univer-bg-gray-200')).toBe(true);

        await runFormulaSearchKeyboardCommand(commandService, editor, keyCode);

        expect(SearchFunctionState.selected).toEqual([{ text: 'SUBTOTAL(', offset: -7 }]);
        expect(popupRoot.querySelector('li')).toBeNull();
    });

    it('closes formula suggestions without selecting a function when escape is pressed', async () => {
        const { injector, editor, commandService } = createSearchFunctionTestBed();

        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <SearchFunction
                        isFocus
                        editor={editor}
                        sequenceNodes={[{ nodeType: sequenceNodeType.FUNCTION, token: 'SU' } as never]}
                        onSelect={(result) => SearchFunctionState.selected.push(result)}
                        onClose={() => {
                            SearchFunctionState.closed += 1;
                        }}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await waitForSearchList(editor);
        expect(document.body.textContent).toContain('SUM');

        await runFormulaSearchKeyboardCommand(commandService, editor, KeyCode.ESC);

        expect(SearchFunctionState.closed).toBe(1);
        expect(SearchFunctionState.selected).toEqual([]);
        expect(document.body.textContent).not.toContain('SUM');
    });
});
