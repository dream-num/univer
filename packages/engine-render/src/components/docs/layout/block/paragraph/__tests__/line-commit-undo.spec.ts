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

import { describe, expect, it } from 'vitest';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonDrawingAnchor,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonSection,
} from '../../../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig } from '../../../../../../basics/interfaces';
import type { ILayoutContext } from '../../../tools';
import { DocumentSkeletonPageType } from '../../../../../../basics/i-document-skeleton-cached';
import { clearCommittedLineUndoWindow, resetContext } from '../../../tools';
import { getValidColumnFragmentAnchorTop, setColumnFragmentAnchorTop } from '../float-placement';
import {
    attachCommittedLineUndo,
    createCommittedLineUndoRecord,
    getCommittedLineUndoRecord,
    recordBlockAnchorWriteForUndo,
    recordDrawingWriteForUndo,
    recordTopBottomFlowBottomWriteForUndo,
    undoCommittedLine,
} from '../line-commit-undo';

function createColumnFixture(segmentId = ''): IDocumentSkeletonColumn {
    const page = {
        type: segmentId === '' ? DocumentSkeletonPageType.BODY : DocumentSkeletonPageType.HEADER,
        segmentId,
        pageNumber: 1,
        skeDrawings: new Map(),
        skeTables: new Map(),
        sections: [] as IDocumentSkeletonSection[],
    } as unknown as IDocumentSkeletonPage;
    const section = {
        top: 0,
        parent: page,
        columns: [] as IDocumentSkeletonColumn[],
    } as unknown as IDocumentSkeletonSection;
    const column = {
        left: 0,
        width: 200,
        parent: section,
        lines: [] as IDocumentSkeletonLine[],
    } as unknown as IDocumentSkeletonColumn;
    section.columns.push(column);
    page.sections.push(section);
    return column;
}

function createLine(column: IDocumentSkeletonColumn, paragraphIndex: number, top: number): IDocumentSkeletonLine {
    const line = {
        paragraphIndex,
        top,
        lineHeight: 20,
        parent: column,
    } as unknown as IDocumentSkeletonLine;
    column.lines.push(line);
    return line;
}

function createLayoutCtx(): ILayoutContext {
    return {
        isDirty: false,
        skeleton: {
            drawingAnchor: new Map(),
        },
        floatObjectsCache: new Map(),
    } as unknown as ILayoutContext;
}

