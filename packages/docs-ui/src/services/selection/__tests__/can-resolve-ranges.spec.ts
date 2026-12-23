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
import type { RenderUnit } from '@univerjs/engine-render';
import {
    DOC_RANGE_TYPE,
    DocumentFlavor,
    IUniverInstanceService,
    RANGE_DIRECTION,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { DocLayoutExecutorService, DocSelectionManagerService, DocSkeletonManagerService } from '@univerjs/docs';
import {
    CanvasColorService,
    Documents,
    ICanvasColorService,
    IRenderManagerService,
    NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
    RenderManagerService,
} from '@univerjs/engine-render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { genEmptyTable, genTableSource } from '../../../commands/commands/table/table';
import { canResolveDocRanges } from '../can-resolve-ranges';

const cleanups: Array<() => void> = [];
afterEach(() => {
    cleanups.splice(0).reverse().forEach((dispose) => dispose());
    vi.restoreAllMocks();
});

function createTableRenderBed() {
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([DocLayoutExecutorService]);
    injector.add([DocSelectionManagerService]);

    const table = genEmptyTable(2, 2);
    const tableSource = genTableSource(2, 2, 360);
    const suffix = 'TailText\r\n';
    const dataStream = `${table.dataStream}${suffix}`;
    const tailStart = table.dataStream.length;

    const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: 'can-resolve-ranges-doc',
        body: {
            dataStream,
            textRuns: [{ st: 0, ed: dataStream.length - 2, ts: {} }],
            paragraphs: [
                ...table.paragraphs,
                { paragraphId: 'tail-p', startIndex: dataStream.length - 2 },
            ],
            sectionBreaks: [
                ...table.sectionBreaks,
                { sectionId: 'body-s', startIndex: dataStream.length - 1 },
            ],
            tables: [{ startIndex: 0, endIndex: table.dataStream.length, tableId: 'table-1' }],
            customBlocks: [],
        },
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: 594.3, height: 840.51 },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
        tableSource: {
            'table-1': { ...tableSource, tableId: 'table-1' },
        },
    });
    injector.get(IUniverInstanceService).focusUnit(model.getUnitId());

    const render = injector.get(IRenderManagerService).createRender(model.getUnitId()) as RenderUnit;
    render.deactivate();
    render.addRenderDependencies([[DocSkeletonManagerService]]);
    const skeletonManager = render.with(DocSkeletonManagerService);
    const skeleton = skeletonManager.getSkeleton();
    const documents = new Documents(model.getUnitId(), skeleton);
    render.mainComponent = documents;
    render.scene.addObject(documents);
    skeleton.calculate();

    return {
        scene: render.scene,
        documents,
        skeleton,
        cell0: table.paragraphs[0].startIndex,
        cell1: table.paragraphs[1].startIndex,
        tailStart,
    };
}

describe('canResolveDocRanges', () => {
    it('preflights table RECT selections and disposes temporary probe shapes without leaking to the scene', () => {
        const { scene, documents, skeleton, cell0, cell1 } = createTableRenderBed();
        const baselineObjects = scene.getAllObjects().length;

        expect(canResolveDocRanges(
            [{ startOffset: cell0, endOffset: cell1, rangeType: DOC_RANGE_TYPE.RECT }],
            scene,
            documents,
            skeleton,
            '',
            -1,
            NORMAL_TEXT_SELECTION_PLUGIN_STYLE
        )).toBe(true);
        expect(scene.getAllObjects().length).toBe(baselineObjects);

        expect(canResolveDocRanges(
            [{ startOffset: 999, endOffset: 1005, rangeType: DOC_RANGE_TYPE.RECT }],
            scene,
            documents,
            skeleton,
            '',
            -1,
            NORMAL_TEXT_SELECTION_PLUGIN_STYLE
        )).toBe(false);
        expect(scene.getAllObjects().length).toBe(baselineObjects);
    });

    it('normalizes backward non-collapsed selections and rejects unmaterialized collapsed carets', () => {
        const { scene, documents, skeleton, tailStart } = createTableRenderBed();
        const baselineObjects = scene.getAllObjects().length;

        expect(canResolveDocRanges(
            [
                { startOffset: tailStart, endOffset: tailStart },
                {
                    startOffset: tailStart,
                    endOffset: tailStart + 4,
                    direction: RANGE_DIRECTION.BACKWARD,
                    rangeType: DOC_RANGE_TYPE.TEXT,
                },
            ],
            scene,
            documents,
            skeleton,
            '',
            -1,
            NORMAL_TEXT_SELECTION_PLUGIN_STYLE
        )).toBe(true);
        expect(scene.getAllObjects().length).toBe(baselineObjects);

        expect(canResolveDocRanges(
            [{ startOffset: 999, endOffset: 999 }],
            scene,
            documents,
            skeleton,
            '',
            -1,
            NORMAL_TEXT_SELECTION_PLUGIN_STYLE
        )).toBe(false);
        expect(scene.getAllObjects().length).toBe(baselineObjects);
    });

    it('falls back through single-range and split-range resolution without leaking shapes, and rejects unresolved ranges', () => {
        const { scene, documents, skeleton, cell0, tailStart } = createTableRenderBed();
        const baselineObjects = scene.getAllObjects().length;

        // Bypass the fast-path lookup once so getTextRangeFromCharIndex fallback handles a valid text span.
        vi.spyOn(skeleton, 'findNodePositionByCharIndex').mockReturnValueOnce(undefined);
        expect(canResolveDocRanges(
            [{ startOffset: tailStart, endOffset: tailStart + 3, rangeType: DOC_RANGE_TYPE.TEXT }],
            scene,
            documents,
            skeleton,
            '',
            -1,
            NORMAL_TEXT_SELECTION_PLUGIN_STYLE
        )).toBe(true);
        expect(scene.getAllObjects().length).toBe(baselineObjects);

        // Cross-table span misses fast-path + single-range fallback and resolves through getRangeListFromCharIndex.
        vi.spyOn(skeleton, 'findNodePositionByCharIndex').mockReturnValueOnce(undefined);
        expect(canResolveDocRanges(
            [{ startOffset: cell0, endOffset: tailStart + 2, rangeType: DOC_RANGE_TYPE.TEXT }],
            scene,
            documents,
            skeleton,
            '',
            -1,
            NORMAL_TEXT_SELECTION_PLUGIN_STYLE
        )).toBe(true);
        expect(scene.getAllObjects().length).toBe(baselineObjects);

        // Out-of-bounds span fails fast-path and both fallback resolvers.
        expect(canResolveDocRanges(
            [{ startOffset: 999, endOffset: 1005, rangeType: DOC_RANGE_TYPE.TEXT }],
            scene,
            documents,
            skeleton,
            '',
            -1,
            NORMAL_TEXT_SELECTION_PLUGIN_STYLE
        )).toBe(false);
        expect(scene.getAllObjects().length).toBe(baselineObjects);
    });

    it('leaves zero active caret-blink timers after repeated cross-table preflight fallbacks', () => {
        vi.useFakeTimers();
        try {
            const { scene, documents, skeleton, cell0, tailStart } = createTableRenderBed();

            for (let i = 0; i < 3; i++) {
                vi.spyOn(skeleton, 'findNodePositionByCharIndex').mockReturnValueOnce(undefined);
                expect(canResolveDocRanges(
                    [{ startOffset: cell0, endOffset: tailStart + 2, rangeType: DOC_RANGE_TYPE.TEXT }],
                    scene,
                    documents,
                    skeleton,
                    '',
                    -1,
                    NORMAL_TEXT_SELECTION_PLUGIN_STYLE
                )).toBe(true);
            }

            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });
});
