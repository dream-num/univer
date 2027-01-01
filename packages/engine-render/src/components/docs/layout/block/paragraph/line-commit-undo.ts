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

import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonDrawingAnchor,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
} from '../../../../../basics/i-document-skeleton-cached';
import type { IParagraphConfig } from '../../../../../basics/interfaces';
import type { ICommittedLineTailSlot, ILayoutContext } from '../../tools';
import { compareFloatColumnTracks, getFloatColumnTrack } from '../../tools';

type DrawingEditableSnapshot = Pick<
    IDocumentSkeletonDrawing,
    | 'aLeft'
    | 'aTop'
    | 'width'
    | 'height'
    | 'angle'
    | 'customBlockRenderViewport'
    | 'initialState'
    | 'columnLeft'
    | 'blockAnchorLeft'
    | 'normalizeTraditionalColumnAnchor'
    | 'pageAnchorLeft'
    | 'lineTop'
    | 'lineHeight'
    | 'isPageBreak'
    | 'blockAnchorTop'
>;

interface ICommittedDrawingUndoEntry {
    readonly drawingId: string;
    readonly wasOnPage: boolean;
    readonly previousPageDrawing?: IDocumentSkeletonDrawing;
    readonly writtenDrawing: IDocumentSkeletonDrawing;
    readonly snapshot: DrawingEditableSnapshot;
}

interface ICommittedBlockAnchorUndoEntry {
    readonly map: Map<number, IDocumentSkeletonDrawingAnchor>;
    readonly paragraphIndex: number;
    readonly created: boolean;
    readonly previousLeft?: number;
    readonly previousTop?: number;
}

export interface ICommittedLineUndoRecord<TPending = unknown> extends ICommittedLineTailSlot {
    line?: IDocumentSkeletonLine;
    readonly column: IDocumentSkeletonColumn;
    readonly page: IDocumentSkeletonPage;
    readonly paragraphIndex: number;
    readonly drawingWrites: Map<string, ICommittedDrawingUndoEntry>;
    blockAnchor?: ICommittedBlockAnchorUndoEntry;
    previousTopBottomFlowBottom?: {
        readonly config: IParagraphConfig;
        readonly value: number | undefined;
    };
    pendingFloatCommit?: TPending;
}

// Keep at most 2 active tail-line undo slots per segment (current open line
// plus a just-completed whitespace line awaiting deferred measurement).
const MAX_ACTIVE_LINE_UNDO_SLOTS = 2;

function _captureDrawingEditableSnapshot(drawing: IDocumentSkeletonDrawing): DrawingEditableSnapshot {
    return {
        aLeft: drawing.aLeft,
        aTop: drawing.aTop,
        width: drawing.width,
        height: drawing.height,
        angle: drawing.angle,
        customBlockRenderViewport: drawing.customBlockRenderViewport
            ? { ...drawing.customBlockRenderViewport }
            : undefined,
        initialState: drawing.initialState,
        columnLeft: drawing.columnLeft,
        blockAnchorLeft: drawing.blockAnchorLeft,
        normalizeTraditionalColumnAnchor: drawing.normalizeTraditionalColumnAnchor,
        pageAnchorLeft: drawing.pageAnchorLeft,
        lineTop: drawing.lineTop,
        lineHeight: drawing.lineHeight,
        isPageBreak: drawing.isPageBreak,
        blockAnchorTop: drawing.blockAnchorTop,
    };
}

export function createCommittedLineUndoRecord<TPending = unknown>(
    page: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    paragraphIndex: number
): ICommittedLineUndoRecord<TPending> {
    return {
        column,
        page,
        paragraphIndex,
        drawingWrites: new Map(),
    };
}

export function attachCommittedLineUndo<TPending = unknown>(
    ctx: Pick<ILayoutContext, 'committedLineUndoWindows'>,
    record: ICommittedLineUndoRecord<TPending>,
    line: IDocumentSkeletonLine
): ICommittedLineUndoRecord<TPending> {
    record.line = line;
    const segmentId = record.page.segmentId;
    ctx.committedLineUndoWindows ??= new Map();
    let window = ctx.committedLineUndoWindows.get(segmentId);
    if (window == null) {
        window = [];
        ctx.committedLineUndoWindows.set(segmentId, window);
    }
    window.push(record);
    if (window.length > MAX_ACTIVE_LINE_UNDO_SLOTS) {
        window.shift();
    }
    return record;
}

export function getCommittedLineUndoRecord<TPending = unknown>(
    ctx: Pick<ILayoutContext, 'committedLineUndoWindows'>,
    line: IDocumentSkeletonLine
): ICommittedLineUndoRecord<TPending> | undefined {
    const windows = ctx.committedLineUndoWindows;
    if (windows == null || windows.size === 0) {
        return undefined;
    }

    const segmentId = line.parent?.parent?.parent?.segmentId;
    if (segmentId !== undefined) {
        const window = windows.get(segmentId);
        if (window == null) {
            return undefined;
        }
        for (let i = window.length - 1; i >= 0; i--) {
            if (window[i].line === line) {
                return window[i] as ICommittedLineUndoRecord<TPending>;
            }
        }
        return undefined;
    }

    for (const window of windows.values()) {
        for (let i = window.length - 1; i >= 0; i--) {
            if (window[i].line === line) {
                return window[i] as ICommittedLineUndoRecord<TPending>;
            }
        }
    }
    return undefined;
}

