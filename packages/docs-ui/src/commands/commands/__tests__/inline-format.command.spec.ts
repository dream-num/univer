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
    DocumentDataModel,
    ICommand,
    IDocumentBody,
    IDocumentData,
    Injector,
    ITextStyle,
    Univer,
} from '@univerjs/core';
import type { ITextRangeWithStyle } from '@univerjs/engine-render';
import {
    BaselineOffset,
    BooleanNumber,
    createInternalEditorID,
    DOC_RANGE_TYPE,
    ICommandService,
    IUniverInstanceService,
    RedoCommand,
    TextDecoration,
    ThemeColorType,
    Tools,
    UndoCommand,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocSelectionManagerService,
    InsertTextCommand,
    RichTextEditingMutation,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocMenuStyleService } from '../../../services/doc-menu-style.service';
import {
    getStyleInTextRange,
    getTextRangeStyleInfo,
    ResetInlineFormatTextBackgroundColorCommand,
    ResetInlineFormatTextColorCommand,
    SetInlineFormatBoldCommand,
    SetInlineFormatCommand,
    SetInlineFormatFontFamilyCommand,
    SetInlineFormatFontSizeCommand,
    SetInlineFormatItalicCommand,
    SetInlineFormatStrikethroughCommand,
    SetInlineFormatSubscriptCommand,
    SetInlineFormatSuperscriptCommand,
    SetInlineFormatTextBackgroundColorCommand,
    SetInlineFormatTextColorCommand,
    SetInlineFormatTextFillCommand,
    SetInlineFormatUnderlineCommand,
} from '../inline-format.command';
import { InsertSpecialCharacterCommand } from '../insert-special-character.command';
import { createCommandTestBed } from './create-command-test-bed';

describe('getStyleInTextRange', () => {
    it('distinguishes a mixed line type from a partly underlined selection', () => {
        const body: IDocumentBody = {
            dataStream: 'abc\r\n',
            textRuns: [
                { st: 0, ed: 1, ts: { ul: { s: BooleanNumber.TRUE } } },
                { st: 1, ed: 2, ts: { ul: { s: BooleanNumber.TRUE, t: TextDecoration.DOUBLE } } },
            ],
        };
        expect(getTextRangeStyleInfo(body, { startOffset: 0, endOffset: 2, collapsed: false }, {}))
            .toMatchObject({ style: { ul: { s: BooleanNumber.TRUE } }, mixedUnderline: true });
        expect(getStyleInTextRange(body, { startOffset: 0, endOffset: 3, collapsed: false }, {}).ul).toBeUndefined();
    });

    it('reports the empty paragraph mark style instead of the preceding paragraph in the toolbar', () => {
        const body: IDocumentBody = {
            dataStream: 'A\r\r\n',
            textRuns: [{ st: 0, ed: 2, ts: { cl: { rgb: '#ff0000' }, fs: 14, bl: 1 } }],
            paragraphs: [
                { paragraphId: 'first', startIndex: 1 },
                { paragraphId: 'empty', startIndex: 2, paragraphStyle: { paragraphMarkTextStyle: { cl: { rgb: '#008000' }, fs: 26 } } },
            ],
        };
        expect(getStyleInTextRange(body, { startOffset: 2, endOffset: 2, collapsed: true }, {}))
            .toEqual({ cl: { rgb: '#008000' }, fs: 26 });
    });

    it('reads an expanded selection without cloning unrelated text runs', () => {
        const body = {
            dataStream: 'x'.repeat(10_000),
            textRuns: Array.from({ length: 1_000 }, (_value, index) => ({
                st: index * 10,
                ed: index * 10 + 5,
                ts: { fs: 10 + index % 3 },
            })),
        } satisfies IDocumentBody;
        const range = {
            startOffset: 5_001,
            endOffset: 5_004,
            collapsed: false,
        } satisfies ITextRangeWithStyle;
        const cloneSpy = vi.spyOn(Tools, 'deepClone');

        expect(getStyleInTextRange(body, range, {})).toMatchObject({ fs: 12 });
        expect(cloneSpy.mock.calls.length).toBeLessThan(10);

        cloneSpy.mockRestore();
    });
    it('reads the East Asian font family for a CJK selection', () => {
        const body: IDocumentBody = {
            dataStream: '原料药ABC\r\n',
            textRuns: [
                { st: 0, ed: 3, ts: { ff: 'Times New Roman', eastAsiaFontFamily: '宋体', fs: 18 } },
                { st: 3, ed: 6, ts: { ff: 'Arial', fs: 18 } },
            ],
            paragraphs: [{ paragraphId: 'cjk', startIndex: 8 }],
        };
        const range = { startOffset: 0, endOffset: 3, collapsed: false } satisfies ITextRangeWithStyle;

        const style = getStyleInTextRange(body, range, {});

        // The font selector shows eastAsiaFontFamily for CJK text instead of the Latin `ff` slot.
        expect(style.ff).toBe('Times New Roman');
        expect(style.eastAsiaFontFamily).toBe('宋体');
        expect(style.fs).toBe(18);
    });
});

