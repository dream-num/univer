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
    IDocumentBody,
    IDocumentData,
    ISectionBreak,
    JSONXActions,
    SectionHeaderFooterReferenceKey,
    TextXAction,
} from '@univerjs/core';
import {
    CustomRangeType,
    getDrawingTextId,
    getDrawingTextSegmentId,
    getParagraphContentStartOffset,
    getParagraphContentStartOffsets,
    JSON1,
    resolveSectionHeaderFooterReference,
    TextX,
    TextXActionType,
} from '@univerjs/core';
import { forEachNoteReference } from '../../utils/note-references';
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

interface IHostAnchor extends IDocumentPermissionRange {
    segmentId: string;
}

interface IDocumentPermissionResolverIndex {
    hosts?: Map<string, IHostAnchor[]>;
    drawingSegmentIds: Map<string, string>;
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
    const addDrawingSegments = (body: IDocumentBody | undefined, segmentId: string): void => {
        for (const block of body?.customBlocks ?? []) {
            if (!drawingSegmentIds.has(block.blockId)) {
                drawingSegmentIds.set(block.blockId, segmentId);
            }
        }
    };
    addDrawingSegments(snapshot.body, '');
    Object.entries(snapshot.headers ?? {}).forEach(([segmentId, header]) => addDrawingSegments(header.body, segmentId));
    Object.entries(snapshot.footers ?? {}).forEach(([segmentId, footer]) => addDrawingSegments(footer.body, segmentId));
    Object.entries(snapshot.notes ?? {}).forEach(([segmentId, footnote]) => addDrawingSegments(footnote.body, segmentId));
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
    for (const block of body?.customBlocks ?? []) {
        const range = { startOffset: block.startIndex, endOffset: block.startIndex + 1 };
        entityRanges.set(`custom-block:${block.blockId}`, range);
        entityRanges.set(`drawing:${block.blockId}`, range);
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
    if (!segmentIndex.body) return [];
    return [
        ...getSectionPermissionObjectIds(documentDataModel, segmentId, range, resolverIndex),
        ...getSegmentContentObjectIds(segmentId, range, segmentIndex),
    ];
}

function getSegmentContentObjectIds(
    segmentId: string,
    range: IDocumentPermissionRange,
    index: IDocumentPermissionSegmentIndex
): string[] {
    if (!index.body) return [];
    return [
        ...getParagraphPermissionObjectIds(index.body, segmentId, range, index),
        ...getEntityPermissionObjectIds(segmentId, range, index),
    ];
}

export function getDocumentRevisionTargetObjectIds(document: DocumentDataModel, segmentId: string, revisionId: string): string[] {
    const revisions = document.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.revisions;
    const revision = revisions?.[revisionId];
    if (!revision || !revisions) return [];
    const ranges = 'spans' in revision ? [...revision.spans] : [{ start: revision.at.offset, end: revision.at.offset }];
    if ('spans' in revision) {
        for (const other of Object.values(revisions)) {
            if ('at' in other && [other.sourceSpans, other.sourceFormats].some((spans) => spans?.some((span) => span.revisionId === revisionId))) {
                ranges.push({ start: other.at.offset, end: other.at.offset });
            }
        }
    }
    const ids = new Set(ranges.flatMap(({ start, end }) =>
        getDocumentEditTargetObjectIds(document, segmentId, { startOffset: start, endOffset: end })));
    if (document.getSnapshot().notes?.[segmentId]) {
        for (const id of getHostPermissionObjectIds(document, segmentId)) ids.add(id);
    }
    return [...ids];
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
    const removedStories = new Set<string>();
    const revisedStories = new Set<string>();
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (edit) => {
        const path = cursor.getPath();
        collectRemovedStory(documentDataModel, path, edit, removedStories);
        if (path[0] === 'notes' && typeof path[1] === 'string') {
            getSectionPermissionObjectIds(documentDataModel, path[1], { startOffset: 0, endOffset: 0 })
                .forEach((objectId) => result.add(objectId));
        }
        if (path[0] === 'noteSettings' || (path[0] === 'documentStyle' && path[1] === 'evenAndOddHeaders')) {
            getDocumentPermissionResolverIndex(documentDataModel).topLevelSections.forEach((section) => {
                result.add(getDocumentSectionPermissionObjectId('', section.sectionId));
            });
        }
        if (path[0] === 'documentStyle' && path.length === 2 && HEADER_FOOTER_REFERENCE_KEYS.includes(path[1] as SectionHeaderFooterReferenceKey)) {
            const key = path[1] as SectionHeaderFooterReferenceKey;
            const { topLevelSections } = getDocumentPermissionResolverIndex(documentDataModel);
            for (const section of topLevelSections) {
                // Explicit references also supply the inherited story for all following sections.
                if (section[key] !== undefined) break;
                result.add(getDocumentSectionPermissionObjectId('', section.sectionId));
            }
        }
        if (path[0] === 'body' && path[1] === 'sectionBreaks' && typeof path[2] === 'number') {
            const sectionId = documentDataModel.getBody()?.sectionBreaks?.[path[2]]?.sectionId;
            if (sectionId) {
                result.add(getDocumentSectionPermissionObjectId('', sectionId));
            }
        }
        const text = getBodyTextActions(path, edit);
        if (text) {
            const segment = getTextActionSegmentId(path, segmentId);
            // Withdrawing an insertion may have no decision entry in the review log.
            if (text.some(hasRevisionUpdate)) revisedStories.add(segment);
            addTextActionTargets(documentDataModel, segment, text, result);
        }
    });

