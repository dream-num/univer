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
    DocumentDataModel,
    ICustomRange,
    IDocDrawingBase,
    IDocumentBody,
    ISectionBreak,
    JSONXActions,
    SectionHeaderFooterReferenceKey,
    TextXAction,
} from '@univerjs/core';
import {
    CustomRangeType,
    getParagraphContentStartOffset,
    getParagraphContentStartOffsets,
    JSON1,
    resolveSectionHeaderFooterReference,
    TextX,
    TextXActionType,
} from '@univerjs/core';
import { getTopLevelSectionBreaks } from '../../utils/sections';
import {
    getDocumentEntityPermissionObjectId,
    getDocumentParagraphPermissionObjectId,
    getDocumentSectionPermissionObjectId,
} from './document-permission';

const HEADER_FOOTER_REFERENCE_KEYS: SectionHeaderFooterReferenceKey[] = [
    'defaultHeaderId',
    'defaultFooterId',
    'firstPageHeaderId',
    'firstPageFooterId',
    'evenPageHeaderId',
    'evenPageFooterId',
];

interface IDocumentPermissionEntityRange extends IDocumentPermissionRange {
    id: string;
    type: string;
}

interface IDocumentPermissionSegmentIndex {
    body: IDocumentBody | null;
    entities: IDocumentPermissionEntityRange[];
    entityRanges: Map<string, IDocumentPermissionRange>;
    paragraphContentStartOffsets: Map<number, number>;
    paragraphsById: Map<string, NonNullable<IDocumentBody['paragraphs']>[number]>;
}

interface IDocumentPermissionResolverIndex {
    drawingSegmentIds: Map<string, string>;
    drawingAllSegmentIds: Map<string, string[]>;
    footnoteReferenceRanges: Map<string, IDocumentPermissionRange>;
    mutationRevision: number;
    segments: Map<string, IDocumentPermissionSegmentIndex>;
    topLevelSections: ISectionBreak[];
}

const documentPermissionResolverIndexCache = new WeakMap<DocumentDataModel, IDocumentPermissionResolverIndex>();

export interface IDocumentPermissionRange {
    startOffset: number;
    endOffset: number;
}

function buildDrawingGroupChildrenMap(
    drawings: Record<string, IDocDrawingBase> | undefined
): Map<string, string[]> {
    const childrenByGroupId = new Map<string, string[]>();
    if (!drawings) {
        return childrenByGroupId;
    }
    for (const drawing of Object.values(drawings)) {
        if (!drawing.groupId) {
            continue;
        }
        const children = childrenByGroupId.get(drawing.groupId);
        if (children) {
            children.push(drawing.drawingId);
        } else {
            childrenByGroupId.set(drawing.groupId, [drawing.drawingId]);
        }
    }
    return childrenByGroupId;
}

