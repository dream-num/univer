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
    ICommandService,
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
    SetTextSelectionsOperation,
} from '@univerjs/docs';
import {
    CanvasColorService,
    DocumentEditArea,
    Documents,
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

    it('commits tear-free transitions across viewModel and state$, and stays idempotent', () => {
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
        skeletonManager.getViewModel().reset(replacement);
        skeletonManager.requestLayout();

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

    it('publishes a header when transformer cleanup completes the same switch re-entrantly', () => {
        const { skeletonManager, selectionRenderService, clearSelectedObjects } = createRenderSetup();
        skeletonManager.getSkeleton().calculate();
        const segment = selectionRenderService.currentSegment;
        const observed: string[] = [];
        const sub = segment.state$.subscribe((state) => observed.push(state.id));
        cleanups.push(() => sub.unsubscribe());
        clearSelectedObjects.mockImplementationOnce(() => segment.switchToSegment('header-1', 0));

        segment.switchToSegment('header-1', 0);
        expect(observed).toEqual(['', 'header-1']);
        expect(skeletonManager.getViewModel().getEditArea()).toBe(DocumentEditArea.HEADER);
    });

    it('reads the latest state when subscribing during a view model change', () => {
        const { skeletonManager, selectionRenderService } = createRenderSetup();
        skeletonManager.getSkeleton().calculate();
        const segment = selectionRenderService.currentSegment;
        const observed: IDocSegmentState[] = [];
        const listener = skeletonManager.getViewModel().editAreaChange$.subscribe((area) => {
            if (area === DocumentEditArea.HEADER) {
                const sub = segment.state$.subscribe((state) => observed.push(state));
                cleanups.push(() => sub.unsubscribe());
            }
        });
        cleanups.push(() => listener.unsubscribe());

        const header = segment.switchToSegment('header-1', 0);
        expect(observed).toEqual([header]);
    });

    it('keeps state, viewModel and state$ converged under synchronous re-entrancy (F3)', () => {
        const { skeletonManager, selectionRenderService } = createRenderSetup({ includeFooter: true });
        skeletonManager.getSkeleton().calculate();
        const viewModel = skeletonManager.getViewModel();
        const segment = selectionRenderService.currentSegment;

        // 1. Re-enter switchToBody() synchronously from editAreaChange$.
        const stateEvents: IDocSegmentState[] = [];
        let triggeredAreaReentry = false;
        const subs = [
            viewModel.editAreaChange$.subscribe((area) => {
                if (!triggeredAreaReentry && area === DocumentEditArea.HEADER) {
                    triggeredAreaReentry = true;
                    segment.switchToBody();
                }
            }),
            segment.state$.subscribe((s) => stateEvents.push(s)),
        ];

        const outerReturn = segment.switchToSegment('header-1', 0);
        expect(outerReturn).toBe(DOC_BODY_SEGMENT_STATE);
        expect(segment.state).toBe(DOC_BODY_SEGMENT_STATE);
        expect(viewModel.getEditArea()).toBe(DocumentEditArea.BODY);
        expect(stateEvents[stateEvents.length - 1]).toBe(DOC_BODY_SEGMENT_STATE);

        let lateState: IDocSegmentState | undefined;
        subs.push(segment.state$.subscribe((s) => {
            lateState = s;
        }));
        expect(lateState).toBe(DOC_BODY_SEGMENT_STATE);

        // 2. Re-enter switchToSegment('footer-1') synchronously from state$.
        let triggeredFooterReentry = false;
        subs.push(segment.state$.subscribe((ctx) => {
            if (!triggeredFooterReentry && ctx.id === 'header-1') {
                triggeredFooterReentry = true;
                segment.switchToSegment('footer-1', 0);
            }
        }));
        const laterEvents: IDocSegmentState[] = [];
        subs.push(segment.state$.subscribe((s) => laterEvents.push(s)));
        const footerReturn = segment.switchToSegment('header-1', 0);
        expect(footerReturn.id).toBe('footer-1');
        expect(laterEvents[laterEvents.length - 1]).toBe(footerReturn);
        expect(segment.id).toBe('footer-1');
        expect(viewModel.getEditArea()).toBe(DocumentEditArea.FOOTER);
        expect(stateEvents[stateEvents.length - 1]?.id).toBe('footer-1');

        // 3. Re-enter switchToBody() synchronously from state$ -> outer return still reflects latest state.
        let triggeredStateReentry = false;
        subs.push(segment.state$.subscribe((s) => {
            if (!triggeredStateReentry && s.id === 'header-1') {
                triggeredStateReentry = true;
                segment.switchToBody();
            }
        }));
        const stateReturn = segment.switchToSegment('header-1', 0);
        expect(stateReturn).toBe(DOC_BODY_SEGMENT_STATE);
        expect(segment.state).toBe(DOC_BODY_SEGMENT_STATE);

        subs.forEach((sub) => sub.unsubscribe());
    });

    it('propagates clearTransformer: false across immediate and pending replaceDocRanges and strips it after consumption (F2 + F1)', () => {
        const { model, render, skeletonManager, selectionRenderService, injector, clearSelectedObjects } = createRenderSetup({ includeFooter: true });
        const skeleton = skeletonManager.getSkeleton();
        const documents = new Documents(model.getUnitId(), skeleton);
        render.mainComponent = documents;
        render.scene.addObject(documents);
        skeleton.calculate();

        const selectionManager = injector.get(DocSelectionManagerService);
        injector.get(ICommandService).registerCommand(SetTextSelectionsOperation);
        const unitId = model.getUnitId();
        const target = { unitId, subUnitId: unitId };
        const sub = selectionRenderService.textSelectionInner$.subscribe((params) => {
            if (params != null) {
                selectionManager.__replaceTextRangesWithNoRefresh(params, target);
            }
        });
        cleanups.push(() => sub.unsubscribe());

        // Immediate cross-segment replaceDocRanges with clearTransformer: false preserves selected objects and strips option.
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: 'header-1', segmentPage: 0 }],
            true,
            { clearTransformer: false }
        )).toBe(true);
        expect(selectionRenderService.currentSegment.id).toBe('header-1');
        expect(clearSelectedObjects).not.toHaveBeenCalled();
        expect(selectionManager.getSelectionInfo(target)?.options?.clearTransformer).toBeUndefined();

        // Subsequent cross-segment replaceDocRanges without clearTransformer clears selected objects as usual.
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: '' }],
            true
        )).toBe(true);
        expect(selectionRenderService.currentSegment.isBody).toBe(true);
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);

        // Pending selection with clearTransformer: false exposes pending segmentId and is invalidated by explicit switchToBody() even on BODY.
        skeleton.beginExternalLayout({ reason: 'edit' });
        const requestFooter = () => {
            const current = selectionManager.getSelectionInfo(target)!;
            const textRanges = [{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: 'footer-1', segmentPage: 0 }];
            const options = { clearTransformer: false };
            selectionManager.replaceSelectionInfoWithoutRefresh({
                ...current,
                segmentId: 'footer-1',
                segmentPage: 0,
                textRanges,
                options,
            }, target);
            return selectionRenderService.replaceDocRanges(textRanges, true, options);
        };
        expect(requestFooter()).toBe(false);
        expect(selectionRenderService.hasPendingSelection).toBe(true);
        expect(selectionRenderService.getPendingSegmentId()).toBe('footer-1');
        expect(selectionRenderService.currentSegment.isBody).toBe(true);

        selectionRenderService.currentSegment.switchToBody();
        expect(selectionRenderService.hasPendingSelection).toBe(false);
        expect(selectionRenderService.getPendingSegmentId()).toBeNull();

        // Retry after geometry becomes available preserves clearTransformer: false once and strips it afterward.
        expect(requestFooter()).toBe(false);
        expect(selectionRenderService.getPendingSegmentId()).toBe('footer-1');
        skeleton.cancelExternalLayout();
        skeletonManager.recalculate();

        const pending = selectionManager.getSelectionInfo(target)!;
        expect(selectionRenderService.replaceDocRanges(
            [...pending.textRanges, ...pending.rectRanges],
            false,
            pending.options
        )).toBe(true);
        expect(selectionRenderService.currentSegment.id).toBe('footer-1');
        expect(clearSelectedObjects).toHaveBeenCalledTimes(1);
        expect(selectionManager.getSelectionInfo(target)?.options?.clearTransformer).toBeUndefined();
    });

    it('prevents stale outer replaceDocRanges from overwriting newer selections triggered synchronously during segment commit or publish', () => {
        const { model, render, skeletonManager, selectionRenderService, injector, clearSelectedObjects } = createRenderSetup({ includeFooter: true });
        const skeleton = skeletonManager.getSkeleton();
        const viewModel = skeletonManager.getViewModel();
        const documents = new Documents(model.getUnitId(), skeleton);
        render.mainComponent = documents;
        render.scene.addObject(documents);
        skeleton.calculate();

        const selectionManager = injector.get(DocSelectionManagerService);
        injector.get(ICommandService).registerCommand(SetTextSelectionsOperation);
        const unitId = model.getUnitId();
        const target = { unitId, subUnitId: unitId };
        const subs = [
            selectionManager.refreshSelection$.subscribe((event) => {
                if (event?.unitId === unitId) {
                    selectionRenderService.replaceDocRanges(event.docRanges, event.isEditing, event.options);
                }
            }),
            selectionRenderService.textSelectionInner$.subscribe((params) => {
                if (params != null) {
                    selectionManager.__replaceTextRangesWithNoRefresh(params, target);
                }
            }),
        ];
        cleanups.push(() => subs.forEach((sub) => sub.unsubscribe()));

        // 1. Re-entering replaceDocRanges to another segment during editAreaChange$ must not be overwritten by the outer request.
        let triggeredCrossSegment = false;
        const editAreaSub = viewModel.editAreaChange$.subscribe((area) => {
            if (!triggeredCrossSegment && area === DocumentEditArea.HEADER) {
                triggeredCrossSegment = true;
                selectionManager.replaceDocRanges([{ startOffset: 3, endOffset: 3, collapsed: true, segmentId: '' }], target);
            }
        });
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 1, endOffset: 1, collapsed: true, segmentId: 'header-1', segmentPage: 0 }]
        )).toBe(false);
        editAreaSub.unsubscribe();
        expect(selectionRenderService.currentSegment.isBody).toBe(true);
        expect(selectionManager.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 3, endOffset: 3 });
        expect(selectionRenderService.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 3, endOffset: 3 });

        // 2. Re-entering replaceDocRanges in the SAME segment during currentSegment.state$ must keep the newer offset.
        let triggeredSameSegment = false;
        const stateSub = selectionRenderService.currentSegment.state$.subscribe((state) => {
            if (!triggeredSameSegment && state.id === 'header-1') {
                triggeredSameSegment = true;
                selectionManager.replaceDocRanges([{ startOffset: 4, endOffset: 4, collapsed: true, segmentId: 'header-1', segmentPage: 0 }], target);
            }
        });
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 1, endOffset: 1, collapsed: true, segmentId: 'header-1', segmentPage: 0 }]
        )).toBe(false);
        stateSub.unsubscribe();
        expect(selectionRenderService.currentSegment.id).toBe('header-1');
        expect(selectionManager.getActiveTextRange()).toMatchObject({ segmentId: 'header-1', startOffset: 4, endOffset: 4 });
        expect(selectionRenderService.getActiveTextRange()).toMatchObject({ segmentId: 'header-1', startOffset: 4, endOffset: 4 });

        // 3. Re-entering an unresolved selection (pendingSelection) during clearSelectedObjects must not be clobbered by the outer request.
        clearSelectedObjects.mockImplementationOnce(() => {
            skeleton.beginExternalLayout({ reason: 'edit' });
            const textRanges = [{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: 'footer-1', segmentPage: 0 }];
            selectionManager.replaceSelectionInfoWithoutRefresh({
                ...selectionManager.getSelectionInfo(target)!,
                segmentId: 'footer-1',
                segmentPage: 0,
                textRanges,
            }, target);
            selectionRenderService.replaceDocRanges(textRanges);
        });
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 0, endOffset: 0, collapsed: true, segmentId: '' }]
        )).toBe(false);
        skeleton.cancelExternalLayout();
        expect(selectionRenderService.hasPendingSelection).toBe(true);
        expect(selectionRenderService.getPendingSegmentId()).toBe('footer-1');
        expect(selectionManager.getSelectionInfo(target)?.segmentId).toBe('footer-1');

        // 4. Re-entering switchToBody() during state$ without replaceDocRanges must not paint stale header offsets onto body.
        selectionRenderService.replaceDocRanges([{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: '' }]);
        let triggeredSwitchBody = false;
        const bodySub = selectionRenderService.currentSegment.state$.subscribe((ctx) => {
            if (!triggeredSwitchBody && ctx.id === 'header-1') {
                triggeredSwitchBody = true;
                selectionRenderService.currentSegment.switchToBody();
            }
        });
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 5, endOffset: 5, collapsed: true, segmentId: 'header-1', segmentPage: 0 }]
        )).toBe(false);
        bodySub.unsubscribe();
        expect(selectionRenderService.currentSegment.isBody).toBe(true);
        expect(selectionManager.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 2, endOffset: 2 });

        // 5. Re-entering replaceDocRanges during empty-range fallback commit (deleted segment) must not wipe the newer selection.
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 1, endOffset: 1, collapsed: true, segmentId: 'footer-1', segmentPage: 0 }]
        )).toBe(true);
        delete model.getSnapshot().footers!['footer-1'];
        let triggeredEmptyReset = false;
        const emptyResetSub = viewModel.editAreaChange$.subscribe((area) => {
            if (!triggeredEmptyReset && area === DocumentEditArea.BODY) {
                triggeredEmptyReset = true;
                selectionManager.replaceDocRanges([{ startOffset: 4, endOffset: 4, collapsed: true, segmentId: '' }], target);
            }
        });
        expect(selectionRenderService.replaceDocRanges([])).toBe(false);
        emptyResetSub.unsubscribe();
        expect(selectionRenderService.currentSegment.isBody).toBe(true);
        expect(selectionManager.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 4, endOffset: 4 });
        expect(selectionRenderService.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 4, endOffset: 4 });

        // 6. Re-entering replaceDocRanges during textSelectionInner$ must keep the newer selection and skip stale outer focus.
        const focusSpy = vi.spyOn(selectionRenderService, 'focus');
        let triggeredInnerReentry = false;
        const innerReentrySub = selectionRenderService.textSelectionInner$.subscribe((params) => {
            if (!triggeredInnerReentry && params?.textRanges[0]?.startOffset === 1) {
                triggeredInnerReentry = true;
                selectionRenderService.replaceDocRanges(
                    [{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: '' }],
                    true,
                    { shouldFocus: false }
                );
            }
        });
        expect(selectionRenderService.replaceDocRanges(
            [{ startOffset: 1, endOffset: 1, collapsed: true, segmentId: '' }],
            true,
            { forceFocus: true }
        )).toBe(false);
        innerReentrySub.unsubscribe();
        expect(focusSpy).not.toHaveBeenCalled();
        expect(selectionManager.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 2, endOffset: 2 });
        expect(selectionRenderService.getActiveTextRange()).toMatchObject({ segmentId: '', startOffset: 2, endOffset: 2 });
    });
});
