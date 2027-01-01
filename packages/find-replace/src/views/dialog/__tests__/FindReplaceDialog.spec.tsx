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

import { awaitTime, ICommandService, IContextService, LocaleService, LocaleType, toDisposable, UniverInstanceType } from '@univerjs/core';
import {
    ILayoutService,
    IMessageService,
    IPlatformService,
    IUIRuntimeScopeService,
    KeyCode,
    PlatformService,
    RediContext,
    ShortcutService,
    UIRuntimeScopeService,
} from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestBed } from '../../../__tests__/create-test-bed';
import {
    ReplaceAllMatchesCommand,
    ReplaceCurrentMatchCommand,
} from '../../../commands/commands/replace.command';
import {
    GoToNextMatchOperation,
    GoToPreviousMatchOperation,
    OpenFindDialogOperation,
    OpenReplaceDialogOperation,
} from '../../../commands/operations/find-replace.operation';
import { GoToNextFindMatchShortcutItem, GoToPreviousFindMatchShortcutItem } from '../../../controllers/find-replace.shortcut';
import enUS from '../../../locale/en-US';
import {
    FindBy,
    FindDirection,
    FindModel,
    FindReplaceService,
    FindScope,
    IFindReplaceService,
} from '../../../services/find-replace.service';
import { MobileFindReplaceSettings } from '../../mobile/MobileFindReplaceSettings';
import { FindReplaceDialog } from '../FindReplaceDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface ICellText {
    id: string;
    text: string;
}

interface ICellRange {
    id: string;
}

interface IObservedFindState {
    findScope: FindScope;
    matchesCount: number;
    matchesPosition: number;
}

type FindProvider = Parameters<IFindReplaceService['registerFindReplaceProvider']>[0];
type FindQuery = Parameters<FindProvider['find']>[0];
type FindCapabilities = FindProvider['capabilities'];
type FindMoveParams = Parameters<FindModel['moveToNextMatch']>[0];
type FindMatch = NonNullable<ReturnType<FindModel['moveToNextMatch']>> & { range: ICellRange };
type ReplaceAllResult = Awaited<ReturnType<FindModel['replaceAll']>>;

const INITIAL_ROWS: ICellText[] = [
    { id: 'A1', text: 'apple' },
    { id: 'A2', text: 'pineapple' },
    { id: 'A3', text: 'Apple' },
    { id: 'A4', text: 'banana' },
];

const FIND_LABEL = enUS['find-replace'].dialog.find;
const REPLACE_LABEL = enUS['find-replace'].dialog.replace;
const REPLACE_ALL_LABEL = enUS['find-replace'].dialog['replace-all'];
const ADVANCED_LABEL = enUS['find-replace'].dialog['advanced-finding'];

class TextFindModel extends FindModel {
    private readonly _matchesUpdate$ = new BehaviorSubject<FindMatch[]>([]);
    private readonly _activelyChangingMatch$ = new Subject<FindMatch>();
    private _matches: FindMatch[] = [];
    private _position = -1;

    override readonly unitId = 'test';
    override readonly matchesUpdate$ = this._matchesUpdate$.asObservable();
    override readonly activelyChangingMatch$ = this._activelyChangingMatch$.asObservable();

    constructor(
        private readonly _rows: ICellText[],
        private readonly _query: FindQuery
    ) {
        super();
        this._refreshMatches();
    }

    override dispose(): void {
        this._matchesUpdate$.complete();
        this._activelyChangingMatch$.complete();
        super.dispose();
    }

    override getMatches(): FindMatch[] {
        return this._matches;
    }

    override moveToNextMatch(params?: FindMoveParams): FindMatch | null {
        if (this._matches.length === 0) {
            return null;
        }

        if (params?.stayIfOnMatch && this._position >= 0) {
            return this._emitCurrent();
        }

        if (params?.ignoreSelection) {
            this._position = 0;
        } else {
            this._position = this._position + 1;
            if (this._position >= this._matches.length) {
                this._position = params?.loop ? 0 : this._matches.length - 1;
            }
        }

        return this._emitCurrent();
    }

    override moveToPreviousMatch(params?: FindMoveParams): FindMatch | null {
        if (this._matches.length === 0) {
            return null;
        }

        if (params?.ignoreSelection) {
            this._position = this._matches.length - 1;
        } else {
            this._position = this._position - 1;
            if (this._position < 0) {
                this._position = params?.loop ? this._matches.length - 1 : 0;
            }
        }

        return this._emitCurrent();
    }