    // Undo may restore an already resolved record that is absent from the current snapshot.
    for (const id of revisedStories) {
        if (documentDataModel.getSnapshot().notes?.[id]) {
            for (const target of getHostPermissionObjectIds(documentDataModel, id)) result.add(target);
        }
    }
    // A decision or withdrawal can discard a story without a TextX edit inside it.
    if (revisedStories.size) {
        for (const id of removedStories) {
            const body = documentDataModel.getSelfOrHeaderFooterModel(id)?.getBody();
            if (!body) continue;
            const range = { startOffset: 0, endOffset: body.dataStream.length };
            for (const target of getDocumentEditTargetObjectIds(documentDataModel, id, range)) result.add(target);
        }
    }

    getDrawingIdsFromActions(actions).forEach((drawingId) => {
        const owner = getDocumentPermissionResolverIndex(documentDataModel).drawingSegmentIds.get(drawingId) ?? segmentId;
        result.add(getDocumentEntityPermissionObjectId(owner, 'drawing', drawingId));
        const body = documentDataModel.getSelfOrHeaderFooterModel(owner)?.getBody();
        const block = body?.customBlocks?.find((item) => item.blockId === drawingId);
        if (block) {
            getSectionPermissionObjectIds(documentDataModel, owner, {
                startOffset: block.startIndex,
                endOffset: block.startIndex + 1,
            }).forEach((objectId) => result.add(objectId));
        }
    });

    return [...result];
}

function collectRemovedStory(
    document: DocumentDataModel,
    path: readonly unknown[],
    edit: object,
    removed: Set<string>
): void {
    if (!('r' in edit) || 'i' in edit) return;
    const [root, id] = path;
    if (path.length !== 2 || typeof id !== 'string') return;
    if (root === 'notes') removed.add(id);
    if (root === 'drawings') {
        const segment = getDrawingTextSegmentId(id);
        if (getDrawingTextId(document.getSnapshot(), segment) === id) removed.add(segment);
    }
}

function getBodyTextActions(path: readonly unknown[], edit: { et?: unknown; e?: unknown }): TextXAction[] | undefined {
    if (path[path.length - 1] !== 'body' || edit.et !== TextX.id) return;
    return Array.isArray(edit.e) && edit.e.every(isTextXAction) ? edit.e : undefined;
}

function hasRevisionUpdate(action: TextXAction): boolean {
    return action.t === TextXActionType.RETAIN && !!(action.revisionUpdates?.length || action.oldRevisionUpdates?.length);
}

function getTextActionSegmentId(path: readonly unknown[], fallback: string): string {
    const [root, id, field] = path;
    if (typeof id !== 'string') return fallback;
    if (root === 'drawings' && field === 'textBox') return getDrawingTextSegmentId(id);
    if (root === 'headers' || root === 'footers' || root === 'notes') return id;
    return fallback;
}

