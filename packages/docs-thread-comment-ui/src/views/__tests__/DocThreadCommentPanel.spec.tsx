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

import type { DocumentDataModel, IDisposable, IDocumentBody, IDocumentData, Injector } from '@univerjs/core';
import type { IRender } from '@univerjs/engine-render';
import type { IThreadComment } from '@univerjs/thread-comment';
import type { ISidebarMethodOptions } from '@univerjs/ui';
import type { Root } from 'react-dom/client';
import {
    CustomDecorationType,
    Disposable,
    ICommandService,
    IUniverInstanceService,
    LocaleType,
    toDisposable,
    Univer,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { DocSelectionManagerService, SetTextSelectionsOperation } from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import { IRenderManagerService } from '@univerjs/engine-render';
import { IThreadCommentAuthzService, IThreadCommentDataSourceService, ThreadCommentAuthzService, ThreadCommentDataSourceService, ThreadCommentModel } from '@univerjs/thread-comment';
import { SetActiveCommentOperation, ThreadCommentDraftService, ThreadCommentPanelService } from '@univerjs/thread-comment-ui';
import threadCommentEnUS from '@univerjs/thread-comment-ui/locale/en-US';
import { ComponentManager, ISidebarService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ShowCommentPanelOperation } from '../../commands/operations/show-comment-panel.operation';
import { DocThreadCommentSelectionController } from '../../controllers/doc-thread-comment-selection.controller';
import docsThreadCommentEnUS from '../../locale/en-US';
import { DocThreadCommentService } from '../../services/doc-thread-comment.service';
import { DocThreadCommentPanel, getDocCommentPanelSubUnitId } from '../DocThreadCommentPanel';

const DOC_ID = 'doc-thread-comment-panel-test';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class TestSidebarService extends Disposable implements ISidebarService {
    readonly sidebarOptions$ = new Subject<ISidebarMethodOptions>();
    readonly scrollEvent$ = new Subject<Event>();
    private _options: ISidebarMethodOptions = {};
    private _container?: HTMLElement;

    open(params: ISidebarMethodOptions): IDisposable {
        this._options = { ...params, visible: true };
        this.sidebarOptions$.next(this._options);
        return toDisposable(() => this.close());
    }

    close(): void {
        this._options = { ...this._options, visible: false };
        this.sidebarOptions$.next(this._options);
        this._options.onClose?.();
    }

    get visible(): boolean {
        return this._options.visible ?? false;
    }

    get options(): ISidebarMethodOptions {
        return this._options;
    }

    get width(): number | undefined {
        return undefined;
    }

    setWidth(): void {}

    getContainer(): HTMLElement | undefined {
        return this._container;
    }

    setContainer(element?: HTMLElement): void {
        this._container = element;
    }

    override dispose(): void {
        super.dispose();
        this.sidebarOptions$.complete();
        this.scrollEvent$.complete();
    }
}

class TestRenderManagerService implements Pick<IRenderManagerService, 'getRenderUnitById'> {
    getRenderUnitById(): IRender | null {
        return null;
    }
}

function createDocData(decorationIds: string[]): IDocumentData {
    return {
        id: DOC_ID,
        body: {
            dataStream: 'Alpha beta gamma\r\n',
            textRuns: [],
            paragraphs: [],
            sectionBreaks: [],
            customBlocks: [],
            customDecorations: decorationIds.map((id) => ({
                id,
                type: CustomDecorationType.COMMENT,
                startIndex: 0,
                endIndex: 4,
            })),
        },
        documentStyle: {
            pageSize: {
                width: 594.3,
                height: 840.51,
            },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
    };
}

function createTextBody(text: string): IDocumentBody {
    const dataStream = `${text}\r\n`;
    return {
        dataStream,
        textRuns: [],
        paragraphs: [
            {
                startIndex: dataStream.length - 2,
                paragraphId: `paragraph-${text}`,
            },
        ],
        sectionBreaks: [
            {
                sectionId: `section-${text}`,
                startIndex: dataStream.length - 1,
            },
        ],
    };
}

function createThread(id: string, text: string, resolved = false): IThreadComment {
    return {
        id,
        threadId: id,
        ref: `Range ${id}`,
        unitId: DOC_ID,
        subUnitId: DEFAULT_DOC_SUBUNIT_ID,
        dT: '2026-06-17T00:00:00.000Z',
        personId: 'user-1',
        resolved,
        text: createTextBody(text),
    };
}

function createPanelTestBed(decorationIds: string[]) {
    const univer = new Univer({
        locale: LocaleType.EN_US,
        locales: {
            [LocaleType.EN_US]: { ...threadCommentEnUS, ...docsThreadCommentEnUS },
        },
    });
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector) as Injector['get'];

    injector.add([ComponentManager]);
    injector.add([DocSelectionManagerService]);
    injector.add([IRenderManagerService, { useClass: TestRenderManagerService as never }]);
    injector.add([IThreadCommentAuthzService, { useClass: ThreadCommentAuthzService }]);
    injector.add([IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }]);
    injector.add([ThreadCommentModel]);
    injector.add([ISidebarService, { useClass: TestSidebarService as never }]);
    injector.add([ThreadCommentDraftService]);
    injector.add([ThreadCommentPanelService]);
    injector.add([DocThreadCommentService]);

    univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData(decorationIds));
    get(IUniverInstanceService).focusUnit(DOC_ID);
    get(UserManagerService).setCurrentUser({ userID: 'user-1', name: 'Ada' });
    get(ICommandService).registerCommand(SetActiveCommentOperation);

    return {
        univer,
        injector,
        get,
        threadCommentModel: get(ThreadCommentModel),
        panelService: get(ThreadCommentPanelService),
    };
}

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

    it('follows the innermost comment without opening the sidebar until explicitly requested', async () => {
        const testBed = createPanelTestBed([]);
        univer = testBed.univer;
        const { get, injector, panelService, threadCommentModel } = testBed;
        const doc = get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID)!;
        const data = createDocData([]);
        data.body!.customDecorations = [
            { id: 'outer', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 10 },
            { id: 'older', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 5 },
            { id: 'newest', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 5 },
            { id: 'not-comment', type: CustomDecorationType.DELETED, startIndex: 0, endIndex: 5 },
        ];
        doc.reset(data);
        for (const { id } of data.body!.customDecorations) {
            threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread(id, id));
        }

        const commands = get(ICommandService);
        commands.registerCommand(SetTextSelectionsOperation);
        commands.registerCommand(ShowCommentPanelOperation);
        injector.add([DocThreadCommentSelectionController]);
        get(DocThreadCommentSelectionController);
        await commands.executeCommand(SetTextSelectionsOperation.id, {
            unitId: DOC_ID,
            ranges: [{ startOffset: 1, endOffset: 1, collapsed: true }],
        });

        expect(panelService.activeCommentId?.commentId).toBe('newest');
        expect(get(ISidebarService).visible).toBe(false);
        await commands.executeCommand(ShowCommentPanelOperation.id);
        expect(get(ISidebarService).visible).toBe(true);
    });

    it('keeps detached discussions after anchored ones without duplicating repeated ranges', () => {
        const testBed = createPanelTestBed(['visible-thread', 'visible-thread']);
        univer = testBed.univer;
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('visible-thread', 'Visible document feedback'));
        testBed.threadCommentModel.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('detached-thread', 'Detached feedback'));

        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;

        expect(container.textContent).toContain('Visible document feedback');
        expect(container.textContent).toContain('Detached feedback');
        expect(container.textContent).toContain('Original text unavailable');
        expect(container.textContent).not.toContain('Range detached-thread');
        expect(container.textContent!.indexOf('Visible document feedback')).toBeLessThan(container.textContent!.indexOf('Detached feedback'));
        expect(container.textContent?.match(/Visible document feedback/g)).toHaveLength(1);
    });

    it('renders a retained thread without any ranges until the thread itself is deleted', () => {
        const testBed = createPanelTestBed([]);
        univer = testBed.univer;
        const model = testBed.get(ThreadCommentModel);
        model.addComment(DOC_ID, DEFAULT_DOC_SUBUNIT_ID, createThread('retained', 'Check this figure'));
        const rendered = renderPanel(testBed.injector);
        root = rendered.root;
        container = rendered.container;
        expect(container.textContent).toContain('Check this figure');
        expect(container.textContent).toContain('Original text unavailable');

        const doc = testBed.get(IUniverInstanceService).getUnit<DocumentDataModel>(DOC_ID)!;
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

    it('uses the drawing subunit while a drawing comment draft is active', () => {
        expect(getDocCommentPanelSubUnitId({ unitId: DOC_ID, subUnitId: DOC_ID }, DOC_ID)).toBe(DOC_ID);
        expect(getDocCommentPanelSubUnitId({ unitId: 'other-doc', subUnitId: 'other-doc' }, DOC_ID)).toBe(DEFAULT_DOC_SUBUNIT_ID);
        expect(getDocCommentPanelSubUnitId(null, DOC_ID)).toBe(DEFAULT_DOC_SUBUNIT_ID);
        expect(getDocCommentPanelSubUnitId(null, undefined)).toBe(DEFAULT_DOC_SUBUNIT_ID);
    });
});