    override async replace(replaceString: string): Promise<boolean> {
        const match = this._matches[this._position];
        if (!match) {
            return false;
        }

        const row = this._rows.find((item) => item.id === match.range.id);
        if (!row) {
            return false;
        }

        row.text = replaceString;
        this._refreshMatches();
        return true;
    }

    override async replaceAll(replaceString: string): Promise<ReplaceAllResult> {
        const ids = new Set(this._matches.map((match) => match.range.id));
        this._rows.forEach((row) => {
            if (ids.has(row.id)) {
                row.text = replaceString;
            }
        });
        const success = ids.size;
        this._refreshMatches();
        return { success, failure: 0 };
    }

    override focusSelection(): void {
        const match = this._matches[this._position];
        if (match) {
            this._activelyChangingMatch$.next(match);
        }
    }

    private _emitCurrent(): FindMatch {
        const match = this._matches[this._position];
        this._activelyChangingMatch$.next(match);
        return match;
    }

    private _refreshMatches(): void {
        this._matches = this._rows
            .filter((row) => this._doesRowMatch(row))
            .map((row) => ({
                provider: 'text-provider',
                unitId: this.unitId,
                range: { id: row.id },
                replaceable: true,
            }));
        this._position = this._matches.length > 0 ? Math.min(Math.max(this._position, 0), this._matches.length - 1) : -1;
        this._matchesUpdate$.next(this._matches);
    }

    private _doesRowMatch(row: ICellText): boolean {
        const source = this._query.caseSensitive ? row.text : row.text.toLocaleLowerCase();
        const target = this._query.caseSensitive ? this._query.findString : this._query.findString.toLocaleLowerCase();
        return this._query.matchesTheWholeCell ? source === target : source.includes(target);
    }
}

class TestFindReplaceProvider {
    capabilities: FindCapabilities = {
        caseSensitive: true,
        matchesTheWholeWord: false,
        matchesTheWholeCell: true,
        findDirection: true,
        findScope: true,
        findBy: true,
    };

    readonly rows = INITIAL_ROWS.map((row) => ({ ...row }));
    readonly queries: FindQuery[] = [];

    isSupported(unit: { type: UniverInstanceType }): boolean {
        return unit.type === UniverInstanceType.UNIVER_SHEET;
    }

    async find(query: FindQuery): Promise<FindModel[]> {
        this.queries.push({ ...query });
        return [new TextFindModel(this.rows, query)];
    }

    terminate(): void {
    }
}

class TestLayoutService {
    private _focused = false;
    readonly rootContainerElement = document.body;

    get isFocused() {
        return this._focused;
    }

    focus() {
        this._focused = true;
    }

    registerFocusHandler(): ReturnType<typeof toDisposable> {
        return toDisposable(() => undefined);
    }

    registerRootContainerElement(): ReturnType<typeof toDisposable> {
        return toDisposable(() => undefined);
    }

    registerContentElement(): ReturnType<typeof toDisposable> {
        return toDisposable(() => undefined);
    }

    registerContainerElement(): ReturnType<typeof toDisposable> {
        return toDisposable(() => undefined);
    }

    getContentElement() {
        return document.body;
    }

    checkElementInCurrentContainers() {
        return true;
    }

    checkContentIsFocused() {
        return this._focused;
    }
}

function createDialogTestBed(capabilities?: FindCapabilities) {
    const testBed = createTestBed(undefined, [
        [IFindReplaceService, { useClass: FindReplaceService }],
        [ILayoutService, { useClass: TestLayoutService as never }],
        [TestFindReplaceProvider],
    ]);

    const localeService = testBed.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: enUS });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');
    const commandService = testBed.get(ICommandService);
    [
        OpenFindDialogOperation,
        OpenReplaceDialogOperation,
        ReplaceCurrentMatchCommand,
        ReplaceAllMatchesCommand,
    ].forEach((command) => commandService.registerCommand(command));

    const provider = testBed.get(TestFindReplaceProvider);
    if (capabilities) {
        provider.capabilities = capabilities;
    }
    const findReplaceService = testBed.get(IFindReplaceService);
    findReplaceService.registerFindReplaceProvider(provider);

    return {
        ...testBed,
        commandService,
        provider,
        findReplaceService,
    };
}

function renderDialog(injector: ReturnType<ReturnType<typeof createTestBed>['univer']['__getInjector']>, View = FindReplaceDialog) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
        root.render(
            <RediContext.Provider value={{ injector }}>
                <View />
            </RediContext.Provider>
        );
    });
    return { container, root };
}

