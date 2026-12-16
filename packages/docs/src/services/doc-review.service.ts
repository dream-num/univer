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
    DocumentNoteType,
    DocumentReviewView,
    IDocumentBody,
    IDocumentData,
    IDocumentDeleteRevision,
    IDocumentInsertRevision,
    IDocumentReview,
    IDocumentReviewDiagnostic,
    IDocumentReviewFilter,
    IDocumentRevision,
    IDocumentRevisionAuthor,
    IDocumentRevisionContentPart,
    IDocumentRevisionUpdate,
    IDocumentTrackedChangeLocation,
    IDrawingParam,
    ITextRange,
    ITextRangeParam,
    JSONXActions,
    TextXAction,
} from '@univerjs/core';
import {
    buildDocumentRevisionDecision,
    buildScopedMoveDecision,
    BuildTextUtils,
    captureDocumentRevisionAnchors,
    CustomDecorationType,
    CustomRangeType,
    deletesDocumentRevisionText,
    generateRandomId,
    getBodySliceForTextXAction,
    getDeletedCellControlEffect,
    getDocumentMoveRange,
    getDocumentNestedInsertionContent,
    getDocumentReviewCardGroups,
    getDocumentReviewKind,
    getDocumentReviewTextRuns,
    getDocumentTrackedChangeIds,
    getDocumentTrackedChangesById,
    getDrawingTextId,
    getDrawingTextSegmentId,
    getMergedCellDeletionIds,
    getRemovableInsertionSpans,
    getRevisionUpdates,
    getRichTextEditPath,
    getTableFormatPositions,
    ICommandService,
    Inject,
    Injector,
    JSON1,
    JSONX,
    matchesDocumentReviewFilter,
    PRESERVE_INSERTED_PARAGRAPH_IDS,
    RESTORE_INSERTED_PARAGRAPH_IDS,
    RxDisposable,
    TextX,
    TextXActionType,
    Tools,
    trackDocumentTextActions,
    trackWordRunFormatting,
    withoutRevisionUpdates,
} from '@univerjs/core';
import {
    getDocumentReviewFilter,
    getDocumentReviewView,
    IRenderManagerService,
    setDocumentReviewFilter,
    setDocumentReviewView,
} from '@univerjs/engine-render';
import { Subject } from 'rxjs';
import { collectReferencedNotes } from '../utils/note-references';
import { DocSkeletonManagerService } from './doc-skeleton-manager.service';
import { DocTextResolverService } from './doc-text-resolver.service';
import { getDocumentDrawingSegmentId } from './permission/document-permission-resolver';
import { refreshAcceptedDateField } from './review-date-field';
import {
    buildHeaderFooterOptionEdit,
    getHeaderFooterFormatEdit,
    isEmptyHeaderFooterCreation,
    isReviewHeaderFooterLink,
} from './review-header-footer';
import { getReviewNoteResources, noteResourceActions, trackedNoteResource } from './review-notes';
import { isReviewDrawingLayout } from './review-picture-layout';
import { getTableFormatEdit, rejectTableFormat, reviewCompetingResizes, trackTableFormatEdit } from './review-table';
import {
    deletedRowRequest,
    getInsertedTableRows,
    removeRevisedCell,
    removeRevisedRows,
    trackDeletedRows,
    trackInsertedRows,
} from './review-table-rows';

export const REVIEW_DOCUMENT_REVISION_COMMAND_ID = 'doc.command.review-revision';

export const DocumentWriteMode = {
    DIRECT: 'direct',
    SUGGEST: 'suggest',
} as const;

export type DocumentWriteMode = typeof DocumentWriteMode[keyof typeof DocumentWriteMode];

export interface IDeletedFragmentRange {
    revisionId: string;
    start: number;
    end: number;
}

export type IDocumentReviewSubmission = (
    | { kind: 'decision'; revisionId: string; decision: 'accept' | 'reject'; author: IDocumentRevisionAuthor; date: string; seenRevision?: number; fieldTimezoneOffset?: number; afterDecisions?: string[]; groupRevisionIds?: string[]; groupOnly?: true; preserveCommentAnchors?: string[] }
    | { kind: 'reply'; revisionId: string; messageId: string; parentId?: string; body: IDocumentBody; author: IDocumentRevisionAuthor; date: string }
    | { kind: 'suggest'; author: IDocumentRevisionAuthor; date: string; revisionIds: string[]; fragmentDelete?: IDeletedFragmentRange; preparation?: 'headerFooter' | 'headerFooterOptions' | 'headerFooterLink' | 'note' | 'move' | 'deleteRows' | 'wordRunFormat' }
) & { operationId?: string; fromRevision?: number };

export interface IDocumentReviewReplay {
    operationId: string;
    fromRevision: number;
    originalKind: IDocumentReviewSubmission['kind'];
    direction: 'undo' | 'redo';
}

// Object property order may change when a snapshot is decoded by another runtime.
function serializeRevisionContent(parts: unknown[]): string {
    return JSON.stringify(parts, (key, value: unknown) => {
        // TextX may initialize an empty range list on a neighbouring paragraph.
        if (key === 'customRanges' && Array.isArray(value) && !value.length) return undefined;
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        const fields = value as Record<string, unknown>;
        return Object.fromEntries(Object.keys(fields).sort().map((key) => [key, fields[key]]));
    });
}

/** The content under review excludes its current absolute position in the story. */
export function getDocumentRevisionContent(body: IDocumentBody, revision: IDocumentRevision, nested?: ReadonlyMap<IDocumentRevision, IDocumentRevisionContentPart[]>): string {
    if (revision.kind === 'format') {
        const parts = (nested ?? getDocumentNestedInsertionContent(body)).get(revision) ?? revision.spans.map(({ start, end }) => ({ body, start, end }));
        return serializeRevisionContent([revision.kind, revision.author, revision.target, revision.properties, parts.map(({ body: source, start, end }) => source.dataStream.slice(start, end)).join('')]);
    }
    if ((revision.kind === 'insert' || revision.kind === 'deleteTableRow') && revision.tableRow) {
        // Removing a sibling can make this the last row. Table delimiters and
        // the following paragraph belong to cleanup, not to the reviewed row.
        const anchors = new Set(revision.spans.map(({ start }) => start));
        const rows = getTableFormatPositions(body, revision.tableRow.tableId)?.rows;
        const content = rows?.filter(({ start }) => anchors.has(start)).map(({ start, end }) => getBodySliceForTextXAction(body, start, end, false));
        return serializeRevisionContent([revision.kind, revision.tableRow, revision.author, content]);
    }
    if ((revision.kind === 'insert' || revision.kind === 'deleteTableCell') && revision.tableCell) {
        return serializeRevisionContent([revision.kind, revision.tableCell, revision.author, getRemovableInsertionSpans(body, revision).map(({ start, end }) => getBodySliceForTextXAction(body, start, end, false))]);
    }
    if ('spans' in revision) {
        // Ordinary edits can split a revision without changing its rich content.
        // Append only the tracked pieces so a large untracked gap is never copied.
        const captured = (nested ?? getDocumentNestedInsertionContent(body)).get(revision);
        const parts = captured ?? revision.spans.map(({ start, end }) => ({ body, start, end }));
        if (revision.kind === 'insertParagraphMark') {
            // Comparing structural content must not allocate a new paragraph identity.
            return serializeRevisionContent([revision.kind, revision.author, parts.map(({ body: source, start, end }, index) => [
                getBodySliceForTextXAction(source, start, end, false),
                captured?.[index].deletionId,
            ])]);
        }
        const selected = TextX.apply({ dataStream: '' }, parts.map(({ body: source, start, end }) => ({
            t: TextXActionType.INSERT,
            len: end - start,
            body: getBodySliceForTextXAction(source, start, end, false),
        })));
        const content = getBodySliceForTextXAction(selected, 0, selected.dataStream.length, false);
        if (!captured) return serializeRevisionContent([revision.kind, revision.author, content]);
        let offset = 0;
        const dependencies = [];
        for (const part of captured) {
            const end = offset + part.end - part.start;
            if (part.deletionId) dependencies.push([part.deletionId, offset, end]);
            offset = end;
        }
        return serializeRevisionContent([revision.kind, revision.author, content, dependencies]);
    }
    const content = [revision.kind, revision.author, revision.fragment, revision.sourceSpans];
    return serializeRevisionContent(revision.commentReferenceId ? [...content, revision.commentReferenceId, revision.source?.id] : content);
}

function visitRevisionResources(
    snapshot: Pick<IDocumentData, 'notes' | 'drawings'>,
    drawings: Set<string>,
    notes: Set<string>,
    part: IDocumentBody,
    visit: (ids: Set<string>, id: string) => void,
    start = 0,
    end = part.dataStream.length
): void {
    for (const block of part.customBlocks ?? []) {
        if (block.startIndex < start || block.startIndex >= end) continue;
        if (block.noteType && block.noteId) {
            visit(notes, snapshot.notes?.[block.noteId] ? block.noteId : `${block.noteType}-${block.noteId}`);
        } else {
            visit(drawings, block.blockId);
        }
    }
    for (const range of part.customRanges ?? []) {
        if (range.endIndex < start || range.startIndex >= end) continue;
        if (range.rangeType === CustomRangeType.FOOTNOTE || range.rangeType === CustomRangeType.ENDNOTE) {
            const id = range.properties?.noteId;
            if (typeof id === 'string') visit(notes, id);
        }
    }
}

// Build this once per story and collection. Never reuse the index across writes.
export function getDocumentReviewContentIndex(body: IDocumentBody) {
    const moves = new Map<string, string[]>();
    for (const [id, revision] of Object.entries(body.revisions ?? {})) {
        if (!revision.moveId) {
            continue;
        }
        const members = moves.get(revision.moveId);
        if (members) {
            members.push(id);
        } else {
            moves.set(revision.moveId, [id]);
        }
    }
    for (const members of moves.values()) {
        members.sort();
    }
    const moveContent = new Map<string, { snapshot?: Pick<IDocumentData, 'notes' | 'drawings'>; content: string }>();
    return { nested: getDocumentNestedInsertionContent(body), moves, moveContent };
}

export function getDocumentReviewCardContent(
    body: IDocumentBody,
    ids: readonly string[],
    index?: ReturnType<typeof getDocumentReviewContentIndex>,
    snapshot?: Pick<IDocumentData, 'notes' | 'drawings'>
): string {
    // Either card decides the entire move. Capture the same rich content and
    // resources for both ends, including moves without explicit Word ranges.
    const moveId = ids.length === 1 && body.revisions![ids[0]].moveId;
    if (!moveId) {
        return captureReviewContent(body, ids, index, snapshot);
    }
    const story = index ?? getDocumentReviewContentIndex(body);
    const cached = story.moveContent.get(moveId);
    if (cached && cached.snapshot === snapshot) {
        return cached.content;
    }
    const content = captureReviewContent(body, story.moves.get(moveId) ?? ids, story, snapshot);
    story.moveContent.set(moveId, { snapshot, content });
    return content;
}

