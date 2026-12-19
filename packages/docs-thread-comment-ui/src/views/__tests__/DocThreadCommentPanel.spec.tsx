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

import type { Injector, Univer } from '@univerjs/core';
import type { IDocReviewCommentsPanelProps } from '@univerjs/docs-ui';
import type { Root } from 'react-dom/client';
import {
    createInternalEditorID,
    CustomDecorationType,
    getRichTextEditPath,
    IUniverInstanceService,
    JSONX,
    LocaleService,
    LocaleType,
    SliceBodyType,
    TextXActionType,
    UniverInstanceType,
} from '@univerjs/core';
import { DocReviewService } from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import threadCommentZhCN from '@univerjs/thread-comment-ui/locale/zh-CN';
import { RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    createDocCommentTestBed,
    createDocData,
    createThread,
    DOC_ID,
} from '../../__tests__/create-doc-comment-test-bed';
import docsThreadCommentZhCN from '../../locale/zh-CN';
import { DocThreadCommentPanel, getDocCommentPanelSubUnitId } from '../DocThreadCommentPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderPanel(injector: Injector, props?: IDocReviewCommentsPanelProps) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
        root.render(
            <RediContext.Provider value={{ injector }}>
                <DocThreadCommentPanel {...props} />
            </RediContext.Provider>
        );
    });

    return { container, root };
}

