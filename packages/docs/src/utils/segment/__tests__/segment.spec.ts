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

import type { IDocumentData, JSONXActions } from '@univerjs/core';
import { JSONX, TextX, TextXActionType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import {
    collectEditedSegments,
    DocSegmentKind,
    getDocSegmentKind,
    hasDocSegment,
} from '../segment';

function createSnapshot(): IDocumentData {
    return {
        id: 'segment-doc',
        documentStyle: {},
        body: { dataStream: 'Body\r\n' },
        headers: {
            'header-1': { headerId: 'header-1', body: { dataStream: 'H\r\n' } },
        },
        footers: {
            'footer-1': { footerId: 'footer-1', body: { dataStream: 'F\r\n' } },
        },
        notes: {
            'note-1': { noteId: 'note-1', type: 'footnote', body: { dataStream: 'N\r\n' } },
        },
    };
}

describe('doc segment helpers', () => {
    it('classifies body, header, footer, and note segments and checks segment existence', () => {
        const snapshot = createSnapshot();

        expect(getDocSegmentKind(snapshot, '')).toBe(DocSegmentKind.BODY);
        expect(getDocSegmentKind(snapshot, 'header-1')).toBe(DocSegmentKind.HEADER);
        expect(getDocSegmentKind(snapshot, 'footer-1')).toBe(DocSegmentKind.FOOTER);
        expect(getDocSegmentKind(snapshot, 'note-1')).toBe(DocSegmentKind.NOTE);
        expect(getDocSegmentKind(snapshot, 'missing')).toBe(DocSegmentKind.BODY);

        expect(hasDocSegment(snapshot, '')).toBe(true);
        expect(hasDocSegment(snapshot, 'header-1')).toBe(true);
        expect(hasDocSegment(snapshot, 'footer-1')).toBe(true);
        expect(hasDocSegment(snapshot, 'note-1')).toBe(true);
        expect(hasDocSegment(snapshot, 'missing')).toBe(false);
    });

    it('collects edited content-stream segments while ignoring metadata and whole-segment ops', () => {
        const jsonX = JSONX.getInstance();
        const insertText = new TextX();
        insertText.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } });

        const bodyEdit = jsonX.editOp(insertText.serialize(), ['body']);
        const headerEdit = jsonX.editOp(insertText.serialize(), ['headers', 'header-1', 'body']);
        const footerEdit = jsonX.editOp(insertText.serialize(), ['footers', 'footer-1', 'body']);
        const noteEdit = jsonX.editOp(insertText.serialize(), ['notes', 'note-1', 'body']);
        expect(collectEditedSegments(bodyEdit)).toEqual(['']);
        expect(collectEditedSegments(footerEdit)).toEqual(['footer-1']);
        expect(collectEditedSegments(noteEdit)).toEqual(['note-1']);

        const headerWithDrawing = JSONX.compose(
            headerEdit as JSONXActions,
            jsonX.removeOp(['drawings', 'd1'], { drawingId: 'd1' }) as JSONXActions
        );
        expect(collectEditedSegments(headerWithDrawing)).toEqual(['header-1']);

        const combined = JSONX.compose(bodyEdit as JSONXActions, headerEdit as JSONXActions);
        expect(collectEditedSegments(combined)).toEqual(['', 'header-1']);

        const metadataOnly = JSONX.compose(
            jsonX.replaceOp(['documentStyle', 'marginHeader'], 10, 20) as JSONXActions,
            jsonX.insertOp(['headers', 'header-new'], { headerId: 'header-new', body: { dataStream: '\r\n' } }) as JSONXActions
        );
        expect(collectEditedSegments(metadataOnly)).toEqual([]);

        const sectionBreakOnly = jsonX.replaceOp(['body', 'sectionBreaks', 0, 'marginHeader'], 10, 20);
        expect(collectEditedSegments(sectionBreakOnly)).toEqual([]);
    });
});