describe('Test inline format commands', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;

    function getFormatValueAt(key: keyof ITextStyle, pos: number) {
        const univerInstanceService = get(IUniverInstanceService);
        const docsModel = univerInstanceService.getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC);

        if (docsModel?.getBody()?.textRuns == null) {
            return;
        }

        for (const textRun of docsModel.getBody()?.textRuns ?? []) {
            const { st, ed, ts = {} } = textRun;

            if (st <= pos && ed >= pos) {
                return ts[key];
            }
        }
    }

    beforeEach(() => {
        const testBed = createCommandTestBed();
        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        commandService.registerCommand(SetInlineFormatCommand);
        commandService.registerCommand(SetInlineFormatBoldCommand);
        commandService.registerCommand(SetInlineFormatItalicCommand);
        commandService.registerCommand(SetInlineFormatUnderlineCommand);
        commandService.registerCommand(SetInlineFormatStrikethroughCommand);
        commandService.registerCommand(SetInlineFormatSubscriptCommand);
        commandService.registerCommand(SetInlineFormatSuperscriptCommand);
        commandService.registerCommand(SetInlineFormatFontFamilyCommand);
        commandService.registerCommand(SetInlineFormatFontSizeCommand);
        commandService.registerCommand(SetInlineFormatTextColorCommand);
        commandService.registerCommand(SetInlineFormatTextFillCommand);
        commandService.registerCommand(SetInlineFormatTextBackgroundColorCommand);
        commandService.registerCommand(ResetInlineFormatTextColorCommand);
        commandService.registerCommand(ResetInlineFormatTextBackgroundColorCommand);
        commandService.registerCommand(SetTextSelectionsOperation);
        commandService.registerCommand(RichTextEditingMutation as unknown as ICommand);

        const selectionManager = get(DocSelectionManagerService);

        selectionManager.__TEST_ONLY_setCurrentSelection({
            unitId: 'test-doc',
            subUnitId: 'test-doc',
        });

        selectionManager.__TEST_ONLY_add([
            {
                startOffset: 0,
                endOffset: 5,
                collapsed: false,
                isActive: true,
            },
        ]);

        selectionManager.__TEST_ONLY_add([
            {
                startOffset: 20,
                endOffset: 30,
                collapsed: false,
            },
        ]);
    });

    afterEach(() => univer.dispose());

    describe('Public inline format wrapper commands', () => {
        it('applies document text styles through the menu command wrappers', async () => {
            let appliedCommandCount = 0;

            try {
                await commandService.executeCommand(SetInlineFormatBoldCommand.id);
                appliedCommandCount++;
                await commandService.executeCommand(SetInlineFormatItalicCommand.id);
                appliedCommandCount++;
                await commandService.executeCommand(SetInlineFormatUnderlineCommand.id);
                appliedCommandCount++;
                await commandService.executeCommand(SetInlineFormatStrikethroughCommand.id);
                appliedCommandCount++;

                expect(getFormatValueAt('bl', 1)).toBe(BooleanNumber.TRUE);
                expect(getFormatValueAt('it', 1)).toBe(BooleanNumber.TRUE);
                expect(getFormatValueAt('ul', 1)).toStrictEqual({ s: BooleanNumber.TRUE });
                expect(getFormatValueAt('st', 1)).toStrictEqual({ s: BooleanNumber.TRUE });

                await commandService.executeCommand(SetInlineFormatSubscriptCommand.id);
                appliedCommandCount++;
                expect(getFormatValueAt('va', 1)).toBe(BaselineOffset.SUBSCRIPT);

                await commandService.executeCommand(SetInlineFormatSuperscriptCommand.id);
                appliedCommandCount++;
                expect(getFormatValueAt('va', 1)).toBe(BaselineOffset.SUPERSCRIPT);

                await commandService.executeCommand(SetInlineFormatSuperscriptCommand.id);
                appliedCommandCount++;
                expect(getFormatValueAt('va', 1)).toBe(BaselineOffset.NORMAL);

                await commandService.executeCommand(SetInlineFormatFontFamilyCommand.id, { value: 'Inter' });
                appliedCommandCount++;
                await commandService.executeCommand(SetInlineFormatFontSizeCommand.id, { value: 32 });
                appliedCommandCount++;
                expect(getFormatValueAt('ff', 1)).toBe('Inter');
                expect(getFormatValueAt('fs', 1)).toBe(32);

                await commandService.executeCommand(SetInlineFormatTextColorCommand.id, { value: '#224466' });
                appliedCommandCount++;
                await commandService.executeCommand(SetInlineFormatTextBackgroundColorCommand.id, { value: '#ffeeaa' });
                appliedCommandCount++;
                expect(getFormatValueAt('cl', 1)).toStrictEqual({ rgb: '#224466' });
                expect(getFormatValueAt('bg', 1)).toStrictEqual({ rgb: '#ffeeaa' });

                await commandService.executeCommand(ResetInlineFormatTextColorCommand.id);
                appliedCommandCount++;
                await commandService.executeCommand(ResetInlineFormatTextBackgroundColorCommand.id);
                appliedCommandCount++;
                expect(getFormatValueAt('cl', 1)).toStrictEqual({ rgb: null });
                expect(getFormatValueAt('bg', 1)).toStrictEqual({ rgb: null });

                await commandService.executeCommand(SetInlineFormatTextFillCommand.id, {
                    value: {
                        textFill: {
                            type: 'solid',
                            color: '#445566',
                            opacity: 0.8,
                        },
                    },
                });
                appliedCommandCount++;
                expect(getFormatValueAt('textFill', 1)).toStrictEqual({
                    type: 'solid',
                    color: '#445566',
                    opacity: 0.8,
                });
            } finally {
                for (let i = 0; i < appliedCommandCount; i++) {
                    await commandService.executeCommand(UndoCommand.id);
                }
            }
        });
    });

    it.each(['', 'header', 'footer'])('formats initially plain text in segment %j and restores styles through undo/redo', async (segmentId) => {
        const plainBody = (): IDocumentBody => ({
            dataStream: 'Plain text\r\n',
            textRuns: [],
            paragraphs: [{ paragraphId: 'plain', startIndex: 10 }],
        });
        const unitId = 'plain-format-doc';
        const document = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: unitId,
            body: plainBody(),
            headers: { header: { headerId: 'header', body: plainBody() } },
            footers: { footer: { footerId: 'footer', body: plainBody() } },
        });
        get(IUniverInstanceService).focusUnit(unitId);
        const selections = get(DocSelectionManagerService);
        selections.__TEST_ONLY_setCurrentSelection({ unitId, subUnitId: unitId });
        selections.__TEST_ONLY_add([{ startOffset: 6, endOffset: 10, collapsed: false, isActive: true, segmentId }]);

        await commandService.executeCommand(SetInlineFormatBoldCommand.id);
        await commandService.executeCommand(SetInlineFormatFontSizeCommand.id, { value: 20 });
        const formattedBody = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
        expect(formattedBody?.textRuns).toEqual([{ st: 6, ed: 10, ts: { bl: BooleanNumber.TRUE, fs: 20 } }]);
        for (const other of ['', 'header', 'footer'].filter((id) => id !== segmentId)) {
            expect(document.getSelfOrHeaderFooterModel(other)?.getBody()?.textRuns).toEqual([]);
        }
        const snapshot = Tools.deepClone(document.getSnapshot());
        await commandService.executeCommand(UndoCommand.id);
        expect(document.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.textRuns)
            .toEqual([{ st: 6, ed: 10, ts: { bl: BooleanNumber.TRUE } }]);
        await commandService.executeCommand(RedoCommand.id);
        expect(document.getSnapshot()).toEqual(snapshot);
    });

    it('keeps retained typing style when toggling bold at a collapsed caret without a document mutation', async () => {
        const selections = get(DocSelectionManagerService);
        selections.replaceSelectionInfoWithoutRefresh({
            ...selections.getSelectionInfo()!,
            textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, isActive: true }],
            rectRanges: [],
        });
        const menuStyle = get(DocMenuStyleService);
        const retainedStyle = { cl: { rgb: '#0000ff' }, fs: 20, bl: 0 as const, it: 1 as const, ul: { s: 1 as const } };
        menuStyle.setStyleCache(retainedStyle);
        const mutations: string[] = [];
        const listener = commandService.onCommandExecuted((command) => {
            if (command.id === RichTextEditingMutation.id) mutations.push(command.id);
        });

        try {
            expect(await commandService.executeCommand(SetInlineFormatBoldCommand.id)).toBe(true);
            expect(menuStyle.getStyleCache()).toEqual({ ...retainedStyle, bl: 1 });
            expect(await commandService.executeCommand(SetInlineFormatBoldCommand.id)).toBe(true);
            expect(menuStyle.getStyleCache()).toEqual(retainedStyle);
            expect(mutations).toEqual([]);
        } finally {
            listener.dispose();
        }
    });

    describe('Set Bold by SetInlineFormatCommand', () => {
        it('Should change text in range(0, 5) to bold', async () => {
            expect(getFormatValueAt('bl', 1)).toBe(BooleanNumber.FALSE);
            expect(getFormatValueAt('bl', 21)).toBe(BooleanNumber.FALSE);
            expect(getFormatValueAt('bl', 25)).toBe(BooleanNumber.TRUE);

            const commandParams = {
                segmentId: '',
                preCommandId: SetInlineFormatBoldCommand.id,
            };

            await commandService.executeCommand(SetInlineFormatCommand.id, commandParams);

            expect(getFormatValueAt('bl', 1)).toBe(BooleanNumber.TRUE);
            expect(getFormatValueAt('bl', 21)).toBe(BooleanNumber.TRUE);
            expect(getFormatValueAt('bl', 25)).toBe(BooleanNumber.TRUE);

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('bl', 1)).toBe(BooleanNumber.FALSE);
            expect(getFormatValueAt('bl', 21)).toBe(BooleanNumber.FALSE);
            expect(getFormatValueAt('bl', 25)).toBe(BooleanNumber.TRUE);

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('bl', 1)).toBe(BooleanNumber.TRUE);
            expect(getFormatValueAt('bl', 21)).toBe(BooleanNumber.TRUE);
            expect(getFormatValueAt('bl', 25)).toBe(BooleanNumber.TRUE);
        });

        it('formats text ranges without applying stale table rect ranges', async () => {
            const selectionManager = get(DocSelectionManagerService);
            selectionManager.__replaceTextRangesWithNoRefresh({
                textRanges: [{
                    startOffset: 0,
                    endOffset: 5,
                    collapsed: false,
                    isActive: true,
                    rangeType: DOC_RANGE_TYPE.TEXT,
                }],
                rectRanges: [{
                    startOffset: 20,
                    endOffset: 30,
                    collapsed: false,
                    rangeType: DOC_RANGE_TYPE.RECT,
                    tableId: 'table-1',
                    startRow: 0,
                    endRow: 0,
                    startColumn: 0,
                    endColumn: 0,
                }],
                segmentId: '',
                segmentPage: -1,
                isEditing: true,
                style: {},
            } as never, {
                unitId: 'test-doc',
                subUnitId: 'test-doc',
            });

            expect(getFormatValueAt('ff', 1)).toBe(undefined);
            expect(getFormatValueAt('ff', 21)).toBe(undefined);

            await commandService.executeCommand(SetInlineFormatCommand.id, {
                segmentId: '',
                preCommandId: SetInlineFormatFontFamilyCommand.id,
                value: 'Arial',
            });

            expect(getFormatValueAt('ff', 1)).toBe('Arial');
            expect(getFormatValueAt('ff', 21)).toBe(undefined);

            await commandService.executeCommand(UndoCommand.id);
        });
    });

    describe('Set Italic by SetInlineFormatCommand', () => {
        it('Should change text in range(0, 5) to italic', async () => {
            expect(getFormatValueAt('it', 1)).toBe(undefined);

            const commandParams = {
                segmentId: '',
                preCommandId: SetInlineFormatItalicCommand.id,
            };

            await commandService.executeCommand(SetInlineFormatCommand.id, commandParams);

            expect(getFormatValueAt('it', 1)).toBe(BooleanNumber.TRUE);

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('it', 1)).toBe(undefined);

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('it', 1)).toBe(BooleanNumber.TRUE);
        });
    });

    describe('Set Underline by SetInlineFormatCommand', () => {
        it('changes the line type across differently formatted runs and restores them on undo', async () => {
            const unitId = 'underline-styles';
            const colored = { s: BooleanNumber.TRUE, t: TextDecoration.SINGLE, c: BooleanNumber.FALSE, cl: { rgb: '#225588' } };
            const document = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
                id: unitId,
                body: {
                    dataStream: 'abcdef\r\n',
                    textRuns: [{ st: 2, ed: 4, ts: { ul: colored } }],
                    paragraphs: [{ startIndex: 6, paragraphId: 'underline' }],
                },
            });
            get(IUniverInstanceService).focusUnit(unitId);
            const selections = get(DocSelectionManagerService);
            selections.__TEST_ONLY_setCurrentSelection({ unitId, subUnitId: unitId });
            selections.__TEST_ONLY_add([{ startOffset: 1, endOffset: 5, collapsed: false, isActive: true }]);

            const double = { s: BooleanNumber.TRUE, t: TextDecoration.DOUBLE };
            const runs = [
                { st: 1, ed: 2, ts: { ul: double } },
                { st: 2, ed: 4, ts: { ul: { ...colored, t: TextDecoration.DOUBLE } } },
                { st: 4, ed: 5, ts: { ul: double } },
            ];
            await commandService.executeCommand(SetInlineFormatUnderlineCommand.id, { underlineType: TextDecoration.DOUBLE });
            expect(document.getBody()?.textRuns).toEqual(runs);
            await commandService.executeCommand(UndoCommand.id);
            expect(document.getBody()?.textRuns).toEqual([{ st: 2, ed: 4, ts: { ul: colored } }]);
            await commandService.executeCommand(RedoCommand.id);
            expect(document.getBody()?.textRuns).toEqual(runs);
            await commandService.executeCommand(SetInlineFormatUnderlineCommand.id);
            expect(document.getBody()?.textRuns?.every((run) => run.ts?.ul?.s === BooleanNumber.FALSE)).toBe(true);
        });

        it('uses the last selected line type for new text at the caret', async () => {
            const selections = get(DocSelectionManagerService);
            selections.replaceSelectionInfoWithoutRefresh({
                ...selections.getSelectionInfo()!,
                textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, isActive: true }],
                rectRanges: [],
            });
            commandService.registerCommand(InsertSpecialCharacterCommand);
            commandService.registerCommand(InsertTextCommand);
            await commandService.executeCommand(SetInlineFormatUnderlineCommand.id, { underlineType: TextDecoration.DOUBLE });
            await commandService.executeCommand(SetInlineFormatUnderlineCommand.id, { underlineType: TextDecoration.WAVE });
            await commandService.executeCommand(InsertSpecialCharacterCommand.id, { value: 'ab' });
            expect(getFormatValueAt('ul', 4)).toEqual({ s: BooleanNumber.TRUE, t: TextDecoration.WAVE });
            expect(getFormatValueAt('ul', 2)).toBeUndefined();
            expect(getFormatValueAt('ul', 6)).toBeUndefined();
            await commandService.executeCommand(UndoCommand.id);
        });

        it('Should change text in range(0, 5) to underline', async () => {
            expect(getFormatValueAt('ul', 1)).toBe(undefined);

            const commandParams = {
                segmentId: '',
                preCommandId: SetInlineFormatUnderlineCommand.id,
            };

            await commandService.executeCommand(SetInlineFormatCommand.id, commandParams);

            expect(getFormatValueAt('ul', 1)).toStrictEqual({ s: BooleanNumber.TRUE });

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('ul', 1)).toStrictEqual(undefined);

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('ul', 1)).toStrictEqual({ s: BooleanNumber.TRUE });
        });
    });

    describe('Set Strickthrough by SetInlineFormatCommand', () => {
        it('Should change text in range(0, 5) to stroke', async () => {
            expect(getFormatValueAt('st', 1)).toBe(undefined);

            const commandParams = {
                segmentId: '',
                preCommandId: SetInlineFormatStrikethroughCommand.id,
            };

            await commandService.executeCommand(SetInlineFormatCommand.id, commandParams);

            expect(getFormatValueAt('st', 1)).toStrictEqual({ s: BooleanNumber.TRUE });

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('st', 1)).toStrictEqual(undefined);

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('st', 1)).toStrictEqual({ s: BooleanNumber.TRUE });
        });
    });

    describe('Set FontFamily by SetInlineFormatCommand', () => {
        it('Should change text in range(0, 5) to Arial', async () => {
            expect(getFormatValueAt('ff', 1)).toBe(undefined);

            const commandParams = {
                segmentId: '',
                preCommandId: SetInlineFormatFontFamilyCommand.id,
                value: 'Arial',
            };

            await commandService.executeCommand(SetInlineFormatCommand.id, commandParams);

            expect(getFormatValueAt('ff', 1)).toBe('Arial');

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('ff', 1)).toBe(undefined);

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('ff', 1)).toBe('Arial');
        });
    });

    describe('Set FontSize by SetInlineFormatCommand', () => {
        it('Should change text in range(0, 5) to 28', async () => {
            expect(getFormatValueAt('fs', 1)).toBe(24);

            const commandParams = {
                segmentId: '',
                preCommandId: SetInlineFormatFontSizeCommand.id,
                value: 28,
            };

            await commandService.executeCommand(SetInlineFormatCommand.id, commandParams);

            expect(getFormatValueAt('fs', 1)).toBe(28);

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('fs', 1)).toBe(24);

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('fs', 1)).toBe(28);
        });
    });

    describe('Set Text color by SetInlineFormatCommand', () => {
        it('preserves an imported Word theme through unrelated edits and undoing a recolor', async () => {
            const model = get(IUniverInstanceService).getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
            const snapshot = Tools.deepClone(model.getSnapshot());
            const color = { th: ThemeColorType.ACCENT1, rgb: '#278452', themeRef: 'accent1' } satisfies ITextStyle['cl'];
            snapshot.body!.textRuns![0].ts!.cl = color;
            model.reset(snapshot);

            await commandService.executeCommand(SetInlineFormatBoldCommand.id);
            expect(getFormatValueAt('cl', 1)).toEqual(color);
            await commandService.executeCommand(SetInlineFormatTextColorCommand.id, { value: '#334455' });
            expect(getFormatValueAt('cl', 1)).toEqual({ rgb: '#334455' });
            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('cl', 1)).toEqual(color);

            await commandService.executeCommand(SetInlineFormatTextColorCommand.id, { value: color.rgb });
            expect(getFormatValueAt('cl', 1)).toEqual({ rgb: color.rgb });
        });

        it('Should change text in range(0, 5) to #000000', async () => {
            expect(getFormatValueAt('cl', 1)).toStrictEqual({
                rgb: 'rgb(0, 40, 86)',
            });

            const commandParams = {
                segmentId: '',
                preCommandId: SetInlineFormatTextColorCommand.id,
                value: '#000000',
            };

            await commandService.executeCommand(SetInlineFormatCommand.id, commandParams);

            expect(getFormatValueAt('cl', 1)).toStrictEqual({
                rgb: '#000000',
            });

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('cl', 1)).toStrictEqual({
                rgb: 'rgb(0, 40, 86)',
            });

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('cl', 1)).toStrictEqual({
                rgb: '#000000',
            });
        });

        it('Should reset text color in selected ranges', async () => {
            await commandService.executeCommand(SetInlineFormatCommand.id, {
                segmentId: '',
                preCommandId: SetInlineFormatTextColorCommand.id,
                value: '#123456',
            });

            await commandService.executeCommand(ResetInlineFormatTextColorCommand.id);

            expect(getFormatValueAt('cl', 1)).toStrictEqual({
                rgb: null,
            });

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('cl', 1)).toStrictEqual({
                rgb: '#123456',
            });

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('cl', 1)).toStrictEqual({
                rgb: null,
            });
        });

        it('clears only solid text fills in a standalone document', async () => {
            const docsModel = get(IUniverInstanceService)
                .getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC)!;
            const body = docsModel.getBody()!;
            const gradientFill = {
                type: 'gradient' as const,
                gradient: {
                    type: 'linear' as const,
                    stops: [
                        { offset: 0, color: '#111111' },
                        { offset: 1, color: '#eeeeee' },
                    ],
                },
            };
            const pictureFill = {
                type: 'picture' as const,
                picture: {
                    source: 'https://example.com/fill.png',
                },
            };

            body.textRuns = [
                {
                    st: 0,
                    ed: 2,
                    ts: {
                        bl: BooleanNumber.TRUE,
                        cl: { rgb: '#111111' },
                        textFill: { type: 'solid', color: '#222222' },
                    },
                },
                {
                    st: 2,
                    ed: 4,
                    ts: {
                        it: BooleanNumber.TRUE,
                        cl: { rgb: '#111111' },
                        textFill: gradientFill,
                    },
                },
                {
                    st: 4,
                    ed: 22,
                    ts: {
                        fs: 24,
                        cl: { rgb: '#111111' },
                        textFill: pictureFill,
                    },
                },
                {
                    st: 23,
                    ed: 68,
                    ts: {
                        fs: 24,
                        cl: { rgb: '#111111' },
                    },
                },
            ];

            await commandService.executeCommand(SetInlineFormatTextColorCommand.id, { value: '#ff0000' });

            expect(getFormatValueAt('cl', 1)).toStrictEqual({ rgb: '#ff0000' });
            expect(getFormatValueAt('bl', 1)).toBe(BooleanNumber.TRUE);
            expect(getFormatValueAt('textFill', 1)).toBeUndefined();
            expect(getFormatValueAt('textFill', 3)).toStrictEqual(gradientFill);
            expect(getFormatValueAt('textFill', 4.5)).toStrictEqual(pictureFill);

            await commandService.executeCommand(UndoCommand.id);
            expect(getFormatValueAt('cl', 1)).toStrictEqual({ rgb: '#111111' });
            expect(getFormatValueAt('textFill', 1)).toStrictEqual({ type: 'solid', color: '#222222' });

            await commandService.executeCommand(RedoCommand.id);
            expect(getFormatValueAt('cl', 1)).toStrictEqual({ rgb: '#ff0000' });
            expect(getFormatValueAt('textFill', 1)).toBeUndefined();
        });

        it('preserves solid text fills in an internal editor', async () => {
            const unitId = createInternalEditorID('shape-text');
            const internalDoc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
                id: unitId,
                body: {
                    dataStream: 'abc\r\n',
                    textRuns: [{
                        st: 0,
                        ed: 3,
                        ts: {
                            cl: { rgb: '#111111' },
                            textFill: { type: 'solid', color: '#222222' },
                        },
                    }],
                    paragraphs: [{ startIndex: 3, paragraphId: 'shape-text-paragraph' }],
                },
            });
            const univerInstanceService = get(IUniverInstanceService);
            univerInstanceService.focusUnit(unitId);
            const selectionManager = get(DocSelectionManagerService);
            selectionManager.__TEST_ONLY_setCurrentSelection({ unitId, subUnitId: unitId });
            selectionManager.__TEST_ONLY_add([{
                startOffset: 0,
                endOffset: 3,
                collapsed: false,
                isActive: true,
            }]);

            await commandService.executeCommand(SetInlineFormatTextColorCommand.id, { value: '#ff0000' });

            expect(internalDoc.getBody()?.textRuns?.[0].ts?.cl).toStrictEqual({ rgb: '#ff0000' });
            expect(internalDoc.getBody()?.textRuns?.[0].ts?.textFill).toStrictEqual({
                type: 'solid',
                color: '#222222',
            });
        });
    });
});