function getDocumentPermissionResolverIndex(documentDataModel: DocumentDataModel): IDocumentPermissionResolverIndex {
    const mutationRevision = (documentDataModel as Partial<Pick<DocumentDataModel, 'getMutationRevision'>>)
        .getMutationRevision?.() ?? Number.NaN;
    const cached = documentPermissionResolverIndexCache.get(documentDataModel);
    if (cached?.mutationRevision === mutationRevision) {
        return cached;
    }

    const snapshot = documentDataModel.getSnapshot();
    const topLevelSections = snapshot.body ? getTopLevelSectionBreaks(snapshot.body) : [];
    const drawingSegmentIds = new Map<string, string>();
    const drawingAllSegmentIds = new Map<string, string[]>();
    const addDrawingSegment = (drawingId: string, segmentId: string): void => {
        if (!drawingSegmentIds.has(drawingId)) {
            drawingSegmentIds.set(drawingId, segmentId);
        }
        const list = drawingAllSegmentIds.get(drawingId);
        if (list) {
            if (!list.includes(segmentId)) {
                list.push(segmentId);
            }
        } else {
            drawingAllSegmentIds.set(drawingId, [segmentId]);
        }
    };
    const addDrawingSegments = (body: IDocumentBody | undefined, segmentId: string): void => {
        for (const block of body?.customBlocks ?? []) {
            addDrawingSegment(block.blockId, segmentId);
        }
    };
    const propagateGroupedDrawings = (
        drawings: Record<string, IDocDrawingBase> | undefined,
        roots: Iterable<readonly [string, readonly string[]]>
    ): void => {
        const childrenByGroupId = buildDrawingGroupChildrenMap(drawings);
        if (childrenByGroupId.size === 0) {
            return;
        }
        for (const [rootId, segments] of roots) {
            if (!childrenByGroupId.has(rootId)) {
                continue;
            }
            const visited = new Set<string>([rootId]);
            const queue: string[] = [rootId];
            for (let index = 0; index < queue.length; index++) {
                const parentId = queue[index];
                const children = childrenByGroupId.get(parentId);
                if (!children) {
                    continue;
                }
                for (const childId of children) {
                    if (visited.has(childId)) {
                        continue;
                    }
                    visited.add(childId);
                    for (const segmentId of segments) {
                        addDrawingSegment(childId, segmentId);
                    }
                    queue.push(childId);
                }
            }
        }
    };
    addDrawingSegments(snapshot.body, '');
    Object.entries(snapshot.headers ?? {}).forEach(([segmentId, header]) => addDrawingSegments(header.body, segmentId));
    Object.entries(snapshot.footers ?? {}).forEach(([segmentId, footer]) => addDrawingSegments(footer.body, segmentId));
    propagateGroupedDrawings(snapshot.drawings, [...drawingAllSegmentIds.entries()]);
    Object.entries(snapshot.notes ?? {}).forEach(([segmentId, footnote]) => {
        addDrawingSegments(footnote.body, segmentId);
        const noteRoots = (footnote.body?.customBlocks ?? []).map((block) => [block.blockId, [segmentId]] as const);
        propagateGroupedDrawings(footnote.drawings, noteRoots);
    });
    const footnoteReferenceRanges = new Map<string, IDocumentPermissionRange>();
    for (const reference of snapshot.body?.customRanges ?? []) {
        if ((reference.rangeType === CustomRangeType.FOOTNOTE || reference.rangeType === CustomRangeType.ENDNOTE) && typeof reference.properties?.noteId === 'string') {
            footnoteReferenceRanges.set(reference.properties.noteId, {
                startOffset: reference.startIndex,
                endOffset: reference.endIndex + 1,
            });
        }
    }

    const index: IDocumentPermissionResolverIndex = {
        drawingSegmentIds,
        drawingAllSegmentIds,
        footnoteReferenceRanges,
        mutationRevision,
        segments: new Map(),
        topLevelSections,
    };
    documentPermissionResolverIndexCache.set(documentDataModel, index);
    return index;
}

function getDocumentPermissionSegmentIndex(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    resolverIndex = getDocumentPermissionResolverIndex(documentDataModel)
): IDocumentPermissionSegmentIndex {
    const cached = resolverIndex.segments.get(segmentId);
    if (cached) {
        return cached;
    }

    const body = documentDataModel.getSelfOrHeaderFooterModel(segmentId)?.getBody() ?? null;
    const snapshot = documentDataModel.getSnapshot();
    const note = snapshot.notes?.[segmentId];
    const drawings = (note ? note.drawings : snapshot.drawings) ?? {};
    const entities: IDocumentPermissionEntityRange[] = body == null
        ? []
        : [
            ...(body.tables ?? []).map((item) => ({ type: 'table', id: item.tableId, startOffset: item.startIndex, endOffset: item.endIndex })),
            ...(body.customBlocks ?? []).map((item) => ({
                type: drawings[item.blockId] ? 'drawing' : 'custom-block',
                id: item.blockId,
                startOffset: item.startIndex,
                endOffset: item.startIndex + 1,
            })),
            ...(body.blockRanges ?? []).map((item) => ({ type: 'block-range', id: item.blockId, startOffset: item.startIndex, endOffset: item.endIndex + 1 })),
            ...(body.customRanges ?? []).map((item) => ({ type: 'custom-range', id: item.rangeId, startOffset: item.startIndex, endOffset: item.endIndex + 1 })),
            ...(body.columnGroups ?? []).map((item) => ({ type: 'column-group', id: item.columnGroupId, startOffset: item.startIndex, endOffset: item.endIndex + 1 })),
        ];
    const entityRanges = new Map(entities.map((entity) => [
        `${entity.type}:${entity.id}`,
        { startOffset: entity.startOffset, endOffset: entity.endOffset },
    ]));
    const childrenByGroupId = buildDrawingGroupChildrenMap(drawings);
    for (const block of body?.customBlocks ?? []) {
        const range = { startOffset: block.startIndex, endOffset: block.startIndex + 1 };
        entityRanges.set(`custom-block:${block.blockId}`, range);
        entityRanges.set(`drawing:${block.blockId}`, range);
        if (childrenByGroupId.has(block.blockId)) {
            const visited = new Set<string>([block.blockId]);
            const queue: string[] = [block.blockId];
            for (let index = 0; index < queue.length; index++) {
                const parentId = queue[index];
                for (const childId of childrenByGroupId.get(parentId) ?? []) {
                    if (visited.has(childId)) {
                        continue;
                    }
                    visited.add(childId);
                    if (!entityRanges.has(`drawing:${childId}`)) {
                        entityRanges.set(`drawing:${childId}`, range);
                    }
                    queue.push(childId);
                }
            }
        }
    }
    const segmentIndex: IDocumentPermissionSegmentIndex = {
        body,
        entities,
        entityRanges,
        paragraphContentStartOffsets: body == null ? new Map() : getParagraphContentStartOffsets(body),
        paragraphsById: new Map((body?.paragraphs ?? [])
            .filter((paragraph) => paragraph.paragraphId != null)
            .map((paragraph) => [paragraph.paragraphId!, paragraph])),
    };
    resolverIndex.segments.set(segmentId, segmentIndex);
    return segmentIndex;
}