function captureReviewContent(
    body: IDocumentBody,
    members: readonly string[],
    story?: ReturnType<typeof getDocumentReviewContentIndex>,
    snapshot?: Pick<IDocumentData, 'notes' | 'drawings'>
): string {
    const captured = story?.nested ?? (members.some((id) => 'spans' in body.revisions![id]) ? getDocumentNestedInsertionContent(body) : undefined);
    const references: IDocumentRevisionContentPart[] = [];
    const parts = members.map((id) => {
        const revision = body.revisions![id];
        const content = getDocumentRevisionContent(body, revision, captured);
        if (!revision.moveId) {
            return content;
        }
        const range = getDocumentMoveRange(body, revision);
        if (range) {
            references.push({ body, start: range.start, end: range.end });
        }
        return serializeRevisionContent([
            id,
            revision.moveId,
            content,
            range && getBodySliceForTextXAction(body, range.start, range.end, false),
        ]);
    });
    const content = parts.length === 1 ? parts[0] : JSON.stringify(parts);
    if (!snapshot?.notes && !snapshot?.drawings) {
        return content;
    }
    collectReviewReferences(body, members, captured, references);
    const resources = getReferencedStoryContent(snapshot, references);
    return resources ? serializeRevisionContent([content, ...resources]) : content;
}

function collectReviewReferences(
    body: IDocumentBody,
    members: readonly string[],
    captured: ReturnType<typeof getDocumentNestedInsertionContent> | undefined,
    references: IDocumentRevisionContentPart[]
): void {
    for (const id of members) {
        const revision = body.revisions![id];
        if ('fragment' in revision) {
            references.push({ body: revision.fragment, start: 0, end: revision.fragment.dataStream.length });
            continue;
        }
        if (revision.kind === 'format') {
            continue;
        }
        // A peer deletion may hold all or only part of this insertion. Its other
        // references belong to different edits and must not invalidate this card.
        for (const part of captured?.get(revision) ?? []) {
            if (part.deletionId) {
                references.push(part);
            }
        }
        if (body.customBlocks?.length || body.customRanges?.length) {
            for (const { start, end } of getRemovableInsertionSpans(body, revision)) {
                references.push({ body, start, end });
            }
        }
    }
}

function getReferencedStoryContent(snapshot: Pick<IDocumentData, 'notes' | 'drawings'>, parts: IDocumentRevisionContentPart[]) {
    if (!parts.length) return;
    const drawings = new Set<string>();
    const notes = new Set<string>();
    const add = (set: Set<string>, id: string) => set.add(id);
    for (const { body, start, end } of parts) visitRevisionResources(snapshot, drawings, notes, body, add, start, end);
    if (!notes.size && !drawings.size) return;
    if (drawings.size && snapshot.drawings) {
        BuildTextUtils.drawing.getDependencies(snapshot.drawings).expand(drawings);
    }
    return [
        [...notes].map((id) => snapshot.notes?.[id]),
        [...drawings].sort().map((id) => [id, snapshot.drawings?.[id]?.textBox?.body]),
    ];
}

// Only needed when the ordinary drawing anchor is absent. A nested block
// points to its parent drawing, a deleted top-level block to its former caret.
function getReviewDrawingHosts(snapshot: IDocumentData, changes: ReadonlyMap<string, IDocumentTrackedChangeLocation>) {
    const hosts = new Map<string, Array<string | ITextRangeParam>>();
    function addHost(id: string, host: string | ITextRangeParam) {
        const candidates = hosts.get(id);
        if (candidates) candidates.push(host);
        else hosts.set(id, [host]);
    }
    for (const drawing of Object.values(snapshot.drawings ?? {})) {
        for (const block of drawing.textBox?.body.customBlocks ?? []) {
            if (!block.noteType) addHost(block.blockId, drawing.drawingId);
        }
    }
    for (const { revision, segmentId } of changes.values()) {
        if (revision.kind !== 'delete') continue;
        const parent = getDrawingTextId(snapshot, segmentId);
        const offset = revision.at.offset;
        for (const block of revision.fragment.customBlocks ?? []) {
            if (block.noteType) continue;
            addHost(block.blockId, parent ?? { startOffset: offset, endOffset: offset, segmentId, collapsed: true });
        }
    }
    return hosts;
}

interface IDocumentReviewIndex {
    drawingHosts?: ReturnType<typeof getReviewDrawingHosts>;
    version: number;
    changes: ReadonlyMap<string, IDocumentTrackedChangeLocation>;
    ids: readonly string[];
    cards: ReadonlyMap<string, readonly string[]>;
}

export class DocReviewService extends RxDisposable {
    private readonly _writeModes = new WeakMap<DocumentDataModel, DocumentWriteMode>();
    private readonly _selected = new WeakMap<DocumentDataModel, string>();
    private readonly _visible = new WeakMap<DocumentDataModel, IDocumentReviewIndex>();
    private readonly _panelFilters = new WeakMap<DocumentDataModel, (members: readonly string[]) => boolean>();
    private readonly _updates = new Subject<DocumentDataModel>();
    readonly changed$ = this._updates.asObservable();

    constructor(@Inject(Injector) private readonly _injector: Injector) { super(); }

    getSelection(document: DocumentDataModel): string | undefined {
        return this._selected.get(document);
    }

    select(document: DocumentDataModel, revisionId: string | undefined): void {
        if (revisionId === undefined) this._selected.delete(document);
        else this._selected.set(document, revisionId);
        this._updates.next(document);
    }

    override dispose(): void {
        this._updates.complete();
        super.dispose();
    }

    /** Content outside the story that can become inaccessible when replacing it. */
    getStoryResources(document: DocumentDataModel, ...stories: Array<IDocumentBody | undefined>) {
        const parts: IDocumentRevisionContentPart[] = [];
        for (const body of stories) {
            if (!body) continue;
            parts.push({ body, start: 0, end: body.dataStream.length });
            for (const revision of Object.values(body.revisions ?? {})) {
                if ('fragment' in revision) parts.push({ body: revision.fragment, start: 0, end: revision.fragment.dataStream.length });
            }
        }
        return getReferencedStoryContent(document.getSnapshot(), parts);
    }

    getWriteMode(document: DocumentDataModel): DocumentWriteMode {
        return this._writeModes.get(document) ?? 'direct';
    }

    /** Resolve an implicit write identically for the permission check and the mutation. */
    getMutationWriteMode(document: DocumentDataModel, segmentId: string, actions: JSONXActions): DocumentWriteMode {
        const mode = this.getWriteMode(document);
        // Layout of an existing object has no review decision. It must use Edit on both peers.
        if (mode === 'suggest' && (actions?.[0] === 'drawings' || actions?.[0] === 'notes') &&
            isReviewDrawingLayout(document, segmentId, actions)) {
            return 'direct';
        }
        return mode;
    }

    setWriteMode(document: DocumentDataModel, mode: DocumentWriteMode): void {
        if (mode === 'suggest') this.requireAuthoring();
        this._writeModes.set(document, mode);
        this._updates.next(document);
    }

    supportsAuthoring(): boolean {
        return this._injector.get(ICommandService).hasCommand(REVIEW_DOCUMENT_REVISION_COMMAND_ID);
    }

    requireAuthoring(): void {
        if (!this.supportsAuthoring()) {
            throw new Error('Document revision authoring requires a registered revision plugin.');
        }
    }

    getView(document: DocumentDataModel): DocumentReviewView {
        return getDocumentReviewView(document);
    }

    setView(document: DocumentDataModel, view: DocumentReviewView): void {
        const previous = this.getView(document);
        setDocumentReviewView(document, view);
        if (previous !== view) this._refreshLayout(document);
    }

    getFilter(document: DocumentDataModel): Readonly<IDocumentReviewFilter> {
        return getDocumentReviewFilter(document);
    }

    setFilter(document: DocumentDataModel, filter: IDocumentReviewFilter): void {
        const current = this.getFilter(document);
        if (current.author === filter.author && current.kind === filter.kind) return;
        setDocumentReviewFilter(document, filter);
        this._visible.delete(document);
        this._refreshLayout(document);
    }

    /** A mounted review pane can narrow the actions available to its local viewer. */
    setPanelFilter(document: DocumentDataModel, match?: (members: readonly string[]) => boolean): void {
        if (match) this._panelFilters.set(document, match);
        else if (!this._panelFilters.delete(document)) return;
        this._visible.delete(document);
        this._updates.next(document);
    }

    getCompatibilityReport(document: DocumentDataModel): IDocumentReviewDiagnostic[] {
        const snapshot = document.getSnapshot();
        const report = Tools.deepClone(snapshot.review?.compatibility ?? []);
        // The flat story address space cannot address a nested box or shadow an existing story.
        for (const drawing of Object.values(snapshot.drawings ?? {})) {
            const segmentId = getDrawingTextSegmentId(drawing.drawingId);
            if (drawing.textBox?.body.revisions && (snapshot.headers?.[segmentId] || snapshot.footers?.[segmentId] || snapshot.notes?.[segmentId])) {
                report.push({ kind: 'ambiguousTextBox', part: 'word/document.xml', segmentId, drawingId: drawing.drawingId });
            }
        }
        for (const [segmentId, note] of Object.entries(snapshot.notes ?? {})) {
            for (const drawing of Object.values(note.drawings ?? {})) {
                if (!drawing.textBox?.body.revisions) continue;
                const part = note.type === 'endnote' ? 'word/endnotes.xml' : 'word/footnotes.xml';
                report.push({ kind: 'nestedTextBox', part, segmentId, drawingId: drawing.drawingId });
            }
        }
        return report;
    }

    getVisibleChangeIds(document: DocumentDataModel): readonly string[] {
        return this._getReviewIndex(document).ids;
    }

    getChangeLocations(document: DocumentDataModel): ReadonlyMap<string, IDocumentTrackedChangeLocation> {
        return this._getReviewIndex(document).changes;
    }

