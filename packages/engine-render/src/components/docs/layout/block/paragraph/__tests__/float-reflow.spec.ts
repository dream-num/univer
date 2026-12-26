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
    IDocumentSkeletonTable,
} from '../../../../../../basics/i-document-skeleton-cached';
import type { IFloatObject, IFloatObjectCacheEntry, ILayoutContext } from '../../../tools';
import {
    FloatObjectType,
    isFloatNotAllowedInColumn,
    markDirtyAnchorExhausted,
} from '../../../tools';
import {
    applyFloatReflowDecisions,
    evaluateFloatReflowDecisions,
    FLOAT_OBJECT_RELAYOUT_LIMIT,
    FloatReflowKind,
    FloatWriteAction,
    shouldRepositionCachedRelativeFloat,
} from '../float-reflow';

function createPageWithColumns(
    pageNumber: number,
    columnsSpec: Array<{ left?: number; width?: number; lines: Array<{ paragraphIndex: number; top: number; lineHeight: number }> }>
): IDocumentSkeletonPage {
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
    for (const spec of columnsSpec) {
        const column = {
            left: spec.left ?? 0,
            width: spec.width ?? 200,
            parent: section,
            lines: [] as IDocumentSkeletonLine[],
        } as unknown as IDocumentSkeletonColumn;
        for (const line of spec.lines) {
            column.lines.push({ ...line, parent: column } as unknown as IDocumentSkeletonLine);
        }
        section.columns.push(column);
    }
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

function createLayoutCtx(cache: Map<string, IFloatObjectCacheEntry>): ILayoutContext {
    return {
        isDirty: false,
        layoutStartPointer: { '': null },
        floatObjectsCache: cache,
        paragraphsOpenNewPage: new Set<number>(),
    } as unknown as ILayoutContext;
}

describe('float-reflow', () => {
    it('revokes forward-migrated floats, forbids preplacement on the abandoned track, and skips stale current collisions', () => {
        const oldPage = createPageWithColumns(1, [{ lines: [{ paragraphIndex: 3, top: 10, lineHeight: 20 }] }]);
        const newPage = createPageWithColumns(2, [{ lines: [{ paragraphIndex: 9, top: 10, lineHeight: 20 }] }]);
        const oldFloat = createFloatObject({ id: 'd-move', top: 12 });
        const movedFloat = createFloatObject({ id: 'd-move', top: 12 });
        oldPage.skeDrawings.set('d-move', {} as IDocumentSkeletonDrawing);

        const cache = new Map<string, IFloatObjectCacheEntry>([
            ['d-move', {
                count: 1,
                page: oldPage,
                columnTrack: { pageNumber: 1, sectionIndex: 0, columnIndex: 0 },
                floatObject: oldFloat,
            }],
        ]);
        const ctx = createLayoutCtx(cache);
        const newColumn = newPage.sections[0].columns[0];

        const decisions = evaluateFloatReflowDecisions(ctx, [movedFloat], newColumn, 9);
        expect(decisions).toHaveLength(1);
        expect(decisions[0]).toMatchObject({
            oldPage,
            oldTrack: { pageNumber: 1, sectionIndex: 0, columnIndex: 0 },
            forbidPreplacement: true,
            write: FloatWriteAction.OMIT,
            reflow: FloatReflowKind.REVOKE,
            fromParagraph: 3,
        });

        // Evaluation itself must stay side-effect free.
        expect(oldPage.skeDrawings.has('d-move')).toBe(true);
        expect(cache.get('d-move')?.page).toBe(oldPage);
        expect(isFloatNotAllowedInColumn(ctx, '', { pageNumber: 1, sectionIndex: 0, columnIndex: 0 }, 'd-move')).toBe(false);

        const applied = applyFloatReflowDecisions(ctx, newPage, newColumn, decisions);
        expect(oldPage.skeDrawings.has('d-move')).toBe(false);
        expect(cache.has('d-move')).toBe(false);
        expect(ctx.isDirty).toBe(true);
        expect(ctx.layoutStartPointer['']).toBe(3);
        expect(ctx.paragraphsOpenNewPage.has(9)).toBe(false);
        expect(isFloatNotAllowedInColumn(ctx, '', { pageNumber: 1, sectionIndex: 0, columnIndex: 0 }, 'd-move')).toBe(true);
        expect([...applied.omittedIds]).toEqual(['d-move']);
        expect([...applied.retainedIds]).toEqual([]);
    });

    it('clears the old track without forbidding it on backward track shrink and continues current-page collision checks', () => {
        const page = createPageWithColumns(1, [
            { left: 0, width: 200, lines: [{ paragraphIndex: 4, top: 10, lineHeight: 20 }] },
            { left: 220, width: 200, lines: [{ paragraphIndex: 8, top: 10, lineHeight: 20 }] },
        ]);
        const oldFloat = createFloatObject({ id: 'd-back', left: 230, top: 12 });
        const shrunkFloat = createFloatObject({ id: 'd-back', left: 10, top: 12 });
        page.skeDrawings.set('d-back', {} as IDocumentSkeletonDrawing);

        const cache = new Map<string, IFloatObjectCacheEntry>([
            ['d-back', {
                count: 1,
                page,
                columnTrack: { pageNumber: 1, sectionIndex: 0, columnIndex: 1 },
                floatObject: oldFloat,
            }],
        ]);
        const ctx = createLayoutCtx(cache);
        const col0 = page.sections[0].columns[0];

        const decisions = evaluateFloatReflowDecisions(ctx, [shrunkFloat], col0, 4);
        expect(decisions).toHaveLength(1);
        expect(decisions[0]).toMatchObject({
            oldPage: page,
            oldTrack: { pageNumber: 1, sectionIndex: 0, columnIndex: 1 },
            forbidPreplacement: false,
            write: FloatWriteAction.APPLY,
            reflow: FloatReflowKind.COLLISION,
            fromParagraph: 4,
        });

        const applied = applyFloatReflowDecisions(ctx, page, col0, decisions);
        expect(isFloatNotAllowedInColumn(ctx, '', { pageNumber: 1, sectionIndex: 0, columnIndex: 1 }, 'd-back')).toBe(false);
        expect(ctx.isDirty).toBe(true);
        expect(ctx.layoutStartPointer['']).toBe(4);
        expect([...applied.omittedIds]).toEqual([]);
        expect(cache.get('d-back')?.columnTrack).toEqual({ pageNumber: 1, sectionIndex: 0, columnIndex: 0 });
    });

    it('cleans and forbids the old track without dropping the float when its rollback anchor is already exhausted', () => {
        const oldPage = createPageWithColumns(1, [{ lines: [{ paragraphIndex: 3, top: 10, lineHeight: 20 }] }]);
        const newPage = createPageWithColumns(2, [{ lines: [{ paragraphIndex: 9, top: 80, lineHeight: 20 }] }]);
        const oldFloat = createFloatObject({ id: 'd-exhausted', top: 12 });
        const movedFloat = createFloatObject({ id: 'd-exhausted', top: 12 });
        oldPage.skeDrawings.set('d-exhausted', {} as IDocumentSkeletonDrawing);

        const cache = new Map<string, IFloatObjectCacheEntry>([
            ['d-exhausted', {
                count: 1,
                page: oldPage,
                columnTrack: { pageNumber: 1, sectionIndex: 0, columnIndex: 0 },
                floatObject: oldFloat,
            }],
        ]);
        const ctx = createLayoutCtx(cache);
        markDirtyAnchorExhausted(ctx, '', 3);

        const newColumn = newPage.sections[0].columns[0];
        const decisions = evaluateFloatReflowDecisions(ctx, [movedFloat], newColumn, 9);
        expect(decisions[0]).toMatchObject({
            oldPage,
            forbidPreplacement: true,
            write: FloatWriteAction.APPLY,
            reflow: FloatReflowKind.NONE,
        });

        const applied = applyFloatReflowDecisions(ctx, newPage, newColumn, decisions);
        expect(oldPage.skeDrawings.has('d-exhausted')).toBe(false);
        expect(isFloatNotAllowedInColumn(ctx, '', { pageNumber: 1, sectionIndex: 0, columnIndex: 0 }, 'd-exhausted')).toBe(true);
        expect(ctx.isDirty).toBe(false);
        expect([...applied.omittedIds]).toEqual([]);
    });

    it('retains same-column floats at the relayout limit and preserves sibling non-revoked floats in the same batch', () => {
        const oldPage = createPageWithColumns(1, [{ lines: [{ paragraphIndex: 2, top: 10, lineHeight: 20 }] }]);
        const newPage = createPageWithColumns(2, [{ lines: [{ paragraphIndex: 9, top: 80, lineHeight: 20 }] }]);
        const revokedFloat = createFloatObject({ id: 'd-revoked', top: 10 });
        const retainedFloat = createFloatObject({ id: 'd-retained', top: 10 });
        const normalFloat = createFloatObject({ id: 'd-normal', top: 10 });
        oldPage.skeDrawings.set('d-revoked', {} as IDocumentSkeletonDrawing);
        newPage.skeDrawings.set('d-retained', {} as IDocumentSkeletonDrawing);

        const cache = new Map<string, IFloatObjectCacheEntry>([
            ['d-revoked', {
                count: 1,
                page: oldPage,
                columnTrack: { pageNumber: 1, sectionIndex: 0, columnIndex: 0 },
                floatObject: revokedFloat,
            }],
            ['d-retained', {
                count: FLOAT_OBJECT_RELAYOUT_LIMIT,
                page: newPage,
                columnTrack: { pageNumber: 2, sectionIndex: 0, columnIndex: 0 },
                floatObject: retainedFloat,
            }],
        ]);
        const ctx = createLayoutCtx(cache);
        const newColumn = newPage.sections[0].columns[0];

        const decisions = evaluateFloatReflowDecisions(ctx, [revokedFloat, retainedFloat, normalFloat], newColumn, 9);
        expect(decisions.map((d) => ({ id: d.id, write: d.write, reflow: d.reflow, fromParagraph: d.fromParagraph }))).toEqual([
            { id: 'd-revoked', write: FloatWriteAction.OMIT, reflow: FloatReflowKind.REVOKE, fromParagraph: 2 },
            { id: 'd-retained', write: FloatWriteAction.RETAIN, reflow: FloatReflowKind.NONE, fromParagraph: undefined },
            { id: 'd-normal', write: FloatWriteAction.APPLY, reflow: FloatReflowKind.NONE, fromParagraph: undefined },
        ]);

        const applied = applyFloatReflowDecisions(ctx, newPage, newColumn, decisions);
        expect([...applied.omittedIds]).toEqual(['d-revoked']);
        expect([...applied.retainedIds]).toEqual(['d-retained']);
    });

    it('skips collision on an explicitly excluded trial-wrapped line while still detecting collisions on earlier lines', () => {
        const page = createPageWithColumns(1, [{
            lines: [
                { paragraphIndex: 1, top: 0, lineHeight: 20 },
                { paragraphIndex: 2, top: 20, lineHeight: 20 },
            ],
        }]);
        const col = page.sections[0].columns[0];
        const secondLine = col.lines[1];
        const ctx = createLayoutCtx(new Map());

        // Float only overlaps secondLine (top 20..40); excluding secondLine avoids a false self-collision.
        const secondLineFloat = createFloatObject({ id: 'd-self', top: 22, height: 16 });
        expect(evaluateFloatReflowDecisions(ctx, [secondLineFloat], col, 2, secondLine)[0].reflow).toBe(FloatReflowKind.NONE);

        // Float overlapping the earlier firstLine still reports a collision on paragraph 1.
        const earlierLineFloat = createFloatObject({ id: 'd-prev', top: 5, height: 30 });
        const decisions = evaluateFloatReflowDecisions(ctx, [earlierLineFloat], col, 2, secondLine);
        expect(decisions[0]).toMatchObject({
            reflow: FloatReflowKind.COLLISION,
            fromParagraph: 1,
        });
    });

    it('matches sliced floating tables using the canonical #-# delimiter without deleting unrelated tables containing #', () => {
        const oldPage = createPageWithColumns(1, [{ lines: [{ paragraphIndex: 2, top: 10, lineHeight: 20 }] }]);
        const newPage = createPageWithColumns(2, [{ lines: [{ paragraphIndex: 9, top: 80, lineHeight: 20 }] }]);
        oldPage.skeTables.set('tbl#-#0', { tableId: 'tbl#-#0', tableSource: { tableId: 'tbl' } } as unknown as IDocumentSkeletonTable);
        oldPage.skeTables.set('tbl#custom', { tableId: 'tbl#custom', tableSource: { tableId: 'tbl#custom' } } as unknown as IDocumentSkeletonTable);

        const oldTableFloat = createFloatObject({ id: 'tbl', type: FloatObjectType.TABLE, top: 10 });
        const movedTableFloat = createFloatObject({ id: 'tbl', type: FloatObjectType.TABLE, top: 10 });
        const cache = new Map<string, IFloatObjectCacheEntry>([
            ['tbl', {
                count: 1,
                page: oldPage,
                columnTrack: { pageNumber: 1, sectionIndex: 0, columnIndex: 0 },
                floatObject: oldTableFloat,
            }],
        ]);
        const ctx = createLayoutCtx(cache);
        const newColumn = newPage.sections[0].columns[0];

        const decisions = evaluateFloatReflowDecisions(ctx, [movedTableFloat], newColumn, 9);
        applyFloatReflowDecisions(ctx, newPage, newColumn, decisions);

        expect(oldPage.skeTables.has('tbl#-#0')).toBe(false);
        expect(oldPage.skeTables.has('tbl#custom')).toBe(true);
    });

    it('enforces the relayout count limit and 5px two-axis tolerance for relative floats', () => {
        const page = createPageWithColumns(1, [{ lines: [{ paragraphIndex: 2, top: 10, lineHeight: 20 }] }]);
        const prev = createFloatObject({ left: 10, top: 10 });
        const entry: IFloatObjectCacheEntry = { count: FLOAT_OBJECT_RELAYOUT_LIMIT - 1, page, floatObject: prev };

        expect(shouldRepositionCachedRelativeFloat(entry, createFloatObject({ left: 15, top: 15 }))).toBe(false);
        expect(shouldRepositionCachedRelativeFloat(entry, createFloatObject({ left: 10, top: 15.1 }))).toBe(true);
        expect(shouldRepositionCachedRelativeFloat(entry, createFloatObject({ left: 15.1, top: 10 }))).toBe(true);
        expect(shouldRepositionCachedRelativeFloat(
            { ...entry, count: FLOAT_OBJECT_RELAYOUT_LIMIT },
            createFloatObject({ left: 50, top: 50 })
        )).toBe(false);
        expect(shouldRepositionCachedRelativeFloat(
            entry,
            createFloatObject({ left: 50, top: 50, positionV: { relativeFrom: ObjectRelativeFromV.PAGE, posOffset: 50 } })
        )).toBe(false);
    });
});
