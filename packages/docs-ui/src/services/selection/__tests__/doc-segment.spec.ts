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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import type { IDocSegmentState } from '@univerjs/docs';
import type { RenderUnit } from '@univerjs/engine-render';
import {
    DataStreamTreeTokenType,
    DocumentFlavor,
    IUniverInstanceService,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DOC_BODY_SEGMENT_STATE,
    DocLayoutExecutorService,
    DocSegmentKind,
    DocSelectionManagerService,
    DocSkeletonManagerService,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DocumentEditArea,
    ICanvasColorService,
    IRenderManagerService,
    RenderManagerService,
} from '@univerjs/engine-render';
import { DesktopLayoutService, ILayoutService } from '@univerjs/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileDocSelectionRenderService } from '../../mobile/doc-selection-render.service';
import { DocSelectionRenderService } from '../doc-selection-render.service';

const cleanups: Array<() => void> = [];
afterEach(() => cleanups.splice(0).reverse().forEach((dispose) => dispose()));

function createDocSnapshot(id: string, options?: { includeFooter?: boolean }): IDocumentData {
    return {
        id,
        body: {
            dataStream: `Page1${DataStreamTreeTokenType.PAGE_BREAK}Page2\r\n`,
            paragraphs: [{ paragraphId: 'p1', startIndex: 11 }],
            sectionBreaks: [{ sectionId: 'sec-1', startIndex: 12 }],
        },
        headers: {
            'header-1': {
                headerId: 'header-1',
                body: { dataStream: 'Header\r\n', paragraphs: [{ paragraphId: 'hp1', startIndex: 6 }] },
            },
        },
        footers: options?.includeFooter
            ? {
                'footer-1': {
                    footerId: 'footer-1',
                    body: { dataStream: 'Footer\r\n', paragraphs: [{ paragraphId: 'fp1', startIndex: 6 }] },
                },
            }
            : {},
        notes: {
            'note-1': {
                noteId: 'note-1',
                type: 'footnote',
                body: { dataStream: 'Note\r\n', paragraphs: [{ paragraphId: 'np1', startIndex: 4 }] },
            },
        },
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: 300, height: 400 },
            marginTop: 40,
            marginBottom: 40,
            defaultHeaderId: 'header-1',
            ...(options?.includeFooter ? { defaultFooterId: 'footer-1' } : {}),
        },
    };
}

function createRenderSetup(options?: { mobile?: boolean; includeFooter?: boolean }) {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    injector.add([DocLayoutExecutorService]);
    injector.add([DocSelectionManagerService]);
    const model = univer.createUnit<IDocumentData, DocumentDataModel>(
        UniverInstanceType.UNIVER_DOC,
        createDocSnapshot('doc-segment-unit', { includeFooter: options?.includeFooter })
    );
    injector.get(IUniverInstanceService).focusUnit(model.getUnitId());
    const render = injector.get(IRenderManagerService).createRender(model.getUnitId()) as RenderUnit;
    render.deactivate();
    const clearSelectedObjects = vi.fn();
    vi.spyOn(render.scene, 'getTransformer').mockReturnValue({ clearSelectedObjects } as never);
    render.addRenderDependencies([
        [DocSkeletonManagerService],
        options?.mobile
            ? [DocSelectionRenderService, { useClass: MobileDocSelectionRenderService }]
            : [DocSelectionRenderService],
    ]);
    const skeletonManager = render.with(DocSkeletonManagerService);
    const calculateSpy = vi.spyOn(skeletonManager.getSkeleton(), 'calculate');
    const selectionRenderService = render.with(DocSelectionRenderService);
    return { univer, injector, model, render, skeletonManager, selectionRenderService, clearSelectedObjects, calculateSpy };
}

