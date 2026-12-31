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

import type { JSONXActions } from '@univerjs/core';
import { DocumentFlavor, JSONX, TextXActionType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { createHeaderFooterAction, HeaderFooterType } from '../../commands/commands/create-header-footer.command';
import { createSimpleDocument, createTestBed } from '../../facade/__tests__/create-test-bed';
import {
    buildDocumentReviewActions,
    buildSuggestedDocumentEdit,
    validateDocumentReviewSubmission,
} from '../doc-review.service';

const editor = { id: 'bea', name: 'Bea' };

describe('first header and footer in a reviewed document', () => {
    it.each([['header', HeaderFooterType.DEFAULT_HEADER], ['footer', HeaderFooterType.DEFAULT_FOOTER]] as const)(
        'opens an empty %s and tracks the first input as one insertion',
        (kind, type) => {
            const data = createSimpleDocument();
            data.documentStyle.documentFlavor = DocumentFlavor.TRADITIONAL;
            data.headers = {};
            data.footers = {};
            const bed = createTestBed(data);
            try {
                const raw: JSONXActions = [];
                createHeaderFooterAction('first', type, {}, raw, 'single', ['body', 'sectionBreaks', 0]);
                const create = raw.reduce<JSONXActions>((left, right) => JSONX.compose(left, right as JSONXActions), null);
                const setup = buildSuggestedDocumentEdit(bed.doc, '', create, editor);
                expect(setup.submission).toMatchObject({ revisionIds: [], preparation: 'headerFooter' });
                validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(setup.actions)), setup.submission, editor.id);
                const modified = JSONX.compose(setup.actions, JSONX.getInstance().insertOp(['documentStyle', 'marginHeader'], 99));
                expect(() => validateDocumentReviewSubmission(bed.doc, '', modified, setup.submission, editor.id)).toThrow();
                bed.doc.apply(setup.actions);
                const path = [kind === 'header' ? 'headers' : 'footers', 'first', 'body'];
                const write = JSONX.getInstance().editOp([{ t: TextXActionType.INSERT, len: 2, body: { dataStream: '交付' } }], path);
                const change = buildSuggestedDocumentEdit(bed.doc, 'first', write, editor);
                validateDocumentReviewSubmission(bed.doc, 'first', JSON.parse(JSON.stringify(change.actions)), change.submission, editor.id);
                bed.doc.apply(change.actions);
                expect(change.submission.revisionIds).toHaveLength(1);
                const vote = { kind: 'decision', revisionId: change.submission.revisionIds[0], decision: 'reject', author: editor, date: change.submission.date } as const;
                bed.doc.apply(buildDocumentReviewActions(bed.doc, 'first', vote));
                expect(bed.doc.getSelfOrHeaderFooterModel('first')?.getBody()?.dataStream).toBe('\r\n');
            } finally {
                bed.univer.dispose();
            }
        }
    );

    it.each([
        ['useFirstPageHeaderFooter', HeaderFooterType.FIRST_PAGE_HEADER, 'headers'],
        ['evenAndOddHeaders', HeaderFooterType.EVEN_PAGE_FOOTER, 'footers'],
    ] as const)('applies %s with a new story in one ribbon action', (key, type, root) => {
        const data = createSimpleDocument();
        data.documentStyle.documentFlavor = DocumentFlavor.TRADITIONAL;
        data.headers = {};
        data.footers = {};
        const bed = createTestBed(data);
        try {
            const path = ['body', 'sectionBreaks', 0];
            const raw: JSONXActions = [];
            createHeaderFooterAction('variant', type, {}, raw, 'single', path);
            const option = JSONX.getInstance().insertOp([...path, key], 1);
            const input = raw.reduce<JSONXActions>((left, right) => JSONX.compose(left, right as JSONXActions), option);
            const change = buildSuggestedDocumentEdit(bed.doc, '', input, editor);
            expect(change.submission.preparation).toBe('headerFooterOptions');
            const wire = JSON.parse(JSON.stringify(change.actions));
            validateDocumentReviewSubmission(bed.doc, '', wire, change.submission, editor.id);
            const forged = JSONX.compose(wire, JSONX.getInstance().insertOp(['documentStyle', 'marginFooter'], 99));
            expect(() => validateDocumentReviewSubmission(bed.doc, '', forged, change.submission, editor.id)).toThrow();
            bed.doc.apply(wire);
            expect(bed.doc.getSnapshot()[root]?.variant.body.dataStream).toBe('\r\n');
            if (key === 'evenAndOddHeaders') {
                expect(change.submission.revisionIds).toHaveLength(0);
                expect(bed.doc.getSnapshot().documentStyle.evenAndOddHeaders).toBe(1);
            } else {
                expect(change.submission.revisionIds).toHaveLength(1);
                const [id] = change.submission.revisionIds;
                expect(bed.doc.getBody()!.revisions?.[id]).toMatchObject({ kind: 'format', target: 'section', properties: [{ key, after: 1 }] });
                bed.doc.apply(buildDocumentReviewActions(bed.doc, '', { kind: 'decision', revisionId: id, decision: 'reject', author: editor, date: change.submission.date }));
                expect(bed.doc.getBody()!.sectionBreaks![0].useFirstPageHeaderFooter).toBeUndefined();
                expect(bed.doc.getSnapshot().headers?.variant.body.dataStream).toBe('\r\n');
            }
        } finally {
            bed.univer.dispose();
        }
    });

    it('records changing the header margin from the ribbon as a section format change', () => {
        const bed = createTestBed(createSimpleDocument());
        try {
            const section = bed.doc.getBody()!.sectionBreaks![0];
            const action = JSONX.getInstance().insertOp(['body', 'sectionBreaks', 0, 'marginHeader'], 45);
            const change = buildSuggestedDocumentEdit(bed.doc, '', action, editor);
            validateDocumentReviewSubmission(bed.doc, '', JSON.parse(JSON.stringify(change.actions)), change.submission, editor.id);
            bed.doc.apply(change.actions);
            const [id] = change.submission.revisionIds;
            expect(bed.doc.getBody()!.revisions?.[id]).toMatchObject({ kind: 'format', target: 'section', properties: [{ key: 'marginHeader', after: 45 }] });
            bed.doc.apply(buildDocumentReviewActions(bed.doc, '', { kind: 'decision', revisionId: id, decision: 'reject', author: editor, date: change.submission.date }));
            expect(bed.doc.getBody()!.sectionBreaks![0]).toEqual(section);
        } finally {
            bed.univer.dispose();
        }
    });
});