export function recordDrawingWriteForUndo(
    record: ICommittedLineUndoRecord | undefined,
    page: IDocumentSkeletonPage,
    drawing: IDocumentSkeletonDrawing
): void {
    if (record == null || record.drawingWrites.has(drawing.drawingId)) {
        return;
    }
    const existingOnPage = page.skeDrawings.get(drawing.drawingId);
    record.drawingWrites.set(drawing.drawingId, {
        drawingId: drawing.drawingId,
        wasOnPage: existingOnPage != null,
        previousPageDrawing: existingOnPage,
        writtenDrawing: drawing,
        snapshot: _captureDrawingEditableSnapshot(drawing),
    });
}

export function recordBlockAnchorWriteForUndo(
    record: ICommittedLineUndoRecord | undefined,
    pDrawingAnchor: Map<number, IDocumentSkeletonDrawingAnchor> | undefined,
    paragraphIndex: number
): void {
    if (record == null || pDrawingAnchor == null || record.blockAnchor != null) {
        return;
    }
    const existing = pDrawingAnchor.get(paragraphIndex);
    record.blockAnchor = {
        map: pDrawingAnchor,
        paragraphIndex,
        created: existing == null,
        previousLeft: existing?.left,
        previousTop: existing?.top,
    };
}

export function recordTopBottomFlowBottomWriteForUndo(
    record: ICommittedLineUndoRecord | undefined,
    paragraphConfig: IParagraphConfig
): void {
    if (record != null && record.previousTopBottomFlowBottom == null) {
        record.previousTopBottomFlowBottom = {
            config: paragraphConfig,
            value: paragraphConfig.topBottomCustomBlockFlowBottom,
        };
    }
}

function _restoreUndoneLineDrawings(
    ctx: ILayoutContext,
    page: IDocumentSkeletonPage | undefined,
    column: IDocumentSkeletonColumn,
    record: ICommittedLineUndoRecord
): void {
    const columnTrack = page != null ? getFloatColumnTrack(page, column) : undefined;
    const entries = [...record.drawingWrites.values()].reverse();
    for (const entry of entries) {
        const cached = ctx.floatObjectsCache.get(entry.drawingId);
        const cachedTrack = cached?.columnTrack ?? (cached ? getFloatColumnTrack(cached.page) : undefined);
        const retainedInColumnCache = page != null &&
            columnTrack != null &&
            cached?.page === page &&
            cachedTrack != null &&
            compareFloatColumnTracks(cachedTrack, columnTrack) === 0;
        if (retainedInColumnCache) {
            continue;
        }
        const currentOnPage = record.page.skeDrawings.get(entry.drawingId);
        if (currentOnPage != null && currentOnPage !== entry.writtenDrawing && currentOnPage !== entry.previousPageDrawing) {
            continue;
        }
        Object.assign(entry.writtenDrawing, entry.snapshot);
        if (entry.wasOnPage && entry.previousPageDrawing != null) {
            record.page.skeDrawings.set(entry.drawingId, entry.previousPageDrawing);
        } else {
            record.page.skeDrawings.delete(entry.drawingId);
        }
    }
}

function _restoreUndoneBlockAnchor(
    blockAnchor: NonNullable<ICommittedLineUndoRecord['blockAnchor']>,
    line: IDocumentSkeletonLine
): void {
    const { map, paragraphIndex, created, previousLeft, previousTop } = blockAnchor;
    const anchor = map.get(paragraphIndex);
    if (anchor == null) {
        return;
    }
    const linePos = anchor.elements.lastIndexOf(line);
    if (linePos >= 0) {
        anchor.elements.splice(linePos, 1);
    }
    if (created || anchor.elements.length === 0) {
        map.delete(paragraphIndex);
    } else {
        anchor.left = previousLeft;
        if (previousTop !== undefined) {
            anchor.top = previousTop;
        }
    }
}

function _removeCommittedLineUndoRecord(
    windows: Map<string, ICommittedLineTailSlot[]>,
    segmentKey: string,
    line: IDocumentSkeletonLine
): ICommittedLineUndoRecord | undefined {
    const window = windows.get(segmentKey);
    if (window == null) {
        return undefined;
    }
    const index = window.findIndex((item) => item.line === line);
    if (index < 0) {
        return undefined;
    }
    const [removed] = window.splice(index, 1);
    if (window.length === 0) {
        windows.delete(segmentKey);
    }
    return removed as ICommittedLineUndoRecord;
}

export function undoCommittedLine(
    ctx: ILayoutContext,
    column: IDocumentSkeletonColumn,
    line: IDocumentSkeletonLine,
    paragraphConfig: IParagraphConfig
): void {
    const page = column.parent?.parent;
    const windows = ctx.committedLineUndoWindows;
    let record: ICommittedLineUndoRecord | undefined;
    if (windows != null) {
        if (page != null) {
            record = _removeCommittedLineUndoRecord(windows, page.segmentId, line);
        } else {
            for (const segmentKey of windows.keys()) {
                record = _removeCommittedLineUndoRecord(windows, segmentKey, line);
                if (record != null) {
                    break;
                }
            }
        }
    }

    if (record != null) {
        _restoreUndoneLineDrawings(ctx, page, column, record);
        if (record.blockAnchor != null) {
            _restoreUndoneBlockAnchor(record.blockAnchor, line);
        }
        if (record.previousTopBottomFlowBottom != null) {
            record.previousTopBottomFlowBottom.config.topBottomCustomBlockFlowBottom =
                record.previousTopBottomFlowBottom.value;
        }
    }

    // Invalidate the column fragment anchor only when the popped line created it.
    const fragmentAnchor = paragraphConfig.traditionalParagraphColumnAnchorTops?.get(column);
    if (fragmentAnchor != null && fragmentAnchor.creatorLine === line) {
        paragraphConfig.traditionalParagraphColumnAnchorTops?.delete(column);
    }
}