    /** Text-box offsets are local to the drawing. The host canvas can only navigate to its anchor. */
    getNavigationRange(document: DocumentDataModel, target: string | ITextRangeParam): ITextRangeParam | undefined {
        let range: ITextRangeParam;
        if (typeof target === 'string') {
            const { changes, cards } = this._getReviewIndex(document);
            const location = changes.get(target);
            if (!location) return;
            const { start, end, segmentId } = location;
            const members = cards.get(target);
            const endOffset = members?.length ? changes.get(members[members.length - 1])?.end ?? end : end;
            range = { startOffset: start, endOffset, segmentId, collapsed: start === endOffset };
        } else {
            range = target;
        }

        const snapshot = document.getSnapshot();
        const drawingId = getDrawingTextId(snapshot, range.segmentId ?? '');
        if (!drawingId) return range;
        const pending = new Set([drawingId]);
        let fallback: ITextRangeParam | undefined;
        // A child can be anchored in a group or another text box. Visit each
        // ancestor at most once, even when imported ownership links form a cycle.
        for (const id of pending) {
            const owner = getDocumentDrawingSegmentId(document, id);
            const anchor = document.getSelfOrHeaderFooterModel(owner)?.getBody()?.customBlocks?.find((block) => block.blockId === id);
            if (anchor) {
                return { startOffset: anchor.startIndex, endOffset: anchor.startIndex + 1, segmentId: owner, collapsed: false };
            }
            const group = snapshot.drawings?.[id]?.groupId;
            if (group) pending.add(group);
            const index = this._getReviewIndex(document);
            if (!index.drawingHosts) index.drawingHosts = getReviewDrawingHosts(snapshot, index.changes);
            for (const host of index.drawingHosts.get(id) ?? []) {
                if (typeof host === 'string') pending.add(host);
                else fallback ??= host;
            }
        }
        return fallback;
    }

    getCardRevisionIds(document: DocumentDataModel, primaryId: string): readonly string[] {
        return this._getReviewIndex(document).cards.get(primaryId) ?? [];
    }

    private _getReviewIndex(document: DocumentDataModel): IDocumentReviewIndex {
        const version = document.getMutationRevision();
        const cached = this._visible.get(document);
        if (cached?.version === version) return cached;
        const filter = this.getFilter(document);
        const snapshot = document.getSnapshot();
        const changes = getDocumentTrackedChangesById(snapshot);
        const cards = new Map<string, readonly string[]>(Array.from(changes.keys(), (id) => [id, [id]]));
        const bodies: Array<IDocumentBody | undefined> = [snapshot.body, ...[snapshot.headers, snapshot.footers, snapshot.notes]
            .flatMap((stories) => Object.values(stories ?? {}).map((story) => story.body)), ...Object.values(snapshot.drawings ?? {}).map((drawing) => drawing.textBox?.body)];
        for (const body of bodies) {
            if (!body?.revisions) continue;
            for (const id of Object.keys(body.revisions)) cards.delete(id);
            for (const [id, members] of getDocumentReviewCardGroups(body, snapshot.review?.decisions)) cards.set(id, members);
        }
        const ids: string[] = [];
        for (const [id, { revision }] of changes) {
            if (cards.has(id) && matchesDocumentReviewFilter(revision, filter)) ids.push(id);
        }
        const match = this._panelFilters.get(document);
        const index = { version, changes, ids: match ? ids.filter((id) => match(cards.get(id)!)) : ids, cards };
        this._visible.set(document, index);
        return index;
    }

    private _refreshLayout(document: DocumentDataModel): void {
        this._updates.next(document);
        if (this._injector.has(DocTextResolverService)) this._injector.get(DocTextResolverService).notifyTextChanged(document.getUnitId());
        const render = this._injector.has(IRenderManagerService) && this._injector.get(IRenderManagerService).getRenderUnitById(document.getUnitId());
        if (render) {
            const manager = render.with(DocSkeletonManagerService);
            manager.requestLayout();
        }
    }
}

function insertReviewEntries<K extends 'decisions' | 'replies'>(
    snapshot: IDocumentData,
    collection: K,
    entries: NonNullable<IDocumentReview[K]>
): JSONXActions {
    const json = JSONX.getInstance();
    const review = snapshot.review;
    if (!review) return json.insertOp(['review'], { [collection]: entries });
    if (!review[collection]) return json.insertOp(['review', collection], entries);
    return Object.entries(entries).reduce<JSONXActions>((op, [id, entry]) =>
        JSONX.compose(op, json.insertOp(['review', collection, id], entry)), null);
}

/** Release only resources whose last live or pending reference was removed by this decision. */
function releaseResolvedResources(
    document: DocumentDataModel,
    segmentId: string,
    body: IDocumentBody,
    actions: TextXAction[],
    resources: {
        removedBlocks?: Iterable<string>;
        removedNotes?: Iterable<string>;
        onReleaseStory?: (id: string, body: IDocumentBody) => void;
    } = {}
): JSONXActions {
    const snapshot = document.getSnapshot();
    if (!snapshot.notes && !snapshot.drawings) return null;
    const drawings = new Set(resources.removedBlocks);
    const notes = new Set(resources.removedNotes);

    const add = (ids: Set<string>, id: string) => ids.add(id);
    for (const update of getRevisionUpdates(actions)) {
        const previous = body.revisions?.[update.revisionId];
        if (!previous) continue;
        if ('fragment' in previous) {
            visitRevisionResources(snapshot, drawings, notes, previous.fragment, add);
        } else if ((update.decision === 'reject' && previous.kind !== 'format') ||
            (update.decision === 'accept' && (previous.kind === 'deleteTableRow' || previous.kind === 'deleteTableCell'))) {
            for (const { start, end } of getRemovableInsertionSpans(body, previous)) visitRevisionResources(snapshot, drawings, notes, body, add, start, end);
        }
    }
    if (!drawings.size && !notes.size) return null;
    const after = TextX.apply(Tools.deepClone(body), Tools.deepClone(actions));
    const all = new Map<string, IDocumentBody | undefined>([['', snapshot.body]]);
    for (const stories of [snapshot.headers, snapshot.footers, snapshot.notes]) {
        for (const [id, story] of Object.entries(stories ?? {})) all.set(id, story.body);
    }
    all.set(segmentId, after);
    const retainedDrawings = new Set<string>();
    for (const [id, story] of all) {
        if (!story) continue;
        const sameDrawings = snapshot.notes?.[segmentId] ? id === segmentId : !snapshot.notes?.[id];
        const keep = (ids: Set<string>, key: string) => {
            if (sameDrawings && ids === drawings) retainedDrawings.add(key);
        };
        visitRevisionResources(snapshot, drawings, notes, story, keep);
        for (const revision of Object.values(story.revisions ?? {})) {
            if ('fragment' in revision) visitRevisionResources(snapshot, drawings, notes, revision.fragment, keep);
        }
    }
    let cleanup: JSONXActions = null;
    const removedStories = new Set<IDocumentBody>();
    const removed = BuildTextUtils.drawing.removeById(snapshot, drawings, segmentId, retainedDrawings, (id, drawing) => {
        const story = drawing.textBox?.body;
        if (!story) return;
        removedStories.add(story);
        const address = getDrawingTextSegmentId(id);
        if (snapshot.notes?.[segmentId] || getDrawingTextId(snapshot, address) !== id) {
            // This would archive a nested or shadowed text box under another story's identity.
            if (Object.keys(story.revisions ?? {}).length) throw new Error('Cannot remove a text box with unaddressable revisions.');
            return;
        }
        resources.onReleaseStory?.(address, story);
    });
    for (const action of removed) cleanup = JSONX.compose(cleanup, action);
    if (notes.size) {
        for (const id of collectReferencedNotes(snapshot, { before: body, after, removed: removedStories })) notes.delete(id);
    }
    for (const id of notes) {
        const note = snapshot.notes?.[id];
        if (note) {
            if (Object.values(note.drawings ?? {}).some((drawing) => Object.keys(drawing.textBox?.body.revisions ?? {}).length)) {
                throw new Error('Cannot remove a note containing unaddressable text box revisions.');
            }
            resources.onReleaseStory?.(id, note.body);
            cleanup = JSONX.compose(cleanup, JSONX.getInstance().removeOp(['notes', id], note));
        }
    }
    return cleanup;
}

/** Word orders a note story by its references in the body, including pending deletions. */
function hasFollowingNote(snapshot: IDocumentData, segmentId: string, type: DocumentNoteType): boolean {
    const main = snapshot.body;
    if (!main) return false;
    const rangeType = type === 'footnote' ? CustomRangeType.FOOTNOTE : CustomRangeType.ENDNOTE;
    function references(body: IDocumentBody): Array<{ at: number; id: string }> {
        const result: Array<{ at: number; id: string }> = [];
        for (const range of body.customRanges ?? []) {
            const id = range.properties?.noteId;
            if (range.rangeType === rangeType && typeof id === 'string') result.push({ at: range.startIndex, id });
        }
        for (const block of body.customBlocks ?? []) {
            if (block.noteType !== type || !block.noteId) continue;
            const id = snapshot.notes?.[block.noteId] ? block.noteId : `${type}-${block.noteId}`;
            result.push({ at: block.startIndex, id });
        }
        return result.sort((a, b) => a.at - b.at);
    }
    const live = references(main);
    const seen = new Set<string>();
    function follows(id: string): boolean {
        if (seen.has(id) || snapshot.notes?.[id]?.type !== type) return false;
        const afterTarget = seen.has(segmentId);
        seen.add(id);
        return afterTarget;
    }
    let next = 0;
    for (const run of getDocumentReviewTextRuns(main, 'allMarkup')) {
        if (run.source === 'body') {
            while (next < live.length && live[next].at < run.end) {
                if (follows(live[next++].id)) return true;
            }
        } else {
            const revision = main.revisions?.[run.revisionId!];
            if (revision && 'fragment' in revision && references(revision.fragment).some(({ id }) => follows(id))) return true;
        }
    }
    return false;
}

export interface IDocumentWordCommentRoot {
    id: string;
    startOffset?: number;
    endOffset?: number;
    parentId?: string;
    segmentId?: string;
    sourceWordAnchor?: { referenceRevisionId?: string; markers?: Array<{ kind: string; scope?: string[] | null }> };
}

/** The source marker distinguishes the imported discussion from a new thread that reuses its public ID. */
export function matchesDocumentCommentReference(root: IDocumentWordCommentRoot, revisionId: string, referenceId: string, sourceId: string, segmentId: string): boolean {
    if (root.parentId || root.id !== referenceId || (root.segmentId ?? '') !== segmentId) return false;
    const anchor = root.sourceWordAnchor;
    const refs = Array.isArray(anchor?.markers) ? anchor.markers.filter((marker) => marker?.kind === 'Reference') : undefined;
    if (refs && refs.length !== 1) return false;
    if (anchor?.referenceRevisionId !== undefined) return anchor.referenceRevisionId === revisionId;
    return refs?.length === 1 && refs[0].scope?.[0] === 'del' && refs[0].scope[1] === sourceId;
}