export function getDocumentDrawingSegmentId(documentDataModel: DocumentDataModel, drawingId: string): string {
    return getDocumentPermissionResolverIndex(documentDataModel).drawingSegmentIds.get(drawingId) ?? '';
}

export function getDocumentEditTargetObjectIds(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    range: IDocumentPermissionRange
): string[] {
    const resolverIndex = getDocumentPermissionResolverIndex(documentDataModel);
    const segmentIndex = getDocumentPermissionSegmentIndex(documentDataModel, segmentId, resolverIndex);
    const { body } = segmentIndex;
    if (!body) {
        return [];
    }
    return [
        ...getSectionPermissionObjectIds(documentDataModel, segmentId, range, resolverIndex),
        ...getParagraphPermissionObjectIds(body, segmentId, range, segmentIndex),
        ...getEntityPermissionObjectIds(segmentId, range, segmentIndex),
    ];
}

function addHeaderFooterReferenceChangeSectionTargets(
    documentDataModel: DocumentDataModel,
    sections: readonly ISectionBreak[],
    startSectionIndex: number,
    key: SectionHeaderFooterReferenceKey,
    result: Set<string>,
    assignedSegmentId?: string,
    pendingHeaderFooterOwnerSections?: Map<string, Set<string>>
): void {
    const startSection = sections[startSectionIndex];
    if (!startSection) {
        return;
    }
    const addSection = (sectionId: string) => {
        result.add(getDocumentSectionPermissionObjectId('', sectionId));
        if (assignedSegmentId && pendingHeaderFooterOwnerSections) {
            const owners = pendingHeaderFooterOwnerSections.get(assignedSegmentId) ?? new Set<string>();
            owners.add(sectionId);
            pendingHeaderFooterOwnerSections.set(assignedSegmentId, owners);
        }
    };
    addSection(startSection.sectionId);
    // Downstream sections without an explicit reference inherit this variant.
    for (let index = startSectionIndex + 1; index < sections.length; index++) {
        const candidate = sections[index];
        if (typeof candidate[key] === 'string' && candidate[key]) {
            break;
        }
        addSection(candidate.sectionId);
    }
}

function collectCustomBlockIdsFromBodyLike(value: unknown): string[] {
    if (!isRecord(value) || !Array.isArray(value.customBlocks)) {
        return [];
    }
    return value.customBlocks
        .filter((block): block is { blockId: string } => isRecord(block) && typeof block.blockId === 'string')
        .map((block) => block.blockId);
}

