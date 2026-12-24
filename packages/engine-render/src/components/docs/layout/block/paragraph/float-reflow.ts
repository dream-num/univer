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

export type OldFloatLocation =
    | { readonly kind: 'unchanged' }
    | {
        readonly kind: 'remove';
        readonly page: IDocumentSkeletonPage;
        readonly pageNumber: number;
    };

export interface IOldPageFloatCollision {
    readonly segmentId: string;
    readonly fromParagraph: number;
    readonly openNewPageParagraphIndex: number;
}

export type CurrentFloatReflow =
    | { readonly write: 'apply'; readonly reflow: 'none' }
    | { readonly write: 'apply'; readonly reflow: 'collision'; readonly fromParagraph: number };

export interface IFloatReflowDecision {
    readonly type: FloatObjectType;
    readonly segmentId: string;
    readonly id: string;
    readonly floatObject: IFloatObject;
    readonly old: OldFloatLocation;
    readonly oldPageCollision?: IOldPageFloatCollision;
    readonly current: CurrentFloatReflow;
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
    floatObjects: readonly IFloatObject[],
    page: IDocumentSkeletonPage,
    paragraphIndex: number,
    floatObjectsCache: ReadonlyMap<string, Readonly<IFloatObjectCacheEntry>>
): IFloatReflowDecision[] {
    const flowAffectingFloatObjects = filterFlowAffectingFloatObjects(floatObjects);
    if (flowAffectingFloatObjects.length === 0) {
        return [];
    }

    const oldLocations = new Map<number, OldFloatLocation>();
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
            oldLocations.set(i, { kind: 'unchanged' });
            continue;
        }

        oldLocations.set(i, {
            kind: 'remove',
            page: floatObjectCache.page,
            pageNumber: floatObjectCache.page.pageNumber,
        });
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
        const collidingParagraph = currentCollisions.get(i);
        const current: CurrentFloatReflow = collidingParagraph == null
            ? { write: 'apply', reflow: 'none' }
            : { write: 'apply', reflow: 'collision', fromParagraph: collidingParagraph };

        return {
            type: floatObject.type,
            segmentId: page.segmentId,
            id: floatObject.id,
            floatObject,
            old: oldLocations.get(i) ?? { kind: 'unchanged' },
            oldPageCollision: oldPageCollisions.get(i),
            current,
        };
    });
}

export function applyFloatReflowDecisions(
    ctx: ILayoutContext,
    page: IDocumentSkeletonPage,
    decisions: readonly IFloatReflowDecision[]
): void {
    for (const decision of decisions) {
        if (decision.old.kind === 'remove') {
            const oldPage = decision.old.page;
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
        if (decision.current.reflow !== 'collision') {
            continue;
        }
        ctx.isDirty = true;
        ctx.layoutStartPointer[page.segmentId] = Math.min(
            decision.current.fromParagraph,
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