export function isDocumentCommentReferenceArchived(root: IDocumentWordCommentRoot, decisions?: IDocumentReview['decisions']): boolean {
    const anchor = root.sourceWordAnchor;
    if (!anchor || !decisions) return false;
    const matches = (id: string) => {
        const decision = decisions[id];
        const enclosed = decision?.result === 'rejected' && decision.enclosingDeletionIds?.length === 2 &&
            decision.enclosingDeletionIds[0] !== decision.enclosingDeletionIds[1] &&
            decision.enclosingDeletionIds.every((key) => decisions[key]?.result === 'accepted' &&
                (decisions[key].segmentId ?? '') === (decision.segmentId ?? ''));
        return (decision?.result === 'accepted' || enclosed) && !!decision.commentReferenceId && !!decision.commentReferenceSourceId &&
            matchesDocumentCommentReference(root, id, decision.commentReferenceId, decision.commentReferenceSourceId, decision.segmentId ?? '');
    };
    if (anchor.referenceRevisionId !== undefined) return matches(anchor.referenceRevisionId);
    return !!anchor.markers?.some((marker) => marker?.kind === 'Reference' && marker.scope?.[0] === 'del') &&
        Object.keys(decisions).some(matches);
}

const liveCommentRoots = new WeakMap<DocumentDataModel, (id: string) => IDocumentWordCommentRoot | undefined>();

export function registerDocumentReviewCommentLookup(document: DocumentDataModel, lookup: (id: string) => IDocumentWordCommentRoot | undefined): () => void {
    liveCommentRoots.set(document, lookup);
    return () => liveCommentRoots.delete(document);
}

function findReviewComment(document: DocumentDataModel, id: string): IDocumentWordCommentRoot | undefined {
    const lookup = liveCommentRoots.get(document);
    if (lookup) return lookup(id);
    const resource = document.getSnapshot().resources?.find((item) => item.name === 'DOC_UNIVER_THREAD_COMMENT_PLUGIN');
    if (!resource?.data) return;
    try {
        const groups = JSON.parse(resource.data);
        for (const list of [groups?.default_doc, groups?.reviewArchive?.default_doc]) {
            const root = Array.isArray(list) && list.find((item) => item?.id === id);
            if (root) return root;
        }
    } catch {
        // A missing or unreadable resource cannot establish ownership of another thread's anchor.
    }
}

/**
 * Called after the comment-only mutation check. New threads are registered after their decoration,
 * but an existing discussion must not be reattached to a different range.
 */
export function matchesSavedDocumentCommentRanges(document: DocumentDataModel, actions: JSONXActions): boolean {
    if (!actions) return false;
    const segmentId = typeof actions[1] === 'string' ? actions[1] : '';
    const edits = getDocumentReviewTextEdit(actions, getRichTextEditPath(document, segmentId));
    if (!edits) return false;
    let offset = 0;
    for (const edit of edits) {
        for (const mark of edit.body?.customDecorations ?? []) {
            if (mark.type !== CustomDecorationType.COMMENT) continue;
            const root = findReviewComment(document, mark.id);
            if (root && (root.parentId || (root.segmentId ?? '') !== segmentId ||
                root.startOffset !== offset + mark.startIndex || root.endOffset !== offset + mark.endIndex + 1)) {
                return false;
            }
        }
        offset += edit.len;
    }
    return true;
}

/** A discussion anchor may decorate only its saved range and cannot change document content. */
export function isDocumentCommentAnchorAddition(document: DocumentDataModel, segmentId: string, actions: JSONXActions): boolean {
    const edits = getDocumentReviewTextEdit(actions, getRichTextEditPath(document, segmentId));
    if (!edits?.length) return false;
    let offset = 0;
    let found = false;
    for (const edit of edits) {
        if (edit.t !== TextXActionType.RETAIN || !Number.isSafeInteger(edit.len) || edit.len < 0 ||
            Object.keys(edit).some((key) => !['t', 'len', 'body', 'oldBody'].includes(key))) {
            return false;
        }
        if (edit.body) {
            const { dataStream, customDecorations } = edit.body;
            if (found || dataStream !== '' || Object.keys(edit.body).some((key) => key !== 'dataStream' && key !== 'customDecorations') ||
                customDecorations?.length !== 1) {
                return false;
            }
            const [mark] = customDecorations;
            const root = findReviewComment(document, mark.id);
            if (mark.type !== CustomDecorationType.COMMENT || !root || root.parentId || (root.segmentId ?? '') !== segmentId ||
                !Number.isSafeInteger(mark.startIndex) || !Number.isSafeInteger(mark.endIndex) || mark.startIndex < 0 ||
                mark.endIndex < mark.startIndex || mark.endIndex >= edit.len ||
                root.startOffset !== offset + mark.startIndex || root.endOffset !== offset + mark.endIndex + 1) {
                return false;
            }
            found = true;
        }
        offset += edit.len;
    }
    return found;
}

export function assertDocumentCommentReplayOwner(document: DocumentDataModel, segmentId: string, actions: JSONXActions): void {
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    JSON1.type.readCursor(actions).traverse(null, (component) => {
        if (component.et !== TextX.id || !Array.isArray(component.e)) return;
        const text = component.e as TextXAction[];
        if (!text.some((action) => action.t === TextXActionType.RETAIN && action.body?.customDecorations !== undefined)) return;
        const updates = [...getRevisionUpdates(text), ...getRevisionUpdates(text, true)];
        for (const update of updates) {
            const revision = update.revision ?? body?.revisions?.[update.revisionId];
            if (revision?.kind !== 'delete' || !revision.commentReferenceId || !revision.source?.id) continue;
            const root = findReviewComment(document, revision.commentReferenceId);
            if (!root || !matchesDocumentCommentReference(root, update.revisionId, revision.commentReferenceId, revision.source.id, segmentId)) {
                throw new Error('The original discussion was removed or replaced. Refresh before replaying this review.');
            }
        }
    });
}

/** Match in document order, including paragraph marks. Card order depends on which endpoint was clicked. */
function bodyForRejectedMove(body: IDocumentBody, ids: readonly string[]): IDocumentBody {
    const revisions = body.revisions!;
    const members = new Set(ids);
    const ordered = getDocumentTrackedChangeIds(body).filter((id) => members.has(id));
    const sources = ordered.filter((id) => 'at' in revisions[id]);
    const targets = ordered.filter((id) => 'spans' in revisions[id]);
    if (ordered.length !== ids.length || sources.length !== targets.length) {
        return body;
    }
    const updated = { ...revisions };
    const peers = Object.keys(revisions).filter((id) => !members.has(id)).sort();
    for (const [i, from] of sources.entries()) {
        const to = targets[i];
        const source = revisions[from];
        const target = revisions[to];
        if (source.kind === 'deleteParagraphMark' && target.kind === 'insertParagraphMark') {
            updated[from] = restoreMovedParagraph(body, source, target, peers);
            continue;
        }
        if (source.kind !== 'delete' || target.kind !== 'insert') {
            return body;
        }
        const restored = restoreMovedText(body, source, target, peers);
        if (restored) {
            updated[from] = restored.source;
            updated[to] = restored.target;
        }
    }
    return { ...body, revisions: updated };
}

function restoreMovedParagraph(
    body: IDocumentBody,
    source: IDocumentDeleteRevision,
    target: IDocumentInsertRevision,
    peers: readonly string[]
): IDocumentDeleteRevision {
    const original = source.fragment.paragraphs?.[0];
    if (!original || target.spans.length !== 1 || source.sourceSpans?.length || source.sourceFormats?.length) {
        return source;
    }
    const [{ start, end }] = target.spans;
    if (end !== start + 1 || body.dataStream[start] !== '\r') {
        return source;
    }
    const current = body.paragraphs?.find((p) => p.startIndex === start);
    if (!current) {
        return source;
    }
    // Keep the live style and numbering, but restore the identity referenced at the source.
    const paragraph = { ...current, startIndex: original.startIndex, paragraphId: original.paragraphId };
    const fragment = { ...source.fragment, paragraphs: [paragraph] };
    return restoreMoveFormats(body, peers, source, fragment, start, 'paragraph');
}

// A format proposed after the move remains a separate decision. Reuse the
// deletion's relative ownership spans so TextX reanchors it on restoration.
function restoreMoveFormats(
    body: IDocumentBody,
    peers: readonly string[],
    source: IDocumentDeleteRevision,
    fragment: IDocumentBody,
    offset: number,
    target: 'paragraph' | 'textRun'
): IDocumentDeleteRevision {
    const sourceFormats: NonNullable<IDocumentDeleteRevision['sourceFormats']> = [];
    for (const revisionId of peers) {
        const peer = body.revisions![revisionId];
        if (peer.kind !== 'format' || peer.target !== target) {
            continue;
        }
        for (const span of peer.spans) {
            const start = Math.max(0, span.start - offset);
            const end = Math.min(fragment.dataStream.length, span.end - offset);
            if (start < end) {
                sourceFormats.push({ revisionId, start, end });
            }
        }
    }
    return { ...source, fragment, ...(sourceFormats.length && { sourceFormats }) };
}

function isPlainMoveText(part: IDocumentBody): boolean {
    // Tabs and inline breaks carry text runs. Story, paragraph and object tokens have separate restoration rules.
    return !/[\u0000-\u0008\u000A\u000D-\u001F]/u.test(part.dataStream) &&
        Object.entries(part).every(([key, v]) => key === 'dataStream' || key === 'textRuns' || v == null || (Array.isArray(v) && !v.length));
}

function restoreMovedText(
    body: IDocumentBody,
    source: IDocumentDeleteRevision,
    target: IDocumentInsertRevision,
    peers: readonly string[]
) {
    if (!target.spans.length ||
        source.sourceSpans?.length || source.sourceFormats?.length || target.tableRow || target.tableCell ||
        source.previousFieldCache || source.commentReferenceId) {
        return;
    }
    const spans = target.spans;
    const start = spans[0].start;
    const end = spans[spans.length - 1].end;
    // Only copy runs for plain text. Structures and independently owned changes
    // retain their own restoration rules, including ownership inside edited gaps.
    const live = getBodySliceForTextXAction(body, start, end, false);
    const useLive = isPlainMoveText(source.fragment) && isPlainMoveText(live) && !peers.some((id) => {
        const other = body.revisions![id];
        if (other.kind === 'format' && other.target === 'textRun') {
            return false;
        }
        return spans.some((span) => 'at' in other
            ? span.start < other.at.offset && other.at.offset < span.end
            : other.spans.some((s) => s.start < span.end && s.end > span.start));
    });
    if (spans.length === 1) {
        return useLive ? { source: restoreMoveFormats(body, peers, source, live, start, 'textRun'), target } : undefined;
    }
    const movedText = spans.map((s) => body.dataStream.slice(s.start, s.end)).join('');
    if (movedText !== source.fragment.dataStream) {
        return;
    }
    const gaps = collectMoveGaps(body, spans, peers);
    if (!gaps) {
        return;
    }
    const { edits, sourceSpans, sourceFormats } = gaps;
    const restored = useLive
        ? restoreMoveFormats(body, peers, source, live, start, 'textRun')
        : { ...source, fragment: TextX.apply(Tools.deepClone(source.fragment), edits), ...(sourceFormats.length && { sourceFormats }) };
    return {
        source: {
            ...restored,
            ...(sourceSpans.length && { sourceSpans }),
        },
        target: { ...target, spans: [{ start, end }] },
    };
}

