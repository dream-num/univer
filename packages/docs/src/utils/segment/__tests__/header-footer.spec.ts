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

import { BooleanNumber } from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import {
    getDocPageSectionContext,
    resolveHeaderFooterTarget,
    resolveHeaderFooterTargetFromConfig,
    resolveHeaderFooterVariant,
} from '../header-footer';

describe('section header/footer resolution', () => {
    it('resolves the owning section and overlays it on document defaults', () => {
        const snapshot = {
            id: 'section-header-footer-doc',
            documentStyle: {
                defaultHeaderId: 'global-header',
                defaultFooterId: 'global-footer',
                marginHeader: 12,
                useFirstPageHeaderFooter: BooleanNumber.FALSE,
            },
            body: {
                dataStream: '\r\n',
                sectionBreaks: [{
                    sectionId: 'section_2',
                    startIndex: 1,
                    defaultHeaderId: 'section-header',
                    marginHeader: 24,
                    useFirstPageHeaderFooter: BooleanNumber.TRUE,
                }],
            },
        };

        expect(getDocPageSectionContext(snapshot, { sectionId: 'section_2' })).toMatchObject({
            sectionId: 'section_2',
            config: {
                defaultHeaderId: 'section-header',
                defaultFooterId: 'global-footer',
                marginHeader: 24,
                useFirstPageHeaderFooter: BooleanNumber.TRUE,
            },
        });
    });

    it('falls back to document defaults when a page has no owning section', () => {
        const snapshot = {
            id: 'global-header-footer-doc',
            documentStyle: { defaultHeaderId: 'global-header' },
        };

        expect(getDocPageSectionContext(snapshot)).toEqual({
            sectionId: undefined,
            sectionIndex: -1,
            sections: [],
            section: undefined,
            config: { defaultHeaderId: 'global-header' },
        });
    });

    it('inherits the previous section instead of falling back to the document default', () => {
        const snapshot = {
            id: 'inherited-header-footer-doc',
            documentStyle: { defaultHeaderId: 'global-header' },
            body: {
                dataStream: 'A\r\nB\r\n',
                paragraphs: [
                    { paragraphId: 'paragraph_a', startIndex: 1 },
                    { paragraphId: 'paragraph_b', startIndex: 4 },
                ],
                sectionBreaks: [
                    { sectionId: 'section_1', startIndex: 2, defaultHeaderId: 'section-header' },
                    { sectionId: 'section_2', startIndex: 5 },
                ],
            },
        };

        expect(getDocPageSectionContext(snapshot, { sectionId: 'section_2' })).toMatchObject({
            sectionIndex: 1,
            config: { defaultHeaderId: 'section-header' },
        });
    });

    it('prioritizes first-page over even-page on an even-numbered section first page', () => {
        const config = {
            defaultHeaderId: 'default-header',
            firstPageHeaderId: 'first-header',
            evenPageHeaderId: 'even-header',
            useFirstPageHeaderFooter: BooleanNumber.TRUE,
            evenAndOddHeaders: BooleanNumber.TRUE,
        };
        const evenFirstPage = { pageNumber: 2, pageNumberStart: 2 };

        expect(resolveHeaderFooterVariant(config, 1, evenFirstPage)).toBe('first');
        expect(resolveHeaderFooterTargetFromConfig(config, DocumentEditArea.HEADER, 1, evenFirstPage, 'section_2')).toEqual({
            kind: 'header',
            variant: 'first',
            headerFooterId: 'first-header',
            sectionId: 'section_2',
        });
        expect(resolveHeaderFooterVariant(config, 2, { pageNumber: 4, pageNumberStart: 2 })).toBe('even');
        expect(resolveHeaderFooterVariant(config, 1, { pageNumber: 3, pageNumberStart: 2 })).toBe('default');
    });

    it('normalizes empty-string default ids to null so missing headers are created cleanly', () => {
        const snapshot = {
            id: 'empty-header-id-doc',
            documentStyle: {
                defaultHeaderId: '',
                evenPageFooterId: 'even-footer',
                evenAndOddHeaders: BooleanNumber.TRUE,
                useFirstPageHeaderFooter: BooleanNumber.TRUE,
            },
            body: { dataStream: '\r\n' },
        };

        expect(resolveHeaderFooterTarget(snapshot, DocumentEditArea.HEADER, 0, {
            pageNumber: 1,
            pageNumberStart: 1,
        })).toEqual({
            kind: 'header',
            variant: 'first',
            headerFooterId: null,
            sectionId: undefined,
        });
        expect(resolveHeaderFooterTarget(snapshot, DocumentEditArea.HEADER, 2, {
            pageNumber: 3,
            pageNumberStart: 1,
        })).toEqual({
            kind: 'header',
            variant: 'default',
            headerFooterId: null,
            sectionId: undefined,
        });
        expect(resolveHeaderFooterTarget(snapshot, DocumentEditArea.FOOTER, 1, {
            pageNumber: 2,
            pageNumberStart: 1,
        })).toEqual({
            kind: 'footer',
            variant: 'even',
            headerFooterId: 'even-footer',
            sectionId: undefined,
        });
    });

    it('returns no target for body editing and rejects unsupported edit areas', () => {
        const snapshot = { id: 'doc', documentStyle: {} };

        expect(resolveHeaderFooterTarget(snapshot, DocumentEditArea.BODY, 0)).toEqual({
            kind: null,
            variant: null,
            headerFooterId: null,
            sectionId: undefined,
        });
        expect(() => resolveHeaderFooterTarget(snapshot, 'invalid' as never, 0)).toThrow('Invalid editArea');
    });
});
