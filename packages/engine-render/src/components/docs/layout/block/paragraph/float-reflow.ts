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

import { BooleanNumber, ObjectRelativeFromV, PositionedObjectLayoutType } from '@univerjs/core';
import type { IDocumentSkeletonPage } from '../../../../../basics/i-document-skeleton-cached';
import type { IFloatObject, IFloatObjectCacheEntry, ILayoutContext } from '../../tools';
import { collisionDetection } from '../../model/line';
import { FloatObjectType, lineIterator } from '../../tools';

export const FLOAT_OBJECT_RELAYOUT_LIMIT = 5;
export const FLOAT_OBJECT_REPOSITION_TOLERANCE = 5;

export enum FloatReflowKind {
    NONE = 'none',
    COLLISION = 'collision',
}

export interface IOldPageFloatCollision {
    segmentId: string;
    fromParagraph: number;
    openNewPageParagraphIndex: number;
}

export interface IFloatReflowDecision {
    type: FloatObjectType;
    id: string;
    floatObject: IFloatObject;
    oldPage?: IDocumentSkeletonPage;
    oldPageCollision?: IOldPageFloatCollision;
    reflow: FloatReflowKind;
    collisionParagraph?: number;
}

function _isTableTouchingLineWithoutOverlap(
    floatObject: IFloatObject,
    lineHeight: number,
    lineTop: number
): boolean {
    return floatObject.type === FloatObjectType.TABLE &&
        lineHeight > 0 &&
        (floatObject.top >= lineTop + lineHeight || floatObject.top + floatObject.height <= lineTop);
}

export function filterFlowAffectingFloatObjects(floatObjects: IFloatObject[]): IFloatObject[] {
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
    cached: IFloatObjectCacheEntry | undefined,
    floatObject: IFloatObject
): boolean {
    if (cached == null) {
        return false;
    }

    const { relativeFrom } = floatObject.positionV;
    if (relativeFrom === ObjectRelativeFromV.PARAGRAPH || relativeFrom === ObjectRelativeFromV.LINE) {
        const { count, floatObject: prevObject } = cached;
        // Floating elements can be positioned no more than 5 times,
        // and when the error is within 5 pixels, there is no need to re-layout.
        if (
            count < FLOAT_OBJECT_RELAYOUT_LIMIT &&
            Math.abs(floatObject.top - prevObject.top) > FLOAT_OBJECT_REPOSITION_TOLERANCE
        ) {
            return true;
        }
    }

    return false;
}

function _findFirstCollidingParagraphOnPage(
    page: IDocumentSkeletonPage,
    floatObject: IFloatObject
): number | undefined {
    let firstParagraph: number | undefined;
    lineIterator([page], (line) => {
        if (firstParagraph !== undefined) {
            return;
        }
        const column = line.parent;
        if (column == null) {
            return;
        }
        const top = (column.parent?.top ?? 0) + line.top;
        if (_isTableTouchingLineWithoutOverlap(floatObject, line.lineHeight, top)) {
            return;
        }
        if (collisionDetection(floatObject, line.lineHeight, top, column.left, column.width)) {
            firstParagraph = line.paragraphIndex;
        }
    });
    return firstParagraph;
}

