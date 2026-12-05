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
import type { Root } from 'react-dom/client';
import {
    CustomDecorationType,
    getRichTextEditPath,
    JSONX,
    LocaleService,
    LocaleType,
    SliceBodyType,
    TextXActionType,
} from '@univerjs/core';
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

function renderPanel(injector: Injector) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
        root.render(
            <RediContext.Provider value={{ injector }}>
                <DocThreadCommentPanel />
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

    it('interleaves pending revisions with attached comments and ignores unrelated decorations', () => {
        const data = createDocData(['visible-thread', 'visible-thread']);
        data.body!.customDecorations!.push({ id: 'detached-thread', type: CustomDecorationType.DELETED, startIndex: 7, endIndex: 7 });
        data.body!.revisions = {
            change: { kind: 'insert', author: { name: 'Sam' }, spans: [{ start: 6, end: 10 }] },
        };
        const testBed = createDocCommentTestBed(data);
        univer = testBed.univer;
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('visible-thread', 'Visible document feedback'));
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('detached-thread', 'Detached feedback'));

        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;

        expect(container.textContent).toContain('Visible document feedback');
        expect(container.textContent).not.toContain('Detached feedback');
        expect(container.textContent?.match(/Visible document feedback/g)).toHaveLength(1);
        const card = container.querySelector('[data-review-card]')!;
        const thread = container.querySelector(`[id$="-visible-thread"]`)!;
        expect(card.textContent).toContain('beta');
        expect(thread.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(thread.parentElement).toBe(card.closest('section')?.parentElement);
    });

    it('uses the drawing subunit while a drawing comment draft is active', () => {
        expect(getDocCommentPanelSubUnitId({ unitId: DOC_ID, subUnitId: DOC_ID }, DOC_ID)).toBe(DOC_ID);
        expect(getDocCommentPanelSubUnitId({ unitId: 'other-doc', subUnitId: 'other-doc' }, DOC_ID)).toBe(DEFAULT_DOC_SUBUNIT_ID);
        expect(getDocCommentPanelSubUnitId(null, DOC_ID)).toBe(DEFAULT_DOC_SUBUNIT_ID);
        expect(getDocCommentPanelSubUnitId(null, undefined)).toBe(DEFAULT_DOC_SUBUNIT_ID);
    });
});
