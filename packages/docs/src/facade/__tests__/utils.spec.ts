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

import type { ICommandInfo, IDocumentBody } from '@univerjs/core';
import { ICommandService, Injector, UpdateDocsAttributeType } from '@univerjs/core';
import { NORMAL_TEXT_SELECTION_PLUGIN_STYLE } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import type { IInsertTextCommandParams } from '../../commands/commands/core-editing.command';
import type { IRichTextEditingMutationParams } from '../../commands/mutations/core-editing.mutation';
import { InsertTextCommand } from '../../commands/commands/core-editing.command';
import { RichTextEditingMutation } from '../../commands/mutations/core-editing.mutation';
import { DocSelectionManagerService } from '../../services/doc-selection-manager.service';
import {
    buildPlainTextInsertBody,
    getNormalizedPlainTextCursorOffset,
    getParagraphStyleAtOffset,
    getRemovedLeadingParagraphBreakLength,
    replaceBodyRange,
    retainBodyRange,
} from '../utils';
import { createDocumentData, createTestBed } from './create-test-bed';

describe('doc facade utils', () => {
    it('should build normalized paragraph insert bodies with independent paragraph styles', () => {
        const paragraphStyle = { horizontalAlign: 2 };
        const body = buildPlainTextInsertBody('\nTitle\nBody\r\n', {
            paragraphStyle,
            removeLeadingParagraphBreak: true,
        });

        paragraphStyle.horizontalAlign = 1;

        expect(body.dataStream).toBe('Title\rBody\r');
        expect(body.paragraphs?.map((paragraph) => paragraph.startIndex)).toEqual([5, 10]);
        expect(body.paragraphs?.[0].paragraphId).toMatch(/^para_/);
        expect(body.paragraphs?.[1].paragraphId).toMatch(/^para_/);
        expect(body.paragraphs?.[0].paragraphId).not.toBe(body.paragraphs?.[1].paragraphId);
        expect(body.paragraphs?.[0].paragraphStyle?.horizontalAlign).toBe(2);
    });

    it('should calculate cursor offsets after line ending normalization and leading break removal', () => {
        expect(getRemovedLeadingParagraphBreakLength('\nTitle', true)).toBe(1);
        expect(getRemovedLeadingParagraphBreakLength('\nTitle', false)).toBe(0);
        expect(getNormalizedPlainTextCursorOffset('\nA\r\nB', 4, true)).toBe(2);
    });

    it('should reuse the paragraph style surrounding an insertion offset', () => {
        const body: IDocumentBody = {
            dataStream: 'A\rB\r\n',
            paragraphs: [
                { startIndex: 1, paragraphId: 'para_a', paragraphStyle: { horizontalAlign: 1 } },
                { startIndex: 3, paragraphId: 'para_b', paragraphStyle: { horizontalAlign: 2 } },
            ],
        };

        expect(getParagraphStyleAtOffset(body, 0)?.horizontalAlign).toBe(1);
        expect(getParagraphStyleAtOffset(body, 2)?.horizontalAlign).toBe(2);
        expect(getParagraphStyleAtOffset({ dataStream: '' }, 0)).toBeUndefined();
    });

    it('normalizes omitted segmentId to the main body across replaceBodyRange and retainBodyRange', () => {
        const docData = createDocumentData('facade-utils-doc', {
            dataStream: 'Body\r\n',
            paragraphs: [{ startIndex: 4, paragraphId: 'para-body' }],
        });
        docData.documentStyle = {
            ...docData.documentStyle,
            defaultHeaderId: 'header-1',
        };
        docData.headers = {
            'header-1': {
                headerId: 'header-1',
                body: {
                    dataStream: 'Head\r\n',
                    paragraphs: [{ startIndex: 4, paragraphId: 'para-header' }],
                },
            },
        };
        const testBed = createTestBed(docData);
        try {
            const commandService = testBed.get(ICommandService);
            const selectionManager = testBed.get(DocSelectionManagerService);
            selectionManager.__replaceTextRangesWithNoRefresh({
                textRanges: [{
                    startOffset: 0,
                    endOffset: 0,
                    collapsed: true,
                    isActive: true,
                    segmentId: 'header-1',
                    segmentPage: 0,
                }],
                rectRanges: [],
                segmentId: 'header-1',
                segmentPage: 0,
                isEditing: true,
                style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            }, { unitId: 'facade-utils-doc', subUnitId: 'facade-utils-doc' });

            const executed: ICommandInfo[] = [];
            const disposable = commandService.onCommandExecuted((command) => {
                executed.push(command);
            });

            expect(replaceBodyRange(
                { startOffset: 0, endOffset: 1 },
                { dataStream: 'X' },
                testBed.doc,
                commandService
            )).toBe(true);
            const insertCall = executed.find((command) => command.id === InsertTextCommand.id);
            expect((insertCall?.params as IInsertTextCommandParams | undefined)).toMatchObject({
                segmentId: '',
                range: { startOffset: 0, endOffset: 1, segmentId: '' },
            });
            expect(testBed.doc.getBody()?.dataStream).toBe('Xody\r\n');
            expect(testBed.doc.getSnapshot().headers?.['header-1'].body.dataStream).toBe('Head\r\n');

            executed.length = 0;
            expect(retainBodyRange(
                { startOffset: 0, endOffset: 1 },
                { dataStream: '', textRuns: [{ st: 0, ed: 1, ts: { bl: 1 } }] },
                UpdateDocsAttributeType.COVER,
                testBed.doc,
                testBed.get(Injector)
            )).toBe(true);
            const retainMutations = executed.filter((command) => command.id === RichTextEditingMutation.id);
            expect(retainMutations.length).toBeGreaterThan(0);
            for (const mutation of retainMutations) {
                expect((mutation.params as IRichTextEditingMutationParams | undefined)?.segmentId).toBe('');
            }
            expect(testBed.doc.getBody()?.textRuns).toMatchObject([{ st: 0, ed: 1, ts: { bl: 1 } }]);
            expect(testBed.doc.getSnapshot().headers?.['header-1'].body.textRuns).toBeUndefined();

            disposable.dispose();
        } finally {
            testBed.univer.dispose();
        }
    });
});
