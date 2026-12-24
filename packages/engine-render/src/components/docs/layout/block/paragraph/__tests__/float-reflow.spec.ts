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
import { describe, expect, it } from 'vitest';
import type {
    IDocumentSkeletonColumn,
    IDocumentSkeletonDrawing,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
    IDocumentSkeletonSection,
} from '../../../../../../basics/i-document-skeleton-cached';
import type { IFloatObject, IFloatObjectCacheEntry, ILayoutContext } from '../../../tools';
import { FloatObjectType } from '../../../tools';
import {
    applyFloatReflowDecisions,
    evaluateFloatReflowDecisions,
    FLOAT_OBJECT_RELAYOUT_LIMIT,
    FloatReflowKind,
    shouldRepositionCachedRelativeFloat,
} from '../float-reflow';

function createPageWithLines(pageNumber: number, lines: Array<{ paragraphIndex: number; top: number; lineHeight: number }>): IDocumentSkeletonPage {
    const page = {
        segmentId: '',
        pageNumber,
        skeDrawings: new Map(),
        skeTables: new Map(),
        sections: [],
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
    for (const line of lines) {
        column.lines.push({ ...line, parent: column } as unknown as IDocumentSkeletonLine);
    }
    section.columns.push(column);
    page.sections.push(section);
    return page;
}

function createFloatObject(overrides: Partial<IFloatObject> = {}): IFloatObject {
    return {
        id: 'd-1',
        top: 10,
        left: 10,
        width: 50,
        height: 20,
        angle: 0,
        behindDoc: BooleanNumber.FALSE,
        layoutType: PositionedObjectLayoutType.WRAP_SQUARE,
        type: FloatObjectType.IMAGE,
        positionV: { relativeFrom: ObjectRelativeFromV.PARAGRAPH, posOffset: 10 },
        ...overrides,
    };
}

describe('float-reflow', () => {
    it('evaluates page migration and current-page collisions without mutating page or cache', () => {
        const oldPage = createPageWithLines(1, [{ paragraphIndex: 3, top: 10, lineHeight: 20 }]);
        const newPage = createPageWithLines(2, [{ paragraphIndex: 9, top: 10, lineHeight: 20 }]);
        const oldFloat = createFloatObject({ id: 'd-move', top: 12 });
        const movedFloat = createFloatObject({ id: 'd-move', top: 12 });
        oldPage.skeDrawings.set('d-move', {} as IDocumentSkeletonDrawing);

        const cache = new Map<string, IFloatObjectCacheEntry>([
            ['d-move', { count: 1, page: oldPage, floatObject: oldFloat }],
        ]);

        const decisions = evaluateFloatReflowDecisions([movedFloat], newPage, 9, cache);
        expect(decisions).toHaveLength(1);
        expect(decisions[0].oldPage).toBe(oldPage);
        expect(decisions[0].oldPageCollision).toEqual({
            segmentId: '',
            fromParagraph: 3,
            openNewPageParagraphIndex: 9,
        });
        expect(decisions[0].reflow).toBe(FloatReflowKind.COLLISION);
        expect(decisions[0].collisionParagraph).toBe(9);

        // Evaluation itself must stay side-effect free.
        expect(oldPage.skeDrawings.has('d-move')).toBe(true);
        expect(cache.get('d-move')?.page).toBe(oldPage);

        const ctx = {
            isDirty: false,
            layoutStartPointer: { '': null },
            floatObjectsCache: cache,
            paragraphsOpenNewPage: new Set<number>(),
        } as unknown as ILayoutContext;

        applyFloatReflowDecisions(ctx, newPage, decisions);
        expect(oldPage.skeDrawings.has('d-move')).toBe(false);
        expect(ctx.isDirty).toBe(true);
        expect(ctx.layoutStartPointer['']).toBe(3);
        expect(ctx.paragraphsOpenNewPage.has(9)).toBe(true);
        expect(cache.get('d-move')).toEqual({ count: 1, page: newPage, floatObject: movedFloat });
    });

    it('enforces the relayout count limit and 5px vertical tolerance for relative floats', () => {
        const page = createPageWithLines(1, [{ paragraphIndex: 2, top: 10, lineHeight: 20 }]);
        const prev = createFloatObject({ top: 10 });
        const entry: IFloatObjectCacheEntry = { count: FLOAT_OBJECT_RELAYOUT_LIMIT - 1, page, floatObject: prev };

        expect(shouldRepositionCachedRelativeFloat(entry, createFloatObject({ top: 15 }))).toBe(false);
        expect(shouldRepositionCachedRelativeFloat(entry, createFloatObject({ top: 15.1 }))).toBe(true);
        expect(shouldRepositionCachedRelativeFloat(
            { ...entry, count: FLOAT_OBJECT_RELAYOUT_LIMIT },
            createFloatObject({ top: 50 })
        )).toBe(false);
        expect(shouldRepositionCachedRelativeFloat(
            entry,
            createFloatObject({ top: 50, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 50 } })
        )).toBe(false);
    });
});