describe('DocThreadCommentPanel', () => {
    let univer: Univer | undefined;
    let root: Root | undefined;
    let container: HTMLElement | undefined;
    let scrollIntoViewDescriptor: PropertyDescriptor | undefined;

    beforeEach(() => {
        scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
        Object.defineProperty(Element.prototype, 'scrollIntoView', {
            configurable: true,
            value() {},
        });
    });

    afterEach(() => {
        if (root) {
            act(() => root!.unmount());
        }
        container?.remove();
        univer?.dispose();
        if (scrollIntoViewDescriptor) {
            Object.defineProperty(Element.prototype, 'scrollIntoView', scrollIntoViewDescriptor);
        } else {
            delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
        }
        root = undefined;
        container = undefined;
        univer = undefined;
    });

    it('opens on the host while editing a shape and follows the next document', () => {
        const bed = createDocCommentTestBed(createDocData(['host-thread']));
        univer = bed.univer;
        bed.injector.add([DocReviewService]);
        const units = bed.get(IUniverInstanceService);
        const editorId = createInternalEditorID('SHAPE_TEXT');
        univer.createUnit(UniverInstanceType.UNIVER_DOC, { ...createDocData([]), id: editorId });
        units.setCurrentUnitForType(editorId);
        bed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('host-thread', 'Host feedback'));

        const rendered = renderPanel(bed.injector, {
            initialDocument: bed.doc,
            RevisionList: ({ document, comments }) => (
                <div>
                    {document?.getUnitId()}
                    {comments?.items.map((item) => <div key={item.key}>{item.content}</div>)}
                </div>
            ),
        });
        root = rendered.root;
        container = rendered.container;
        expect(container.textContent).toContain(DOC_ID);
        expect(container.textContent).toContain('Host feedback');
        expect(units.getCurrentUnitOfType(UniverInstanceType.UNIVER_DOC)?.getUnitId()).toBe(editorId);

        act(() => {
            bed.univer.createUnit(UniverInstanceType.UNIVER_DOC, { ...createDocData([]), id: 'next-document' });
            units.setCurrentUnitForType('next-document');
        });
        expect(container.textContent).toContain('next-document');
        expect(container.textContent).not.toContain('Host feedback');
    });

    it('keeps detached discussions after anchored ones without duplicating ranges when the revision plugin is absent', () => {
        const data = createDocData(['visible-thread', 'visible-thread', 'resolved-thread']);
        data.body!.customDecorations!.push({ id: 'detached-thread', type: CustomDecorationType.DELETED, startIndex: 7, endIndex: 7 });
        data.body!.revisions = {
            change: { kind: 'insert', author: { name: 'Sam' }, spans: [{ start: 6, end: 10 }] },
        };
        const testBed = createDocCommentTestBed(data);
        univer = testBed.univer;
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('visible-thread', 'Visible document feedback'));
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, { ...createThread('resolved-thread', 'Resolved document feedback'), resolved: true });
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('detached-thread', 'Detached feedback'));

        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;

        expect(container.textContent).toContain('Visible document feedback');
        expect(container.textContent).toContain('Resolved document feedback');
        expect(container.textContent).toContain('Detached feedback');
        expect(container.textContent).toContain('Original text unavailable');
        expect(container.textContent).not.toContain('Range detached-thread');
        expect(container.textContent!.indexOf('Visible document feedback')).toBeLessThan(container.textContent!.indexOf('Detached feedback'));
        expect(container.textContent?.match(/Visible document feedback/g)).toHaveLength(1);
        expect(container.querySelector('[id$="-visible-thread"]')).toBeTruthy();
        expect(container.querySelector('[data-review-card]')).toBeNull();

        const localeService = testBed.get(LocaleService);
        localeService.load({ [LocaleType.ZH_CN]: { ...threadCommentZhCN, ...docsThreadCommentZhCN } });
        act(() => localeService.setLocale(LocaleType.ZH_CN));
        expect(container.textContent).toContain('原文已不可用');
        expect(container.textContent).not.toContain('Original text unavailable');
        expect(container.textContent).toContain('Range visible-thread');
    });

    it.each(['header', 'footer'])('orders %s discussions by offset before detached discussions', (segmentId) => {
        const data = createDocData(['body']);
        const body = createDocData(['later', 'earlier']).body!;
        body.customDecorations![0].startIndex = 6;
        body.customDecorations![0].endIndex = 9;
        if (segmentId === 'header') {
            data.headers = { header: { headerId: segmentId, body } };
        } else {
            data.footers = { footer: { footerId: segmentId, body } };
        }
        const testBed = createDocCommentTestBed(data);
        univer = testBed.univer;
        for (const id of ['detached', 'later', 'earlier', 'body']) {
            testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, {
                ...createThread(id, `Feedback ${id}`),
                segmentId: id === 'later' || id === 'earlier' ? segmentId : '',
            });
        }

        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;
        const threads = container.querySelectorAll<HTMLElement>('[data-comment-thread-id]');
        expect(Array.from(threads, (thread) => thread.dataset.commentThreadId)).toEqual(['body', 'earlier', 'later', 'detached']);
        expect(body.customDecorations?.map((range) => range.id)).toEqual(['later', 'earlier']);
    });

    it('follows a quote cut from the header into the body through save and reopen', () => {
        const data = createDocData(['body']);
        data.headers = { header: { headerId: 'header', body: createDocData(['moved']).body! } };
        const testBed = createDocCommentTestBed(data);
        univer = testBed.univer;
        const { doc, threadCommentModel } = testBed;
        for (const id of ['detached', 'body', 'moved']) {
            threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, {
                ...createThread(id, `Feedback ${id}`),
                segmentId: id === 'moved' ? 'header' : '',
            });
        }

        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;
        const cut = doc.getSelfOrHeaderFooterModel('header')!.sliceBody(0, 5, SliceBodyType.cut)!;
        const json = JSONX.getInstance();
        act(() => {
            doc.apply(json.editOp([{ t: TextXActionType.DELETE, len: 5 }], getRichTextEditPath(doc, 'header')));
        });
        expect(container.textContent).not.toContain('Range moved');
        act(() => {
            doc.apply(json.editOp([{ t: TextXActionType.INSERT, len: 5, body: cut }], getRichTextEditPath(doc)));
        });

        function checkQuotes(panel: HTMLElement) {
            const threads = panel.querySelectorAll<HTMLElement>('[data-comment-thread-id]');
            expect(Array.from(threads, (thread) => thread.dataset.commentThreadId)).toEqual(['moved', 'body', 'detached']);
            expect(threads[0].textContent).toContain('Range moved');
            expect(threads[1].textContent).toContain('Range body');
            expect(threads[2].textContent).toContain('Original text unavailable');
        }

        checkQuotes(container);
        const saved = {
            snapshot: doc.getSnapshot(),
            comments: threadCommentModel.getUnit(DOC_ID).map((thread) => thread.root),
        };
        const serialized = JSON.stringify(saved);
        act(() => rendered.root.unmount());
        container.remove();
        univer.dispose();

        const { snapshot, comments }: typeof saved = JSON.parse(serialized);
        const reopened = createDocCommentTestBed(snapshot);
        univer = reopened.univer;
        for (const comment of comments) {
            reopened.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, comment);
        }
        const panel = renderPanel(reopened.injector);
        root = panel.root;
        container = panel.container;
        checkQuotes(container);
    });

    it('finds a body quote moved to a footer without other comments', () => {
        const data = createDocData([]);
        data.footers = { footer: { footerId: 'footer', body: createDocData(['moved']).body! } };
        const testBed = createDocCommentTestBed(data);
        univer = testBed.univer;
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('moved', 'Moved feedback'));
        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;
        expect(container.textContent).toContain('Range moved');
        expect(container.textContent).not.toContain('Original text unavailable');
    });

    it('renders a retained thread without any ranges until the thread itself is deleted', () => {
        const testBed = createDocCommentTestBed();
        univer = testBed.univer;
        const model = testBed.threadCommentModel;
        model.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('retained', 'Check this figure'));
        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;
        expect(container.textContent).toContain('Check this figure');
        expect(container.textContent).toContain('Original text unavailable');

        const { doc } = testBed;
        act(() => doc.reset(createDocData(['retained'])));
        expect(container.textContent).not.toContain('Original text unavailable');
        expect(container.textContent).toContain('Range retained');
        act(() => doc.reset(createDocData([])));
        expect(container.textContent).toContain('Original text unavailable');
        expect(container.textContent?.match(/Check this figure/g)).toHaveLength(1);

        act(() => {
            model.deleteThread(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, 'retained');
        });
        expect(container.textContent).not.toContain('Check this figure');
    });

    it.each(['header', 'footer'])('tracks the %s quote through deletion and undo', (segmentId) => {
        const data = createDocData([]);
        data.headers = { header: { headerId: 'header', body: createDocData(['header']).body! } };
        data.footers = { footer: { footerId: 'footer', body: createDocData(['footer']).body! } };
        const testBed = createDocCommentTestBed(data);
        univer = testBed.univer;
        const { doc, threadCommentModel } = testBed;
        for (const id of ['header', 'footer']) {
            threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, {
                ...createThread(id, `Check the ${id}`),
                segmentId: id,
            });
        }

        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;
        expect(container.textContent).toContain('Range header');
        expect(container.textContent).toContain('Range footer');
        expect(container.textContent).not.toContain('Original text unavailable');

        const edit = JSONX.getInstance().editOp([
            { t: TextXActionType.DELETE, len: 5 },
        ], getRichTextEditPath(doc, segmentId));
        const undo = JSONX.invertWithDoc(edit, doc.getSnapshot());
        act(() => {
            doc.apply(edit);
        });
        expect(container.textContent).toContain(`Check the ${segmentId}`);
        expect(container.textContent).not.toContain(`Range ${segmentId}`);
        expect(container.textContent).toContain(segmentId === 'header' ? 'Range footer' : 'Range header');
        expect(container.textContent).toContain('Original text unavailable');

        act(() => {
            doc.apply(undo);
        });
        expect(container.textContent).toContain(`Range ${segmentId}`);
        expect(container.textContent).not.toContain('Original text unavailable');
    });

    it('uses the drawing subunit while a drawing comment draft is active', () => {
        expect(getDocCommentPanelSubUnitId({ unitId: DOC_ID, subUnitId: DOC_ID }, DOC_ID)).toBe(DOC_ID);
        expect(getDocCommentPanelSubUnitId({ unitId: 'other-doc', subUnitId: 'other-doc' }, DOC_ID)).toBe(DEFAULT_DOC_SUBUNIT_ID);
        expect(getDocCommentPanelSubUnitId(null, DOC_ID)).toBe(DEFAULT_DOC_SUBUNIT_ID);
        expect(getDocCommentPanelSubUnitId(null, undefined)).toBe(DEFAULT_DOC_SUBUNIT_ID);
    });
});