describe('Test inline format commands on East Asian text', () => {
    let univer: Univer;
    let get: Injector['get'];
    let commandService: ICommandService;

    beforeEach(() => {
        const testBed = createCommandTestBed({
            id: 'test-doc',
            body: {
                dataStream: '原料药的质量控制\r\n',
                textRuns: [{ st: 0, ed: 8, ts: { fs: 12 } }],
                paragraphs: [{ startIndex: 8, paragraphId: 'cjk-paragraph' }],
                sectionBreaks: [],
                customBlocks: [],
            },
            documentStyle: {
                pageSize: { width: 594.3, height: 840.51 },
                marginTop: 72,
                marginBottom: 72,
                marginRight: 90,
                marginLeft: 90,
            },
        });
        univer = testBed.univer;
        get = testBed.get;

        commandService = get(ICommandService);
        commandService.registerCommand(SetInlineFormatCommand);
        commandService.registerCommand(SetInlineFormatFontFamilyCommand);
        commandService.registerCommand(RichTextEditingMutation as unknown as ICommand);

        const selectionManager = get(DocSelectionManagerService);
        selectionManager.__TEST_ONLY_setCurrentSelection({ unitId: 'test-doc', subUnitId: 'test-doc' });
        selectionManager.__TEST_ONLY_add([{
            startOffset: 0,
            endOffset: 8,
            collapsed: false,
            isActive: true,
        }]);
    });

    afterEach(() => univer.dispose());

    it('applies a picked font to the East Asian slot as well', async () => {
        await commandService.executeCommand(SetInlineFormatFontFamilyCommand.id, { value: '黑体' });

        const docsModel = get(IUniverInstanceService).getUnit<DocumentDataModel>('test-doc', UniverInstanceType.UNIVER_DOC);
        const ts = docsModel?.getBody()?.textRuns?.[0].ts;

        expect(ts?.ff).toBe('黑体');
        expect(ts?.eastAsiaFontFamily).toBe('黑体');
    });
});