function collectMoveGaps(body: IDocumentBody, spans: IDocumentInsertRevision['spans'], peers: readonly string[]) {
    const start = spans[0].start;
    const sourceSpans: NonNullable<IDocumentDeleteRevision['sourceSpans']> = [];
    const sourceFormats: NonNullable<IDocumentDeleteRevision['sourceFormats']> = [];
    const edits: TextXAction[] = [];
    for (let i = 1; i < spans.length; i++) {
        const previous = spans[i - 1];
        const next = spans[i].start;
        const gap = getBodySliceForTextXAction(body, previous.end, next, false);
        if (!isPlainMoveText(gap)) {
            return;
        }
        edits.push({ t: TextXActionType.RETAIN, len: previous.end - previous.start }, { t: TextXActionType.INSERT, len: next - previous.end, body: gap });
        for (const revisionId of peers) {
            const entry = body.revisions![revisionId];
            if (entry.kind !== 'insert' && !(entry.kind === 'format' && entry.target === 'textRun')) {
                continue;
            }
            for (const span of entry.spans) {
                const left = Math.max(previous.end, span.start);
                const right = Math.min(next, span.end);
                if (left < right) {
                    const owners = entry.kind === 'format' ? sourceFormats : sourceSpans;
                    owners.push({ revisionId, start: left - start, end: right - start });
                }
            }
        }
    }
    return { edits, sourceSpans, sourceFormats };
}

function buildReviewReply(snapshot: IDocumentData, submission: Extract<IDocumentReviewSubmission, { kind: 'reply' }>): JSONXActions {
    const { review } = snapshot;
    const { revisionId, author, date } = submission;
    const { messageId, parentId } = submission;
    if (!messageId || messageId in Object.prototype ||
        messageId === 'prototype' || !submission.body?.dataStream.trim()) {
        throw new Error('Invalid document review reply.');
    }
    if (parentId && (!review?.replies || !Object.prototype.hasOwnProperty.call(review.replies, parentId) ||
        review.replies[parentId].revisionId !== revisionId)) {
        throw new Error('Invalid reply parent.');
    }
    const entry = { revisionId, author, date, body: submission.body, ...(parentId ? { parentId } : {}) };
    const existing = review?.replies?.[messageId];
    if (existing) {
        if (existing.revisionId === revisionId && existing.author.id === author.id && existing.parentId === parentId &&
            existing.body.dataStream === submission.body.dataStream) {
            return null;
        }
        throw new Error('Conflicting reply identity.');
    }
    return insertReviewEntries(snapshot, 'replies', { [messageId]: entry });
}

function getReviewDecisionMembers(
    snapshot: IDocumentData,
    segmentId: string,
    body: IDocumentBody,
    revision: IDocumentRevision,
    submission: Extract<IDocumentReviewSubmission, { kind: 'decision' }>
): string[] | undefined {
    const { revisionId } = submission;
    const note = snapshot.notes?.[segmentId];
    let members = submission.groupRevisionIds;
    if (members !== undefined) {
        const current = getDocumentReviewCardGroups(body, snapshot.review?.decisions).get(revisionId);
        if (!Array.isArray(members) || !current || members.length < 2 || members.length !== current.length ||
            !current.every((id, index) => submission.groupRevisionIds![index] === id)) {
            throw new Error('Refresh the changed revision group before reviewing it.');
        }
    }
    if (revision.kind === 'format' && revision.target === 'tableCell' && revision.properties[0]?.key === 'rowSpan') {
        const deletions = getMergedCellDeletionIds(note ? note.tableSource : snapshot.tableSource, body, revision);
        if (deletions.length) members = [revisionId, ...deletions];
    }
    if (revision.moveId) {
        const other = Object.keys(body.revisions!).filter((id) => id !== revisionId && body.revisions![id].moveId === revision.moveId).sort();
        if (!other.some((id) => getDocumentReviewKind(body.revisions![id]) !== getDocumentReviewKind(revision))) throw new Error('Missing paired move endpoint.');
        members = [revisionId, ...other];
    }
    if (submission.decision === 'reject' && note && (members ?? [revisionId]).some((id) => {
        const member = body.revisions![id];
        return member.kind === 'insertParagraphMark' && getRemovableInsertionSpans(body, member).length < member.spans.length;
    }) && hasFollowingNote(snapshot, segmentId, note.type)) {
        throw new Error('The paragraph mark before a following note cannot be rejected.');
    }
    return members;
}

function applyReviewedTableChanges(
    document: DocumentDataModel,
    segmentId: string,
    body: IDocumentBody,
    submission: Extract<IDocumentReviewSubmission, { kind: 'decision' }>,
    members: string[] | undefined,
    actions: TextXAction[]
): { actions: TextXAction[]; restoreTable: JSONXActions } {
    const { revisionId } = submission;
    const revision = body.revisions![revisionId];
    let restoreTable: JSONXActions = null;
    if (revision.kind === 'format' && revision.tableId) {
        const children = (members?.slice(1) ?? []).map((id) => body.revisions![id]).filter((child) => child.kind === 'format');
        const grid = children.find((child) => child.target === 'tableGrid');
        const competing = grid?.tableSizeRevisionId === revisionId ? reviewCompetingResizes(body, revision, grid, submission.decision) : undefined;
        if (competing?.updates.length) {
            const updates = TextX.makeInvertible([{ t: TextXActionType.RETAIN, len: 0, revisionUpdates: competing.updates }], body);
            actions = TextX.compose(actions, updates);
        }
        if (submission.decision === 'reject') {
            restoreTable = rejectTableFormat(document, segmentId, competing?.size ?? revision, competing?.grid ?? grid);
            for (const child of children) {
                restoreTable = JSONX.compose(restoreTable, rejectTableFormat(document, segmentId, child === grid && competing ? competing.grid : child));
            }
        }
    } else {
        const rows = (members ?? [revisionId]).map((id) => body.revisions![id]).filter((r) =>
            (r.kind === 'insert' && !!r.tableRow && submission.decision === 'reject') || (r.kind === 'deleteTableRow' && submission.decision === 'accept'));
        restoreTable = removeRevisedRows(document, segmentId, rows);
        if ((revision.kind === 'deleteTableCell' && submission.decision === 'accept') ||
            (revision.kind === 'insert' && revision.tableCell && submission.decision === 'reject')) {
            const effect = revision.kind === 'deleteTableCell' ? getDeletedCellControlEffect(body, revision) : undefined;
            if (effect?.removeCells !== 0) restoreTable = removeRevisedCell(document, segmentId, revision.tableCell!.tableId, revision.spans[0].start, effect?.removeCells);
        }
    }
    return { actions, restoreTable };
}

function replayArchivedDecision(
    review: IDocumentReview,
    body: IDocumentBody | undefined,
    segmentId: string,
    submission: Extract<IDocumentReviewSubmission, { kind: 'decision' }>,
    archived: NonNullable<IDocumentReview['decisions']>[string]
): null {
    const { revisionId } = submission;
    const result = submission.decision === 'accept' ? 'accepted' : 'rejected';
    if (submission.groupRevisionIds !== undefined &&
        (!Array.isArray(submission.groupRevisionIds) || !archived.groupRevisionIds ||
            !Tools.diffValue(archived.groupRevisionIds, submission.groupRevisionIds) ||
            !archived.groupRevisionIds.every((id) => {
                const member = review.decisions?.[id];
                return !body?.revisions?.[id] && member?.result === archived.result && (member.segmentId ?? '') === segmentId;
            }))) {
        throw new Error('Conflicting revision group decision.');
    }
    if (archived.result === result) return null;
    throw Object.assign(new Error('Conflicting revision decision.'), {
        cause: { reviewDecision: { revisionId, result: archived.result } },
    });
}

/** A point reference may be decided before its surrounding deletion. Keep the original neighbours for regrouping and undo. */
function enclosingDeletionIds(body: IDocumentBody, id: string, mark: IDocumentDeleteRevision, review?: IDocumentReview): [string, string] | undefined {
    const peers = getDocumentTrackedChangeIds(body, mark.at.offset, mark.at.offset);
    const at = peers.indexOf(id);
    if (at <= 0 || at === peers.length - 1) return;
    const text = (key: string) => {
        const revision = body.revisions![key];
        return revision.kind === 'delete' && !!revision.fragment.dataStream;
    };
    const left = peers.slice(0, at).reverse().find(text);
    const right = peers.slice(at + 1).find(text);
    if (!left || !right) return;
    for (const members of getDocumentReviewCardGroups(body, review?.decisions).values()) {
        if (members.includes(left) && members.includes(right)) return [left, right];
    }
}