export function getDocumentEditTargetObjectIdsFromActions(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    actions: JSONXActions
): string[] {
    const result = new Set<string>();
    if (actions == null) {
        return [];
    }
    const resolverIndex = getDocumentPermissionResolverIndex(documentDataModel);
    const snapshot = documentDataModel.getSnapshot();
    const { topLevelSections } = resolverIndex;
    const actionDrawingSegments = new Map<string, Set<string>>();
    const pendingHeaderFooterOwnerSections = new Map<string, Set<string>>();
    const touchedHeaderFooterSegments = new Set<string>();
    const addActionDrawingSegment = (drawingId: string, ownerSegmentId: string) => {
        const owners = actionDrawingSegments.get(drawingId) ?? new Set<string>();
        owners.add(ownerSegmentId);
        actionDrawingSegments.set(drawingId, owners);
    };
    const addWholeSegmentPermissions = (targetSegmentId: string) => {
        const body = documentDataModel.getSelfOrHeaderFooterModel(targetSegmentId)?.getBody();
        if (!body) {
            return;
        }
        getDocumentEditTargetObjectIds(documentDataModel, targetSegmentId, {
            startOffset: 0,
            endOffset: Math.max(0, body.dataStream.length),
        }).forEach((objectId) => result.add(objectId));
    };

    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, () => {
        const path = cursor.getPath();
        const edit = cursor.getComponent();
        const scopedSegment = ['headers', 'footers', 'notes'].includes(String(path[0])) && typeof path[1] === 'string'
            ? path[1]
            : segmentId;
        if (path[0] === 'notes' && typeof path[1] === 'string') {
            getSectionPermissionObjectIds(documentDataModel, path[1], { startOffset: 0, endOffset: 0 }, resolverIndex)
                .forEach((objectId) => result.add(objectId));
        }
        if (path[0] === 'headers' || path[0] === 'footers') {
            if (typeof path[1] === 'string') {
                touchedHeaderFooterSegments.add(path[1]);
                getSectionPermissionObjectIds(documentDataModel, path[1], { startOffset: 0, endOffset: 0 }, resolverIndex)
                    .forEach((objectId) => result.add(objectId));
                if (path.length === 2 && (edit?.i !== undefined || edit?.r !== undefined)) {
                    addWholeSegmentPermissions(path[1]);
                    if (isRecord(edit?.i)) {
                        collectCustomBlockIdsFromBodyLike(edit.i.body).forEach((drawingId) => addActionDrawingSegment(drawingId, path[1] as string));
                    }
                    if (isRecord(edit?.r)) {
                        collectCustomBlockIdsFromBodyLike(edit.r.body).forEach((drawingId) => addActionDrawingSegment(drawingId, path[1] as string));
                    }
                }
            } else if (path.length === 1) {
                topLevelSections.forEach((section) => {
                    result.add(getDocumentSectionPermissionObjectId('', section.sectionId));
                });
                const existingBucket = path[0] === 'headers' ? snapshot.headers : snapshot.footers;
                Object.keys(existingBucket ?? {}).forEach((id) => addWholeSegmentPermissions(id));
                for (const candidateMap of [edit?.i, edit?.r]) {
                    if (isRecord(candidateMap)) {
                        Object.entries(candidateMap).forEach(([id, entry]) => {
                            touchedHeaderFooterSegments.add(id);
                            if (isRecord(entry)) {
                                collectCustomBlockIdsFromBodyLike(entry.body).forEach((drawingId) => addActionDrawingSegment(drawingId, id));
                            }
                        });
                    }
                }
            }
        }
        if (path[0] === 'documentStyle' && typeof path[1] === 'string') {
            if (HEADER_FOOTER_REFERENCE_KEYS.includes(path[1] as SectionHeaderFooterReferenceKey)) {
                const assignedSegmentId = typeof edit?.i === 'string' && edit.i ? edit.i : undefined;
                addHeaderFooterReferenceChangeSectionTargets(
                    documentDataModel,
                    topLevelSections,
                    0,
                    path[1] as SectionHeaderFooterReferenceKey,
                    result,
                    assignedSegmentId,
                    pendingHeaderFooterOwnerSections
                );
            } else if (path[1] === 'useFirstPageHeaderFooter' || path[1] === 'evenAndOddHeaders') {
                topLevelSections.forEach((section) => {
                    result.add(getDocumentSectionPermissionObjectId('', section.sectionId));
                });
            }
        }
        if (path[0] === 'noteSettings') {
            topLevelSections.forEach((section) => {
                result.add(getDocumentSectionPermissionObjectId('', section.sectionId));
            });
        }
        if (path[0] === 'body' && path[1] === 'sectionBreaks' && typeof path[2] === 'number') {
            const targetSection = documentDataModel.getBody()?.sectionBreaks?.[path[2]];
            const sectionId = targetSection?.sectionId;
            if (sectionId && (path[3] === 'noteProperties' || path[3] === 'suppressEndnotes')) {
                result.add(getDocumentSectionPermissionObjectId('', sectionId));
            }
            if (sectionId && typeof path[3] === 'string') {
                if (HEADER_FOOTER_REFERENCE_KEYS.includes(path[3] as SectionHeaderFooterReferenceKey)) {
                    const topLevelIndex = topLevelSections.findIndex((section) => section.sectionId === sectionId);
                    const assignedSegmentId = typeof edit?.i === 'string' && edit.i ? edit.i : undefined;
                    if (topLevelIndex >= 0) {
                        addHeaderFooterReferenceChangeSectionTargets(
                            documentDataModel,
                            topLevelSections,
                            topLevelIndex,
                            path[3] as SectionHeaderFooterReferenceKey,
                            result,
                            assignedSegmentId,
                            pendingHeaderFooterOwnerSections
                        );
                    } else {
                        result.add(getDocumentSectionPermissionObjectId('', sectionId));
                    }
                } else if (path[3] === 'useFirstPageHeaderFooter' || path[3] === 'evenAndOddHeaders') {
                    result.add(getDocumentSectionPermissionObjectId('', sectionId));
                }
            }
        }
        if (path[path.length - 1] !== 'body' || edit?.et !== TextX.id || !Array.isArray(edit.e) || !edit.e.every(isTextXAction)) {
            return;
        }
        const textActions = edit.e;
        let offset = 0;
        const addRange = (startOffset: number, endOffset: number): void => {
            getDocumentEditTargetObjectIds(documentDataModel, scopedSegment, { startOffset, endOffset })
                .forEach((objectId) => result.add(objectId));
        };

        textActions.forEach((action) => {
            if (action.t === TextXActionType.INSERT) {
                collectCustomBlockIdsFromBodyLike(action.body).forEach((drawingId) => addActionDrawingSegment(drawingId, scopedSegment));
                addRange(offset, offset);
                return;
            }
            if (action.t === TextXActionType.DELETE) {
                addRange(offset, offset + action.len);
                offset += action.len;
                return;
            }
            if (action.body !== undefined || action.oldBody !== undefined || action.coverType !== undefined) {
                addRange(offset, offset + action.len);
            }
            offset += action.len;
        });
        addCustomRangeUpdateTargets(documentDataModel, scopedSegment, textActions, result, addRange);
    });

    for (const targetSegmentId of touchedHeaderFooterSegments) {
        pendingHeaderFooterOwnerSections.get(targetSegmentId)?.forEach((sectionId) => {
            result.add(getDocumentSectionPermissionObjectId('', sectionId));
        });
    }

    getDrawingIdsFromActions(actions).forEach((drawingId) => {
        const ownerSegments = new Set<string>([
            ...(resolverIndex.drawingAllSegmentIds.get(drawingId) ?? []),
            ...(actionDrawingSegments.get(drawingId) ?? []),
        ]);
        if (ownerSegments.size === 0) {
            ownerSegments.add(segmentId);
        }
        ownerSegments.forEach((ownerSegmentId) => {
            result.add(getDocumentEntityPermissionObjectId(ownerSegmentId, 'drawing', drawingId));
            const segmentIndex = getDocumentPermissionSegmentIndex(documentDataModel, ownerSegmentId, resolverIndex);
            const range = segmentIndex.entityRanges.get(`drawing:${drawingId}`);
            if (range) {
                getSectionPermissionObjectIds(documentDataModel, ownerSegmentId, range, resolverIndex)
                    .forEach((objectId) => result.add(objectId));
            } else if (ownerSegmentId) {
                getSectionPermissionObjectIds(documentDataModel, ownerSegmentId, {
                    startOffset: 0,
                    endOffset: 0,
                }, resolverIndex).forEach((objectId) => result.add(objectId));
                pendingHeaderFooterOwnerSections.get(ownerSegmentId)?.forEach((sectionId) => {
                    result.add(getDocumentSectionPermissionObjectId('', sectionId));
                });
            }
        });
    });

    return [...result];
}

