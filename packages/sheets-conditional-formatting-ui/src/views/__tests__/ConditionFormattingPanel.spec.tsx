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

import type { IRange, Workbook } from '@univerjs/core';
import type { IConditionFormattingRule } from '@univerjs/sheets-conditional-formatting';
import type { Root } from 'react-dom/client';
import {
    BooleanNumber,
    createIdentifier,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { LexerTreeBuilder } from '@univerjs/engine-formula';
import { IRenderManagerService } from '@univerjs/engine-render';
import { SetWorksheetActiveOperation } from '@univerjs/sheets';
import {
    AddCfCommand,
    CFNumberOperator,
    CFRuleType,
    CFSubRuleType,
    createDefaultRule,
    SetCfCommand,
} from '@univerjs/sheets-conditional-formatting';
import { IMarkSelectionService } from '@univerjs/sheets-ui';
import { IDialogService, IShortcutService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { of } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';
import { createCfUiTestBed } from '../../__tests__/create-cf-ui-test-bed';
import { ConditionFormattingPanel } from '../ConditionFormattingPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACTIVE_RANGE: IRange = {
    startRow: 0,
    endRow: 0,
    startColumn: 0,
    endColumn: 0,
};

const IEditorService = createIdentifier<TestEditorService>('univer.editor.service');
const IDescriptionService = createIdentifier<TestDescriptionService>('formula.description-service');

class TestEditorService {
    register() {
        return { dispose() {} };
    }

    getEditor() {
        return undefined;
    }

    getFocusId() {
        return undefined;
    }

    focus(): void {}

    blur(): void {}
}

class TestRenderManagerService {
    getRenderUnitById() {
        return undefined;
    }
}

class TestShortcutService {
    registerShortcut() {
        return { dispose() {} };
    }
}

class TestMarkSelectionService {
    addShape() {
        return 'shape-id';
    }

    removeShape(): void {}
}

class TestDescriptionService {
    hasDefinedNameDescription() {
        return false;
    }
}

class TestDialogService {
    open() {
        return { dispose: () => {} };
    }

    close(): void {}

    closeAll(): void {}

    getDialogs$() {
        return of([]);
    }
}

function createNumberHighlightRule(cfId: string, value: number): IConditionFormattingRule {
    return {
        cfId,
        ranges: [ACTIVE_RANGE],
        stopIfTrue: false,
        rule: {
            type: CFRuleType.highlightCell,
            subType: CFSubRuleType.number,
            operator: CFNumberOperator.greaterThan,
            value,
            style: {
                bl: BooleanNumber.TRUE,
            },
        },
    };
}

function createPanelTestBed() {
    const testBed = createCfUiTestBed();
    testBed.injector.add([IEditorService, { useClass: TestEditorService as never }]);
    testBed.injector.add([IRenderManagerService, { useClass: TestRenderManagerService as never }]);
    testBed.injector.add([IShortcutService, { useClass: TestShortcutService as never }]);
    testBed.injector.add([IMarkSelectionService, { useClass: TestMarkSelectionService as never }]);
    testBed.injector.add([IDescriptionService, { useClass: TestDescriptionService as never }]);
    testBed.injector.add([IDialogService, { useClass: TestDialogService }]);
    testBed.injector.add([LexerTreeBuilder]);
    testBed.commandService.registerCommand(AddCfCommand);
    testBed.commandService.registerCommand(SetCfCommand);
    testBed.commandService.registerCommand(SetWorksheetActiveOperation);
    testBed.get(LocaleService).load({
        [LocaleType.ZH_CN]: {
            'sheets-conditional-formatting-ui': {
                panel: {
                    managerRuleSelect: 'Show {0}',
                    workSheet: 'Worksheet',
                    selectedRange: 'Selected range',
                    createRule: 'Create rule',
                    clear: 'Clear rules',
                    range: 'Range',
                    styleType: 'Style type',
                    styleRule: 'Style rule',
                    submit: 'Submit',
                    cancel: 'Cancel',
                    stopIfTrue: 'Stop If True',
                },
                operator: {
                    containsText: 'Contains text',
                    notContainsText: 'Does not contain text',
                    beginsWith: 'Begins with',
                    endsWith: 'Ends with',
                    equal: 'Equals',
                    notEqual: 'Does not equal',
                    containsBlanks: 'Contains blanks',
                    notContainsBlanks: 'Does not contain blanks',
                    containsErrors: 'Contains errors',
                    notContainsErrors: 'Does not contain errors',
                    between: 'Between',
                    notBetween: 'Not between',
                    greaterThan: 'Greater than',
                    greaterThanOrEqual: 'Greater than or equal',
                    lessThan: 'Less than',
                    lessThanOrEqual: 'Less than or equal',
                },
                subRuleType: {
                    text: 'Text',
                    number: 'Number',
                    timePeriod: 'Date',
                    duplicateValues: 'Duplicate values',
                    uniqueValues: 'Unique values',
                },
                ruleType: {
                    highlightCell: 'Highlight cell',
                    dataBar: 'Data bar',
                    colorScale: 'Color scale',
                    iconSet: 'Icon set',
                },
                preview: {
                    describe: {
                        greaterThan: 'Greater than {0}',
                        containsText: 'Contains {0}',
                    },
                },
                errorMessage: {
                    notBlank: 'Required',
                    rangeError: 'Select a range',
                },
            },
        },
    });
    testBed.get(LocaleService).setLocale(LocaleType.ZH_CN);
    testBed.get(LocaleService).setDirection('ltr');
    testBed.setSelection(ACTIVE_RANGE);

    return testBed;
}

function writeInput(input: HTMLInputElement, value: string) {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    valueSetter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

function clickButton(container: HTMLElement, text: string) {
    const button = Array.from(container.querySelectorAll('button'))
        .find((item) => item.textContent === text) as HTMLButtonElement | undefined;
    if (!button) {
        throw new Error(`Button was not rendered: ${text}`);
    }
    button.click();
}

describe('ConditionFormattingPanel and RuleEdit', () => {
    let root: Root | undefined;
    let container: HTMLDivElement | undefined;
    let currentTestBed: ReturnType<typeof createPanelTestBed> | undefined;

    afterEach(() => {
        act(() => {
            root?.unmount();
        });
        container?.remove();
        currentTestBed?.univer.dispose();
        root = undefined;
        container = undefined;
        currentTestBed = undefined;
    });

    it.each([false, true])('adds a text highlight rule with stopIfTrue=%s only after submission', async (stopIfTrue) => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        let editorExitRequests = 0;

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <ConditionFormattingPanel
                        rule={createDefaultRule()}
                        onEditorExit={() => {
                            editorExitRequests += 1;
                        }}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        const textInput = container.querySelector('input[type="text"]') as HTMLInputElement;
        const stopCheckbox = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
            .find((input) => input.closest('label')?.textContent === 'Stop If True');
        expect(stopCheckbox?.checked).toBe(false);

        await act(async () => {
            writeInput(textInput, 'overdue');
            if (stopIfTrue) {
                stopCheckbox!.click();
            }
            await Promise.resolve();
        });

        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId) ?? []).toEqual([]);

        await act(async () => {
            clickButton(container!, 'Submit');
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)).toEqual([
            expect.objectContaining({
                ranges: [expect.objectContaining(ACTIVE_RANGE)],
                stopIfTrue,
                rule: expect.objectContaining({
                    type: CFRuleType.highlightCell,
                    subType: CFSubRuleType.text,
                    value: 'overdue',
                }),
            }),
        ]);
        expect(editorExitRequests).toBe(1);
        expect(container.textContent).toContain('Show');
    });

    it('keeps the rule editor open and does not add a rule when the required condition input is empty', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        let editorExitRequests = 0;

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <ConditionFormattingPanel
                        rule={createDefaultRule()}
                        onEditorExit={() => {
                            editorExitRequests += 1;
                        }}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await act(async () => {
            clickButton(container!, 'Submit');
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId) ?? []).toEqual([]);
        expect(editorExitRequests).toBe(0);
        expect(container.textContent).toContain('Style rule');
    });

    it('saves changes to an existing number highlight rule without replacing its identity', async () => {
        currentTestBed = createPanelTestBed();
        const originalRule = {
            ...createNumberHighlightRule('cf-active', 10),
            stopIfTrue: true,
        };
        await currentTestBed.commandService.executeCommand(AddCfCommand.id, {
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            rule: originalRule,
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        let editorExitRequests = 0;

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <ConditionFormattingPanel
                        rule={originalRule}
                        onEditorExit={() => {
                            editorExitRequests += 1;
                        }}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        const numberInput = Array.from(container.querySelectorAll('input'))
            .find((input) => input.value === '10') as HTMLInputElement | undefined;
        if (!numberInput) {
            throw new Error('Number condition input was not rendered');
        }
        const stopCheckbox = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
            .find((input) => input.closest('label')?.textContent === 'Stop If True');
        expect(stopCheckbox?.checked).toBe(true);

        await act(async () => {
            writeInput(numberInput, '25');
            stopCheckbox!.click();
            await Promise.resolve();
        });

        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)?.[0]).toEqual(originalRule);

        await act(async () => {
            clickButton(container!, 'Submit');
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)).toEqual([
            expect.objectContaining({
                cfId: 'cf-active',
                ranges: [expect.objectContaining(ACTIVE_RANGE)],
                stopIfTrue: false,
                rule: expect.objectContaining({
                    type: CFRuleType.highlightCell,
                    subType: CFSubRuleType.number,
                    operator: CFNumberOperator.greaterThan,
                    value: 25,
                }),
            }),
        ]);
        expect(editorExitRequests).toBe(1);
        expect(container.textContent).toContain('Show');
        expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);

        await act(async () => {
            expect(await currentTestBed!.commandService.executeCommand(UndoCommand.id)).toBe(true);
            await new Promise((resolve) => setTimeout(resolve, 32));
        });
        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)?.[0]).toEqual(originalRule);
        expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);

        await act(async () => {
            expect(await currentTestBed!.commandService.executeCommand(RedoCommand.id)).toBe(true);
            await new Promise((resolve) => setTimeout(resolve, 32));
        });
        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)?.[0]).toEqual(
            expect.objectContaining({ stopIfTrue: false, rule: expect.objectContaining({ value: 25 }) })
        );
        expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
    });

    it.each([
        ['Data bar', CFRuleType.dataBar],
        ['Color scale', CFRuleType.colorScale],
        ['Icon set', CFRuleType.iconSet],
    ])('hides stopIfTrue when converting a highlight rule to %s and clears it on submission', async (optionText, type) => {
        currentTestBed = createPanelTestBed();
        const originalRule = { ...createNumberHighlightRule('cf-active', 10), stopIfTrue: true };
        await currentTestBed.commandService.executeCommand(AddCfCommand.id, {
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            rule: originalRule,
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <ConditionFormattingPanel rule={originalRule} />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        await act(async () => {
            container!.querySelector('[data-u-comp="select"]')!
                .dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
            await Promise.resolve();
        });
        const option = Array.from(document.querySelectorAll('[data-slot="dropdown-menu-radio-item"]'))
            .find((element) => element.textContent === optionText)!;
        expect(option).toBeDefined();
        await act(async () => {
            option.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await Promise.resolve();
        });

        expect(container.textContent).not.toContain('Stop If True');
        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)?.[0]).toEqual(originalRule);
        await act(async () => {
            clickButton(container!, 'Submit');
            await Promise.resolve();
        });
        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)?.[0]).toEqual(
            expect.objectContaining({ stopIfTrue: false, rule: expect.objectContaining({ type }) })
        );
        expect(container.textContent).toContain('Show');
        expect(container.textContent).not.toContain('Stop If True');
    });

    it.each([true, false])('returns to the manager without saving with an editor-exit callback: %s', async (withCallback) => {
        currentTestBed = createPanelTestBed();
        await currentTestBed.commandService.executeCommand(AddCfCommand.id, {
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            rule: createNumberHighlightRule('cf-active', 10),
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        let editorExitRequests = 0;
        const onEditorExit = withCallback
            ? () => {
                editorExitRequests += 1;
            }
            : undefined;

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <ConditionFormattingPanel onEditorExit={onEditorExit} />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        const rangeText = Array.from(container.querySelectorAll('div'))
            .find((element) => element.textContent === 'A1');
        const ruleRow = rangeText?.parentElement?.parentElement as HTMLElement | undefined;
        if (!ruleRow) {
            throw new Error('Worksheet rule row was not rendered');
        }

        await act(async () => {
            ruleRow.click();
            await Promise.resolve();
        });

        expect(container.textContent).toContain('Range');
        expect(container.textContent).toContain('Style type');
        expect(editorExitRequests).toBe(0);

        await act(async () => {
            const stopCheckbox = Array.from(container!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
                .find((input) => input.closest('label')?.textContent === 'Stop If True');
            stopCheckbox!.click();
            await Promise.resolve();
        });

        await act(async () => {
            clickButton(container!, 'Cancel');
            await Promise.resolve();
        });

        expect(container.textContent).toContain('Show');
        expect(container.textContent).toContain('A1');
        expect(editorExitRequests).toBe(withCallback ? 1 : 0);
        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)).toEqual([
            expect.objectContaining({
                cfId: 'cf-active',
                stopIfTrue: false,
                rule: expect.objectContaining({
                    type: CFRuleType.highlightCell,
                    subType: CFSubRuleType.number,
                    value: 10,
                }),
            }),
        ]);
    });

    it('cancels rule editing when switching to another worksheet without saving in-progress changes', async () => {
        currentTestBed = createPanelTestBed();
        const workbook = currentTestBed.get(IUniverInstanceService).getUnit<Workbook>(currentTestBed.unitId)!;
        const targetId = 'sheet2';
        workbook.addWorksheet(targetId, 1, { id: targetId, name: 'Sheet2' });
        const originalRule = createNumberHighlightRule('cf-active', 10);
        await currentTestBed.commandService.executeCommand(AddCfCommand.id, {
            unitId: currentTestBed.unitId,
            subUnitId: currentTestBed.subUnitId,
            rule: originalRule,
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        let editorExitRequests = 0;

        await act(async () => {
            root!.render(
                <RediContext.Provider value={{ injector: currentTestBed!.injector }}>
                    <ConditionFormattingPanel
                        rule={originalRule}
                        onEditorExit={() => {
                            editorExitRequests += 1;
                        }}
                    />
                </RediContext.Provider>
            );
            await Promise.resolve();
        });

        const numberInput = Array.from(container.querySelectorAll('input'))
            .find((input) => input.value === '10') as HTMLInputElement | undefined;
        if (!numberInput) {
            throw new Error('Number condition input was not rendered');
        }

        await act(async () => {
            writeInput(numberInput, '99');
            await Promise.resolve();
        });

        await act(async () => {
            await currentTestBed!.commandService.executeCommand(SetWorksheetActiveOperation.id, {
                unitId: currentTestBed!.unitId,
                subUnitId: targetId,
            });
            await Promise.resolve();
        });

        expect(workbook.getActiveSheet().getSheetId()).toBe(targetId);
        expect(editorExitRequests).toBe(1);
        expect(container.textContent).toContain('Show');
        expect(currentTestBed.ruleModel.getSubunitRules(currentTestBed.unitId, currentTestBed.subUnitId)).toEqual([
            expect.objectContaining({
                cfId: 'cf-active',
                rule: expect.objectContaining({
                    type: CFRuleType.highlightCell,
                    subType: CFSubRuleType.number,
                    value: 10,
                }),
            }),
        ]);
    });
});
