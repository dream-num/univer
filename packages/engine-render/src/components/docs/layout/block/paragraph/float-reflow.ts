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

import {
    BooleanNumber,
    DataStreamTreeTokenType,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
} from '@univerjs/core';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
} from '../../../../../basics/i-document-skeleton-cached';
import type {
    IFloatColumnTrack,
    IFloatObject,
    IFloatObjectCacheEntry,
    ILayoutContext,
} from '../../tools';
import { collisionDetection, getFloatObjectWrapBounds } from '../../model/line';
import {
    compareFloatColumnTracks,
    FloatObjectType,
    getFloatColumnTrack,
    isDirtyAnchorExhausted,
    isFloatNotAllowedInColumn,
    isMatchingTableSliceKey,
    lineIterator,
    markFloatNotAllowedInColumn,
} from '../../tools';

export const FLOAT_OBJECT_RELAYOUT_LIMIT = 5;
export const FLOAT_OBJECT_REPOSITION_TOLERANCE = 5;

export enum FloatReflowKind {
    NONE = 'none',
    COLLISION = 'collision',
    REVOKE = 'revoke',
}

export enum FloatWriteAction {
    APPLY = 'apply',
    RETAIN = 'retain',
    OMIT = 'omit',
}

export interface IFloatReflowDecision {
    type: FloatObjectType;
    segmentId: string;
    id: string;
    floatObject: IFloatObject;
    oldPage?: IDocumentSkeletonPage;
    oldTrack?: Readonly<IFloatColumnTrack>;
    forbidPreplacement: boolean;
    write: FloatWriteAction;
    reflow: FloatReflowKind;
    fromParagraph?: number;
}

export interface IAppliedFloatReflowResult {
    readonly omittedIds: ReadonlySet<string>;
    readonly retainedIds: ReadonlySet<string>;
}

function _isFloatTouchingLineWithoutOverlap(
    floatObject: IFloatObject,
    lineHeight: number,
    lineTop: number
): boolean {
    if (lineHeight <= 0) {
        return false;
    }
    if (floatObject.type === FloatObjectType.TABLE) {
        return floatObject.top >= lineTop + lineHeight || floatObject.top + floatObject.height <= lineTop;
    }
    if (floatObject.layoutType === PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM) {
        const bounds = getFloatObjectWrapBounds(floatObject);
        return bounds.top >= lineTop + lineHeight || bounds.bottom <= lineTop;
    }
    return false;
}

function _isZeroHeightAnchorOnlyLine(line: IDocumentSkeletonLine): boolean {
    if (line.lineHeight > 0) {
        return false;
    }
    if (!Array.isArray(line.divides)) {
        return true;
    }
    for (const divide of line.divides) {
        for (const glyph of divide.glyphGroup) {
            if (
                glyph.streamType === DataStreamTreeTokenType.PARAGRAPH ||
                glyph.streamType === DataStreamTreeTokenType.SECTION_BREAK ||
                glyph.streamType === DataStreamTreeTokenType.DOCS_END
            ) {
                continue;
            }
            if (glyph.streamType === DataStreamTreeTokenType.CUSTOM_BLOCK) {
                if (glyph.width !== 0) {
                    return false;
                }
                continue;
            }
            if (glyph.content !== '' || glyph.width > 0 || glyph.bBox.ba + glyph.bBox.bd > 0) {
                return false;
            }
        }
    }
    return true;
}

function _findRollbackParagraphOnAbandonedFloatColumn(
    oldPage: IDocumentSkeletonPage,
    oldTrack: Readonly<IFloatColumnTrack>,
    currentPage: IDocumentSkeletonPage,
    cachedFloat: IFloatObject,
    anchorParagraphIndex: number
): number {
    const bounds = getFloatObjectWrapBounds(cachedFloat);
    let passedFloatColumn = false;
    let lastParagraphOnOldPage: number | undefined;

    for (let sectionIndex = 0; sectionIndex < oldPage.sections.length; sectionIndex++) {
        const section = oldPage.sections[sectionIndex];
        const sectionTop = section.top ?? 0;
        for (let columnIndex = 0; columnIndex < section.columns.length; columnIndex++) {
            const column = section.columns[columnIndex];
            const columnRight = column.left + column.width;
            const overlapsColumnHorizontally = bounds.left <= columnRight && bounds.right >= column.left;
            const isAbandonedOrLaterColumn = sectionIndex > oldTrack.sectionIndex
                || (sectionIndex === oldTrack.sectionIndex && columnIndex >= oldTrack.columnIndex);
            if (overlapsColumnHorizontally || isAbandonedOrLaterColumn) {
                passedFloatColumn = true;
            }
            for (const line of column.lines) {
                lastParagraphOnOldPage = line.paragraphIndex;
                const lineTop = sectionTop + line.top;
                const lineBottom = lineTop + line.lineHeight;
                if (
                    (overlapsColumnHorizontally && lineBottom > bounds.top)
                    || (passedFloatColumn && !overlapsColumnHorizontally)
                ) {
                    return Math.min(anchorParagraphIndex, line.paragraphIndex);
                }
            }
        }
    }

    if (oldPage !== currentPage && lastParagraphOnOldPage != null) {
        return Math.min(anchorParagraphIndex, lastParagraphOnOldPage);
    }

    return anchorParagraphIndex;
}