function getInputs(container: HTMLElement): HTMLInputElement[] {
    return Array.from(container.querySelectorAll('input[type="text"]'));
}

function getButton(container: HTMLElement, text: string): HTMLButtonElement {
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.trim() === text);
    if (!button) {
        throw new Error(`Button "${text}" was not found.`);
    }

    return button as HTMLButtonElement;
}

function setInputValue(input: HTMLInputElement, value: string): void {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function flushSearch() {
    await act(async () => {
        await awaitTime(260);
    });
}

describe('FindReplaceDialog', () => {
    let root: ReturnType<typeof createRoot> | undefined;
    let container: HTMLElement | undefined;

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
        }
        container?.remove();
        root = undefined;
        container = undefined;
    });

    it('runs a find session from the simple dialog input', async () => {
        const testBed = createDialogTestBed();
        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenFindDialogOperation.id);
        });

        const rendered = renderDialog(testBed.univer.__getInjector());
        root = rendered.root;
        container = rendered.container;

        await act(async () => {
            setInputValue(getInputs(container!)[0], 'apple');
        });
        await act(async () => {
            await awaitTime(560);
        });
        await flushSearch();

        expect(testBed.provider.queries.at(-1)).toMatchObject({
            findString: 'apple',
            replaceRevealed: false,
            findDirection: FindDirection.ROW,
            findScope: FindScope.SUBUNIT,
            findBy: FindBy.VALUE,
            caseSensitive: false,
            matchesTheWholeCell: false,
        });
        expect(readCurrentMatch(testBed.findReplaceService)?.range).toEqual({ id: 'A1' });
        expect(readState(testBed.findReplaceService)).toMatchObject({ matchesCount: 3, matchesPosition: 1 });
    });

    it('keeps match navigation working after clicking the focusable advanced find action', async () => {
        const testBed = createDialogTestBed();
        const injector = testBed.univer.__getInjector();
        injector.add([IPlatformService, { useClass: PlatformService }]);
        injector.add([IUIRuntimeScopeService, { useClass: UIRuntimeScopeService }]);
        injector.add([ShortcutService]);
        const shortcutService = injector.get(ShortcutService);
        [GoToNextMatchOperation, GoToPreviousMatchOperation].forEach((command) => testBed.commandService.registerCommand(command));
        [GoToNextFindMatchShortcutItem, GoToPreviousFindMatchShortcutItem].forEach((shortcut) => shortcutService.registerShortcut(shortcut));

        try {
            await act(async () => {
                testBed.commandService.syncExecuteCommand(OpenFindDialogOperation.id);
            });
            const rendered = renderDialog(injector);
            root = rendered.root;
            container = rendered.container;

            await act(async () => {
                setInputValue(getInputs(container!)[0], 'apple');
                await awaitTime(560);
            });
            await flushSearch();

            await act(async () => {
                const button = getButton(container!, ADVANCED_LABEL);
                button.focus();
                expect(document.activeElement).toBe(button);
                button.click();
            });
            const [findInput, replaceInput] = getInputs(container);
            expect(document.activeElement).toBe(findInput);

            await act(async () => {
                findInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: KeyCode.ENTER, bubbles: true, cancelable: true }));
            });
            expect(readCurrentMatch(testBed.findReplaceService)?.range).toEqual({ id: 'A2' });

            await act(async () => {
                findInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: KeyCode.ENTER, shiftKey: true, bubbles: true, cancelable: true }));
            });
            expect(readCurrentMatch(testBed.findReplaceService)?.range).toEqual({ id: 'A1' });

            await act(async () => {
                replaceInput.focus();
                replaceInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: KeyCode.ENTER, bubbles: true, cancelable: true }));
            });
            expect(readCurrentMatch(testBed.findReplaceService)?.range).toEqual({ id: 'A1' });
            expect(document.activeElement).toBe(replaceInput);
        } finally {
            shortcutService.dispose();
        }
    });

    it.each([
        { name: 'desktop', View: FindReplaceDialog },
        { name: 'mobile', View: MobileFindReplaceSettings },
    ])('shows the effective scope on $name without changing the search mode', async ({ View }) => {
        const testBed = createDialogTestBed();
        const context = testBed.get(IContextService);
        context.setContextValue('FIND_REPLACE_IN_SELECTION', true);
        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenReplaceDialogOperation.id);
        });
        const rendered = renderDialog(testBed.univer.__getInjector(), View);
        root = rendered.root;
        container = rendered.container;

        const labels = enUS['find-replace'].dialog['find-scope'];
        expect(container.textContent).toContain(labels.selection);
        expect(readState(testBed.findReplaceService).findScope).toBe(FindScope.SUBUNIT);
        await act(async () => context.setContextValue('FIND_REPLACE_IN_SELECTION', false));
        expect(container.textContent).toContain(labels['current-sheet']);
        await act(async () => testBed.findReplaceService.changeFindScope(FindScope.UNIT));
        await act(async () => context.setContextValue('FIND_REPLACE_IN_SELECTION', true));
        expect(container.textContent).toContain(labels.workbook);
        expect(container.textContent).not.toContain(labels.selection);
        await act(async () => testBed.findReplaceService.changeFindScope(FindScope.SUBUNIT));
        expect(container.textContent).toContain(labels.selection);
    });

    it('shows only controls supported by the active provider', async () => {
        const testBed = createDialogTestBed({
            caseSensitive: true,
            matchesTheWholeWord: true,
            matchesTheWholeCell: false,
            findDirection: false,
            findScope: false,
            findBy: false,
        });

        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenReplaceDialogOperation.id);
        });
        const rendered = renderDialog(testBed.univer.__getInjector());
        root = rendered.root;
        container = rendered.container;

        expect(container.textContent).toContain(enUS['find-replace'].dialog['case-sensitive']);
        expect(container.textContent).toContain(enUS['find-replace'].dialog['match-the-whole-word']);
        expect(container.textContent).not.toContain(enUS['find-replace'].dialog['find-direction'].title);
        expect(container.textContent).not.toContain(enUS['find-replace'].dialog['match-the-whole-cell']);
    });

    it('replaces the selected result and then replaces all remaining results', async () => {
        const testBed = createDialogTestBed();
        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenReplaceDialogOperation.id);
        });

        const rendered = renderDialog(testBed.univer.__getInjector());
        root = rendered.root;
        container = rendered.container;

        await act(async () => {
            const inputs = getInputs(container!);
            setInputValue(inputs[0], 'apple');
            setInputValue(inputs[1], 'orange');
            getButton(container!, FIND_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();

        expect(readState(testBed.findReplaceService)).toMatchObject({ matchesCount: 3, matchesPosition: 1 });

        await act(async () => {
            getButton(container!, REPLACE_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();

        expect(testBed.provider.rows.map((row) => row.text)).toEqual(['orange', 'pineapple', 'Apple', 'banana']);

        await act(async () => {
            getButton(container!, REPLACE_ALL_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();

        expect(testBed.provider.rows.map((row) => row.text)).toEqual(['orange', 'orange', 'orange', 'banana']);
        expect((testBed.get(IMessageService) as unknown as { messages: Array<{ content: string }> }).messages.at(-1)?.content).toBe(testBed.get(LocaleService).t('find-replace.replace.all-success', '2'));
    });

    it('moves to the next result when finding the same replace dialog input again', async () => {
        const testBed = createDialogTestBed();
        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenReplaceDialogOperation.id);
        });

        const rendered = renderDialog(testBed.univer.__getInjector());
        root = rendered.root;
        container = rendered.container;

        await act(async () => {
            const inputs = getInputs(container!);
            setInputValue(inputs[0], 'apple');
            getButton(container!, FIND_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();

        expect(testBed.provider.queries).toHaveLength(1);
        expect(readCurrentMatch(testBed.findReplaceService)?.range).toEqual({ id: 'A1' });
        expect(readState(testBed.findReplaceService)).toMatchObject({ matchesCount: 3, matchesPosition: 1 });

        await act(async () => {
            getButton(container!, FIND_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();

        expect(testBed.provider.queries).toHaveLength(1);
        expect(readCurrentMatch(testBed.findReplaceService)?.range).toEqual({ id: 'A2' });
        expect(readState(testBed.findReplaceService)).toMatchObject({ matchesCount: 3, matchesPosition: 2 });
    });

    it('uses the replace dialog options when searching', async () => {
        const testBed = createDialogTestBed();
        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenReplaceDialogOperation.id);
        });

        const rendered = renderDialog(testBed.univer.__getInjector());
        root = rendered.root;
        container = rendered.container;

        await act(async () => {
            const inputs = getInputs(container!);
            setInputValue(inputs[0], 'Apple');
            const checkboxes = Array.from(container!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
            checkboxes.forEach((checkbox) => checkbox.dispatchEvent(new MouseEvent('click', { bubbles: true })));
            getButton(container!, FIND_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();

        expect(testBed.provider.queries.at(-1)).toMatchObject({
            findString: 'Apple',
            replaceRevealed: true,
            caseSensitive: true,
            matchesTheWholeCell: true,
        });
        expect(readState(testBed.findReplaceService)).toMatchObject({ matchesCount: 1, matchesPosition: 1 });
        expect(readCurrentMatch(testBed.findReplaceService)?.range).toEqual({ id: 'A3' });
    });

    it('reruns completed searches when case or whole-word matching changes', async () => {
        const testBed = createDialogTestBed({
            caseSensitive: true,
            matchesTheWholeWord: true,
            matchesTheWholeCell: false,
            findDirection: false,
            findScope: false,
            findBy: false,
        });
        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenReplaceDialogOperation.id);
        });

        const rendered = renderDialog(testBed.univer.__getInjector());
        root = rendered.root;
        container = rendered.container;
        const checkboxes = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

        await act(async () => {
            setInputValue(getInputs(container!)[0], 'apple');
            checkboxes.forEach((checkbox) => checkbox.dispatchEvent(new MouseEvent('click', { bubbles: true })));
        });
        expect(testBed.provider.queries).toHaveLength(0);

        await act(async () => {
            getButton(container!, FIND_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();
        expect(testBed.provider.queries).toHaveLength(1);

        await act(async () => {
            checkboxes[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();
        expect(testBed.provider.queries).toHaveLength(2);
        expect(testBed.provider.queries.at(-1)).toMatchObject({ caseSensitive: false, matchesTheWholeWord: true });

        await act(async () => {
            checkboxes[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();
        expect(testBed.provider.queries).toHaveLength(3);
        expect(testBed.provider.queries.at(-1)).toMatchObject({ caseSensitive: false, matchesTheWholeWord: false });

        await act(async () => {
            setInputValue(getInputs(container!)[0], 'kiwi');
            getButton(container!, FIND_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();
        expect(testBed.provider.queries).toHaveLength(4);
        expect(readState(testBed.findReplaceService)).toMatchObject({ matchesCount: 0, matchesPosition: 0 });

        await act(async () => {
            checkboxes[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();
        expect(testBed.provider.queries).toHaveLength(5);
        expect(testBed.provider.queries.at(-1)).toMatchObject({ findString: 'kiwi', caseSensitive: true });
    });

    it('warns and keeps replace actions disabled when a replace dialog search has no results', async () => {
        const testBed = createDialogTestBed();
        await act(async () => {
            testBed.commandService.syncExecuteCommand(OpenReplaceDialogOperation.id);
        });

        const rendered = renderDialog(testBed.univer.__getInjector());
        root = rendered.root;
        container = rendered.container;

        expect(getButton(container, FIND_LABEL).disabled).toBe(true);

        await act(async () => {
            const inputs = getInputs(container!);
            setInputValue(inputs[0], 'kiwi');
            setInputValue(inputs[1], 'orange');
            getButton(container!, FIND_LABEL).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await flushSearch();

        expect(testBed.provider.queries.at(-1)).toMatchObject({
            findString: 'kiwi',
            replaceRevealed: true,
        });
        expect(readState(testBed.findReplaceService)).toMatchObject({ matchesCount: 0, matchesPosition: 0 });
        expect(readCurrentMatch(testBed.findReplaceService)).toBeNull();
        expect((testBed.get(IMessageService) as unknown as { messages: Array<{ content: string }> }).messages.at(-1)?.content).toBe(enUS['find-replace'].dialog['no-match']);
        expect(getButton(container!, REPLACE_LABEL).disabled).toBe(true);
        expect(getButton(container!, REPLACE_ALL_LABEL).disabled).toBe(true);
        expect(testBed.provider.rows.map((row) => row.text)).toEqual(INITIAL_ROWS.map((row) => row.text));
    });
});

function readState(findReplaceService: IFindReplaceService): IObservedFindState {
    let value!: IObservedFindState;
    const subscription = findReplaceService.state$.subscribe((state) => {
        value = state;
    });
    subscription.unsubscribe();
    return value;
}

function readCurrentMatch(findReplaceService: IFindReplaceService): FindMatch | null {
    let value: FindMatch | null = null;
    const subscription = findReplaceService.currentMatch$.subscribe((match) => {
        value = match == null ? null : match as FindMatch;
    });
    subscription.unsubscribe();
    return value;
}