export function evaluateFloatReflowDecisions(
    floatObjects: IFloatObject[],
    page: IDocumentSkeletonPage,
    paragraphIndex: number,
    floatObjectsCache: Map<string, IFloatObjectCacheEntry>
): IFloatReflowDecision[] {
    const flowAffectingFloatObjects = filterFlowAffectingFloatObjects(floatObjects);
    if (flowAffectingFloatObjects.length === 0) {
        return [];
    }

    const oldPages = new Map<number, IDocumentSkeletonPage>();
    const oldPageCollisions = new Map<number, IOldPageFloatCollision>();
    const removedIds = new Set<string>();
    let foundOldPageCollision = false;

    for (let i = 0; i < flowAffectingFloatObjects.length; i++) {
        const floatObject = flowAffectingFloatObjects[i];
        const floatObjectCache = floatObjectsCache.get(floatObject.id);
        if (
            floatObjectCache == null ||
            floatObjectCache.page.segmentId !== page.segmentId ||
            floatObjectCache.count >= FLOAT_OBJECT_RELAYOUT_LIMIT ||
            floatObjectCache.page.pageNumber === page.pageNumber
        ) {
            continue;
        }

        oldPages.set(i, floatObjectCache.page);
        removedIds.add(floatObject.id);

        if (!foundOldPageCollision) {
            const collidingParagraph = _findFirstCollidingParagraphOnPage(
                floatObjectCache.page,
                floatObjectCache.floatObject
            );
            if (collidingParagraph !== undefined) {
                foundOldPageCollision = true;
                oldPageCollisions.set(i, {
                    segmentId: floatObjectCache.page.segmentId,
                    fromParagraph: collidingParagraph,
                    openNewPageParagraphIndex: paragraphIndex,
                });
            }
        }
    }

    const eligibleTargets: Array<{ index: number; targetObject: IFloatObject }> = [];
    for (let i = 0; i < flowAffectingFloatObjects.length; i++) {
        const floatObject = flowAffectingFloatObjects[i];
        let targetObject = floatObject;

        if (!removedIds.has(floatObject.id) && floatObjectsCache.has(floatObject.id)) {
            const drawingCache = floatObjectsCache.get(floatObject.id);
            if (drawingCache?.page.segmentId !== page.segmentId) {
                continue;
            }
            if (shouldRepositionCachedRelativeFloat(drawingCache, floatObject)) {
                targetObject = drawingCache?.floatObject ?? floatObject;
            } else {
                continue;
            }
        }

        eligibleTargets.push({ index: i, targetObject });
    }

    const currentCollisions = new Map<number, number>();
    if (eligibleTargets.length > 0) {
        let foundCurrentCollision = false;
        lineIterator([page], (line) => {
            if (foundCurrentCollision) {
                return;
            }
            const lineColumn = line.parent;
            if (lineColumn == null) {
                return;
            }
            const { width: columnWidth, left: columnLeft } = lineColumn;
            const top = (lineColumn.parent?.top ?? 0) + line.top;

            for (const { index, targetObject } of eligibleTargets) {
                if (_isTableTouchingLineWithoutOverlap(targetObject, line.lineHeight, top)) {
                    continue;
                }
                if (collisionDetection(targetObject, line.lineHeight, top, columnLeft, columnWidth)) {
                    foundCurrentCollision = true;
                    currentCollisions.set(index, line.paragraphIndex);
                }
            }
        });
    }

    return flowAffectingFloatObjects.map((floatObject, i) => {
        const collisionParagraph = currentCollisions.get(i);
        return {
            type: floatObject.type,
            id: floatObject.id,
            floatObject,
            oldPage: oldPages.get(i),
            oldPageCollision: oldPageCollisions.get(i),
            reflow: collisionParagraph == null ? FloatReflowKind.NONE : FloatReflowKind.COLLISION,
            collisionParagraph,
        };
    });
}

export function applyFloatReflowDecisions(
    ctx: ILayoutContext,
    page: IDocumentSkeletonPage,
    decisions: IFloatReflowDecision[]
): void {
    for (const decision of decisions) {
        if (decision.oldPage != null) {
            const oldPage = decision.oldPage;
            oldPage.skeDrawings.delete(decision.id);
            if (decision.type === FloatObjectType.TABLE && oldPage.skeTables != null) {
                for (const tableId of oldPage.skeTables.keys()) {
                    if (tableId === decision.id || tableId.startsWith(`${decision.id}#`)) {
                        oldPage.skeTables.delete(tableId);
                    }
                }
            }
            ctx.floatObjectsCache.delete(decision.id);

            if (decision.oldPageCollision != null) {
                const { segmentId, fromParagraph, openNewPageParagraphIndex } = decision.oldPageCollision;
                ctx.isDirty = true;
                ctx.layoutStartPointer[segmentId] = Math.min(
                    fromParagraph,
                    ctx.layoutStartPointer[segmentId] ?? Number.POSITIVE_INFINITY
                );
                ctx.paragraphsOpenNewPage.add(openNewPageParagraphIndex);
            }
        }
    }

    for (const decision of decisions) {
        if (decision.reflow !== FloatReflowKind.COLLISION || decision.collisionParagraph == null) {
            continue;
        }
        ctx.isDirty = true;
        ctx.layoutStartPointer[page.segmentId] = Math.min(
            decision.collisionParagraph,
            ctx.layoutStartPointer[page.segmentId] ?? Number.POSITIVE_INFINITY
        );

        let drawingCache = ctx.floatObjectsCache.get(decision.id);
        if (drawingCache == null) {
            drawingCache = {
                count: 0,
                floatObject: decision.floatObject,
                page,
            };
            ctx.floatObjectsCache.set(decision.id, drawingCache);
        }

        drawingCache.count++;
        drawingCache.floatObject = decision.floatObject;
        drawingCache.page = page;
    }
}
