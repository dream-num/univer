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

/**
 * @vitest-environment jsdom
 */

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import type { ISuccinctDocRangeParam, RenderUnit } from '@univerjs/engine-render';
import {
    BooleanNumber,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    getRichTextEditPath,
    ICommandService,
    IConfirmService,
    IUniverInstanceService,
    JSONX,
    LocaleService,
    LocaleType,
    PositionedObjectLayoutType,
    registerDependencies,
    SectionType,
    TestConfirmService,
    TextXActionType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    CreateHeaderFooterCommand,
    DocLayoutExecutorService,
    DocReviewService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    DocStateEmitService,
    ReviewDocumentRevisionCommand,
    RichTextEditingMutation,
    SetSectionHeaderFooterLinkCommand,
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DocumentEditArea,
    ICanvasColorService,
    IRenderManagerService,
    RenderManagerService,
} from '@univerjs/engine-render';
import {
    BuiltInUIPart,
    ComponentManager,
    DesktopConfirmService,
    DesktopLayoutService,
    DesktopRibbonService,
    IconManager,
    ILayoutService,
    IMenuManagerService,
    IMessageService,
    IRibbonService,
    IUIPartsService,
    MenuManagerService,
    MockMessageService,
    RediContext,
    UIPartsService,
} from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CloseHeaderFooterCommand,
    CoreHeaderFooterCommand,
} from '../../../../commands/commands/doc-header-footer.command';
import { DocHeaderFooterRibbonOperation } from '../../../../commands/operations/doc-header-footer-ribbon.operation';
import enUS from '../../../../locale/en-US';
import { DocSelectionRenderService } from '../../../../services/selection/doc-selection-render.service';
import { DocHeaderFooterOptions } from '../DocHeaderFooterOptions';
import { DocHeaderFooterRibbonControl } from '../DocHeaderFooterRibbonControl';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNIT_ID = 'header-footer-options-doc';
const cleanups: Array<() => void> = [];

async function renderHeaderFooterOptions(desktop = false, pending = false) {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    if (desktop) {
        registerDependencies(injector, [
            [ComponentManager],
            [IconManager],
            [IUIPartsService, { useClass: UIPartsService }],
            [IConfirmService, { useClass: DesktopConfirmService }],
        ]);
    } else {
        injector.add([IConfirmService, { useClass: TestConfirmService }]);
    }
    injector.add([IMessageService, { useClass: MockMessageService }]);
    injector.add([IMenuManagerService, { useClass: MenuManagerService }]);
    injector.add([IRibbonService, { useClass: DesktopRibbonService }]);
    injector.add([DocLayoutExecutorService]);
    injector.add([DocSelectionManagerService]);
    injector.add([DocReviewService]);
    injector.add([DocStateEmitService]);
    injector.add([DocStateChangeManagerService]);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const first = `A${DataStreamTreeTokenType.PAGE_BREAK}B${DataStreamTreeTokenType.PAGE_BREAK}C\r\n`;
    const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: UNIT_ID,
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: 300, height: 400 },
            defaultHeaderId: 'default-header',
            defaultFooterId: 'default-footer',
            marginTop: 40,
            marginHeader: 12,
            marginFooter: 18,
        },
        headers: { 'default-header': { headerId: 'default-header', body: {
            dataStream: 'Header\r\n',
            paragraphs: [{ paragraphId: 'header-p', startIndex: 6 }],
            revisions: pending ? { edit: { kind: 'insert', author: { name: 'Ann' }, spans: [{ start: 0, end: 1 }] } } : undefined,
            textRuns: [],
        } } },
        body: {
            dataStream: `${first}D\r\n`,
            paragraphs: [
                { paragraphId: 'first-p', startIndex: first.length - 2 },
                { paragraphId: 'second-p', startIndex: first.length + 1 },
            ],
            sectionBreaks: [
                { sectionId: 'first-section', startIndex: first.length - 1 },
                {
                    sectionId: 'section_options',
                    startIndex: first.length + 2,
                    sectionType: SectionType.NEXT_PAGE,
                    pageNumberStart: 1,
                },
            ],
            textRuns: [],
        },
    });
    injector.get(IUniverInstanceService).focusUnit(UNIT_ID);
    const render = injector.get(IRenderManagerService).createRender(UNIT_ID) as RenderUnit;
    render.deactivate();
    render.addRenderDependencies([[DocSkeletonManagerService], [DocSelectionRenderService]]);
    const skeletonManager = render.with(DocSkeletonManagerService);
    skeletonManager.getSkeleton().calculate();
    skeletonManager.getViewModel().setEditArea(DocumentEditArea.HEADER);
    const selection = render.with(DocSelectionRenderService);
    selection.setSegmentPage(3);
    selection.setSegment('default-header');
    const commands = injector.get(ICommandService);
    for (const command of [CoreHeaderFooterCommand, CreateHeaderFooterCommand, SetSectionHeaderFooterLinkCommand, RichTextEditingMutation, SetTextSelectionsOperation, CloseHeaderFooterCommand, DocHeaderFooterRibbonOperation]) {
        commands.registerCommand(command);
    }
    const state = { ranges: [] as ISuccinctDocRangeParam[] };
    const subscription = injector.get(DocSelectionManagerService).refreshSelection$.subscribe((event) => {
        if (event) {
            state.ranges = event.docRanges;
        }
    });
    cleanups.push(() => subscription.unsubscribe());
    const container = document.createElement('div');
    cleanups.push(() => container.remove());
    document.body.appendChild(container);
    const root = createRoot(container);
    cleanups.push(() => act(() => root.unmount()));
    await act(async () => {
        root.render(
            <RediContext.Provider value={{ injector }}>
                <DocHeaderFooterOptions unitId={UNIT_ID} />
            </RediContext.Provider>
        );
    });
    return { model, injector, selection, skeletonManager, container, state, root };
}