/** Deterministic mutation shared by the submitting client and the collaboration authority. */
export function buildDocumentReviewActions(
    document: DocumentDataModel,
    segmentId: string,
    submission: Exclude<IDocumentReviewSubmission, { kind: 'suggest' }>,
    onUnverifiedAnchor?: (revisionId: string) => void
): JSONXActions {
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    const snapshot = document.getSnapshot();
    const { review } = snapshot;
    const { revisionId, author, date } = submission;
    const pending = body?.revisions && Object.prototype.hasOwnProperty.call(body.revisions, revisionId);
    const archived = review?.decisions && Object.prototype.hasOwnProperty.call(review.decisions, revisionId)
        ? review.decisions[revisionId]
        : undefined;
    const decided = archived && (archived.segmentId ?? '') === segmentId;
    if (!pending && !decided) throw new Error('Unknown document revision.');
    if (submission.kind === 'reply') return buildReviewReply(snapshot, submission);
    if (submission.groupOnly !== undefined &&
        (submission.groupOnly !== true || submission.decision !== 'accept' || !submission.groupRevisionIds)) {
        throw new Error('Invalid review group scope.');
    }
    if (!pending && archived) {
        return replayArchivedDecision(review!, body, segmentId, submission, archived);
    }
    if (!body) throw new Error('Unknown document revision.');

    const result = submission.decision === 'accept' ? 'accepted' : 'rejected';
    const revision = body.revisions![revisionId];
    const note = snapshot.notes?.[segmentId];
    const members = getReviewDecisionMembers(snapshot, segmentId, body, revision, submission);
    const scoped = revision.moveId && members ? buildScopedMoveDecision(body, members, submission.decision) : undefined;
    const decisionBody = !scoped && revision.moveId && members && submission.decision === 'reject' ? bodyForRejectedMove(body, members) : body;
    let actions = scoped ?? buildDocumentRevisionDecision(decisionBody, revisionId, submission.decision);
    const location = segmentId ? { segmentId } : {};
    const decisions: NonNullable<IDocumentReview['decisions']> = { [revisionId]: { author, date, result, ...location } };
    if (members) {
        decisions[revisionId].groupRevisionIds = [...members];
        const projected = TextX.apply(Tools.deepClone(decisionBody), actions);
        for (const id of members.slice(1)) {
            if (!scoped) {
                const next = buildDocumentRevisionDecision(projected, id, submission.decision);
                TextX.apply(projected, next);
                actions = TextX.compose(actions, next);
            }
            decisions[id] = { author, date, result, ...location };
        }
    }
    if (submission.decision === 'accept' && submission.fieldTimezoneOffset !== undefined) {
        const edit = refreshAcceptedDateField(body, revisionId, date, submission.fieldTimezoneOffset, snapshot.locale);
        if (edit) {
            const accepted = TextX.apply(Tools.deepClone(body), actions);
            actions = TextX.compose(actions, TextX.makeInvertible(edit, accepted));
        }
    }
    if (revision.kind === 'delete' && revision.commentReferenceId && revision.source?.id && !revision.fragment.dataStream &&
        !body.customDecorations?.some((item) => item.id === revision.commentReferenceId && item.type === CustomDecorationType.COMMENT)) {
        const pair = enclosingDeletionIds(body, revisionId, revision, review);
        if (pair) {
            decisions[revisionId].enclosingDeletionIds = pair;
            decisions[revisionId].commentReferenceId = revision.commentReferenceId;
            decisions[revisionId].commentReferenceSourceId = revision.source.id;
        }
    }
    if (submission.decision === 'accept') {
        // A single Word card includes enclosed references. In a collection each
        // independent reference needs its own explicit target, even at the same offset.
        const references = [revisionId];
        if (!submission.groupOnly && members && revision.kind === 'delete' && revision.source && !revision.moveId) {
            const peers = getDocumentTrackedChangeIds(body, revision.at.offset, revision.at.offset);
            const first = peers.indexOf(revisionId);
            const last = peers.indexOf(members[members.length - 1]);
            if (first >= 0 && last > first) references.push(...peers.slice(first + 1, last));
        }
        for (const key of references) {
            const mark = body.revisions![key];
            if (mark.kind !== 'delete' || !mark.commentReferenceId || !mark.source?.id || mark.fragment.dataStream) continue;
            const id = mark.commentReferenceId;
            // A point reference has no decoration to remove. Its source identity is already
            // in the revision, even when the separate discussion service has no local copy.
            const decoration = body.customDecorations?.find((item) => item.id === id && item.type === CustomDecorationType.COMMENT);
            if (decoration) {
                // An unavailable or replaced discussion may only narrow the operation. A peer
                // with a fuller snapshot must not turn that decision into a range deletion.
                if (submission.preserveCommentAnchors?.includes(key)) continue;
                const root = findReviewComment(document, id);
                if (!root || !matchesDocumentCommentReference(root, key, id, mark.source.id, segmentId)) {
                    onUnverifiedAnchor?.(key);
                    continue;
                }
                const remove = BuildTextUtils.customDecoration.delete({ documentDataModel: document, segmentId, id });
                if (remove) actions = TextX.compose(actions, TextX.makeInvertible(remove.serialize(), body));
            }
            if (key !== revisionId) {
                const projected = TextX.apply(Tools.deepClone(body), actions);
                actions = TextX.compose(actions, buildDocumentRevisionDecision(projected, key, 'accept'));
            }
            decisions[key] ??= { author, date, result, ...location };
            decisions[key].commentReferenceId = id;
            decisions[key].commentReferenceSourceId = mark.source.id;
        }
    }
    for (const update of getRevisionUpdates(actions)) {
        if (update.revision === null && !Object.prototype.hasOwnProperty.call(decisions, update.revisionId)) {
            decisions[update.revisionId] = { author, date, result: 'invalidated', ...location };
        }
    }
    const tableChanges = applyReviewedTableChanges(document, segmentId, body, submission, members, actions);
    actions = tableChanges.actions;
    let restoreTable = tableChanges.restoreTable;
    if (scoped && members) {
        const source = members.map((id) => body.revisions![id]).find((r) => r.kind === 'delete' && r.moveRange?.tableId);
        const tableId = source?.moveRange?.tableId;
        const table = tableId && (note ?? snapshot).tableSource?.[tableId];
        if (tableId && table) {
            const path = note ? ['notes', segmentId, 'tableSource', tableId] : ['tableSource', tableId];
            restoreTable = JSONX.compose(restoreTable, JSONX.getInstance().removeOp(path, table));
        }
    }
    const cleanup = releaseResolvedResources(document, segmentId, body, actions, {
        onReleaseStory(id, story) {
            for (const child of Object.keys(story.revisions ?? {})) {
                decisions[child] = { author, date, result: 'invalidated', segmentId: id };
            }
        },
    });
    const decision = JSONX.compose(
        JSONX.getInstance().editOp(actions, getRichTextEditPath(document, segmentId)),
        insertReviewEntries(snapshot, 'decisions', decisions)
    );
    return JSONX.compose(JSONX.compose(decision, restoreTable), cleanup);
}

/** A suggested edit may contain only one text operation on the selected segment. */
export function getDocumentReviewTextEdit(actions: JSONXActions, path: string[]): TextXAction[] | undefined {
    if (!actions || actions.length !== path.length + 1 || !path.every((part, i) => actions[i] === part)) return;
    const component = actions[path.length];
    if (component && typeof component === 'object' && !Array.isArray(component) && component.et === TextX.id &&
        Array.isArray(component.e) && Object.keys(component).every((k) => k === 'et' || k === 'e')) {
        return component.e as TextXAction[];
    }
}

/** Drawing commands edit a story and its resource dictionary in one JSON1 operation. */
function getSuggestedEditParts(document: DocumentDataModel, segmentId: string, actions: JSONXActions) {
    const snapshot = document.getSnapshot();
    const path = getRichTextEditPath(document, segmentId);
    const direct = getDocumentReviewTextEdit(actions, path);
    let edit = direct;
    const added = new Map<string, IDrawingParam>();
    if (!direct && actions) {
        const cursor = JSON1.type.readCursor(actions);
        const prefix = snapshot.notes?.[segmentId] ? ['notes', segmentId, 'drawings'] : ['drawings'];
        cursor.traverse(null, (component) => {
            const target = cursor.getPath();
            if (target.length === path.length && path.every((part, i) => target[i] === part) &&
                component.et === TextX.id && Array.isArray(component.e)) {
                edit = component.e as TextXAction[];
            }
            if (!prefix.every((part, i) => target[i] === part) || !component.i || typeof component.i !== 'object') return;
            const entries = target.length === prefix.length
                ? Object.entries(component.i)
                : target.length === prefix.length + 1 ? [[target[prefix.length], component.i] as const] : [];
            for (const [id, value] of entries) {
                const drawing = value as unknown as IDrawingParam;
                if (typeof id === 'string' && drawing?.drawingId === id) added.set(id, drawing);
            }
        });
    }
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    if (!body || !edit) throw new Error('This edit is not supported in suggestion mode.');
    const ranges: ITextRange[] = [];
    const drawings: IDrawingParam[] = [];
    let at = 0;
    for (const action of edit) {
        if (action.t === TextXActionType.INSERT) {
            for (const block of action.body.customBlocks ?? []) {
                const drawing = added.get(block.blockId);
                if (drawing && action.body.dataStream[block.startIndex] === '\b') {
                    const source = snapshot.notes?.[segmentId] ?? snapshot;
                    if (source.drawings && Object.prototype.hasOwnProperty.call(source.drawings, drawing.drawingId)) throw new Error('Drawing already exists.');
                    drawings.push(drawing);
                    added.delete(block.blockId);
                }
            }
        } else {
            if (action.t === TextXActionType.DELETE) ranges.push({ startOffset: at, endOffset: at + action.len, collapsed: false });
            at += action.len;
        }
    }
    const removed = ranges.length
        ? body.customBlocks?.filter((block) => ranges.some(({ startOffset, endOffset }) =>
            startOffset <= block.startIndex && block.startIndex < endOffset)).map((block) => block.blockId) ?? []
        : [];
    const notes = getReviewNoteResources(snapshot, segmentId, actions, edit, ranges, !direct);
    return { body, edit, path, drawings, removed, ranges, notes, direct: !!direct };
}

function suggestedDrawingActions(snapshot: IDocumentData, segmentId: string, text: JSONXActions, remove: JSONXActions, drawings: IDrawingParam[]): JSONXActions {
    const afterRemoval = remove ? JSONX.apply(snapshot, remove) as unknown as IDocumentData : snapshot;
    return JSONX.compose(JSONX.compose(text, remove), BuildTextUtils.drawing.insertResources(afterRemoval, segmentId, drawings));
}

function trackSuggestedEdit(document: DocumentDataModel, segmentId: string, parts: ReturnType<typeof getSuggestedEditParts>, author: IDocumentRevisionAuthor, createId: () => string, date: string, trackMove = false): JSONXActions {
    const { body, edit, path, removed, drawings, notes } = parts;
    const tracked = trackDocumentTextActions(body, withoutRevisionUpdates(edit), author, createId, date, trackMove);
    const text = JSONX.getInstance().editOp(tracked, path);
    const snapshot = document.getSnapshot();
    const invalidated: NonNullable<IDocumentReview['decisions']> = {};
    const cleanup = removed.length || notes.removed.size ? releaseResolvedResources(document, segmentId, body, tracked, {
        removedBlocks: removed,
        removedNotes: notes.removed,
        onReleaseStory(id, story) {
            for (const child of Object.keys(story.revisions ?? {})) {
                invalidated[child] = { author, date, result: 'invalidated', segmentId: id };
            }
        },
    }) : null;
    const change = cleanup || drawings.length ? suggestedDrawingActions(snapshot, segmentId, text, cleanup, drawings) : text;
    const withNotes = notes.inserted.length
        ? JSONX.compose(change, noteResourceActions(snapshot, notes.inserted.map((note) => trackedNoteResource(note, author, date, createId))))
        : change;
    return Object.keys(invalidated).length
        ? JSONX.compose(withNotes, insertReviewEntries(snapshot, 'decisions', invalidated))
        : withNotes;
}