function addCustomRangeUpdateTargets(
    document: DocumentDataModel,
    segmentId: string,
    actions: TextXAction[],
    result: Set<string>,
    addRange: (startOffset: number, endOffset: number) => void
): void {
    if (!actions.some((action) => action.t === TextXActionType.RETAIN && action.rangeUpdates?.length)) {
        return;
    }
    const ranges = document.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.customRanges ?? [];
    const byId = new Map(ranges.map((range) => [range.rangeId, range]));
    const hasTextEdits = actions.some((action) => action.t !== TextXActionType.RETAIN);
    for (const action of actions) {
        if (action.t !== TextXActionType.RETAIN || !action.rangeUpdates?.length) {
            continue;
        }
        for (const { rangeId, range, propertyPaths } of action.rangeUpdates) {
            const previous = byId.get(rangeId);
            if (previous) {
                addRange(previous.startIndex, customRangeEnd(previous));
            }
            if (range && !propertyPaths) {
                // Range positions describe the result. Resolve permissions against the source document.
                let start = range.startIndex;
                let end = customRangeEnd(range);
                if (hasTextEdits) {
                    start = getSourceTextOffset(actions, start, false);
                    end = start;
                    if (!isCollapsedCustomRange(range)) {
                        end = getSourceTextOffset(actions, range.endIndex, true);
                    }
                }
                addRange(start, end);
            }
            if (previous || (range && !propertyPaths)) {
                result.add(getDocumentEntityPermissionObjectId(segmentId, 'custom-range', rangeId));
            }
        }
    }
}