describe('DocSegment (via DocSelectionRenderService.currentSegment)', () => {
    it('initializes at body without triggering layout or clearing selected objects', () => {
        const { selectionRenderService, clearSelectedObjects, calculateSpy } = createRenderSetup();
        const segment = selectionRenderService.currentSegment;

        expect(segment.state).toBe(DOC_BODY_SEGMENT_STATE);
        expect(segment.isBody).toBe(true);
        expect(segment.isHeaderFooter).toBe(false);
        expect(clearSelectedObjects).not.toHaveBeenCalled();
        expect(calculateSpy).not.toHaveBeenCalled();
    });

    it('commits tear-free transitions across viewModel, segmentContext$, and state$, and stays idempotent', () => {
        const { skeletonManager, selectionRenderService, clearSelectedObjects } = createRenderSetup({ includeFooter: true });
        skeletonManager.getSkeleton().calculate();
        const viewModel = skeletonManager.getViewModel();
        const segment = selectionRenderService.currentSegment;

        const observed: Array<{ source: string; id: string; page: number; area: DocumentEditArea; cleared: number }> = [];
        const subs = [
            viewModel.editAreaChange$.subscribe((area) => {
                if (area != null) {
                    observed.push({
                        source: 'viewModel',
                        id: segment.id,
                        page: segment.page,
                        area,
                        cleared: clearSelectedObjects.mock.calls.length,
                    });
                }
            }),
            selectionRenderService.segmentContext$.subscribe((ctx) => {
                observed.push({
                    source: 'compat',
                    id: ctx.segmentId,
                    page: ctx.segmentPage,
                    area: viewModel.getEditArea(),
                    cleared: clearSelectedObjects.mock.calls.length,
                });
            }),
            segment.state$.subscribe((state) => {
                observed.push({
                    source: 'state$',
                    id: state.id,
                    page: state.page,
                    area: state.editArea,
                    cleared: clearSelectedObjects.mock.calls.length,
                });
            }),
        ];
        cleanups.push(() => subs.forEach((sub) => sub.unsubscribe()));
        observed.length = 0;

        const firstState = segment.switchToSegment('header-1', 1);
        expect(firstState).toEqual({
            id: 'header-1',
            kind: DocSegmentKind.HEADER,
            page: 1,
            editArea: DocumentEditArea.HEADER,
        });
        expect(segment.isHeader).toBe(true);
        expect(segment.isHeaderFooter).toBe(true);
        expect(observed).toEqual([
            { source: 'viewModel', id: 'header-1', page: 1, area: DocumentEditArea.HEADER, cleared: 1 },
            { source: 'compat', id: 'header-1', page: 1, area: DocumentEditArea.HEADER, cleared: 1 },
            { source: 'state$', id: 'header-1', page: 1, area: DocumentEditArea.HEADER, cleared: 1 },
        ]);

        // Idempotent switch preserves exact reference and emits nothing.
        observed.length = 0;
        expect(segment.switchToSegment('header-1', 1)).toBe(firstState);
        expect(observed).toEqual([]);
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);

        // Moving the same header across pages updates page without clearing selected drawings.
        const movedPage = segment.switchToSegment('header-1', 0);
        expect(movedPage).toEqual({
            id: 'header-1',
            kind: DocSegmentKind.HEADER,
            page: 0,
            editArea: DocumentEditArea.HEADER,
        });
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);

        // Opting out of transformer cleanup preserves selected drawing controls on segment switch.
        segment.switchToSegment('footer-1', 0, { clearTransformer: false });
        expect(segment.isFooter).toBe(true);
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);
    });

    it('switches edit area atomically when target exists and refuses to corrupt state when missing', () => {
        const { skeletonManager, selectionRenderService } = createRenderSetup({ includeFooter: false });
        skeletonManager.getSkeleton().calculate();
        const segment = selectionRenderService.currentSegment;

        segment.switchToSegment('header-1', 0);
        const before = segment.state;
        // Page 0 has no footer -> must stay on header-1 instead of creating a header-id + FOOTER mismatch.
        expect(segment.switchToEditArea(DocumentEditArea.FOOTER, 0)).toBe(before);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.HEADER);
        expect(segment.id).toBe('header-1');

        // Switching to body returns cleanly to BODY.
        expect(segment.switchToEditArea(DocumentEditArea.BODY, 0)).toBe(DOC_BODY_SEGMENT_STATE);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.BODY);
    });

    it('reads updated snapshots dynamically when a render unit swaps its document model and stops emitting after dispose', () => {
        const { univer, render, skeletonManager, selectionRenderService } = createRenderSetup();
        skeletonManager.getSkeleton().calculate();
        const replacement = univer.createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            {
                id: 'swapped-unit',
                body: { dataStream: 'Swapped\r\n', paragraphs: [{ paragraphId: 'sp1', startIndex: 7 }] },
                headers: {
                    'swapped-header': {
                        headerId: 'swapped-header',
                        body: { dataStream: 'SH\r\n', paragraphs: [{ paragraphId: 'shp1', startIndex: 2 }] },
                    },
                },
                documentStyle: {
                    documentFlavor: DocumentFlavor.TRADITIONAL,
                    defaultHeaderId: 'swapped-header',
                },
            }
        );
        (render as unknown as { _renderContext: { unit: DocumentDataModel } })._renderContext.unit = replacement;
        vi.spyOn(skeletonManager.getSkeleton(), 'getSkeletonData').mockReturnValue({ pages: [] } as never);

        const next = selectionRenderService.currentSegment.switchToSegment('swapped-header', 0);
        expect(next.id).toBe('swapped-header');
        expect(next.kind).toBe(DocSegmentKind.HEADER);

        const states: IDocSegmentState[] = [];
        let completed = false;
        const sub = selectionRenderService.currentSegment.state$.subscribe({
            next: (state) => states.push(state),
            complete: () => { completed = true; },
        });
        selectionRenderService.dispose();
        expect(completed).toBe(true);
        const countAfterDispose = states.length;
        expect(selectionRenderService.currentSegment.switchToBody()).toBe(next);
        expect(states.length).toBe(countAfterDispose);
        sub.unsubscribe();
    });

    it('is inherited by MobileDocSelectionRenderService', () => {
        const { skeletonManager, selectionRenderService } = createRenderSetup({ mobile: true, includeFooter: true });
        skeletonManager.getSkeleton().calculate();
        expect(selectionRenderService).toBeInstanceOf(MobileDocSelectionRenderService);

        selectionRenderService.currentSegment.switchToSegment('footer-1', 0);
        expect(selectionRenderService.currentSegment.isFooter).toBe(true);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.FOOTER);
    });
});
