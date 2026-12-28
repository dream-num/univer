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

import type { DependencyIdentifier, DocumentDataModel, ICommand, IDocumentData } from '@univerjs/core';
import type { Root } from 'react-dom/client';
import { within } from '@testing-library/react';
import {
    BooleanNumber,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    UndoCommand,
    UniverInstanceType,
    WrapTextType,
} from '@univerjs/core';
import { ConfigProvider } from '@univerjs/design';
import { DocSkeletonManagerService, RichTextEditingMutation } from '@univerjs/docs';
import { DocDrawingController, DocDrawingService, IDocDrawingService } from '@univerjs/docs-drawing';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import { DocumentEditArea, IRenderManagerService } from '@univerjs/engine-render';
import { RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { createDocUiTestBed } from '../../../__tests__/create-doc-ui-test-bed';
import {
    UpdateDocDrawingDistanceCommand,
    UpdateDocDrawingWrapTextCommand,
} from '../../../commands/commands/update-doc-drawing.command';
import { DocDrawingAddRemoveController } from '../../../controllers/doc-drawing-notification.controller';
import locale from '../../../locale/en-US';
import { DocDrawingGestureService } from '../../../services/doc-drawing-gesture.service';
import { DocRefreshDrawingsService } from '../../../services/doc-refresh-drawings.service';
import { DocDrawingTextWrap } from '../DocDrawingTextWrap';
import { MobileDocDrawingTextWrap } from '../MobileDocDrawingTextWrap';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNIT_ID = 'doc-drawing-text-wrap-doc';
const DRAWING_ID = 'image-1';

class TestDocSkeletonManagerService {
    constructor(private readonly _docData: IDocumentData) {}

    getSkeleton() {
        const drawingOrigin = this._docData.drawings?.[DRAWING_ID];
        return {
            getSkeletonData: () => ({
                pages: [{
                    marginTop: 72,
                    marginLeft: 90,
                    marginBottom: 72,
                    pageWidth: 594,
                    pageHeight: 840,
                    headerId: '',
                    footerId: '',
                    skeDrawings: new Map(
                        drawingOrigin
                            ? [[DRAWING_ID, {
                                drawingId: DRAWING_ID,
                                aLeft: 24,
                                aTop: 42,
                                columnLeft: 8,
                                lineTop: 10,
                                blockAnchorTop: 12,
                                drawingOrigin,
                            }]]
                            : []
                    ),
                    skeTables: new Map(),
                }],
                skeHeaders: new Map(),
                skeFooters: new Map(),
            }),
        };
    }

    getViewModel() {
        return {
            getEditArea: () => DocumentEditArea.BODY,
            reset: () => undefined,
        };
    }
}

class TestDocSelectionRenderService {
    private _segment = '';
    private _segmentPage = 0;

    getSegment() {
        return this._segment;
    }

    setSegment(segment: string) {
        this._segment = segment;
    }

    getSegmentPage() {
        return this._segmentPage;
    }

    setSegmentPage(page: number) {
        this._segmentPage = page;
    }

    blur() {
        return undefined;
    }
}

class TestScene {
    controlRefreshCount = 0;

    getTransformerByCreate() {
        return {
            refreshControls: () => {
                this.controlRefreshCount += 1;
            },
        };
    }
}

class TestRenderManagerService {
    private readonly _scene = new TestScene();
    private readonly _skeletonManager: TestDocSkeletonManagerService;
    private readonly _selectionRenderService = new TestDocSelectionRenderService();
    private _render: unknown;

    constructor(docData: IDocumentData) {
        this._skeletonManager = new TestDocSkeletonManagerService(docData);
    }

    addRender(_unitId: string, render: unknown) {
        this._render = render;
    }

    getRenderUnitById(_unitId: string) {
        return {
            ...(this._render as object),
            scene: this._scene,
            with: <T,>(token: DependencyIdentifier<T>) => {
                if (token === DocSkeletonManagerService) {
                    return this._skeletonManager as T;
                }

                if (token === DocSelectionRenderService) {
                    return this._selectionRenderService as T;
                }

                throw new Error(`Unexpected render dependency: ${String(token)}`);
            },
        };
    }
}

function createDocData(): IDocumentData {
    return {
        id: UNIT_ID,
        body: {
            dataStream: '\b\r\n',
            customBlocks: [{
                startIndex: 0,
                blockId: DRAWING_ID,
            }],
        },
        drawings: {
            [DRAWING_ID]: {
                drawingId: DRAWING_ID,
                unitId: UNIT_ID,
                subUnitId: UNIT_ID,
                drawingType: 'image',
                layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
                wrapText: WrapTextType.BOTH_SIDES,
                distT: 1,
                distL: 2,
                distB: 3,
                distR: 4,
                docTransform: {
                    positionH: {
                        relativeFrom: ObjectRelativeFromH.PAGE,
                        posOffset: 0,
                    },
                    positionV: {
                        relativeFrom: ObjectRelativeFromV.PAGE,
                        posOffset: 0,
                    },
                },
            } as never,
        },
        drawingsOrder: [DRAWING_ID],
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

function createPanelTestBed(docData: IDocumentData = createDocData(), focusDrawingIds: string[] = [DRAWING_ID]) {
    const testBed = createDocUiTestBed(docData, [
        [IRenderManagerService, { useValue: new TestRenderManagerService(docData) as never }],
    ]);
    const { injector } = testBed;

    injector.add([DocDrawingService]);
    injector.add([IDocDrawingService, { useClass: DocDrawingService }]);
    injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);
    injector.add([DocDrawingGestureService]);
    injector.add([DocRefreshDrawingsService]);
    injector.add([DocDrawingController]);
    injector.add([DocDrawingAddRemoveController]);

    const commandService = injector.get(ICommandService);
    [
        UpdateDocDrawingDistanceCommand,
        UpdateDocDrawingWrapTextCommand,
        RichTextEditingMutation as unknown as ICommand,
    ].forEach((command) => commandService.registerCommand(command));

    injector.get(LocaleService).load({
        [LocaleType.EN_US]: locale,
    });
    injector.get(LocaleService).setLocale(LocaleType.EN_US);

    injector.get(DocDrawingController).loadDrawingDataForUnit(UNIT_ID);
    injector.get(DocDrawingAddRemoveController);
    injector.get(IDrawingManagerService).focusDrawing(focusDrawingIds.map((drawingId) => ({
        unitId: UNIT_ID,
        subUnitId: UNIT_ID,
        drawingId,
    })));

    return testBed;
}

function renderPanel(
    root: Root,
    testBed: ReturnType<typeof createPanelTestBed>,
    mobile = false,
    drawingId = DRAWING_ID
) {
    const Panel = mobile ? MobileDocDrawingTextWrap : DocDrawingTextWrap;
    const snapshot = testBed.doc.getSnapshot();
    const drawing = snapshot.drawings?.[drawingId] ??
        Object.values(snapshot.notes ?? {}).map((note) => note.drawings?.[drawingId]).find(Boolean);

    act(() => {
        root.render(
            <RediContext.Provider value={{ injector: testBed.injector }}>
                <ConfigProvider mountContainer={document.body}>
                    <Panel drawings={[drawing as never]} />
                </ConfigProvider>
            </RediContext.Provider>
        );
    });
}

function currentDrawing(testBed: ReturnType<typeof createPanelTestBed>) {
    return testBed.get(IUniverInstanceService)
        .getUnit<DocumentDataModel>(UNIT_ID, UniverInstanceType.UNIVER_DOC)!
        .getSnapshot()
        .drawings![DRAWING_ID];
}

function getRadioInput(container: HTMLElement, index: number): HTMLInputElement {
    return container.querySelectorAll<HTMLInputElement>('[data-u-comp="radio"] input')[index];
}

function getNumberInput(container: HTMLElement, index: number): HTMLInputElement {
    return container.querySelectorAll<HTMLInputElement>('[data-u-comp="input"] input')[index];
}

function setInputValue(input: HTMLInputElement, value: string) {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    valueSetter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('DocDrawingTextWrap', () => {
    let root: Root | undefined;
    let container: HTMLDivElement | undefined;
    let currentTestBed: ReturnType<typeof createPanelTestBed> | undefined;

    it('applies mobile wrapping and distance controls and reflects the current model', async () => {
        const testBed = createPanelTestBed();
        currentTestBed = testBed;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, testBed, true);
        const view = within(container);

        await act(async () => {
            view.getByRole('button', { name: 'Right only' }).click();
        });
        expect(currentDrawing(testBed).wrapText).toBe(WrapTextType.RIGHT);
        expect(view.getByRole('button', { name: 'Right only' }).getAttribute('aria-pressed')).toBe('true');

        const topInput = view.getByLabelText<HTMLInputElement>('Top(px)');
        await act(async () => setInputValue(topInput, '15'));
        expect(currentDrawing(testBed).distT).toBe(15);

        await act(async () => {
            view.getByRole('button', { name: 'Top and bottom' }).click();
        });
        expect(currentDrawing(testBed).layoutType).toBe(PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM);
        expect(view.queryByRole('button', { name: 'Right only' })).toBeNull();
        expect(view.queryByLabelText('Left(px)')).toBeNull();
        expect(view.getByLabelText<HTMLInputElement>('Top(px)').value).toBe('15');
    });

    afterEach(() => {
        act(() => {
            root?.unmount();
        });
        container?.remove();
        currentTestBed?.univer.dispose();
        root = undefined;
        container = undefined;
        currentTestBed = undefined;
    });

    it('persists behind-text wrapping on the focused drawing', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        await act(async () => {
            getRadioInput(container!, 3).click();
            await Promise.resolve();
        });

        expect(currentDrawing(currentTestBed)).toMatchObject({
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            behindDoc: BooleanNumber.TRUE,
            docTransform: {
                positionH: {
                    relativeFrom: ObjectRelativeFromH.PAGE,
                    posOffset: 0,
                },
                positionV: {
                    relativeFrom: ObjectRelativeFromV.PAGE,
                    posOffset: 0,
                },
            },
        });
    });

    it('persists in-front-of-text wrapping on the focused drawing', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        await act(async () => {
            getRadioInput(container!, 4).click();
            await Promise.resolve();
        });

        expect(currentDrawing(currentTestBed)).toMatchObject({
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            behindDoc: BooleanNumber.FALSE,
            docTransform: {
                positionH: {
                    relativeFrom: ObjectRelativeFromH.PAGE,
                    posOffset: 0,
                },
                positionV: {
                    relativeFrom: ObjectRelativeFromV.PAGE,
                    posOffset: 0,
                },
            },
        });
    });

    it('preserves wrap metadata when switching to top-and-bottom text flow', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        await act(async () => {
            getRadioInput(container!, 2).click();
            await Promise.resolve();
        });

        expect(currentDrawing(currentTestBed)).toMatchObject({
            layoutType: PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM,
            wrapText: WrapTextType.BOTH_SIDES,
            distT: 1,
            distL: 2,
            distB: 3,
            distR: 4,
            docTransform: {
                positionH: {
                    relativeFrom: ObjectRelativeFromH.PAGE,
                    posOffset: 0,
                },
                positionV: {
                    relativeFrom: ObjectRelativeFromV.PAGE,
                    posOffset: 0,
                },
            },
        });
    });

    it('persists left distance from text on the focused drawing', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        const leftDistanceInput = getNumberInput(container, 1);

        await act(async () => {
            setInputValue(leftDistanceInput, '12.5');
            await Promise.resolve();
        });

        expect(currentDrawing(currentTestBed)).toMatchObject({
            distT: 1,
            distL: 12.5,
            distB: 3,
            distR: 4,
        });
    });

    it('disables side distance controls when text only wraps above and below the drawing', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        await act(async () => {
            getRadioInput(container!, 2).click();
            await Promise.resolve();
        });

        expect(getNumberInput(container, 0).disabled).toBe(false);
        expect(getNumberInput(container, 2).disabled).toBe(false);
        expect(getNumberInput(container, 1).disabled).toBe(true);
        expect(getNumberInput(container, 3).disabled).toBe(true);
    });

    it('persists right-only text wrapping on the focused drawing', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        await act(async () => {
            getRadioInput(container!, 7).click();
            await Promise.resolve();
        });

        expect(currentDrawing(currentTestBed)).toMatchObject({
            layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
            wrapText: WrapTextType.RIGHT,
        });
    });

    it('hides the text wrapping controls when doc drawing focus is cleared', async () => {
        currentTestBed = createPanelTestBed();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        expect(container.firstElementChild?.classList.contains('univer-hidden')).toBe(false);

        await act(async () => {
            currentTestBed!.get(IDrawingManagerService).focusDrawing([]);
            await Promise.resolve();
        });

        expect(container.firstElementChild?.classList.contains('univer-hidden')).toBe(true);
    });

    it.each([
        { layoutType: PositionedObjectLayoutType.WRAP_TIGHT, label: 'Tight', mobile: false },
        { layoutType: PositionedObjectLayoutType.WRAP_THROUGH, label: 'Through', mobile: false },
        { layoutType: PositionedObjectLayoutType.WRAP_TIGHT, label: 'Tight', mobile: true },
        { layoutType: PositionedObjectLayoutType.WRAP_THROUGH, label: 'Through', mobile: true },
    ])('renders imported $label wrapping without throwing and switches cleanly to Square (mobile: $mobile)', async ({ layoutType, label, mobile }) => {
        const data = createDocData();
        data.drawings![DRAWING_ID].layoutType = layoutType;
        currentTestBed = createPanelTestBed(data);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed, mobile);
        const view = within(container);

        if (mobile) {
            const readonlyRow = view.getByRole('button', { name: label }) as HTMLButtonElement;
            expect(readonlyRow.disabled).toBe(true);
            expect(readonlyRow.getAttribute('aria-pressed')).toBe('true');
            for (const writableLabel of ['In line with text', 'Square', 'Top and bottom', 'Behind text', 'In front of text']) {
                expect(view.getByRole('button', { name: writableLabel }).getAttribute('aria-pressed')).toBe('false');
            }

            await act(async () => {
                view.getByRole('button', { name: 'Square' }).click();
                await Promise.resolve();
            });
            expect(currentDrawing(currentTestBed).layoutType).toBe(PositionedObjectLayoutType.WRAP_SQUARE);
            expect(view.queryByRole('button', { name: label })).toBeNull();
            expect(view.getByRole('button', { name: 'Square' }).getAttribute('aria-pressed')).toBe('true');
        } else {
            const readonlyRadio = getRadioInput(container, 5);
            expect(readonlyRadio.checked).toBe(true);
            expect(readonlyRadio.disabled).toBe(true);
            expect(container.textContent).toContain(label);
            for (let i = 0; i < 5; i += 1) {
                expect(getRadioInput(container, i).checked).toBe(false);
            }

            await act(async () => {
                getRadioInput(container!, 1).click();
                await Promise.resolve();
            });
            expect(currentDrawing(currentTestBed).layoutType).toBe(PositionedObjectLayoutType.WRAP_SQUARE);
            expect(container.querySelectorAll('[data-u-comp="radio"] input')).toHaveLength(8);
            expect(getRadioInput(container, 1).checked).toBe(true);
        }
    });

    it('enables wrapText and left/right distances for unrotated tight/through while disabling top/bottom and all controls for rotated or polygon wrap', async () => {
        const data = createDocData();
        data.drawings![DRAWING_ID].layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
        data.drawings![DRAWING_ID].distT = 5;
        data.drawings![DRAWING_ID].distL = 6;
        data.drawings![DRAWING_ID].distB = 7;
        data.drawings![DRAWING_ID].distR = 8;
        data.drawings![DRAWING_ID].wrapText = WrapTextType.LEFT;
        data.drawings![DRAWING_ID].docTransform.angle = 0;

        currentTestBed = createPanelTestBed(data);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        // Indices: 0..4 writable styles, 5 readonly Tight, 6..8 wrapText sides
        expect(getRadioInput(container, 6).disabled).toBe(false);
        expect(getRadioInput(container, 7).checked).toBe(true);
        expect(getNumberInput(container, 0).disabled).toBe(true);
        expect(getNumberInput(container, 0).value).toBe('5.0');
        expect(getNumberInput(container, 1).disabled).toBe(false);
        expect(getNumberInput(container, 1).value).toBe('6.0');
        expect(getNumberInput(container, 2).disabled).toBe(true);
        expect(getNumberInput(container, 2).value).toBe('7.0');
        expect(getNumberInput(container, 3).disabled).toBe(false);
        expect(getNumberInput(container, 3).value).toBe('8.0');

        await act(async () => {
            setInputValue(getNumberInput(container!, 1), '14');
            await Promise.resolve();
        });
        expect(currentDrawing(currentTestBed)).toMatchObject({
            distT: 5,
            distL: 14,
            distB: 7,
            distR: 8,
        });

        // Clean up and verify rotated WRAP_TIGHT and WRAP_POLYGON disable wrapText and all distance inputs while preserving stored values.
        for (const variant of [
            { layoutType: PositionedObjectLayoutType.WRAP_TIGHT, angle: 25, firstWrapTextRadioIndex: 6 },
            { layoutType: PositionedObjectLayoutType.WRAP_POLYGON, angle: 0, firstWrapTextRadioIndex: 5 },
        ]) {
            act(() => root!.unmount());
            currentTestBed.univer.dispose();

            const variantData = createDocData();
            variantData.drawings![DRAWING_ID].layoutType = variant.layoutType;
            variantData.drawings![DRAWING_ID].distT = 5;
            variantData.drawings![DRAWING_ID].distL = 6;
            variantData.drawings![DRAWING_ID].distB = 7;
            variantData.drawings![DRAWING_ID].distR = 8;
            variantData.drawings![DRAWING_ID].docTransform.angle = variant.angle;

            currentTestBed = createPanelTestBed(variantData);
            root = createRoot(container);
            renderPanel(root, currentTestBed);

            if (variant.layoutType === PositionedObjectLayoutType.WRAP_POLYGON) {
                // Internal WRAP_POLYGON must not expose a "Polygon" option or mislabel as any writable style.
                expect(container.querySelectorAll('[data-u-comp="radio"] input')).toHaveLength(8);
                for (let i = 0; i < 5; i += 1) {
                    expect(getRadioInput(container, i).checked).toBe(false);
                }
            }
            expect(getRadioInput(container, variant.firstWrapTextRadioIndex).disabled).toBe(true);
            expect(getNumberInput(container, 0).disabled).toBe(true);
            expect(getNumberInput(container, 1).disabled).toBe(true);
            expect(getNumberInput(container, 2).disabled).toBe(true);
            expect(getNumberInput(container, 3).disabled).toBe(true);
            expect(getNumberInput(container, 1).value).toBe('6.0');
        }
    });

    it('resolves note drawings through findDocDrawing and disables floating wrap controls', () => {
        const data = createDocData();
        data.notes = {
            'note-1': {
                body: {
                    dataStream: '\b\r\n',
                    customBlocks: [{ startIndex: 0, blockId: 'note-img' }],
                },
                drawings: {
                    'note-img': {
                        drawingId: 'note-img',
                        unitId: UNIT_ID,
                        subUnitId: UNIT_ID,
                        drawingType: 'image',
                        layoutType: PositionedObjectLayoutType.INLINE,
                        wrapText: WrapTextType.BOTH_SIDES,
                        distT: 1,
                        distL: 2,
                        distB: 3,
                        distR: 4,
                        docTransform: {
                            positionH: { relativeFrom: ObjectRelativeFromH.PAGE, posOffset: 0 },
                            positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 0 },
                        },
                    } as never,
                },
                drawingsOrder: ['note-img'],
            } as never,
        };
        currentTestBed = createPanelTestBed(data, ['note-img']);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed, false, 'note-img');

        expect(getRadioInput(container, 0).checked).toBe(true);
        expect(getRadioInput(container, 5).disabled).toBe(true);
        expect(getNumberInput(container, 0).disabled).toBe(true);
        expect(getNumberInput(container, 1).disabled).toBe(true);
    });

    it.each([
        { order: ['image-1', 'image-2'], mobile: false },
        { order: ['image-2', 'image-1'], mobile: false },
        { order: ['image-1', 'image-2'], mobile: true },
        { order: ['image-2', 'image-1'], mobile: true },
    ])('unifies multi-selected drawings to the first drawing style and skips repeat no-op clicks ($order, mobile: $mobile)', async ({ order, mobile }) => {
        const data = createDocData();
        data.body!.dataStream = '\b\b\r\n';
        data.body!.customBlocks = [
            { startIndex: 0, blockId: 'image-1' },
            { startIndex: 1, blockId: 'image-2' },
        ];
        data.drawings!['image-2'] = {
            ...structuredClone(data.drawings!['image-1']),
            drawingId: 'image-2',
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            behindDoc: BooleanNumber.FALSE,
        };
        data.drawingsOrder = ['image-1', 'image-2'];

        currentTestBed = createPanelTestBed(data, order);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed, mobile, order[0]);
        const view = within(container);

        // Mixed selection must show un-unified state (nothing selected).
        if (mobile) {
            expect(view.getByRole('button', { name: 'Square' }).getAttribute('aria-pressed')).toBe('false');
            expect(view.getByRole('button', { name: 'In front of text' }).getAttribute('aria-pressed')).toBe('false');
            await act(async () => {
                view.getByRole('button', { name: 'Square' }).click();
                await Promise.resolve();
            });
        } else {
            expect(getRadioInput(container, 1).checked).toBe(false);
            expect(getRadioInput(container, 4).checked).toBe(false);
            await act(async () => {
                getRadioInput(container!, 1).click();
                await Promise.resolve();
            });
        }

        const drawings = currentTestBed.doc.getSnapshot().drawings!;
        expect(drawings['image-1'].layoutType).toBe(PositionedObjectLayoutType.WRAP_SQUARE);
        expect(drawings['image-2'].layoutType).toBe(PositionedObjectLayoutType.WRAP_SQUARE);

        // Clicking Square again once all drawings match must not dispatch another command.
        const executed: string[] = [];
        const disp = currentTestBed.get(ICommandService).onCommandExecuted((cmd) => executed.push(cmd.id));
        if (mobile) {
            expect(view.getByRole('button', { name: 'Square' }).getAttribute('aria-pressed')).toBe('true');
            await act(async () => {
                view.getByRole('button', { name: 'Square' }).click();
                await Promise.resolve();
            });
        } else {
            expect(getRadioInput(container, 1).checked).toBe(true);
            await act(async () => {
                getRadioInput(container!, 1).click();
                await Promise.resolve();
            });
        }
        disp.dispose();
        expect(executed).toEqual([]);

        // Undo restores the original mixed styles and resets the panel back to the un-unified state.
        await act(async () => {
            expect(await currentTestBed!.get(ICommandService).executeCommand(UndoCommand.id)).toBe(true);
            await Promise.resolve();
        });
        const undoneDrawings = currentTestBed.doc.getSnapshot().drawings!;
        expect(undoneDrawings['image-1'].layoutType).toBe(PositionedObjectLayoutType.WRAP_SQUARE);
        expect(undoneDrawings['image-2'].layoutType).toBe(PositionedObjectLayoutType.WRAP_NONE);
        if (mobile) {
            expect(view.getByRole('button', { name: 'Square' }).getAttribute('aria-pressed')).toBe('false');
            expect(view.getByRole('button', { name: 'In front of text' }).getAttribute('aria-pressed')).toBe('false');
        } else {
            expect(getRadioInput(container, 1).checked).toBe(false);
            expect(getRadioInput(container, 4).checked).toBe(false);
        }
    });

    it('distinguishes behindDoc across multi-selected WRAP_NONE drawings and blanks mixed distance inputs so unifying to the first value works', async () => {
        const data = createDocData();
        data.body!.dataStream = '\b\b\r\n';
        data.body!.customBlocks = [
            { startIndex: 0, blockId: 'image-1' },
            { startIndex: 1, blockId: 'image-2' },
        ];
        data.drawings!['image-1'].distL = 2;
        data.drawings!['image-2'] = {
            ...structuredClone(data.drawings!['image-1']),
            drawingId: 'image-2',
            distL: 10,
        };
        data.drawingsOrder = ['image-1', 'image-2'];

        currentTestBed = createPanelTestBed(data, ['image-1', 'image-2']);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        // Mixed distL (2 vs 10) renders empty so typing 2 unifies both drawings to 2.
        const leftInput = getNumberInput(container, 1);
        expect(leftInput.value).toBe('');
        await act(async () => {
            setInputValue(leftInput, '2');
            await Promise.resolve();
        });
        expect(currentTestBed.doc.getSnapshot().drawings!['image-1'].distL).toBe(2);
        expect(currentTestBed.doc.getSnapshot().drawings!['image-2'].distL).toBe(2);

        // Switch to mixed behindDoc WRAP_NONE and unify to Behind text.
        act(() => root!.unmount());
        currentTestBed.univer.dispose();

        const noneData = createDocData();
        noneData.body!.dataStream = '\b\b\r\n';
        noneData.body!.customBlocks = [
            { startIndex: 0, blockId: 'image-1' },
            { startIndex: 1, blockId: 'image-2' },
        ];
        noneData.drawings!['image-1'].layoutType = PositionedObjectLayoutType.WRAP_NONE;
        noneData.drawings!['image-1'].behindDoc = BooleanNumber.TRUE;
        noneData.drawings!['image-2'] = {
            ...structuredClone(noneData.drawings!['image-1']),
            drawingId: 'image-2',
            behindDoc: BooleanNumber.FALSE,
        };
        noneData.drawingsOrder = ['image-1', 'image-2'];

        currentTestBed = createPanelTestBed(noneData, ['image-1', 'image-2']);
        root = createRoot(container);
        renderPanel(root, currentTestBed);

        expect(getRadioInput(container, 3).checked).toBe(false);
        expect(getRadioInput(container, 4).checked).toBe(false);
        await act(async () => {
            getRadioInput(container!, 3).click();
            await Promise.resolve();
        });
        expect(currentTestBed.doc.getSnapshot().drawings!['image-1'].behindDoc).toBe(BooleanNumber.TRUE);
        expect(currentTestBed.doc.getSnapshot().drawings!['image-2'].behindDoc).toBe(BooleanNumber.TRUE);
    });

    it.each([false, true])('disables wrap parameters by intersection when multi-selecting Tight and Polygon (mobile: %s)', (mobile) => {
        const data = createDocData();
        data.body!.dataStream = '\b\b\r\n';
        data.body!.customBlocks = [
            { startIndex: 0, blockId: 'image-1' },
            { startIndex: 1, blockId: 'image-2' },
        ];
        data.drawings!['image-1'].layoutType = PositionedObjectLayoutType.WRAP_TIGHT;
        data.drawings!['image-1'].docTransform.angle = 0;
        data.drawings!['image-2'] = {
            ...structuredClone(data.drawings!['image-1']),
            drawingId: 'image-2',
            layoutType: PositionedObjectLayoutType.WRAP_POLYGON,
        };
        data.drawingsOrder = ['image-1', 'image-2'];

        currentTestBed = createPanelTestBed(data, ['image-1', 'image-2']);
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        renderPanel(root, currentTestBed, mobile);
        const view = within(container);

        if (mobile) {
            expect(view.queryByRole('button', { name: 'Left only' })).toBeNull();
            expect(view.queryByLabelText('Left(px)')).toBeNull();
            expect(view.queryByLabelText('Top(px)')).toBeNull();
        } else {
            expect(getRadioInput(container, 5).disabled).toBe(true);
            expect(getNumberInput(container, 0).disabled).toBe(true);
            expect(getNumberInput(container, 1).disabled).toBe(true);
            expect(getNumberInput(container, 2).disabled).toBe(true);
            expect(getNumberInput(container, 3).disabled).toBe(true);
        }
    });
});