function customRangeEnd(range: ICustomRange): number {
    return isCollapsedCustomRange(range) ? range.startIndex : range.endIndex + 1;
}

function isCollapsedCustomRange(range: ICustomRange): boolean {
    return range.startIndex === range.endIndex && range.properties?.collapsed === true;
}

function getSourceTextOffset(actions: TextXAction[], index: number, afterCharacter: boolean): number {
    let resultOffset = 0;
    let sourceOffset = 0;
    for (const { t, len } of actions) {
        if (t === TextXActionType.DELETE) {
            sourceOffset += len;
            continue;
        }
        if (index < resultOffset + len) {
            if (t === TextXActionType.INSERT) {
                return sourceOffset;
            }
            return sourceOffset + index - resultOffset + Number(afterCharacter);
        }
        resultOffset += len;
        if (t === TextXActionType.RETAIN) {
            sourceOffset += len;
        }
    }
    return sourceOffset + index - resultOffset + Number(afterCharacter);
}

function getDrawingIdsFromActions(actions: JSONXActions): string[] {
    const result = new Set<string>();
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        const path = cursor.getPath();
        if (path[0] !== 'drawings') {
            return;
        }
        if (typeof path[1] === 'string') {
            result.add(path[1]);
            return;
        }
        if (path.length === 1) {
            for (const map of [component?.i, component?.r]) {
                if (isRecord(map)) {
                    Object.keys(map).forEach((id) => result.add(id));
                }
            }
        }
    });
    return [...result];
}

