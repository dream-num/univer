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
import { CustomRangeType } from '@univerjs/core';
import { expect, it, vi } from 'vitest';
import type { IDocumentSkeletonPage } from '../../../../basics/i-document-skeleton-cached';
import {
    applyReferenceLayoutPatch,
    diffReferenceLayout,
    getInitialReferenceLayoutInvalidation,
    getReferenceLayoutInvalidation,
    getRevisionFragmentGlyph,
    projectDocumentReferenceLayout,
    remapReferenceLayout,
} from '../reference-layout-projection';
import { projectDocumentRevisionBody } from '../revision-layout-projection';
import { getNullSkeleton } from '../tools';

it('stops on a repeated projection without serializing document resources', () => {
    const resources = [{ name: 'images', data: 'embedded media' }];
    Object.defineProperty(resources, 'toJSON', {
        value: () => { throw new RangeError('Document resources exceed the string length limit'); },
    });
    const original: IDocumentData = { id: 'cycle', documentStyle: {}, resources };
    const skeleton = getNullSkeleton();
    const layout = vi.fn(() => skeleton);
    const result = projectDocumentReferenceLayout(original, skeleton, {
        hasReferences: () => true,
        project: (document) => ({ ...document, body: { dataStream: document.body?.dataStream === '9\r\n' ? '10\r\n' : '9\r\n' } }),
    }, layout);

    expect(result).toBeUndefined();
    expect(layout).toHaveBeenCalledTimes(2);
});

it('transfers field edits while preserving unrelated Main-owned resources', () => {
    const resource = { source: 'embedded media' };
    const source = { drawings: { picture: resource }, body: { dataStream: '9', markers: [2, 4, 8] } };
    const result = { ...source, body: { dataStream: '10', markers: [2, 5] } };
    const patch = diffReferenceLayout(source, result)!;
    expect(JSON.stringify(patch)).not.toContain(resource.source);
    const main = { ...source, resources: [resource] };
    const applied = applyReferenceLayoutPatch(main, patch);
    expect(applied).toEqual({ ...result, resources: main.resources });
    expect(main.body.dataStream).toBe('9');
    expect(main.body.markers).toEqual([2, 4, 8]);
});

it('widens a projected edit for earlier paragraph formatting and rejects changed page settings', () => {
    const body = { dataStream: 'cover\rentry\rbody\rtail\r\n', paragraphs: [
        { startIndex: 5, paragraphId: 'cover' },
        { startIndex: 11, paragraphId: 'entry' },
        { startIndex: 16, paragraphId: 'body' },
        { startIndex: 21, paragraphId: 'tail' },
    ] };
    const original: IDocumentData = { id: 'native-checkpoint', documentStyle: {}, body };
    const updated: IDocumentData = { ...original, body: {
        ...body,
        dataStream: body.dataStream.replace('body', 'bodx'),
        paragraphs: body.paragraphs.map((paragraph) => paragraph.paragraphId === 'entry'
            ? { ...paragraph, paragraphStyle: { spaceAbove: { v: 10 } } }
            : paragraph),
    } };
    const change = getReferenceLayoutInvalidation(original, updated, 15)!;
    expect(change.oldStart).toBeGreaterThanOrEqual(6);
    expect(change.oldStart).toBeLessThanOrEqual(11);
    expect(change.oldEnd).toBe(17);
    expect(getReferenceLayoutInvalidation(original, { ...updated, documentStyle: { marginTop: 30 } }, 15)).toBeUndefined();
});

it('checks range priority before reusing an initial field projection', () => {
    const bookmark = { rangeType: CustomRangeType.BOOKMARK, rangeId: 'bookmark', startIndex: 6, endIndex: 13 };
    const field = {
        rangeType: CustomRangeType.FIELD,
        rangeId: 'link',
        startIndex: 7,
        endIndex: 11,
        properties: { fieldType: 'HYPERLINK' },
    };
    const story = (customRanges: NonNullable<IDocumentData['body']>['customRanges'], first: string): IDocumentData => ({
        id: 'projection',
        documentStyle: {},
        body: { dataStream: `${first}2345\r67890123\rtail\r\n`, customRanges },
    });
    const previous = story([bookmark, field], '1');
    const next = story([field, bookmark], '2');
    expect(getInitialReferenceLayoutInvalidation(previous, next, true)?.oldEnd).toBeLessThan(bookmark.startIndex);
    expect(getInitialReferenceLayoutInvalidation(previous, next, false)?.oldEnd).toBeGreaterThan(field.startIndex);
    const styled = { ...field, rangeType: CustomRangeType.HYPERLINK };
    expect(getInitialReferenceLayoutInvalidation(story([bookmark, styled], '1'), story([styled, bookmark], '2'), true)?.oldEnd)
        .toBeGreaterThan(field.startIndex);
    const measured = { ...field, wholeEntity: true };
    expect(getInitialReferenceLayoutInvalidation(story([bookmark, measured], '1'), story([measured, bookmark], '2'), true)?.oldEnd)
        .toBeGreaterThan(field.startIndex);
    expect(getInitialReferenceLayoutInvalidation(previous, { ...next, body: { ...next.body!, paragraphs: [{ startIndex: 5, paragraphId: 'first' }] } }, true))
        .toBeUndefined();
});