function wordRunFormatEdit(document: DocumentDataModel, segmentId: string, edit: TextXAction[], author: IDocumentRevisionAuthor, date: string, nextId: () => string) {
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    if (!body?.revisions || !edit.some((action) => action.t === TextXActionType.RETAIN && action.body?.textRuns)) return;
    const replied = new Set(Object.values(document.getSnapshot().review?.replies ?? {}).map((reply) => reply.revisionId));
    const result = trackWordRunFormatting(body, edit, author, date, nextId, replied);
    return result && JSONX.getInstance().editOp(result, getRichTextEditPath(document, segmentId));
}

/** Word's forward Delete over another author's struck text transfers just the targeted text. */
export function buildFragmentDeleteEdit(document: DocumentDataModel, segmentId: string, target: IDeletedFragmentRange, author: IDocumentRevisionAuthor, date: string, nextId: () => string) {
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    const revisions = body?.revisions;
    const { revisionId, start, end } = target;
    const revision = revisions && Object.prototype.hasOwnProperty.call(revisions, revisionId) ? revisions[revisionId] : undefined;
    if (!body || !revisions || revision?.kind !== 'delete' || revision.moveId || revision.commentReferenceId || revision.previousFieldCache ||
        (revision.author.id ? revision.author.id === author.id : revision.author.name === author.name)) {
        return;
    }
    const { fragment } = revision;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > fragment.dataStream.length) return;
    // Keep reference tokens and structured blocks under their original revision identity.
    if (fragment.customRanges?.length || fragment.blockRanges?.length || fragment.customBlocks?.length || fragment.tables?.length ||
        /[\u0000-\u001F]/u.test(fragment.dataStream)) {
        return;
    }

    // The layout chooses the glyph. Its UTF-16 interval must also be valid when replayed without a renderer.
    if ((fragment.dataStream.codePointAt(start - 1) ?? 0) > 0xFFFF || (fragment.dataStream.codePointAt(end - 1) ?? 0) > 0xFFFF) return;

    const peers = getDocumentTrackedChangeIds(body, revision.at.offset, revision.at.offset);
    const updates: IDocumentRevisionUpdate[] = [];
    const used = new Set(Object.keys(revisions));
    let nextOrder = 0;
    let caretId = revisionId;
    for (const id of peers) {
        const peer = revisions[id];
        if (!('at' in peer)) continue;
        const order = peer.order ?? peer.source?.order ?? 0;
        nextOrder = Math.max(nextOrder, order);
        if (id !== revisionId) {
            if (nextOrder !== order) updates.push({ revisionId: id, revision: { ...peer, order: nextOrder } });
            nextOrder++;
            continue;
        }
        const length = fragment.dataStream.length;
        // Keep replies and import identity on the first surviving original piece, or on the whole reattributed deletion.
        const retained = start > 0 ? 0 : end < length ? end : start;
        for (const [from, to] of [[0, start], [start, end], [end, length]]) {
            if (from === to) continue;
            const pieceId = from === retained ? revisionId : nextId();
            if (from !== retained && (!pieceId || used.has(pieceId))) throw new Error('Duplicate fragment revision identity.');
            used.add(pieceId);
            const own = from === start;
            if (own) caretId = pieceId;
            const piece: IDocumentDeleteRevision = { ...revision, order: nextOrder++, fragment: from === 0 && to === length
                ? fragment
                : getBodySliceForTextXAction(fragment, from, to, false) };
            if (own || pieceId !== revisionId) delete piece.source;
            if (own) {
                piece.author = author;
                piece.date = date;
            }
            for (const key of ['sourceSpans', 'sourceFormats'] as const) {
                if (!revision[key]) continue;
                const spans = revision[key].filter((s) => s.start < to && from < s.end).map((s) => ({
                    ...s,
                    start: Math.max(s.start, from) - from,
                    end: Math.min(s.end, to) - from,
                }));
                if (spans.length) piece[key] = spans;
                else delete piece[key];
            }
            updates.push({ revisionId: pieceId, revision: piece });
        }
    }
    const text: TextXAction[] = [{ t: TextXActionType.RETAIN, len: 0, revisionUpdates: updates.map((update) => ({ ...update, fragmentEdit: true })) }];
    // Rich-text slicing can produce absent properties as undefined. Apply the same payload on the author and remote peers.
    const actions = JSONX.getInstance().editOp(text, getRichTextEditPath(document, segmentId));
    return { actions: JSON.parse(JSON.stringify(actions)) as JSONXActions, caretId };
}

export function buildSuggestedDocumentEdit(document: DocumentDataModel, segmentId: string, actions: JSONXActions, author: IDocumentRevisionAuthor, trackMove = false) {
    const submission: Extract<IDocumentReviewSubmission, { kind: 'suggest' }> = {
        kind: 'suggest',
        author,
        date: new Date().toISOString(),
        revisionIds: [],
    };
    const nextId = () => {
        const id = generateRandomId();
        submission.revisionIds.push(id);
        return id;
    };
    if (!getDocumentReviewTextEdit(actions, getRichTextEditPath(document, segmentId))) {
        const snapshot = document.getSnapshot();
        const removed = deletedRowRequest(document, segmentId, actions);
        if (removed) {
            submission.preparation = 'deleteRows';
            return { actions: trackDeletedRows(document, segmentId, removed.tableId, removed.starts, author, submission.date, nextId()), submission };
        }
        const rows = getInsertedTableRows(document, segmentId, actions);
        if (rows) {
            const raw = JSONX.compose(rows.metadata, JSONX.getInstance().editOp(rows.edit, rows.textPath));
            if (!Tools.diffValue(raw, actions)) throw new Error('Unexpected row insertion operation.');
            return { actions: trackInsertedRows(rows, author, submission.date, nextId), submission };
        }
        const table = getTableFormatEdit(document, segmentId, actions);
        if (table) {
            if (!Tools.diffValue(table.properties, actions)) throw new Error('Unexpected metadata in table formatting.');
            return { actions: trackTableFormatEdit(table, author, submission.date, nextId), submission };
        }
        const options = buildHeaderFooterOptionEdit(snapshot, segmentId, actions, author, submission.date, nextId);
        if (options) {
            submission.preparation = 'headerFooterOptions';
            return { actions: options, submission };
        }
        if (isReviewHeaderFooterLink(snapshot, segmentId, actions)) {
            submission.preparation = 'headerFooterLink';
            return { actions, submission };
        }
        if (isEmptyHeaderFooterCreation(snapshot, segmentId, actions)) {
            submission.preparation = 'headerFooter';
            return { actions, submission };
        }
        actions = getHeaderFooterFormatEdit(snapshot, segmentId, actions) ?? actions;
    }
    const parts = getSuggestedEditParts(document, segmentId, actions);
    if (parts.direct && !trackMove) {
        const format = wordRunFormatEdit(document, segmentId, parts.edit, author, submission.date, nextId);
        if (format) {
            submission.preparation = 'wordRunFormat';
            return { actions: format, submission };
        }
    }
    if (!parts.direct) {
        const snapshot = document.getSnapshot();
        const removals = BuildTextUtils.drawing.remove(snapshot, parts.ranges, parts.body, segmentId);
        const native = suggestedDrawingActions(snapshot, segmentId, JSONX.getInstance().editOp(parts.edit, parts.path), removals.reduce<JSONXActions>((acc, next) => JSONX.compose(acc, next), null), parts.drawings);
        const combined = JSONX.compose(native, noteResourceActions(snapshot, parts.notes.inserted, parts.notes.removed));
        if (!Tools.diffValue(combined, actions)) throw new Error('Unsupported compound suggestion.');
        if (parts.notes.inserted.length) submission.preparation = 'note';
    }
    if (trackMove) {
        if (!parts.direct || segmentId) throw new Error('A tracked move requires one body edit.');
        submission.preparation = 'move';
    }
    const tracked = trackSuggestedEdit(document, segmentId, parts, author, nextId, submission.date, trackMove);
    return { actions: tracked, submission };
}

export function checkDirectDocumentReviewEdit(document: DocumentDataModel, segmentId: string, actions: JSONXActions): JSONXActions {
    if (!actions) return actions;
    const body = document.getSelfOrHeaderFooterModel(segmentId)?.getBody();
    const path = getRichTextEditPath(document, segmentId);
    const edit = getDocumentReviewTextEdit(actions, path);
    function capture(target: IDocumentBody, text: TextXAction[]): TextXAction[] {
        if (deletesDocumentRevisionText(target, text)) throw new Error('Review the pending insertion before overwriting it.');
        return captureDocumentRevisionAnchors(target, text);
    }
    if (edit) {
        if (!body?.revisions) return actions;
        const captured = capture(body, edit);
        return captured === edit ? actions : JSONX.getInstance().editOp(captured, path);
    }
    // A compound command can also edit an additional header, footer or note body.
    const replacements = new Map<object, TextXAction[]>();
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        const targetPath = cursor.getPath();
        if (targetPath[targetPath.length - 1] !== 'body' || component.et !== TextX.id || !Array.isArray(component.e)) return;
        const id = targetPath[0] === 'drawings' && targetPath[2] === 'textBox' && typeof targetPath[1] === 'string'
            ? getDrawingTextSegmentId(targetPath[1])
            : targetPath.length === 1 ? '' : targetPath[targetPath.length - 2];
        const target = typeof id === 'string' && document.getSelfOrHeaderFooterModel(id)?.getBody();
        if (target && target.revisions) {
            const captured = capture(target, component.e as TextXAction[]);
            if (captured !== component.e) replacements.set(component, captured);
        }
    });
    if (!replacements.size) return actions;
    function replace(branch: NonNullable<JSONXActions>): NonNullable<JSONXActions> {
        return branch.map((part) => {
            if (Array.isArray(part)) return replace(part);
            if (part && typeof part === 'object' && replacements.has(part)) return { ...part, e: replacements.get(part)! };
            return part;
        });
    }
    return replace(actions);
}

