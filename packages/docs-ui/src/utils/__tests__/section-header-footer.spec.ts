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

import { BooleanNumber, DocumentFlavor } from '@univerjs/core';
import { HeaderFooterType } from '@univerjs/docs';
import { DocumentEditArea } from '@univerjs/engine-render';
import { describe, expect, it } from 'vitest';
import { getDocPageSectionContext, getHeaderFooterTarget } from '../section-header-footer';

describe('section header/footer context', () => {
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

    it('resolves existing and missing header/footer variants for the current page', () => {
        const snapshot = {
            id: 'header-footer-target-doc',
            documentStyle: {
                defaultHeaderId: 'default-header',
                evenPageFooterId: 'even-footer',
                evenAndOddHeaders: BooleanNumber.TRUE,
                useFirstPageHeaderFooter: BooleanNumber.TRUE,
            },
            body: { dataStream: '\r\n' },
        };
        const viewModel = {
            getDataModel: () => ({ getSnapshot: () => snapshot }),
        };

        expect(getHeaderFooterTarget(viewModel as never, DocumentEditArea.HEADER, 0, {
            pageNumber: 1,
            pageNumberStart: 1,
        } as never)).toEqual({
            createType: HeaderFooterType.FIRST_PAGE_HEADER,
            headerFooterId: null,
            sectionId: undefined,
        });
        expect(getHeaderFooterTarget(viewModel as never, DocumentEditArea.FOOTER, 1, {
            pageNumber: 2,
            pageNumberStart: 1,
        } as never)).toEqual({
            createType: null,
            headerFooterId: 'even-footer',
            sectionId: undefined,
        });
        expect(getHeaderFooterTarget(viewModel as never, DocumentEditArea.HEADER, 2, {
            pageNumber: 3,
            pageNumberStart: 1,
        } as never)).toEqual({
            createType: null,
            headerFooterId: 'default-header',
            sectionId: undefined,
        });
    });

    it('returns no target for body editing and rejects unsupported edit areas', () => {
        const viewModel = {
            getDataModel: () => ({ getSnapshot: () => ({ id: 'doc', documentStyle: {} }) }),
        };

        expect(getHeaderFooterTarget(viewModel as never, DocumentEditArea.BODY, 0)).toEqual({
            createType: null,
            headerFooterId: null,
            sectionId: undefined,
        });
        expect(() => getHeaderFooterTarget(viewModel as never, 'invalid' as never, 0)).toThrow('Invalid editArea');
    });

    it('matches layout default by treating omitted traditional section useFirstPageHeaderFooter as false (U2)', () => {
        const snapshot = {
            id: 'u2-doc',
            documentStyle: {
                documentFlavor: DocumentFlavor.TRADITIONAL,
                useFirstPageHeaderFooter: BooleanNumber.TRUE,
                evenAndOddHeaders: BooleanNumber.TRUE,
                defaultHeaderId: 'A',
                firstPageHeaderId: 'F',
                evenPageHeaderId: 'E',
            },
            body: {
                dataStream: 'One\r\nTwo\r\n',
                sectionBreaks: [
                    { sectionId: 's1', startIndex: 4, useFirstPageHeaderFooter: BooleanNumber.TRUE },
                    { sectionId: 's2', startIndex: 9 },
                ],
            },
        };
        const viewModel = {
            getDataModel: () => ({ getSnapshot: () => snapshot }),
        };
        expect(getHeaderFooterTarget(viewModel as never, DocumentEditArea.HEADER, 3, {
            sectionId: 's2',
            pageNumber: 4,
            pageNumberStart: 4,
        } as never)).toEqual({
            createType: null,
            headerFooterId: 'E',
            sectionId: 's2',
        });
    });
});