export function isSameColumnFloatAtRelayoutLimit(
    cached: Readonly<IFloatObjectCacheEntry> | undefined,
    page: IDocumentSkeletonPage,
    columnTrack: Readonly<IFloatColumnTrack>,
    floatObject: Pick<IFloatObject, 'id' | 'type'>
): boolean {
    if (
        cached == null
        || cached.page !== page
        || cached.detached === true
        || cached.count < FLOAT_OBJECT_RELAYOUT_LIMIT
    ) {
        return false;
    }
    const cachedTrack = cached.columnTrack ?? getFloatColumnTrack(cached.page);
    if (compareFloatColumnTracks(cachedTrack, columnTrack) !== 0) {
        return false;
    }
    if (floatObject.type === FloatObjectType.TABLE) {
        if (cached.page.skeTables == null) {
            return false;
        }
        for (const [tableId, table] of cached.page.skeTables.entries()) {
            if (isMatchingTableSliceKey(tableId, table, floatObject.id)) {
                return true;
            }
        }
        return false;
    }
    return cached.page.skeDrawings.has(floatObject.id);
}

export function filterFlowAffectingFloatObjects(floatObjects: readonly IFloatObject[]): IFloatObject[] {
    return floatObjects.filter((floatObject) =>
        floatObject.behindDoc !== BooleanNumber.TRUE ||
        (
            floatObject.layoutType != null &&
            floatObject.layoutType !== PositionedObjectLayoutType.WRAP_NONE
        )
    );
}

// Detect whether a paragraph/line-anchored float moved far enough within the retry budget to require re-layout.
export function shouldRepositionCachedRelativeFloat(
    cached: Readonly<IFloatObjectCacheEntry> | undefined,
    floatObject: IFloatObject
): boolean {
    if (cached == null) {
        return false;
    }

    const { relativeFrom } = floatObject.positionV;
    if (relativeFrom === ObjectRelativeFromV.PARAGRAPH || relativeFrom === ObjectRelativeFromV.LINE) {
        const { count, floatObject: prevObject } = cached;
        // Floating elements can be positioned no more than 5 times,
        // and when the error is within 5 pixels on both axes, there is no need to re-layout.
        if (
            count < FLOAT_OBJECT_RELAYOUT_LIMIT
            && (
                Math.abs(floatObject.top - prevObject.top) > FLOAT_OBJECT_REPOSITION_TOLERANCE
                || Math.abs(floatObject.left - prevObject.left) > FLOAT_OBJECT_REPOSITION_TOLERANCE
            )
        ) {
            return true;
        }
    }

    return false;
}