function addTextActionTargets(
    documentDataModel: DocumentDataModel,
    scopedSegment: string,
    actions: TextXAction[],
    result: Set<string>
): void {
    // A decision and its inverse can change only revision records, without touching text.
    const stableOffsets = actions.every((action) => action.t === TextXActionType.RETAIN);
    let offset = 0;
    const addRange = (startOffset: number, endOffset: number): void => {
        getDocumentEditTargetObjectIds(documentDataModel, scopedSegment, { startOffset, endOffset })
            .forEach((objectId) => result.add(objectId));
    };

    actions.forEach((action) => {
        if (action.t === TextXActionType.INSERT) {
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
        for (const update of action.revisionUpdates ?? []) {
            const revision = update.revision;
            if (!stableOffsets && revision?.kind !== 'format') continue;
            if (!revision) {
                getDocumentRevisionTargetObjectIds(documentDataModel, scopedSegment, update.revisionId)
                    .forEach((objectId) => result.add(objectId));
            } else if ('at' in revision) {
                addRange(revision.at.offset, revision.at.offset);
            } else {
                for (const span of revision.spans) addRange(span.start, span.end);
            }
        }
        offset += action.len;
    });
    addCustomRangeUpdateTargets(documentDataModel, scopedSegment, actions, result, addRange);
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
    const visit = (value: unknown): void => {
        if (Array.isArray(value)) {
            value.forEach((item, index) => {
                if (item === 'drawings' && typeof value[index + 1] === 'string') {
                    result.add(value[index + 1]);
                }
                visit(item);
            });
            return;
        }
        if (!isRecord(value)) {
            return;
        }
        Object.values(value).forEach(visit);
    };
    visit(actions);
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

// A reference can occur in more than one story. Keep each anchor, including
// the restore position of a block held in a pending deletion.
function indexHostAnchors(snapshot: IDocumentData): Map<string, IHostAnchor[]> {
    const hosts = new Map<string, IHostAnchor[]>();
    function visit(segmentId: string, body?: IDocumentBody): void {
        if (!body) return;
        function index(part: IDocumentBody, deletedAt?: number): void {
            function add(key: string, start: number, end: number): void {
                const anchors = hosts.get(key) ?? [];
                anchors.push({ segmentId, startOffset: deletedAt ?? start, endOffset: deletedAt ?? end });
                hosts.set(key, anchors);
            }
            for (const { blockId, noteType, startIndex } of part.customBlocks ?? []) {
                if (!noteType) add(`drawing:${blockId}`, startIndex, startIndex + 1);
            }
            forEachNoteReference(snapshot, part, (id, start, end) => add(`note:${id}`, start, end));
        }
        index(body);
        for (const revision of Object.values(body.revisions ?? {})) {
            if (revision.kind === 'delete') index(revision.fragment, revision.at.offset);
        }
    }
    visit('', snapshot.body);
    for (const stories of [snapshot.headers, snapshot.footers, snapshot.notes]) {
        for (const [id, story] of Object.entries(stories ?? {})) visit(id, story.body);
    }
    for (const drawing of Object.values(snapshot.drawings ?? {})) {
        if (drawing.textBox) visit(getDrawingTextSegmentId(drawing.drawingId), drawing.textBox.body);
    }
    return hosts;
}

function getHostPermissionObjectIds(document: DocumentDataModel, segmentId: string): string[] {
    const snapshot = document.getSnapshot();
    const resolver = getDocumentPermissionResolverIndex(document);
    const hosts = resolver.hosts ??= indexHostAnchors(snapshot);
    const ids = new Set<string>();
    const pending = new Set<IHostAnchor>();
    const drawings = new Set<string>();
    function enqueue(segment: string): void {
        let id = getDrawingTextId(snapshot, segment);
        if (!id) {
            for (const host of hosts.get(`note:${segment}`) ?? []) pending.add(host);
            return;
        }
        while (id && !drawings.has(id)) {
            drawings.add(id);
            const owner = resolver.drawingSegmentIds.get(id) ?? '';
            ids.add(getDocumentEntityPermissionObjectId(owner, 'drawing', id));
            for (const host of hosts.get(`drawing:${id}`) ?? []) pending.add(host);
            id = snapshot.drawings?.[id]?.groupId;
        }
    }
    enqueue(segmentId);
    // Visit each anchor and group once, even when imported ownership links are cyclic.
    for (const anchor of pending) {
        const owner = anchor.segmentId;
        if (!getDrawingTextId(snapshot, owner) && !snapshot.notes?.[owner]) {
            for (const id of getDocumentEditTargetObjectIds(document, owner, anchor)) ids.add(id);
            continue;
        }
        const index = getDocumentPermissionSegmentIndex(document, owner, resolver);
        for (const id of getSegmentContentObjectIds(owner, anchor, index)) ids.add(id);
        enqueue(owner);
    }
    return [...ids];
}

function getSectionPermissionObjectIds(
    documentDataModel: DocumentDataModel,
    segmentId: string,
    range: IDocumentPermissionRange,
    resolverIndex = getDocumentPermissionResolverIndex(documentDataModel)
): string[] {
    if (segmentId) {
        const drawingId = getDrawingTextId(documentDataModel.getSnapshot(), segmentId);
        if (drawingId) {
            return getHostPermissionObjectIds(documentDataModel, segmentId);
        }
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
