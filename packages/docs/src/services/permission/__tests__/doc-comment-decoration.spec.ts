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

import type { IDocumentData } from '@univerjs/core';
import {
    BuildTextUtils,
    CustomDecorationType,
    JSONX,
    TextXActionType,
    UpdateDocsAttributeType,
} from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { RichTextEditingMutation } from '../../../commands/mutations/core-editing.mutation';
import { isDocCommentDecorationMutation } from '../doc-comment-decoration';

function richTextMutation(params: unknown) {
    return { id: RichTextEditingMutation.id, params };
}

function createDocSnapshot(): IDocumentData {
    return {
        id: 'doc-1',
        body: {
            dataStream: 'Hello world\r\n',
            customDecorations: [
                { id: 'existing-comment', startIndex: 0, endIndex: 4, type: CustomDecorationType.COMMENT },
                { id: 'non-comment', startIndex: 6, endIndex: 10, type: CustomDecorationType.DELETED },
            ],
        },
        headers: {
            'header-1': {
                headerId: 'header-1',
                body: {
                    dataStream: 'Header\r\n',
                    customDecorations: [],
                },
            },
        },
        documentStyle: {},
    };
}

describe('isDocCommentDecorationMutation', () => {
    it('accepts pure comment decoration add and delete mutations for body and headers', () => {
        const snapshot = createDocSnapshot();
        const addTextX = BuildTextUtils.customDecoration.add({
            ranges: [{ startOffset: 1, endOffset: 5, collapsed: false }],
            id: 'comment-new',
            type: CustomDecorationType.COMMENT,
        });
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp(addTextX.serialize(), ['body']),
        }), { unitId: 'doc-1', documentData: snapshot })).toBe(true);

        // Derives segmentId from 4-element header path even when params.segmentId is omitted.
        const headerAddTextX = BuildTextUtils.customDecoration.add({
            ranges: [{ startOffset: 0, endOffset: 6, collapsed: false }],
            id: 'header-comment',
            type: CustomDecorationType.COMMENT,
        });
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp(headerAddTextX.serialize(), ['headers', 'header-1', 'body']),
        }), { unitId: 'doc-1', documentData: snapshot })).toBe(true);

        // Accepts deletion of an existing comment decoration, including leading zero-length RETAIN.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 0 },
                {
                    t: TextXActionType.RETAIN,
                    len: 5,
                    body: {
                        dataStream: '',
                        customDecorations: [{
                            id: 'existing-comment',
                            type: CustomDecorationType.DELETED,
                            startIndex: 0,
                            endIndex: 4,
                        }],
                    },
                },
            ], ['body']),
        }), { unitId: 'doc-1', documentData: snapshot })).toBe(true);
    });

    it('rejects non-RichTextEditingMutation ids, text edits, REPLACE coverType, mismatched segments, and invalid documentData targets', () => {
        const snapshot = createDocSnapshot();

        // Rejects non-RichTextEditingMutation IDs even with valid decoration params.
        expect(isDocCommentDecorationMutation({
            id: 'doc.mutation.other',
            params: {
                unitId: 'doc-1',
                actions: JSONX.getInstance().editOp([
                    {
                        t: TextXActionType.RETAIN,
                        len: 5,
                        body: {
                            dataStream: '',
                            customDecorations: [{
                                id: 'c1',
                                type: CustomDecorationType.COMMENT,
                                startIndex: 0,
                                endIndex: 4,
                            }],
                        },
                    },
                ], ['body']),
            },
        })).toBe(false);

        // Rejects text insertion mixed with decoration.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp([
                { t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } },
            ], ['body']),
        }))).toBe(false);

        // Rejects UpdateDocsAttributeType.REPLACE.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp([
                {
                    t: TextXActionType.RETAIN,
                    len: 5,
                    coverType: UpdateDocsAttributeType.REPLACE,
                    body: {
                        dataStream: '',
                        customDecorations: [{
                            id: 'c1',
                            type: CustomDecorationType.COMMENT,
                            startIndex: 0,
                            endIndex: 4,
                        }],
                    },
                },
            ], ['body']),
        }))).toBe(false);

        // Rejects mismatched explicit segmentId vs path.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            segmentId: 'other-header',
            actions: JSONX.getInstance().editOp([
                {
                    t: TextXActionType.RETAIN,
                    len: 3,
                    body: {
                        dataStream: '',
                        customDecorations: [{
                            id: 'c1',
                            type: CustomDecorationType.COMMENT,
                            startIndex: 0,
                            endIndex: 2,
                        }],
                    },
                },
            ], ['headers', 'header-1', 'body']),
        }))).toBe(false);

        // Rejects empty explicit segmentId targeting a 4-element segment path.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            segmentId: '',
            actions: JSONX.getInstance().editOp([
                {
                    t: TextXActionType.RETAIN,
                    len: 3,
                    body: {
                        dataStream: '',
                        customDecorations: [{
                            id: 'c1',
                            type: CustomDecorationType.COMMENT,
                            startIndex: 0,
                            endIndex: 2,
                        }],
                    },
                },
            ], ['headers', 'header-1', 'body']),
        }))).toBe(false);

        // Rejects duplicate addedId against documentData.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp([
                {
                    t: TextXActionType.RETAIN,
                    len: 5,
                    body: {
                        dataStream: '',
                        customDecorations: [{
                            id: 'existing-comment',
                            type: CustomDecorationType.COMMENT,
                            startIndex: 0,
                            endIndex: 4,
                        }],
                    },
                },
            ], ['body']),
        }), { documentData: snapshot })).toBe(false);

        // Rejects deleting a non-COMMENT decoration against documentData.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp([
                { t: TextXActionType.RETAIN, len: 6 },
                {
                    t: TextXActionType.RETAIN,
                    len: 5,
                    body: {
                        dataStream: '',
                        customDecorations: [{
                            id: 'non-comment',
                            type: CustomDecorationType.DELETED,
                            startIndex: 0,
                            endIndex: 4,
                        }],
                    },
                },
            ], ['body']),
        }), { documentData: snapshot })).toBe(false);

        // Rejects out-of-bounds retain length against documentData.
        expect(isDocCommentDecorationMutation(richTextMutation({
            unitId: 'doc-1',
            actions: JSONX.getInstance().editOp([
                {
                    t: TextXActionType.RETAIN,
                    len: 99,
                    body: {
                        dataStream: '',
                        customDecorations: [{
                            id: 'oob',
                            type: CustomDecorationType.COMMENT,
                            startIndex: 0,
                            endIndex: 98,
                        }],
                    },
                },
            ], ['body']),
        }), { documentData: snapshot })).toBe(false);
    });
});