/** Rebuild the permitted edit against the server's current body before replaying transmitted actions. */
/** Old writers enumerated sibling deletions at a restored anchor in local map order. */
function orderSiblingDeletionUpdates(actions: JSONXActions): JSONXActions {
    if (!actions) return actions;
    const copy = Tools.deepClone(actions);
    JSON1.type.readCursor(copy).traverse(null, (component) => {
        if (component.et !== TextX.id || !Array.isArray(component.e)) return;
        for (const action of component.e as TextXAction[]) {
            if (action.t !== TextXActionType.RETAIN || !Array.isArray(action.revisionUpdates)) continue;
            const [decision, ...siblings] = action.revisionUpdates;
            const previous = decision?.decisionDependencies;
            if (decision?.decision !== 'reject' || siblings.length < 2 || !Array.isArray(previous) || previous.length !== siblings.length) continue;
            const first = previous[0]?.revision;
            if (!first || !('at' in first)) continue;
            const ids = new Set([decision.revisionId]);
            const independent = siblings.every((update, i) => {
                const before = previous[i];
                if (!update?.revision || !before?.revision || before.revisionId !== update.revisionId ||
                    !('at' in update.revision) || !('at' in before.revision) || before.revision.at.offset !== first.at.offset ||
                    ids.has(update.revisionId)) {
                    return false;
                }
                ids.add(update.revisionId);
                return true;
            });
            if (!independent) continue;
            const compare = (a: IDocumentRevisionUpdate, b: IDocumentRevisionUpdate) => a.revisionId < b.revisionId ? -1 : a.revisionId > b.revisionId ? 1 : 0;
            action.revisionUpdates = [decision, ...siblings.sort(compare)];
            decision.decisionDependencies = previous.sort(compare);
        }
    });
    return copy;
}

function validatePreparedSuggestion(
    document: DocumentDataModel,
    segmentId: string,
    actions: JSONXActions,
    submission: Extract<IDocumentReviewSubmission, { kind: 'suggest' }>
): boolean {
    if (!Array.isArray(submission.revisionIds) || new Set(submission.revisionIds).size !== submission.revisionIds.length) {
        throw new Error('Invalid suggestion revision identities.');
    }
    if (submission.fragmentDelete) {
        let index = 0;
        const canonical = !submission.preparation && buildFragmentDeleteEdit(document, segmentId, submission.fragmentDelete, submission.author, submission.date, () => submission.revisionIds[index++]);
        if (!canonical || index !== submission.revisionIds.length || !Tools.diffValue(canonical.actions, actions)) {
            throw new Error('Invalid fragment deletion suggestion.');
        }
        return true;
    }
    if (submission.preparation === 'wordRunFormat') {
        const edit = getDocumentReviewTextEdit(actions, getRichTextEditPath(document, segmentId));
        let index = 0;
        const canonical = edit && wordRunFormatEdit(document, segmentId, withoutRevisionUpdates(edit), submission.author, submission.date, () => submission.revisionIds[index++]);
        if (!canonical || index !== submission.revisionIds.length || !Tools.diffValue(JSON.parse(JSON.stringify(canonical)), actions)) {
            throw new Error('Invalid run formatting suggestion.');
        }
        return true;
    }
    if (submission.preparation === 'deleteRows') {
        const edit = getDocumentReviewTextEdit(actions, getRichTextEditPath(document, segmentId));
        const updates = edit && getRevisionUpdates(edit);
        const revision = updates?.[0]?.revision;
        if (submission.revisionIds.length !== 1 || updates?.length !== 1 || revision?.kind !== 'deleteTableRow') throw new Error('Invalid row deletion.');
        const canonical = trackDeletedRows(document, segmentId, revision.tableRow.tableId, revision.spans.map((span) => span.start), submission.author, submission.date, submission.revisionIds[0]);
        if (!Tools.diffValue(canonical, actions)) throw new Error('Invalid row deletion operation.');
        return true;
    }
    if (submission.preparation === 'headerFooterOptions') {
        let index = 0;
        const canonical = buildHeaderFooterOptionEdit(document.getSnapshot(), segmentId, actions, submission.author, submission.date, () => submission.revisionIds[index++]);
        if (!canonical || index !== submission.revisionIds.length || !Tools.diffValue(JSON.parse(JSON.stringify(canonical)), actions)) {
            throw new Error('Invalid header/footer option submission.');
        }
        return true;
    }
    if (submission.preparation === 'note') {
        if (!getSuggestedEditParts(document, segmentId, actions).notes.inserted.length) throw new Error('Missing new note.');
    } else if (submission.preparation === 'move') {
        if (segmentId || !getDocumentReviewTextEdit(actions, ['body'])) throw new Error('Invalid tracked move.');
    } else if (submission.preparation !== undefined) {
        const valid = submission.preparation === 'headerFooter'
            ? isEmptyHeaderFooterCreation(document.getSnapshot(), segmentId, actions)
            : submission.preparation === 'headerFooterLink' && isReviewHeaderFooterLink(document.getSnapshot(), segmentId, actions);
        if (!valid || submission.revisionIds.length) throw new Error('Invalid review preparation.');
        return true;
    }
    return false;
}

function matchesLegacyParagraphSplit(document: DocumentDataModel, canonical: JSONXActions, actions: JSONXActions): boolean {
    // Older writers did not capture a paragraph's identity when recording a split.
    const legacy = Tools.deepClone(canonical);
    let hasSplit = false;
    JSON1.type.readCursor(legacy).traverse(null, (component) => {
        if (component.et !== TextX.id || !Array.isArray(component.e)) return;
        for (const { revision } of getRevisionUpdates(component.e as TextXAction[])) {
            if (revision?.kind === 'insertParagraphMark' && revision.splitParagraphId) {
                delete revision.splitParagraphId;
                hasSplit = true;
            }
        }
    });
    if (hasSplit) {
        if (Tools.diffValue(legacy, actions)) return true;
        JSONX.invertWithDoc(legacy, document.getSnapshot());
        if (Tools.diffValue(JSON.parse(JSON.stringify(legacy)), actions)) return true;
    }
    return false;
}

function matchesStoredDecision(canonical: JSONXActions, actions: JSONXActions, decision: 'accept' | 'reject'): boolean {
    if (decision === 'reject' && Tools.diffValue(orderSiblingDeletionUpdates(canonical), orderSiblingDeletionUpdates(actions))) return true;
    // JSON1 transform replaces removed values with true. Derive that wire form from
    // the trusted decision so paths, inserted values and text edits still match exactly.
    const transformed = Tools.deepClone(canonical);
    let hasRemoval = false;
    JSON1.type.readCursor(transformed).traverse(null, (component) => {
        if ('r' in component && component.r !== true) {
            component.r = true;
            hasRemoval = true;
        }
    });
    if (hasRemoval && Tools.diffValue(transformed, actions)) return true;
    // Older clients marked the captured DELETE body while constructing their inverse INSERT.
    const legacy = Tools.deepClone(canonical);
    let markedParagraphs = false;
    JSON1.type.readCursor(legacy).traverse(null, (component) => {
        if (component.et !== TextX.id || !Array.isArray(component.e)) return;
        for (const action of component.e as TextXAction[]) {
            if (action.t === TextXActionType.DELETE && action.body?.paragraphs?.length) {
                Reflect.set(action.body, RESTORE_INSERTED_PARAGRAPH_IDS, true);
                Reflect.set(action.body, PRESERVE_INSERTED_PARAGRAPH_IDS, true);
                markedParagraphs = true;
            }
        }
    });
    if (markedParagraphs && Tools.diffValue(legacy, actions)) return true;
    // Old stored decisions can also lack optional transform evidence for sibling deletions.
    for (const permitted of markedParagraphs ? [canonical, legacy] : [canonical]) {
        JSON1.type.readCursor(permitted).traverse(null, (component) => {
            if (component.et === TextX.id && Array.isArray(component.e)) {
                for (const update of getRevisionUpdates(component.e as TextXAction[])) {
                    delete update.coveredInsertions;
                    delete update.coveredInsertionOrder;
                }
            }
        });
        if (Tools.diffValue(permitted, actions)) return true;
    }
    return false;
}

export function validateDocumentReviewSubmission(
    document: DocumentDataModel,
    segmentId: string,
    actions: JSONXActions,
    submission: IDocumentReviewSubmission,
    userId: string
): void {
    if (!userId || submission.author.id !== userId) throw new Error('Document review identity mismatch.');
    let expected: JSONXActions;
    if (submission.kind === 'suggest') {
        if (validatePreparedSuggestion(document, segmentId, actions, submission)) return;
        let index = 0;
        const nextId = () => submission.revisionIds[index++];
        const compound = !getDocumentReviewTextEdit(actions, getRichTextEditPath(document, segmentId));
        const rows = compound && getInsertedTableRows(document, segmentId, actions);
        const table = compound && !rows && getTableFormatEdit(document, segmentId, actions);
        expected = rows
            ? trackInsertedRows(rows, submission.author, submission.date, nextId)
            : table
                ? trackTableFormatEdit(table, submission.author, submission.date, nextId, table.submittedResizeLink)
                : trackSuggestedEdit(document, segmentId, getSuggestedEditParts(document, segmentId, actions), submission.author, nextId, submission.date, submission.preparation === 'move');
        if (index !== submission.revisionIds.length) throw new Error('Invalid suggestion identities.');
    } else {
        if (submission.kind !== 'reply' && submission.kind !== 'decision') throw new Error('Unknown review operation.');
        if (submission.kind === 'decision' && !['accept', 'reject'].includes(submission.decision)) throw new Error('Unknown decision.');
        if (submission.kind === 'decision' && submission.preserveCommentAnchors !== undefined &&
            (submission.decision !== 'accept' || !Array.isArray(submission.preserveCommentAnchors) ||
                !submission.preserveCommentAnchors.every((id) => typeof id === 'string'))) {
            throw new Error('Invalid preserved comment anchors.');
        }
        expected = buildDocumentReviewActions(document, segmentId, submission);
    }
    // JSON serialization drops optional undefined properties when the operation goes over the wire.
    const canonical = JSON.parse(JSON.stringify(expected)) as JSONXActions;
    if (Tools.diffValue(canonical, actions)) return;
    // Preparing local undo can attach the previous range or deleted body to the transmitted action.
    // Verify it against the same snapshot before accepting that representation.
    if (canonical) {
        const withUndo = Tools.deepClone(canonical);
        JSONX.invertWithDoc(withUndo, document.getSnapshot());
        if (Tools.diffValue(JSON.parse(JSON.stringify(withUndo)), actions)) return;
        if (submission.kind === 'suggest' && matchesLegacyParagraphSplit(document, canonical, actions)) return;
        if (submission.kind === 'decision' && matchesStoredDecision(canonical, actions, submission.decision)) return;
    }
    throw new Error('The review operation no longer matches the document.');
}