function isTextXAction(value: unknown): value is TextXAction {
    if (!isRecord(value) || typeof value.len !== 'number') {
        return false;
    }
    if (value.t === TextXActionType.INSERT) {
        return isRecord(value.body);
    }
    return value.t === TextXActionType.RETAIN || value.t === TextXActionType.DELETE;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getDocumentEntityParentPermissionObjectIds(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    entityType: string,
    entityId: string
): string[] {
    const resolverIndex = getDocumentPermissionResolverIndex(documentDataModel);
    const segmentIndex = getDocumentPermissionSegmentIndex(documentDataModel, segmentId, resolverIndex);
    const range = segmentIndex.entityRanges.get(`${entityType}:${entityId}`) ?? null;
    return range ? getSectionPermissionObjectIds(documentDataModel, segmentId, range, resolverIndex) : [];
}

export function getDocumentParagraphParentPermissionObjectIds(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    paragraphId: string
): string[] {
    const resolverIndex = getDocumentPermissionResolverIndex(documentDataModel);
    const segmentIndex = getDocumentPermissionSegmentIndex(documentDataModel, segmentId, resolverIndex);
    const { body } = segmentIndex;
    const paragraph = segmentIndex.paragraphsById.get(paragraphId);
    if (!body || !paragraph) {
        return [];
    }
    return getSectionPermissionObjectIds(documentDataModel, segmentId, {
        startOffset: segmentIndex.paragraphContentStartOffsets.get(paragraph.startIndex) ?? getParagraphContentStartOffset(body, paragraph),
        endOffset: paragraph.startIndex + 1,
    }, resolverIndex);
}

export function getDocumentSectionPermissionObjectIdsByIds(
    sectionIds: Iterable<string>
): string[] {
    return Array.from(sectionIds, (sectionId) => getDocumentSectionPermissionObjectId('', sectionId));
}

export function getDocumentSectionIdsAtOffset(body: IDocumentBody, offset: number): string[] {
    return getSectionsIntersectingRange(getTopLevelSectionBreaks(body), {
        startOffset: offset,
        endOffset: offset,
    }).map((section) => section.sectionId);
}

function getSectionPermissionObjectIds(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    range: IDocumentPermissionRange,
    resolverIndex = getDocumentPermissionResolverIndex(documentDataModel)
): string[] {
    if (segmentId) {
        const referenceRange = resolverIndex.footnoteReferenceRanges.get(segmentId);
        if (referenceRange) {
            // A note belongs to its reference, including the enclosing paragraph,
            // table and section. Moving the reference moves those restrictions too.
            return getDocumentEditTargetObjectIds(documentDataModel, '', referenceRange);
        }
        return getHeaderFooterOwnerSectionIds(documentDataModel, segmentId, resolverIndex.topLevelSections)
            .map((sectionId) => getDocumentSectionPermissionObjectId('', sectionId));
    }
    return getSectionsIntersectingRange(resolverIndex.topLevelSections, range)
        .map((section) => getDocumentSectionPermissionObjectId('', section.sectionId));
}

function getParagraphPermissionObjectIds(
    body: IDocumentBody,
    segmentId: string,
    range: IDocumentPermissionRange,
    segmentIndex: IDocumentPermissionSegmentIndex
): string[] {
    const startOffset = Math.min(range.startOffset, range.endOffset);
    const endOffset = Math.max(range.startOffset, range.endOffset);
    return (body.paragraphs ?? [])
        .filter((paragraph) => intersectsRange(
            segmentIndex.paragraphContentStartOffsets.get(paragraph.startIndex) ?? getParagraphContentStartOffset(body, paragraph),
            paragraph.startIndex + 1,
            startOffset,
            endOffset
        ))
        .flatMap((paragraph) => paragraph.paragraphId
            ? [getDocumentParagraphPermissionObjectId(segmentId, paragraph.paragraphId)]
            : []);
}

function getEntityPermissionObjectIds(
    segmentId: string,
    range: IDocumentPermissionRange,
    segmentIndex: IDocumentPermissionSegmentIndex
): string[] {
    const startOffset = Math.min(range.startOffset, range.endOffset);
    const endOffset = Math.max(range.startOffset, range.endOffset);
    return segmentIndex.entities
        .filter((item) => intersectsRange(item.startOffset, item.endOffset, startOffset, endOffset))
        .map((item) => getDocumentEntityPermissionObjectId(segmentId, item.type, item.id));
}

function getSectionsIntersectingRange(
    sections: ISectionBreak[],
    range: IDocumentPermissionRange
): ISectionBreak[] {
    const startOffset = Math.min(range.startOffset, range.endOffset);
    const endOffset = Math.max(range.startOffset, range.endOffset);
    return sections.filter((section, index) => intersectsRange(
        index === 0 ? 0 : sections[index - 1].startIndex + 1,
        section.startIndex + 1,
        startOffset,
        endOffset
    ));
}

function intersectsRange(
    targetStart: number,
    targetEnd: number,
    rangeStart: number,
    rangeEnd: number
): boolean {
    if (rangeStart === rangeEnd) {
        return rangeStart >= targetStart && rangeStart < targetEnd;
    }
    return rangeStart < targetEnd && rangeEnd > targetStart;
}

function getHeaderFooterOwnerSectionIds(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    sections = getDocumentPermissionResolverIndex(documentDataModel).topLevelSections
): string[] {
    const snapshot = documentDataModel.getSnapshot();
    const result = new Set<string>();
    sections.forEach((section, sectionIndex) => {
        if (HEADER_FOOTER_REFERENCE_KEYS.some((key) =>
            resolveSectionHeaderFooterReference(snapshot.documentStyle, sections, sectionIndex, key).segmentId === segmentId)) {
            result.add(section.sectionId);
        }
    });
    return [...result];
}