function changeInput(input: HTMLInputElement, value: string) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('DocHeaderFooterOptions', () => {
    afterEach(() => cleanups.splice(0).reverse().forEach((dispose) => dispose()));

    it('creates and selects a first-page header at a restarted section on the fourth physical page', async () => {
        const rendered = await renderHeaderFooterOptions();
        const { container } = rendered;
        expect(rendered.skeletonManager.getSkeleton().getSkeletonData()?.pages.map((page) => page.pageNumber))
            .toEqual([1, 2, 3, 1]);
        const firstPageCheckbox = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1];
        const focus = document.createElement('input');
        container.appendChild(focus);
        const registration = rendered.injector.get(ILayoutService).registerFocusHandler(
            UniverInstanceType.UNIVER_DOC,
            () => focus.focus()
        );
        try {
            await act(async () => firstPageCheckbox.click());
            const section = rendered.model.getSnapshot().body!.sectionBreaks![1];
            expect(section.useFirstPageHeaderFooter).toBe(BooleanNumber.TRUE);
            expect(section.firstPageHeaderId).toBeTruthy();
            expect(rendered.model.getSelfOrHeaderFooterModel(section.firstPageHeaderId)).toBeDefined();
            expect(rendered.selection.getSegment()).toBe(section.firstPageHeaderId);
            expect(document.activeElement).toBe(focus);
        } finally {
            registration.dispose();
        }
    });

    it('confirms a replacement after the compact navigation menu closes', async () => {
        const { container, injector, model, root } = await renderHeaderFooterOptions(true);
        await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
        const section = () => model.getBody()!.sectionBreaks![1];
        expect(section().defaultHeaderId).toBeTruthy();
        const commands = injector.get(ICommandService);
        commands.registerCommand(ReviewDocumentRevisionCommand);
        const actions = JSONX.getInstance().editOp([
            { t: TextXActionType.INSERT, len: 5, body: { dataStream: 'Peer ' } },
        ], getRichTextEditPath(model, section().defaultHeaderId!));
        await act(async () => {
            await commands.executeCommand(RichTextEditingMutation.id, {
                unitId: UNIT_ID,
                segmentId: section().defaultHeaderId,
                actions,
            }, { fromCollab: true });
            injector.get(DocReviewService).setWriteMode(model, 'suggest');
        });
        const [Confirm] = injector.get(IUIPartsService).getComponents(BuiltInUIPart.GLOBAL);
        const NativeObserver = globalThis.ResizeObserver;
        const observer = vi.spyOn(globalThis, 'ResizeObserver').mockImplementation(class extends NativeObserver {
            constructor(private readonly _resize: ResizeObserverCallback) {
                super(_resize);
            }

            override observe(element: Element) {
                if (element.getAttribute('role') === 'toolbar') {
                    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 620, 40));
                    this._resize([], this);
                } else {
                    super.observe(element);
                }
            }
        });
        cleanups.push(() => observer.mockRestore());
        await act(async () => root.render(
            <RediContext.Provider value={{ injector }}>
                <div role="toolbar"><DocHeaderFooterRibbonControl kind="navigation" /></div>
                <Confirm />
            </RediContext.Provider>
        ));
        const trigger = container.querySelector('button')!;
        expect(trigger.textContent).toContain('Navigation');
        await act(async () => {
            trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        });
        const checkbox = document.querySelector<HTMLInputElement>('[role="menu"] input[type="checkbox"]')!;
        await act(async () => checkbox.click());
        expect(document.body.textContent).toContain('cannot be rejected in review');
        expect(checkbox.isConnected).toBe(false);
        expect(section().defaultHeaderId).toBeTruthy();
        await act(async () => document.querySelector<HTMLButtonElement>('footer button:last-child')!.click());
        expect(section().defaultHeaderId).toBeUndefined();
    });

    it.each(['direct', 'suggest'] as const)('explains why a reviewed header stays linked in %s mode', async (mode) => {
        const { container, injector, model } = await renderHeaderFooterOptions(false, true);
        injector.get(ICommandService).registerCommand(ReviewDocumentRevisionCommand);
        injector.get(DocReviewService).setWriteMode(model, mode);
        const show = vi.spyOn(injector.get(IMessageService), 'show');
        const link = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        await act(async () => link.click());
        expect(link.checked).toBe(true);
        expect(model.getBody()!.sectionBreaks![1].defaultHeaderId).toBeUndefined();
        expect(show).toHaveBeenCalledWith(expect.objectContaining({ content: enUS['docs-ui'].headerFooter.resolveBeforeUnlink }));
    });

    it('keeps the independent header when relinking is cancelled and relinks after confirmation', async () => {
        const { container, injector, model } = await renderHeaderFooterOptions();
        const link = () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        await act(async () => link().click());
        const independent = model.getBody()!.sectionBreaks![1].defaultHeaderId;
        expect(independent).toBeTruthy();
        expect(link().checked).toBe(false);
        const confirm = vi.spyOn(injector.get(IConfirmService), 'confirm').mockResolvedValueOnce(false);
        await act(async () => link().click());
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(model.getBody()!.sectionBreaks![1].defaultHeaderId).toBe(independent);
        confirm.mockResolvedValueOnce(true);
        await act(async () => link().click());
        expect(model.getBody()!.sectionBreaks![1].defaultHeaderId).toBeUndefined();
    });

    it.each(['switch', 'return', 'unmount', 'mode'])('invalidates a pending link when its editing context changes (%s)', async (action) => {
        const { container, injector, model, root } = await renderHeaderFooterOptions();
        const link = () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        await act(async () => link().click());
        const independent = model.getBody()!.sectionBreaks![1].defaultHeaderId!;
        expect(independent).toBeTruthy();
        let confirm!: (result: boolean) => void;
        vi.spyOn(injector.get(IConfirmService), 'confirm').mockImplementationOnce(() => new Promise((resolve) => {
            confirm = resolve;
        }));
        await act(async () => link().click());
        const instances = injector.get(IUniverInstanceService);
        await act(async () => {
            if (action === 'unmount') {
                root.render(null);
            } else if (action === 'mode') {
                injector.get(ICommandService).registerCommand(ReviewDocumentRevisionCommand);
                injector.get(DocReviewService).setWriteMode(model, 'suggest');
            } else {
                instances.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, { id: 'other-doc', documentStyle: {} });
                instances.focusUnit('other-doc');
                if (action === 'return') instances.focusUnit(UNIT_ID);
            }
        });
        await act(async () => confirm(true));
        expect(model.getBody()!.sectionBreaks![1].defaultHeaderId).toBe(independent);
        expect(model.getSnapshot().headers?.[independent]).toBeDefined();
    });

    it.each(['current', 'previous', 'unrelated'])('checks edits to the %s text box during link confirmation', async (owner) => {
        const { container, injector, model } = await renderHeaderFooterOptions();
        const link = () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        await act(async () => link().click());
        const section = () => model.getBody()!.sectionBreaks![1];
        const independent = section().defaultHeaderId!;
        const json = JSONX.getInstance();
        const drawing = {
            drawingId: 'box',
            unitId: UNIT_ID,
            subUnitId: UNIT_ID,
            drawingType: DrawingTypeEnum.DRAWING_SHAPE,
            layoutType: PositionedObjectLayoutType.INLINE,
            docTransform: {
                size: { width: 20, height: 10 },
                angle: 0,
                positionH: { relativeFrom: 0, posOffset: 0 },
                positionV: { relativeFrom: 0, posOffset: 0 },
            },
            textBox: { body: { dataStream: 'Box\r\n' } },
        };
        const drawings = model.getSnapshot().drawings;
        model.apply(drawings ? json.insertOp(['drawings', 'box'], drawing) : json.insertOp(['drawings'], { box: drawing }));
        if (owner !== 'unrelated') {
            const id = owner === 'previous' ? 'default-header' : independent;
            model.apply(json.editOp([{
                t: TextXActionType.INSERT,
                len: 1,
                body: { dataStream: '\b', customBlocks: [{ startIndex: 0, blockId: 'box' }] },
            }], getRichTextEditPath(model, id)));
        }
        let confirm!: (value: boolean) => void;
        vi.spyOn(injector.get(IConfirmService), 'confirm').mockImplementationOnce(() => new Promise((resolve) => {
            confirm = resolve;
        }));
        await act(async () => link().click());
        const segmentId = 'textBox/box';
        const actions = json.editOp([
            { t: TextXActionType.INSERT, len: 5, body: { dataStream: 'Peer ' } },
        ], getRichTextEditPath(model, segmentId));
        await act(async () => {
            await injector.get(ICommandService).executeCommand(RichTextEditingMutation.id, { unitId: UNIT_ID, segmentId, actions }, { fromCollab: true });
            confirm(true);
        });
        expect(model.getSnapshot().drawings?.box.textBox?.body.dataStream).toBe('Peer Box\r\n');
        expect(section().defaultHeaderId).toBe(owner === 'unrelated' ? undefined : independent);
    });

    it.each(['replace', 'edit', 'previous', 'body'])('revalidates the pending link after a peer edit (%s)', async (action) => {
        const { container, injector, model } = await renderHeaderFooterOptions();
        const link = () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
        await act(async () => link().click());
        const section = () => model.getBody()!.sectionBreaks![1];
        const commands = injector.get(ICommandService);
        const params = { unitId: UNIT_ID, sectionId: section().sectionId, kind: 'header', variant: 'default' };
        let confirm!: (result: boolean) => void;
        vi.spyOn(injector.get(IConfirmService), 'confirm').mockImplementationOnce(() => new Promise((resolve) => {
            confirm = resolve;
        }));
        await act(async () => link().click());
        await act(async () => {
            if (action === 'replace') {
                expect(await commands.executeCommand(SetSectionHeaderFooterLinkCommand.id, {
                    ...params,
                    linkedToPrevious: true,
                })).toBe(true);
                expect(await commands.executeCommand(SetSectionHeaderFooterLinkCommand.id, {
                    ...params,
                    linkedToPrevious: false,
                    segmentId: 'peerId',
                })).toBe(true);
            }
            let segmentId = '';
            if (action === 'previous') segmentId = 'default-header';
            else if (action !== 'body') segmentId = section().defaultHeaderId!;
            const actions = JSONX.getInstance().editOp([
                { t: TextXActionType.INSERT, len: 5, body: { dataStream: 'Peer ' } },
            ], getRichTextEditPath(model, segmentId));
            await commands.executeCommand(RichTextEditingMutation.id, { unitId: UNIT_ID, segmentId, actions }, { fromCollab: true });
        });
        const peerId = section().defaultHeaderId;
        await act(async () => confirm(true));
        if (action === 'body') {
            expect(section().defaultHeaderId).toBeUndefined();
            expect(model.getBody()!.dataStream.startsWith('Peer ')).toBe(true);
        } else {
            expect(section().defaultHeaderId).toBe(peerId);
            const edited = action === 'previous' ? 'default-header' : peerId;
            expect(model.getSelfOrHeaderFooterModel(edited)!.getBody()!.dataStream).toBe('Peer Header\r\n');
        }
    });

    it('persists section margin edits and returns the caret to the body when closed', async () => {
        const rendered = await renderHeaderFooterOptions();
        const { container } = rendered;
        const headerMargin = container.querySelector<HTMLInputElement>('input[type="text"]')!;
        await act(async () => changeInput(headerMargin, '25.5'));
        expect(rendered.model.getSnapshot().body!.sectionBreaks![1].marginHeader).toBe(25.5);
        expect(rendered.model.getSnapshot().documentStyle.marginHeader).toBe(12);
        const closeButton = Array.from(container.querySelectorAll('button')).find((button) => (
            button.textContent?.includes(rendered.injector.get(LocaleService).t('docs-ui.headerFooter.closeHeaderFooter'))
        ))!;
        await act(async () => closeButton.click());
        expect(rendered.skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
        expect(rendered.selection.getSegment()).toBe('');
        expect(rendered.selection.getSegmentPage()).toBe(-1);
        expect(rendered.state.ranges).toEqual([expect.objectContaining({ startOffset: 0, endOffset: 0 })]);
    });
});