function _collectCurrentPageFloatCollisions(
    ctx: Pick<ILayoutContext, 'floatObjectsCache' | 'notAllowedFloatObstacles' | 'exhaustedDirtyAnchors'>,
    page: IDocumentSkeletonPage,
    currentTrack: Readonly<IFloatColumnTrack>,
    flowAffectingFloatObjects: readonly IFloatObject[],
    retainedIndices: ReadonlySet<number>,
    removedIds: ReadonlySet<string>,
    excludeLine?: IDocumentSkeletonLine
): Map<number, number> {
    const currentCollisions = new Map<number, number>();
    const eligibleTargets: Array<{ index: number; floatObject: IFloatObject; targetObject: IFloatObject }> = [];
    for (let i = 0; i < flowAffectingFloatObjects.length; i++) {
        if (retainedIndices.has(i)) {
            continue;
        }
        const floatObject = flowAffectingFloatObjects[i];
        if (isFloatNotAllowedInColumn(ctx, page.segmentId, currentTrack, floatObject.id)) {
            continue;
        }

        let targetObject = floatObject;
        if (!removedIds.has(floatObject.id) && ctx.floatObjectsCache.has(floatObject.id)) {
            const drawingCache = ctx.floatObjectsCache.get(floatObject.id);
            if (drawingCache?.page.segmentId !== page.segmentId) {
                continue;
            }
            if (drawingCache.detached !== true) {
                if (shouldRepositionCachedRelativeFloat(drawingCache, floatObject)) {
                    targetObject = drawingCache.floatObject ?? floatObject;
                } else {
                    continue;
                }
            }
        }

        eligibleTargets.push({ index: i, floatObject, targetObject });
    }

    if (eligibleTargets.length === 0) {
        return currentCollisions;
    }

    let foundCurrentCollision = false;
    lineIterator([page], (line) => {
        if (foundCurrentCollision || line === excludeLine) {
            return;
        }
        const lineColumn = line.parent;
        if (lineColumn == null || _isZeroHeightAnchorOnlyLine(line)) {
            return;
        }
        const { width: columnWidth, left: columnLeft } = lineColumn;
        const top = (lineColumn.parent?.top ?? 0) + line.top;

        for (const { index, floatObject, targetObject } of eligibleTargets) {
            if (
                _isFloatTouchingLineWithoutOverlap(targetObject, line.lineHeight, top)
                && (targetObject === floatObject || _isFloatTouchingLineWithoutOverlap(floatObject, line.lineHeight, top))
            ) {
                continue;
            }

            const collision = collisionDetection(targetObject, line.lineHeight, top, columnLeft, columnWidth)
                || (targetObject !== floatObject && collisionDetection(floatObject, line.lineHeight, top, columnLeft, columnWidth));
            if (collision && !isDirtyAnchorExhausted(ctx, page.segmentId, line.paragraphIndex)) {
                foundCurrentCollision = true;
                currentCollisions.set(index, line.paragraphIndex);
            }
        }
    });

    return currentCollisions;
}

export function evaluateFloatReflowDecisions(
    ctx: Pick<ILayoutContext, 'floatObjectsCache' | 'notAllowedFloatObstacles' | 'exhaustedDirtyAnchors'>,
    floatObjects: readonly IFloatObject[],
    column: IDocumentSkeletonColumn,
    paragraphIndex: number,
    excludeLine?: IDocumentSkeletonLine
): IFloatReflowDecision[] {
    const page = column.parent?.parent;
    const flowAffectingFloatObjects = filterFlowAffectingFloatObjects(floatObjects);
    if (flowAffectingFloatObjects.length === 0 || page == null) {
        return [];
    }

    const currentTrack = getFloatColumnTrack(page, column);
    const oldRemovals = new Map<number, { page: IDocumentSkeletonPage; track: Readonly<IFloatColumnTrack>; forbidPreplacement: boolean }>();
    const revokedFromParagraph = new Map<number, number>();
    const retainedIndices = new Set<number>();
    const removedIds = new Set<string>();

    // Phase 1: determine same-column retention and cross-column/cross-page migration for all objects in the batch.
    for (let i = 0; i < flowAffectingFloatObjects.length; i++) {
        const floatObject = flowAffectingFloatObjects[i];
        const floatObjectCache = ctx.floatObjectsCache.get(floatObject.id);
        if (isSameColumnFloatAtRelayoutLimit(floatObjectCache, page, currentTrack, floatObject)) {
            retainedIndices.add(i);
            continue;
        }
        if (floatObjectCache == null || floatObjectCache.page.segmentId !== page.segmentId) {
            continue;
        }

        const oldPage = floatObjectCache.page;
        const oldTrack = floatObjectCache.columnTrack ?? getFloatColumnTrack(oldPage);
        const trackDelta = compareFloatColumnTracks(currentTrack, oldTrack);
        if (trackDelta === 0) {
            continue;
        }

        const isForwardSelfPush = trackDelta > 0 && floatObjectCache.detached !== true;
        oldRemovals.set(i, {
            page: oldPage,
            track: oldTrack,
            forbidPreplacement: isForwardSelfPush,
        });
        removedIds.add(floatObject.id);

        if (isForwardSelfPush) {
            const rollbackParagraph = _findRollbackParagraphOnAbandonedFloatColumn(
                oldPage,
                oldTrack,
                page,
                floatObjectCache.floatObject,
                paragraphIndex
            );
            if (!isDirtyAnchorExhausted(ctx, oldPage.segmentId, rollbackParagraph)) {
                revokedFromParagraph.set(i, rollbackParagraph);
            }
        }
    }

    // Do not cache collisions against a stale continuation column/page that is about to roll back.
    const currentCollisions = revokedFromParagraph.size === 0
        ? _collectCurrentPageFloatCollisions(
            ctx,
            page,
            currentTrack,
            flowAffectingFloatObjects,
            retainedIndices,
            removedIds,
            excludeLine
        )
        : new Map<number, number>();

    return flowAffectingFloatObjects.map((floatObject, i) => {
        const removal = oldRemovals.get(i);
        let write = FloatWriteAction.APPLY;
        let reflow = FloatReflowKind.NONE;
        let fromParagraph: number | undefined;

        if (retainedIndices.has(i)) {
            write = FloatWriteAction.RETAIN;
        } else if (revokedFromParagraph.has(i)) {
            write = FloatWriteAction.OMIT;
            reflow = FloatReflowKind.REVOKE;
            fromParagraph = revokedFromParagraph.get(i);
        } else if (currentCollisions.has(i)) {
            reflow = FloatReflowKind.COLLISION;
            fromParagraph = currentCollisions.get(i);
        }

        return {
            type: floatObject.type,
            segmentId: page.segmentId,
            id: floatObject.id,
            floatObject,
            oldPage: removal?.page,
            oldTrack: removal?.track,
            forbidPreplacement: removal?.forbidPreplacement ?? false,
            write,
            reflow,
            fromParagraph,
        };
    });
}