describe('line-commit-undo', () => {
    it('undoes committed line drawing, anchor, and flow-bottom writes without clobbering newer drawings', () => {
        const ctx = createLayoutCtx();
        const column = createColumnFixture('');
        const page = column.parent!.parent!;
        const line1 = createLine(column, 10, 0);
        const line2 = createLine(column, 10, 20);

        const paragraphConfig = { paragraphIndex: 10, topBottomCustomBlockFlowBottom: 15 } as unknown as IParagraphConfig;
        expect(setColumnFragmentAnchorTop(paragraphConfig, column, 0, line1, ctx)).toBe(true);

        const anchors = new Map<number, IDocumentSkeletonDrawingAnchor>();
        const undoLine1 = attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(page, column, 10), line1);
        recordBlockAnchorWriteForUndo(undoLine1, anchors, 10);
        anchors.set(10, { elements: [line1], paragraphIndex: 10, top: 0, left: 0 });
        recordTopBottomFlowBottomWriteForUndo(undoLine1, paragraphConfig);
        paragraphConfig.topBottomCustomBlockFlowBottom = 60;

        const drawing1 = { drawingId: 'd-1', aLeft: 0, aTop: 0, width: 40, height: 20, angle: 0, initialState: false } as unknown as IDocumentSkeletonDrawing;
        recordDrawingWriteForUndo(undoLine1, page, drawing1);
        drawing1.aTop = 42;
        drawing1.initialState = true;
        page.skeDrawings.set('d-1', drawing1);

        const undoLine2 = attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(page, column, 10), line2);
        const drawing2 = { drawingId: 'd-2', aLeft: 0, aTop: 0, width: 40, height: 20, angle: 0, initialState: false } as unknown as IDocumentSkeletonDrawing;
        recordDrawingWriteForUndo(undoLine2, page, drawing2);
        drawing2.aTop = 80;
        page.skeDrawings.set('d-2', drawing2);

        // Undoing non-creator line2 restores d-2 while preserving line1's fragment anchor.
        column.lines.pop();
        undoCommittedLine(ctx, column, line2, paragraphConfig);
        expect(page.skeDrawings.has('d-2')).toBe(false);
        expect(drawing2.aTop).toBe(0);
        expect(getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx)).toBe(0);

        // If a newer drawing instance replaced d-1 on the page, undoing line1 must not delete that newer instance.
        const newerDrawing = { drawingId: 'd-1', aLeft: 10, aTop: 99, width: 40, height: 20, angle: 0, initialState: true } as unknown as IDocumentSkeletonDrawing;
        page.skeDrawings.set('d-1', newerDrawing);

        // Undoing creator line1 invalidates the fragment anchor and restores paragraph state, while sparing newerDrawing.
        column.lines.pop();
        undoCommittedLine(ctx, column, line1, paragraphConfig);
        expect(getValidColumnFragmentAnchorTop(paragraphConfig, column, ctx)).toBeUndefined();
        expect(anchors.has(10)).toBe(false);
        expect(paragraphConfig.topBottomCustomBlockFlowBottom).toBe(15);
        expect(page.skeDrawings.get('d-1')).toBe(newerDrawing);
    });

    it('isolates per-segment tail-line windows so nested footnote layout or rollback cannot evict an open body line', () => {
        const ctx = createLayoutCtx();
        const bodyColumn = createColumnFixture('');
        const bodyPage = bodyColumn.parent!.parent!;
        const bodyLine = createLine(bodyColumn, 5, 0);
        const bodyRecord = createCommittedLineUndoRecord<{ token: string }>(bodyPage, bodyColumn, 5);
        bodyRecord.pendingFloatCommit = { token: 'body-float' };
        attachCommittedLineUndo(ctx, bodyRecord, bodyLine);

        const noteColumn = createColumnFixture('footnote-1');
        const notePage = noteColumn.parent!.parent!;
        const noteLine1 = createLine(noteColumn, 0, 0);
        const noteLine2 = createLine(noteColumn, 0, 20);
        const noteLine3 = createLine(noteColumn, 1, 40);
        attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(notePage, noteColumn, 0), noteLine1);
        attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(notePage, noteColumn, 0), noteLine2);
        attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(notePage, noteColumn, 1), noteLine3);

        // Nested footnote lines evict only within footnote-1, never the open body line.
        expect(getCommittedLineUndoRecord(ctx, noteLine1)).toBeUndefined();
        expect(getCommittedLineUndoRecord(ctx, noteLine2)).toBeDefined();
        expect(getCommittedLineUndoRecord(ctx, noteLine3)).toBeDefined();
        expect(getCommittedLineUndoRecord<{ token: string }>(ctx, bodyLine)?.pendingFloatCommit).toEqual({
            token: 'body-float',
        });

        // Segment-scoped clear drops footnote-1 while keeping the body segment intact.
        clearCommittedLineUndoWindow(ctx, 'footnote-1');
        expect(getCommittedLineUndoRecord(ctx, noteLine2)).toBeUndefined();
        expect(getCommittedLineUndoRecord(ctx, noteLine3)).toBeUndefined();
        expect(getCommittedLineUndoRecord<{ token: string }>(ctx, bodyLine)?.pendingFloatCommit).toEqual({
            token: 'body-float',
        });
    });

    it('evicts old pending-float records after 2 tail lines in the same segment and clears all segments on resetContext', () => {
        const ctx = createLayoutCtx();
        const bodyColumn = createColumnFixture('');
        const bodyPage = bodyColumn.parent!.parent!;
        const line1 = createLine(bodyColumn, 1, 0);
        const line2 = createLine(bodyColumn, 1, 20);
        const line3 = createLine(bodyColumn, 1, 40);

        const rec1 = createCommittedLineUndoRecord<{ tag: string }>(bodyPage, bodyColumn, 1);
        rec1.pendingFloatCommit = { tag: 'line-1' };
        attachCommittedLineUndo(ctx, rec1, line1);

        const rec2 = createCommittedLineUndoRecord<{ tag: string }>(bodyPage, bodyColumn, 1);
        rec2.pendingFloatCommit = { tag: 'line-2' };
        attachCommittedLineUndo(ctx, rec2, line2);

        const rec3 = createCommittedLineUndoRecord<{ tag: string }>(bodyPage, bodyColumn, 1);
        rec3.pendingFloatCommit = { tag: 'line-3' };
        attachCommittedLineUndo(ctx, rec3, line3);

        expect(getCommittedLineUndoRecord(ctx, line1)).toBeUndefined();
        expect(getCommittedLineUndoRecord<{ tag: string }>(ctx, line2)?.pendingFloatCommit).toEqual({ tag: 'line-2' });
        expect(getCommittedLineUndoRecord<{ tag: string }>(ctx, line3)?.pendingFloatCommit).toEqual({ tag: 'line-3' });

        // Nested cell or header/footer retries pass segmentId so an open body line is preserved.
        const cellColumn = createColumnFixture('cell-1');
        const cellPage = cellColumn.parent!.parent!;
        const cellLine = createLine(cellColumn, 0, 0);
        attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(cellPage, cellColumn, 0), cellLine);

        resetContext(ctx, 'cell-1');
        expect(getCommittedLineUndoRecord(ctx, cellLine)).toBeUndefined();
        expect(getCommittedLineUndoRecord<{ tag: string }>(ctx, line2)?.pendingFloatCommit).toEqual({ tag: 'line-2' });
        expect(getCommittedLineUndoRecord<{ tag: string }>(ctx, line3)?.pendingFloatCommit).toEqual({ tag: 'line-3' });

        // Full body retry calls resetContext(ctx) without segmentId and clears all remaining windows.
        const headerColumn = createColumnFixture('header-1');
        const headerPage = headerColumn.parent!.parent!;
        const headerLine = createLine(headerColumn, 0, 0);
        attachCommittedLineUndo(ctx, createCommittedLineUndoRecord(headerPage, headerColumn, 0), headerLine);

        resetContext(ctx);
        expect(getCommittedLineUndoRecord(ctx, line2)).toBeUndefined();
        expect(getCommittedLineUndoRecord(ctx, line3)).toBeUndefined();
        expect(getCommittedLineUndoRecord(ctx, headerLine)).toBeUndefined();
    });
});