it.each([false, true])('indexes every deletion in one shaped glyph (two deletions %s)', (two) => {
    const original: IDocumentData = {
        id: 'arabic',
        documentStyle: {},
        body: {
            dataStream: two ? 'لم\r\n' : 'سلم\r\n',
            revisions: {
                first: two
                    ? { kind: 'delete', author: { name: 'A' }, at: { offset: 0, bias: 'left' }, fragment: { dataStream: 'س' } }
                    : { kind: 'insert', author: { name: 'A' }, spans: [{ start: 0, end: 1 }] },
                second: { kind: 'delete', author: { name: 'B' }, at: { offset: two ? 1 : 2, bias: 'left' }, fragment: { dataStream: 'ا' } },
            },
        },
    };
    const review = projectDocumentRevisionBody(original.body!, 'allMarkup')!;
    const skeleton = getNullSkeleton();
    const range = { st: 0, ed: 3 };
    const glyph = { content: 'سلام', count: 4 };
    const line = { ...range, paragraphIndex: 4, divides: [{ ...range, glyphGroup: [glyph] }] };
    skeleton.pages.push({
        ...range,
        sections: [{ ...range, columns: [{ ...range, lines: [line] }] }],
        skeTables: new Map(),
    } as unknown as IDocumentSkeletonPage);
    expect(remapReferenceLayout(original, { ...original, body: review.body }, skeleton, new Map([['', review]]))).toBe(true);
    expect(getRevisionFragmentGlyph(skeleton, { revisionId: 'second', offset: 0 }, 0)?.glyph).toBe(glyph);
    expect(getRevisionFragmentGlyph(skeleton, { revisionId: 'second', offset: 1 }, 0)).toBeUndefined();
    if (two) expect(getRevisionFragmentGlyph(skeleton, { revisionId: 'first', offset: 0 }, 0)?.glyph).toBe(glyph);
    expect(glyph).toMatchObject({ content: 'سلام', ts: { st: { s: 1 } } });
});

it.each(['insert', 'delete'] as const)('marks a %s inside a joined Arabic glyph without splitting it', (kind) => {
    const author = { name: 'Ada' };
    const original: IDocumentData = {
        id: 'joined',
        documentStyle: {},
        body: {
            dataStream: kind === 'insert' ? 'لا\r\n' : 'ل\r\n',
            revisions: { change: kind === 'insert'
                ? { kind, author, spans: [{ start: 1, end: 2 }] }
                : { kind, author, at: { offset: 1, bias: 'left' }, fragment: { dataStream: 'ا' } } },
        },
    };
    const review = projectDocumentRevisionBody(original.body!, 'allMarkup')!;
    const skeleton = getNullSkeleton();
    const range = { st: 0, ed: 1 };
    const glyph = { content: 'لا', count: 2 };
    const line = { ...range, paragraphIndex: 2, divides: [{ ...range, glyphGroup: [glyph] }] };
    skeleton.pages.push({
        ...range,
        sections: [{ ...range, columns: [{ ...range, lines: [line] }] }],
        skeTables: new Map(),
    } as unknown as IDocumentSkeletonPage);
    expect(remapReferenceLayout(original, { ...original, body: review.body }, skeleton, new Map([['', review]]))).toBe(true);
    expect(glyph).toMatchObject({
        content: 'لا',
        count: kind === 'insert' ? 2 : 1,
        ts: { [kind === 'insert' ? 'ul' : 'st']: { s: 1 } },
        reviewLocation: { revisionId: 'change', length: 1, offset: kind === 'insert' ? 1 : 0 },
    });
    expect(line).toMatchObject({ reviewMarker: { revisionId: 'change', expanded: true } });
});