export function applyFloatReflowDecisions(
    ctx: ILayoutContext,
    page: IDocumentSkeletonPage,
    column: IDocumentSkeletonColumn,
    decisions: readonly IFloatReflowDecision[]
): IAppliedFloatReflowResult {
    const currentTrack = getFloatColumnTrack(page, column);
    const omittedIds = new Set<string>();
    const retainedIds = new Set<string>();

    for (const decision of decisions) {
        if (decision.oldPage != null) {
            const oldPage = decision.oldPage;
            oldPage.skeDrawings.delete(decision.id);
            if (decision.type === FloatObjectType.TABLE && oldPage.skeTables != null) {
                for (const [tableId, table] of oldPage.skeTables.entries()) {
                    if (isMatchingTableSliceKey(tableId, table, decision.id)) {
                        oldPage.skeTables.delete(tableId);
                    }
                }
            }
            ctx.floatObjectsCache.delete(decision.id);

            if (decision.forbidPreplacement && decision.oldTrack != null) {
                markFloatNotAllowedInColumn(ctx, page.segmentId, decision.oldTrack, decision.id);
            }

            if (decision.reflow === FloatReflowKind.REVOKE && decision.fromParagraph != null) {
                ctx.isDirty = true;
                ctx.layoutStartPointer[oldPage.segmentId] = Math.min(
                    decision.fromParagraph,
                    ctx.layoutStartPointer[oldPage.segmentId] ?? Number.POSITIVE_INFINITY
                );
                omittedIds.add(decision.id);
            }
        }
    }

    for (const decision of decisions) {
        if (decision.write === FloatWriteAction.RETAIN) {
            retainedIds.add(decision.id);
            continue;
        }
        if (decision.reflow !== FloatReflowKind.COLLISION || decision.fromParagraph == null) {
            continue;
        }

        ctx.isDirty = true;
        ctx.layoutStartPointer[page.segmentId] = Math.min(
            decision.fromParagraph,
            ctx.layoutStartPointer[page.segmentId] ?? Number.POSITIVE_INFINITY
        );

        let drawingCache = ctx.floatObjectsCache.get(decision.id);
        if (drawingCache == null) {
            drawingCache = {
                count: 0,
                floatObject: decision.floatObject,
                page,
                columnTrack: currentTrack,
            };
            ctx.floatObjectsCache.set(decision.id, drawingCache);
        }

        drawingCache.count += 1;
        drawingCache.floatObject = decision.floatObject;
        drawingCache.page = page;
        drawingCache.columnTrack = currentTrack;
        drawingCache.detached = false;
    }

    return { omittedIds, retainedIds };
}
