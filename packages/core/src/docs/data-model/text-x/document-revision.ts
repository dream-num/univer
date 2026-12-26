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
    IDocumentBody,
    IDocumentDeleteRevision,
    IDocumentFormatRevision,
    IDocumentFormatRevisionSpan,
    IDocumentInsertRevision,
    IDocumentRevision,
    IDocumentRevisionAuthor,
    IDocumentRevisionSpan,
} from '../../../types/interfaces/i-document-data';
import type { IDeleteAction, IDocumentRevisionUpdate, IInsertAction, TextXAction } from './action-types';
import { binSearchFirstGreaterThanTarget } from '../../../shared/array-search';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { Tools } from '../../../shared/tools';
import { CustomRangeType } from '../../../types/interfaces/i-document-data';
import {
    getDocumentMovedFormats,
    getDocumentTrackedChangeIds,
    getRemovableInsertionSpans,
    getRestoredDeletionFragment,
} from '../revision-text';
import { DataStreamTreeTokenType } from '../types';
import { PRESERVE_INSERTED_PARAGRAPH_IDS, TextXActionType } from './action-types';
import {
    hasParagraphContainerBoundary,
    RESTORE_INSERTED_PARAGRAPH_IDS,
} from './apply-utils/common';
import { decideCompetingBlockSettings } from './block-setting-revision';
import { captureReferenceUpdates, rejectFieldCodeEdit, updateReviewedFieldCaches } from './field-code-revision';
import {
    captureFormatChanges,
    continueFormatRevision,
    decideCompetingTextFormats,
    rebaseFollowingFormats,
    restoreFormatActions,
} from './format-revision';
import { prepareHyperlinkEdits } from './hyperlink-revision';
import { getConsumedMoveSources, getPendingMoveEdits, isPlainMoveText } from './move-revision';
import { getParagraphMarkIds, rejoinParagraphSplits } from './paragraph-split-revision';
import {
    appendRevisionUpdates,
    captureDocumentRevisionAnchors,
    rememberRevisionDeleteBody,
    revisionPositionMap,
} from './revision-update';
import { getDeletedCellControlEffect } from './table-format-revision';
import { TextX } from './text-x';
import { getBodySliceForTextXAction } from './utils';

type ISourceSpan = NonNullable<IDocumentDeleteRevision['sourceSpans']>[number];

function removeIntervals(spans: IDocumentRevisionSpan[]): TextXAction[] {
    const actions = new TextX();
    let previous = 0;
    for (const { start, end } of spans) {
        actions.retain(start - previous).delete(end - start);
        previous = end;
    }
    return actions.serialize();
}

function joinSpans(spans: IDocumentFormatRevisionSpan[]): IDocumentFormatRevisionSpan[] {
    const merged: IDocumentFormatRevisionSpan[] = [];
    for (const span of spans.sort((a, b) => a.start - b.start)) {
        const last = merged[merged.length - 1];
        if (last && last.end === span.start && Tools.diffValue(last.propertyKeys, span.propertyKeys)) last.end = span.end;
        else merged.push({ ...span });
    }
    return merged;
}

function ownershipInRange(body: IDocumentBody, start: number, end: number, heldStarts?: ReadonlyMap<string, number>) {
    const result: ISourceSpan[] = [];
    const prefixes: ISourceSpan[] = [];
    for (const [revisionId, revision] of Object.entries(body.revisions ?? {})) {
        if (!('spans' in revision) || revision.kind === 'format' || revision.tableRow || revision.tableCell) continue;
        // The move and a peer may cover the same letters. Keep range membership
        // separate from authorship when the deletion collapses the move start.
        if (revision.kind === 'insert' && revision.moveStart !== undefined) {
            const from = Math.max(start, revision.moveStart);
            const first = Math.min(revision.spans[0]?.start ?? Infinity, heldStarts?.get(revisionId) ?? Infinity);
            if (Number.isFinite(first) && from < Math.min(end, first)) {
                prefixes.push({ revisionId, start: from - start, end: Math.min(end, first) - start });
            }
        }
        for (const span of revision.spans) {
            const from = Math.max(start, span.start);
            const to = Math.min(end, span.end);
            if (from < to) result.push({ revisionId, start: from - start, end: to - start });
        }
    }
    return { spans: result.sort((a, b) => a.start - b.start), prefixes };
}

/**
 * Paragraph marks inside a complete field or block belong to that structure's
 * decision. Outside it, Word lets reviewers decide each paragraph mark separately.
 */
function trackedTextParts(body: IDocumentBody, start: number, text: string): string[] {
    if (!/[\u0010\u0011\u001E\u001F]/u.test(text)) return text.match(/[^\r]+|\r/gu) ?? [];

    const ends = new Map<number, number>();
    const closing = new Set<number>();
    function mark(from: number, to: number, open: string, close: string): void {
        from -= start;
        to -= start;
        if (from < to && text[from] === open && text[to] === close) {
            ends.set(from, to);
            closing.add(to);
        }
    }
    for (const range of body.customRanges ?? []) {
        mark(range.startIndex, range.endIndex, DataStreamTreeTokenType.CUSTOM_RANGE_START, DataStreamTreeTokenType.CUSTOM_RANGE_END);
    }
    for (const range of body.blockRanges ?? []) {
        mark(range.startIndex, range.endIndex, DataStreamTreeTokenType.BLOCK_START, DataStreamTreeTokenType.BLOCK_END);
    }
    const parts: string[] = [];
    let previous = 0;
    let protectedUntil = -1;
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (char === DataStreamTreeTokenType.BLOCK_START || char === DataStreamTreeTokenType.CUSTOM_RANGE_START) {
            const end = ends.get(i);
            if (end === undefined) throw new Error('Unsupported partial tracked range.');
            protectedUntil = Math.max(protectedUntil, end);
        } else if (char === DataStreamTreeTokenType.BLOCK_END || char === DataStreamTreeTokenType.CUSTOM_RANGE_END) {
            if (!closing.has(i)) throw new Error('Unsupported partial tracked range.');
        } else if (char === '\r' && i > protectedUntil) {
            if (previous < i) parts.push(text.slice(previous, i));
            parts.push(char);
            previous = i + 1;
        }
    }
    if (previous < text.length) parts.push(text.slice(previous));
    return parts;
}

/** Direct edits cannot discard somebody's pending inserted content. */
export function deletesDocumentRevisionText(body: IDocumentBody, actions: TextXAction[]): boolean {
    if (!body.revisions) return false;
    let start = 0;
    for (const action of actions) {
        if (action.t === TextXActionType.INSERT) continue;
        if (action.t === TextXActionType.DELETE && Object.values(body.revisions).some((revision) =>
            'spans' in revision && revision.spans.some((span) => span.start < start + action.len && span.end > start))) {
            return true;
        }
        start += action.len;
    }
    return false;
}

interface IDeletionAnchor {
    id: string;
    at: number;
    order: number;
    deletion: IDocumentDeleteRevision;
}

function deletionAnchor(id: string, deletion: IDocumentDeleteRevision): IDeletionAnchor {
    return { id, at: deletion.at.offset, order: deletion.order ?? deletion.source?.order ?? 0, deletion };
}

function compareDeletionAnchors(a: IDeletionAnchor, b: IDeletionAnchor) {
    return a.at - b.at || a.order - b.order || (a.id < b.id ? -1 : 1);
}

/** Imported orders are run ordinals. Reserve space for the live text between anchors before they coalesce. */
function getDeletionAnchorOrders(body: IDocumentBody) {
    const heldStarts = new Map<string, number>();
    const anchors = Object.entries(body.revisions ?? {}).flatMap(([id, revision]) => {
        if (!('at' in revision)) return [];
        const at = revision.at.offset;
        // A prior pending deletion can hold the first or even all of the moved letters.
        for (const { revisionId } of revision.sourceSpans ?? []) {
            const owner = body.revisions?.[revisionId];
            if (owner?.kind === 'insert' && owner.moveStart !== undefined) {
                heldStarts.set(revisionId, Math.min(at, heldStarts.get(revisionId) ?? Infinity));
            }
        }
        return [deletionAnchor(id, revision)];
    });
    anchors.sort(compareDeletionAnchors);
    let shift = 0;
    const entries = anchors.map(({ id, at, deletion, order }) => {
        const next = Math.max(order, at + shift);
        shift = next + Math.max(1, deletion.fragment.dataStream.length) - at;
        return { id, at, order, next, shift };
    });
    return { entries, heldStarts, offsets: anchors.map(({ at }) => at) };
}

interface IDeletionPlacement {
    order: number;
    offset?: number;
}

function getDeletionSlices(
    body: IDocumentBody,
    anchors: ReturnType<typeof getDeletionAnchorOrders> | undefined,
    start: number,
    end: number,
    reordered: Map<string, IDeletionPlacement>,
    replacement?: { offset: number; end: number }
) {
    if (!anchors?.entries.length) return [{ start, end, order: start }];
    const first = start > anchors.offsets[anchors.offsets.length - 1] ? anchors.offsets.length : binSearchFirstGreaterThanTarget(anchors.offsets, start - 1);
    const slices = [];
    let from = start;
    let order = start + (anchors.entries[first - 1]?.shift ?? 0);
    for (let i = first; i < anchors.entries.length; i++) {
        const { id, at, order: previous, next, shift } = anchors.entries[i];
        if (at > end) break;
        if (from < at && at < end && !body.customRanges?.some((range) => range.startIndex < at && at <= range.endIndex) &&
            !body.blockRanges?.some((range) => range.startIndex < at && at <= range.endIndex)) {
            slices.push({ start: from, end: at, order });
            from = at;
        }
        // A replacement inserts before deleting. Keep interior deletions with
        // the surrounding fragments, on the same side of the inserted text.
        if (at > start && replacement && at < replacement.end) {
            reordered.set(id, { order: next, offset: replacement.offset });
        } else if (at > start && next !== previous) {
            reordered.set(id, { order: next });
        }
        if (at <= from) order = from + shift;
    }
    slices.push({ start: from, end, order });
    return slices;
}

function excludeEnclosingRanges(fragment: IDocumentBody, body: IDocumentBody, start: number, end: number): void {
    // The surviving field keeps its own boundaries when just its display text is deleted.
    if (fragment.customRanges?.length) {
        const enclosing = new Set(body.customRanges?.filter((range) =>
            (range.startIndex < start || range.endIndex >= end) &&
            body.dataStream[range.startIndex] === DataStreamTreeTokenType.CUSTOM_RANGE_START &&
            body.dataStream[range.endIndex] === DataStreamTreeTokenType.CUSTOM_RANGE_END).map((range) => range.rangeId));
        fragment.customRanges = fragment.customRanges.filter((range) => !enclosing.has(range.rangeId));
    }
}

function remapSources(parts: ISourceSpan[], actions: TextXAction[], author: IDocumentRevisionAuthor): ISourceSpan[] {
    const map = revisionPositionMap(actions);
    return parts.flatMap((part) => {
        const moved = map({ kind: 'insert', author, spans: [part] });
        return 'spans' in moved ? moved.spans.map((span) => ({ ...span, revisionId: part.revisionId })) : [];
    });
}

function buildDeletion(
    body: IDocumentBody,
    { start, end, order }: { start: number; end: number; order: number },
    offset: number,
    author: IDocumentRevisionAuthor,
    date: string,
    heldStarts?: ReadonlyMap<string, number>
): { revision: IDocumentDeleteRevision; captured: NonNullable<IDocumentRevisionUpdate['captured']> } | undefined {
    const fragment = getBodySliceForTextXAction(body, start, end, false);
    excludeEnclosingRanges(fragment, body, start, end);
    const owned: ISourceSpan[] = [];
    const sourceSpans: ISourceSpan[] = [];
    let removed = 0;
    const { spans, prefixes } = ownershipInRange(body, start, end, heldStarts);
    for (const span of spans) {
        const source = body.revisions![span.revisionId];
        if (author.id && source.author.id === author.id) {
            owned.push(span);
            removed += span.end - span.start;
        } else {
            sourceSpans.push({ ...span, start: span.start - removed, end: span.end - removed });
        }
    }
    if (owned.length) {
        TextX.apply(fragment, removeIntervals(owned));
        trackedTextParts(fragment, 0, fragment.dataStream);
    }
    if (!fragment.dataStream.length) return;
    const deletion: IDocumentDeleteRevision = {
        kind: fragment.dataStream === '\r' ? 'deleteParagraphMark' : 'delete',
        at: { offset, bias: 'left' },
        author,
        order,
        date,
        fragment,
    };
    if (sourceSpans.length) deletion.sourceSpans = sourceSpans;
    if (prefixes.length) {
        const held = owned.length ? remapSources(prefixes, removeIntervals(owned), author) : prefixes;
        if (held.length) deletion.movePrefixes = held;
    }
    const captured = [];
    let previous = 0;
    let fragmentStart = 0;
    for (const span of [...owned, { start: end - start, end: end - start }]) {
        if (span.start > previous) {
            captured.push({ start: start + previous, end: start + span.start, fragmentStart });
            fragmentStart += span.start - previous;
        }
        previous = span.end;
    }
    for (const [revisionId, revision] of Object.entries(body.revisions ?? {})) {
        if (revision.kind !== 'format') continue;
        for (const span of revision.spans) {
            for (const piece of captured) {
                const from = Math.max(span.start, piece.start);
                const to = Math.min(span.end, piece.end);
                if (from < to) {
                    (deletion.sourceFormats ??= []).push({
                        revisionId,
                        ...(span.propertyKeys && { propertyKeys: span.propertyKeys }),
                        start: piece.fragmentStart + from - piece.start,
                        end: piece.fragmentStart + to - piece.start,
                    });
                }
            }
        }
    }
    // Replicas can receive concurrent proposals in different dictionary orders.
    deletion.sourceFormats?.sort((a, b) => a.start - b.start || a.end - b.end ||
        (a.revisionId < b.revisionId ? -1 : a.revisionId > b.revisionId ? 1 : 0));
    return { revision: deletion, captured };
}

function getTrackedEditParts(body: IDocumentBody, action: IInsertAction | IDeleteAction, source: number, trackMove: boolean): string[] {
    const inserting = action.t === TextXActionType.INSERT;
    const text = inserting ? action.body.dataStream : body.dataStream.slice(source, source + action.len);
    if (trackMove && text.startsWith(DataStreamTreeTokenType.TABLE_START) && text.endsWith(DataStreamTreeTokenType.TABLE_END)) {
        const start = inserting ? 0 : source;
        const table = (inserting ? action.body : body).tables?.find((t) => t.startIndex === start && t.endIndex === start + action.len);
        if (table && text.length === action.len && body.tables?.some((t) => t.tableId === table.tableId &&
            body.dataStream.slice(t.startIndex, t.endIndex) === text)) {
            return [text];
        }
    }
    const sections = inserting ? action.body.sectionBreaks : body.sectionBreaks;
    const fieldSections = text.includes('\n') && action.valueRangeId && body.customRanges?.some((range) =>
        range.rangeId === action.valueRangeId && range.properties?.fieldType === 'INDEX' &&
        range.startIndex < source && source <= range.endIndex) &&
        [...text.matchAll(/\n/gu)].every(({ index }) => index! > 0 && text[index! - 1] === '\r' &&
            sections?.some((section) => section.startIndex === index! + (inserting ? 0 : source)));
    if (text.length !== action.len || /[\u0000-\u0007\u000E-\u000F\u0012-\u001D]/u.test(text) || (text.includes('\n') && !fieldSections)) {
        throw new Error('Unsupported tracked structure change.');
    }
    const parts = fieldSections ? [text] : trackedTextParts(inserting ? action.body : body, inserting ? 0 : source, text);
    if (text.includes('\b')) {
        const blocks = inserting ? action.body.customBlocks : body.customBlocks;
        const indices = new Set(blocks?.filter((block) => block.blockId).map((block) => block.startIndex));
        for (let at = text.indexOf('\b'); at >= 0; at = text.indexOf('\b', at + 1)) {
            if (!indices.has(at + (inserting ? 0 : source))) throw new Error('Unsupported tracked inline object.');
        }
    }
    // A field refresh replaces the result between the existing field delimiters.
    // Its internal paragraph marks must travel with the nested ranges on rejection.
    // Keep the validation above even when the result is a single review unit.
    if (parts.length > 1 && action.valueRangeId && body.customRanges?.some((range) =>
        range.rangeType === CustomRangeType.FIELD && range.rangeId === action.valueRangeId &&
        (inserting
            ? source === range.startIndex + 1 || source === range.endIndex
            : source === range.startIndex + 1 && source + action.len === range.endIndex)
    )) {
        return [text];
    }
    return parts;
}

// Move existing proposals with the characters while the source and destination
// still have an exact correspondence. Later edits then use the normal TextX
// span transforms and format predecessor chain, even for repeated characters.
function moveFormatSpans(body: IDocumentBody, edits: TextXAction[], updates: Map<string, IDocumentRevisionUpdate>): void {
    const changes = Array.from(updates.values(), (item) => item.revision);
    const sources = changes.filter((r): r is IDocumentDeleteRevision => !!r?.moveId && 'at' in r);
    const targets = changes.filter((r): r is IDocumentInsertRevision =>
        !!r?.moveId && (r.kind === 'insert' || r.kind === 'insertParagraphMark'));
    if (sources.length !== targets.length) {
        return;
    }
    const moved = new Map<string, IDocumentFormatRevisionSpan[]>();
    for (const [index, source] of sources.entries()) {
        const target = targets[index];
        if (!source.sourceFormats || source.moveRange || source.sourceSpans?.length || target.spans.length !== 1) {
            continue;
        }
        const { start, end } = target.spans[0];
        if (source.fragment.dataStream.length !== end - start ||
            (source.kind === 'delete' && (target.kind !== 'insert' || !isPlainMoveText(source.fragment))) ||
            (source.kind === 'deleteParagraphMark' && target.kind !== 'insertParagraphMark')) {
            continue;
        }
        const remaining = source.sourceFormats.filter((part) => {
            const format = body.revisions![part.revisionId];
            if (format.kind !== 'format' || format.target !== (source.kind === 'delete' ? 'textRun' : 'paragraph')) {
                return true;
            }
            const spans = moved.get(part.revisionId) ?? [];
            spans.push({
                start: start + part.start,
                end: start + part.end,
                ...(part.propertyKeys && { propertyKeys: part.propertyKeys }),
            });
            moved.set(part.revisionId, spans);
            return false;
        });
        if (remaining.length) {
            source.sourceFormats = remaining;
        } else {
            delete source.sourceFormats;
        }
    }
    const project = revisionPositionMap(edits);
    for (const [revisionId, spans] of moved) {
        const format = project(body.revisions![revisionId]);
        if (format.kind === 'format') {
            updates.set(revisionId, { revisionId, revision: { ...format, spans: joinSpans([...format.spans, ...spans]) } });
        }
    }
}

function assignMoveId(body: IDocumentBody, actions: TextXAction[], changes: IDocumentRevisionUpdate[]): void {
    const inserted = actions.filter((a) => a.t === TextXActionType.INSERT);
    const removed = actions.filter((a) => a.t === TextXActionType.DELETE);
    let sourceOffset = 0;
    let deletedText: string | undefined;
    for (const action of actions) {
        if (action.t === TextXActionType.DELETE) deletedText = body.dataStream.slice(sourceOffset, sourceOffset + action.len);
        if (action.t !== TextXActionType.INSERT) sourceOffset += action.len;
    }
    if (inserted.length !== 1 || removed.length !== 1 || inserted[0].body.dataStream !== deletedText) {
        throw new Error('A move must insert the same text it removes.');
    }
    if (deletedText.startsWith(DataStreamTreeTokenType.TABLE_START)) {
        const target = inserted[0].body.tables?.[0];
        const source = changes.find((item) => item.revision?.kind === 'delete')?.revision;
        const destination = changes.find((item) => item.revision?.kind === 'insert')?.revision;
        if (!target || inserted[0].body.tables?.length !== 1 || source?.kind !== 'delete' || destination?.kind !== 'insert' ||
            !Tools.diffValue(source.fragment.tables, inserted[0].body.tables) || source.fragment.dataStream !== deletedText) {
            throw new Error('A table move must preserve the complete table.');
        }
        // The SDK relocates the table instead of storing a second table at the source.
        // A rejection returns the live destination, including subsequent cell edits.
        source.moveRange = { start: source.at.offset, end: source.at.offset, children: [] };
        destination.moveRange = { ...destination.spans[0], tableId: target.tableId, children: [] };
    }
    if (changes.some((u) => u.revision && 'at' in u.revision) && changes.every((u) => u.revision && u.revision.kind !== 'format')) {
        const name = `move-${changes[0].revisionId}`;
        if (Object.values(body.revisions ?? {}).some((r) => r.moveId === name)) throw new Error('Duplicate move range name.');
        for (const update of changes) update.revision!.moveId = name;
    }
}

function captureDeletedFieldCache(
    body: IDocumentBody,
    action: IDeleteAction,
    slice: IDocumentRevisionSpan,
    revision: IDocumentDeleteRevision
): void {
    const field = action.valueRangeId && body.customRanges?.find((r) => r.rangeId === action.valueRangeId &&
        r.rangeType === CustomRangeType.FIELD && r.startIndex + 1 === slice.start && r.endIndex === slice.end);
    // An instruction edit marks a previously clean result dirty before its own refresh.
    if (field && (field.properties?.dirty === 1 || field.properties?.cachedResult === undefined) &&
        !Object.values(body.revisions ?? {}).some((r) => r.kind === 'format' && r.target === 'fieldCode' &&
            r.spans[0]?.start === field.startIndex)) {
        const { dirty, cachedResult } = field.properties ?? {};
        revision.previousFieldCache = { rangeId: field.rangeId, ...(typeof dirty === 'number' ? { dirty } : {}), ...(typeof cachedResult === 'string' ? { cachedResult } : {}) };
    }
}

function rebaseTrackedDeletions(
    body: IDocumentBody,
    actions: TextXAction[],
    updates: Map<string, IDocumentRevisionUpdate>,
    reordered: Map<string, IDeletionPlacement>
): void {
    if (!body.revisions || !actions.some((action) => action.t === TextXActionType.DELETE)) return;
    const move = revisionPositionMap(actions);
    const dependencies = new Set<string>();
    for (const revision of [...Object.values(body.revisions), ...Array.from(updates.values(), (item) => item.revision)]) {
        if (revision && 'at' in revision) {
            for (const spans of [revision.sourceSpans, revision.sourceFormats]) spans?.forEach((span) => dependencies.add(span.revisionId));
        }
    }
    for (const [id, revision] of Object.entries(body.revisions)) {
        const placement = reordered.get(id);
        if (placement) {
            const moved = move(revision);
            if ('at' in moved) {
                const at = placement.offset === undefined ? moved.at : { ...moved.at, offset: placement.offset };
                updates.set(id, { revisionId: id, revision: { ...moved, at, order: placement.order } });
            }
        } else if ('spans' in revision && !dependencies.has(id)) {
            const moved = move(revision);
            if ('spans' in moved && !moved.spans.length) updates.set(id, { revisionId: id, revision: null });
        }
    }
}

function getInsertedFieldOwner(body: IDocumentBody, action: IInsertAction, authorId: string | undefined, source: number) {
    const field = action.valueRangeId && body.customRanges?.find((r) => r.rangeId === action.valueRangeId);
    return field && authorId && Object.entries(body.revisions ?? {}).find(([, revision]) =>
        revision.kind === 'insert' && !revision.source && revision.author.id === authorId &&
        revision.spans.some((s) => s.start <= field.startIndex && field.endIndex < s.end) &&
        field.startIndex < source && source <= field.endIndex);
}

/** Build once at the writer. Peers replay the submitted identities and authors. */
export function trackDocumentTextActions(
    body: IDocumentBody,
    actions: TextXAction[],
    author: IDocumentRevisionAuthor,
    createId: () => string,
    date = new Date().toISOString(),
    trackMove = false
): TextXAction[] {
    const updates = new Map<string, IDocumentRevisionUpdate>();
    const expandedFields = new Map<string, IDocumentRevisionSpan[]>();
    const reordered = new Map<string, IDeletionPlacement>();
    const anchors = body.revisions && actions.some((action) => action.t === TextXActionType.DELETE) ? getDeletionAnchorOrders(body) : undefined;
    function add(revision: IDocumentRevision, captured?: IDocumentRevisionUpdate['captured']): void {
        const id = createId();
        if (!id || updates.has(id) || body.revisions?.[id]) throw new Error('Duplicate revision identity.');
        updates.set(id, { revisionId: id, revision, ...(captured ? { captured } : {}) });
    }

    let source = 0;
    let result = 0;
    let precedingInsert = 0;
    const formattingOnly = actions.every((action) => action.t === TextXActionType.RETAIN);
    const links = prepareHyperlinkEdits(body, actions);
    const edits = links.edits.map((action) => action.t === TextXActionType.DELETE ? { ...action, body: undefined } : action);
    for (const spans of links.added.values()) {
        for (const span of spans) add({ kind: 'insert', author, date, spans: [span] });
    }
    if (edits.some((action) => action.t === TextXActionType.RETAIN && action.rangeUpdates?.length)) {
        for (const change of captureReferenceUpdates(body, edits)) add({ kind: 'format', author, date, ...change });
    }
    for (const action of edits) {
        if (!Number.isSafeInteger(action.len) || action.len < 0) throw new Error('Invalid tracked text action length.');
        if (action.t === TextXActionType.RETAIN) {
            if (action.revisionUpdates) throw new Error('Unsupported tracked attribute change.');
            if (action.body) {
                const hiddenCode = links.codes.get(action);
                if (hiddenCode) {
                    for (const change of hiddenCode) add({ kind: 'format', author, date, ...change });
                }
                let formatAction = action;
                if (links.added.has(action) || hiddenCode) {
                    const { customRanges: _ranges, customDecorations: _decorations, ...format } = action.body;
                    formatAction = { ...action, body: format };
                }
                for (const change of captureFormatChanges(body, formatAction, source, result)) {
                    const revision: IDocumentFormatRevision = { kind: 'format', author, date, ...change };
                    const continued = formattingOnly && continueFormatRevision(body, revision);
                    if (continued) updates.set(continued.revisionId, continued);
                    else add(revision);
                }
            }
            source += action.len;
            result += action.len;
            precedingInsert = 0;
            continue;
        }
        const parts = getTrackedEditParts(body, action, source, trackMove);
        let offset = 0;
        for (const part of parts) {
            if (action.t === TextXActionType.INSERT) {
                const span = { start: result + offset, end: result + offset + part.length };
                const owner = getInsertedFieldOwner(body, action, author.id, source);
                if (owner) {
                    const extra = expandedFields.get(owner[0]) ?? [];
                    extra.push(span);
                    expandedFields.set(owner[0], extra);
                } else {
                    const paragraphMark = part === '\r';
                    const identity = paragraphMark && !trackMove
                        ? getParagraphMarkIds(body, action.body, source, offset)
                        : undefined;
                    const kind = paragraphMark ? 'insertParagraphMark' : 'insert';
                    add({ kind, author, date, spans: [span], ...identity });
                }
            } else {
                const replacement = precedingInsert ? { offset: result - precedingInsert, end: source + action.len } : undefined;
                const start = source + offset;
                for (const slice of getDeletionSlices(body, anchors, start, start + part.length, reordered, replacement)) {
                    const deletion = buildDeletion(body, slice, result - precedingInsert, author, date, anchors?.heldStarts);
                    if (!deletion) continue;
                    captureDeletedFieldCache(body, action, slice, deletion.revision);
                    add(deletion.revision, deletion.captured);
                    if (deletion.revision.fragment.dataStream.length === action.len) {
                        rememberRevisionDeleteBody(action, body, source, deletion.revision.fragment);
                    }
                }
            }
            offset += part.length;
        }
        if (action.t === TextXActionType.INSERT) {
            result += action.len;
            precedingInsert += action.len;
        } else {
            source += action.len;
            precedingInsert = 0;
        }
    }

    if (expandedFields.size) {
        const move = revisionPositionMap(edits);
        for (const [revisionId, extra] of expandedFields) {
            const moved = move(body.revisions![revisionId]);
            if (moved.kind === 'insert') updates.set(revisionId, { revisionId, revision: { ...moved, spans: joinSpans([...moved.spans, ...extra]) } });
        }
    }
    if (trackMove) {
        assignMoveId(body, actions, [...updates.values()]);
    }
    rebaseTrackedDeletions(body, actions, updates, reordered);
    for (const id of consumedMoveSources(body, updates.values())) {
        updates.set(id, { revisionId: id, revision: null });
    }
    if (trackMove) {
        moveFormatSpans(body, edits, updates);
    }
    const changes = Array.from(updates.values());
    const tracked = !trackMove && anchors ? rejoinParagraphSplits(body, edits, changes) : edits;
    return captureDocumentRevisionAnchors(body, appendRevisionUpdates(tracked, changes));
}

function decideSource(deletion: IDocumentDeleteRevision, revisionId: string, reject: boolean): IDocumentDeleteRevision | null {
    const pieces = deletion.sourceSpans!;
    const remaining = pieces.filter((span) => span.revisionId !== revisionId);
    const fragment = reject ? Tools.deepClone(deletion.fragment) : deletion.fragment;
    const result = { ...deletion, fragment };
    if (reject) {
        const cuts = pieces.filter((span) => span.revisionId === revisionId);
        const removal = removeIntervals(cuts);
        TextX.apply(fragment, removal);
        for (const key of ['sourceFormats', 'movePrefixes'] as const) {
            const pieces = deletion[key];
            if (!pieces?.length) continue;
            const mapped = remapSources(pieces, removal, deletion.author);
            if (mapped.length) result[key] = mapped;
            else delete result[key];
        }
        if (!fragment.dataStream.length) return null;
        let removed = 0;
        let index = 0;
        for (let i = 0; i < remaining.length; i++) {
            const span = remaining[i];
            while (index < cuts.length && cuts[index].end <= span.start) {
                removed += cuts[index].end - cuts[index].start;
                index++;
            }
            remaining[i] = { ...span, start: span.start - removed, end: span.end - removed };
        }
    }
    if (remaining.length) result.sourceSpans = remaining;
    else delete result.sourceSpans;
    return result;
}

function restoreRejectedDeletion(
    body: IDocumentBody,
    revisionId: string,
    revision: IDocumentDeleteRevision,
    updates: IDocumentRevisionUpdate[]
): TextXAction[] {
    const offset = revision.at.offset;
    updates[0].restoreOrder = revision.order ?? revision.source?.order ?? 0;
    const fragment = Tools.deepClone(getRestoredDeletionFragment(body, revisionId, revision));
    const trailingParagraphId = fragment.dataStream.length > revision.fragment.dataStream.length
        ? fragment.paragraphs?.[0]?.paragraphId
        : undefined;
    if (fragment.paragraphs?.length) {
        Reflect.set(fragment, PRESERVE_INSERTED_PARAGRAPH_IDS, true);
        Reflect.set(fragment, RESTORE_INSERTED_PARAGRAPH_IDS, true);
    }
    const actions = new TextX().retain(offset).insert(fragment.dataStream.length, fragment).serialize();
    const move = revisionPositionMap(actions);
    const restored = new Map<string, IDocumentFormatRevisionSpan[]>();
    for (const span of [...revision.sourceSpans ?? [], ...revision.sourceFormats ?? []]) {
        const spans = restored.get(span.revisionId) ?? [];
        const { revisionId: _id, ...part } = span;
        spans.push({ ...part, start: offset + span.start, end: offset + span.end });
        restored.set(span.revisionId, spans);
    }
    for (const [id, spans] of restored) {
        const origin = body.revisions![id];
        if (!origin || !('spans' in origin)) throw new Error('Missing insertion revision dependency.');
        const moved = move(origin);
        if ('spans' in moved) {
            const revision = { ...moved, spans: joinSpans([...moved.spans, ...spans]) };
            // Restoring a held move before its peer must not push the start past its own first letter.
            if (revision.kind === 'insert' && revision.moveStart !== undefined) {
                revision.moveStart = Math.min(revision.moveStart, revision.spans[0].start);
            }
            if (trailingParagraphId && revision.kind === 'insert') revision.trailingParagraphId = trailingParagraphId;
            updates.push({ revisionId: id, revision });
        }
    }
    // Fragments at one anchor have a stable reading order. Restoring an earlier
    // fragment moves later ones past the restored text regardless of cursor bias.
    // Local delivery order can differ even when all replicas have the same revisions.
    for (const id of Object.keys(body.revisions!).sort()) {
        const peer = body.revisions![id];
        if (id === revisionId || !('at' in peer) || peer.at.offset !== offset) continue;
        const difference = (peer.order ?? peer.source?.order ?? 0) - (revision.order ?? revision.source?.order ?? 0);
        const after = difference > 0 || (difference === 0 && id > revisionId);
        const at = { ...peer.at, offset: offset + (after ? revision.fragment.dataStream.length : 0) };
        const projected = move(peer);
        if ('at' in projected) updates.push({ revisionId: id, revision: { ...projected, at } });
    }
    // The live anchor alone cannot distinguish a peer inside the move from
    // a peer before it once both have been deleted at the same caret.
    for (const part of revision.movePrefixes ?? []) {
        const owner = body.revisions![part.revisionId];
        if (owner?.kind !== 'insert' || owner.moveStart !== offset) continue;
        const existing = updates.find((u) => u.revisionId === part.revisionId);
        const projected = existing?.revision ?? move(owner);
        if (projected.kind !== 'insert' || projected.moveStart === undefined) continue;
        const next = { ...projected, moveStart: Math.min(projected.moveStart, offset + part.start) };
        if (existing) existing.revision = next;
        else updates.push({ revisionId: part.revisionId, revision: next });
    }
    // A rejected child deletion at a named range boundary restores text inside that range.
    for (const [id, owner] of Object.entries(body.revisions!)) {
        const scope = owner.moveRange;
        if (!scope || !scope.children.includes(revisionId) || (scope.start !== offset && scope.end !== offset)) continue;
        const existing = updates.find((u) => u.revisionId === id);
        const projected = existing?.revision ?? move(owner);
        const range = move(owner).moveRange!;
        const moveRange = {
            ...range,
            start: scope.start === offset ? offset : range.start,
            end: scope.end === offset ? offset + fragment.dataStream.length : range.end,
        };
        if (existing) existing.revision = { ...projected, moveRange };
        else updates.push({ revisionId: id, revision: { ...projected, moveRange } });
    }
    return actions;
}

// A decision can collapse separate deletion anchors just like a tracked
// backspace. Their original orders may come from different editing states.
// Preserve document order before the former offsets become indistinguishable.
function orderJoinedDeletions(
    anchors: IDeletionAnchor[],
    updates: IDocumentRevisionUpdate[],
    move: ReturnType<typeof revisionPositionMap>
) {
    if (anchors.length < 2) return;
    const pending = new Map(updates.map((update) => [update.revisionId, update]));
    anchors.sort(compareDeletionAnchors);
    let joinedAt = -1;
    let firstSource = -1;
    let previousOrder = -1;
    for (const { id, at, order, deletion } of anchors) {
        const update = pending.get(id);
        const projected = update ? update.revision : move(deletion);
        if (!projected || !('at' in projected)) continue;
        if (projected.at.offset !== joinedAt) {
            firstSource = at;
            joinedAt = projected.at.offset;
        }
        // Preserve ties at the original caret. Only later anchors need to
        // advance when their old ordinal would put them before earlier text.
        if (at === firstSource || order > previousOrder) {
            previousOrder = order;
            continue;
        }
        previousOrder++;
        const revision = { ...projected, order: previousOrder };
        if (update) update.revision = revision;
        else updates.push({ revisionId: id, revision });
    }
}

function decideSpannedRevision(
    body: IDocumentBody,
    revisionId: string,
    revision: Exclude<IDocumentRevision, IDocumentFormatRevision | IDocumentDeleteRevision>,
    reject: boolean,
    updates: IDocumentRevisionUpdate[]
): TextXAction[] {
    let actions: TextXAction[] = [];
    const remove = revision.kind === 'deleteTableRow' || revision.kind === 'deleteTableCell' ? !reject : reject;
    const control = revision.kind === 'deleteTableCell' && !reject ? getDeletedCellControlEffect(body, revision) : undefined;
    const removed = control ? [{ start: control.start, end: control.end }] : remove ? getRemovableInsertionSpans(body, revision) : [];
    if (control?.replacement) {
        actions = new TextX().retain(control.start).delete(control.end - control.start).insert(control.replacement.dataStream.length, control.replacement).updateCustomRanges(control.rangeUpdates!).serialize();
    } else if (removed.length) {
        actions = removeIntervals(removed);
    }
    if (revision.kind === 'insertParagraphMark' && reject && revision.splitParagraphId && revision.createdParagraphId) {
        actions = rejoinParagraphSplits(body, actions, updates);
    } else if (revision.kind === 'insertParagraphMark' && revision.splitParagraphId && removed.length === 1) {
        const { start, end } = removed[0];
        const paragraphs = body.paragraphs ?? [];
        const index = paragraphs.findIndex((p) => p.startIndex === start && p.paragraphId === revision.splitParagraphId);
        const next = index < 0 ? undefined : paragraphs[index + 1];
        if (next && end === start + 1 && body.dataStream[start] === '\r' &&
            !hasParagraphContainerBoundary(body.dataStream, end, next.startIndex)) {
            const restore: IDocumentBody = { dataStream: '', paragraphs: [{ ...next, startIndex: 0, paragraphId: revision.splitParagraphId }] };
            Reflect.set(restore, RESTORE_INSERTED_PARAGRAPH_IDS, true);
            actions = new TextX().retain(start).delete(1).retain(next.startIndex - end).retain(1, restore, UpdateDocsAttributeType.REPLACE).serialize();
        }
    }
    const move = revisionPositionMap(actions);
    const anchors: IDeletionAnchor[] = [];
    const removedRows = revision.tableRow || revision.tableCell ? removed : [];
    for (const [id, dependent] of Object.entries(body.revisions!)) {
        if (removedRows.length && id !== revisionId) {
            const inside = removedRows.some((removedRow) => 'at' in dependent
                ? removedRow.start < dependent.at.offset && dependent.at.offset < removedRow.end
                : dependent.spans.length > 0 && dependent.spans.every((s) => removedRow.start <= s.start && s.end <= removedRow.end));
            if (inside) {
                updates.push({ revisionId: id, revision: null });
                continue;
            }
        }
        if (!('at' in dependent)) continue;
        const at = dependent.at.offset;
        if (reject && removed.length && removed[0].start <= at && at <= removed[removed.length - 1].end) {
            anchors.push(deletionAnchor(id, dependent));
        }
        const ownsText = dependent.sourceSpans?.some((span) => span.revisionId === revisionId);
        const holdsPrefix = dependent.movePrefixes?.some((span) => span.revisionId === revisionId);
        if (!ownsText && !holdsPrefix) continue;
        const next = ownsText ? decideSource(dependent, revisionId, reject) : { ...dependent };
        if (next && holdsPrefix) {
            next.movePrefixes = next.movePrefixes?.filter((part) => part.revisionId !== revisionId);
            if (!next.movePrefixes?.length) delete next.movePrefixes;
        }
        updates.push({ revisionId: id, revision: next && move(next) });
    }
    orderJoinedDeletions(anchors, updates, move);
    return actions;
}

function groupCoveredMoves(body: IDocumentBody, covered: Set<string>) {
    const moves = new Map<string, string[]>();
    for (const id of covered) {
        const target = body.revisions![id];
        if (target.moveId && !target.moveRange) {
            moves.set(target.moveId, []);
        }
    }
    if (!moves.size) {
        return [];
    }
    for (const id of getDocumentTrackedChangeIds(body)) {
        const moveId = body.revisions![id].moveId;
        if (moveId) {
            moves.get(moveId)?.push(id);
        }
    }
    return Array.from(moves.values());
}

function consumedMoveSources(body: IDocumentBody, updates: Iterable<IDocumentRevisionUpdate>): string[] {
    const consumed = new Set<string>();
    for (const { revisionId, revision } of updates) {
        const previous = body.revisions?.[revisionId];
        if (!revision && previous?.moveId && 'spans' in previous) {
            consumed.add(revisionId);
        }
    }
    return groupCoveredMoves(body, consumed).flatMap((ids) => getConsumedMoveSources(body, ids, consumed));
}

// Even a partially covered move can lose an edge when its deletion is
// accepted. Preserve direct typing inside that edge before retiring the anchor.
function retainEditedMoves(
    body: IDocumentBody,
    deletionId: string,
    moves: Set<string>,
    covered: Set<string>,
    updates: IDocumentRevisionUpdate[]
) {
    const revisions = body.revisions!;
    const groups = groupCoveredMoves(body, moves);
    if (!groups.length) return;
    const { interior, extended } = getPendingMoveEdits(body, groups);
    const deletion = revisions[deletionId];
    if (!('at' in deletion)) {
        return;
    }
    const retained = new Set<string>();
    for (const [id, { start, owned }] of extended) {
        const target = revisions[id];
        if (moves.has(id) && target.kind === 'insert') {
            // Accepting the first deletion can expose a peer suggestion at the
            // start. Preserve the boundary without claiming the peer's text.
            const revision = { ...target, spans: owned };
            if (!owned.length || start < owned[0].start) revision.moveStart = start;
            updates.push({ revisionId: id, revision });
            retained.add(id);
        }
    }
    for (const id of Array.from(interior.keys()).sort()) {
        const part = interior.get(id)!;
        const sibling = revisions[id];
        if (part.sourceSpans && id !== deletionId && moves.has(part.revisionId) && sibling.kind === 'delete') {
            // Live text still anchors independent deletions elsewhere in the
            // run. Reassigning them would invalidate unrelated captured cards.
            if (!covered.has(part.revisionId) && sibling.at.offset !== deletion.at.offset) {
                continue;
            }
            updates.push({ revisionId: id, revision: { ...sibling, sourceSpans: part.sourceSpans } });
            retained.add(part.revisionId);
        }
    }
    for (const id of retained) covered.delete(id);
}

function settleCoveredInsertions(
    body: IDocumentBody,
    revisionId: string,
    sourceSpans: NonNullable<IDocumentDeleteRevision['sourceSpans']>,
    updates: IDocumentRevisionUpdate[]
): void {
    // A fully covered insertion stays pending while any other deletion still owns part of it.
    const sources = new Set<string>();
    const moves = new Set<string>();
    for (const { revisionId: sourceId } of sourceSpans) {
        const source = body.revisions![sourceId];
        if (!source || !('spans' in source)) {
            continue;
        }
        if (!source.spans.length) {
            sources.add(sourceId);
        }
        if (source.moveId) {
            moves.add(sourceId);
        }
    }
    retainEditedMoves(body, revisionId, moves, sources, updates);
    const holders = new Map<string, Set<string>>();
    if (sources.size) {
        for (const [id, other] of Object.entries(body.revisions!)) {
            if (id === revisionId || !('at' in other)) continue;
            for (const span of other.sourceSpans ?? []) {
                if (!sources.has(span.revisionId)) continue;
                const siblings = holders.get(span.revisionId) ?? new Set<string>();
                siblings.add(id);
                holders.set(span.revisionId, siblings);
            }
        }
    }
    for (const id of sources) {
        const siblings = holders.get(id);
        const source = body.revisions![id];
        if (siblings && 'spans' in source && source.kind !== 'format' && source.kind !== 'deleteTableRow' && source.kind !== 'deleteTableCell') {
            (updates[0].coveredInsertions ??= []).push({ revisionId: id, revision: source, holders: [...siblings].sort() });
        } else {
            updates.push({ revisionId: id, revision: null });
        }
    }
    for (const id of consumedMoveSources(body, updates)) {
        updates.push({ revisionId: id, revision: null });
    }
    if (updates[0].coveredInsertions) {
        const order = [...new Set(sourceSpans.map((span) => span.revisionId))];
        if (order.length > 1) updates[0].coveredInsertionOrder = order;
    }
}

function acceptCoveredFormats(
    body: IDocumentBody,
    revisionId: string,
    revision: IDocumentRevision,
    updates: IDocumentRevisionUpdate[]
): void {
    const formats = revision.moveId ? getDocumentMovedFormats(body, revision.moveId) : undefined;
    if (formats?.size) {
        for (const [id, format] of formats) {
            updates.push({ revisionId: id, revision: format });
        }
        // Transfer ownership once, even when the selected card is a different
        // endpoint. An intermediate batch projection must not count both copies.
        for (const [id, peer] of Object.entries(body.revisions!)) {
            if (id === revisionId || peer.moveId !== revision.moveId || !('at' in peer) || !peer.sourceFormats) {
                continue;
            }
            const remaining = peer.sourceFormats.filter((part) => !formats.has(part.revisionId));
            if (remaining.length === peer.sourceFormats.length) {
                continue;
            }
            const updated = { ...peer };
            if (remaining.length) {
                updated.sourceFormats = remaining;
            } else {
                delete updated.sourceFormats;
            }
            updates.push({ revisionId: id, revision: updated });
        }
    }
    if (!('at' in revision) || !revision.sourceFormats) {
        return;
    }
    for (const id of new Set(revision.sourceFormats.map((span) => span.revisionId))) {
        const format = body.revisions![id];
        if (formats?.has(id) || format?.kind !== 'format' || format.spans.length) {
            continue;
        }
        const held = Object.entries(body.revisions!).some(([otherId, other]) =>
            otherId !== revisionId && 'at' in other && other.sourceFormats?.some((span) => span.revisionId === id));
        if (!held) {
            updates.push({ revisionId: id, revision: null });
        }
    }
}

/** Resolve only the selected identity, preserving separately owned text and pending discussions. */
export function buildDocumentRevisionDecision(body: IDocumentBody, revisionId: string, decision: 'accept' | 'reject'): TextXAction[] {
    const revision = body.revisions?.[revisionId];
    if (!revision) return [];
    const reject = decision === 'reject';
    let actions: TextXAction[] = [];
    const updates: IDocumentRevisionUpdate[] = [{ revisionId, revision: null, decision }];
    if (revision.kind === 'format' && revision.target === 'fieldCode') {
        if (reject) actions = rejectFieldCodeEdit(body, revisionId, revision, updates);
    } else if (revision.kind === 'format') {
        updates.push(...rebaseFollowingFormats(body, revisionId, revision, reject));
        const competing = revision.target === 'blockSetting'
            ? decideCompetingBlockSettings(body, revisionId, revision, reject, updates)
            : decideCompetingTextFormats(body, revisionId, revision, reject, updates);
        if (competing) {
            actions = competing;
        } else if (reject) {
            const moved = getDocumentMovedFormats(body, undefined, revisionId).get(revisionId);
            actions = restoreFormatActions(body, moved ?? revision);
        }
        for (const [id, deletion] of Object.entries(body.revisions!)) {
            if (!('at' in deletion) || !deletion.sourceFormats?.some((part) => part.revisionId === revisionId)) continue;
            const spans = deletion.sourceFormats.filter((part) => part.revisionId === revisionId);
            const updated = { ...deletion };
            const remaining = deletion.sourceFormats.filter((part) => part.revisionId !== revisionId);
            if (remaining.length) updated.sourceFormats = remaining;
            else delete updated.sourceFormats;
            if (reject) {
                updated.fragment = TextX.apply(Tools.deepClone(deletion.fragment), restoreFormatActions(deletion.fragment, { ...revision, spans }));
            }
            updates.push({ revisionId: id, revision: updated });
        }
    } else if ('spans' in revision) {
        actions = decideSpannedRevision(body, revisionId, revision, reject, updates);
    } else if (reject) {
        actions = restoreRejectedDeletion(body, revisionId, revision, updates);
    } else if (revision.sourceSpans?.length) {
        settleCoveredInsertions(body, revisionId, revision.sourceSpans, updates);
    }
    if (!reject && ('at' in revision || revision.moveId)) {
        acceptCoveredFormats(body, revisionId, revision, updates);
    }
    // Resolving two opposite decisions requires undoing the loser's text in addition
    // to its changes to dependent revisions. Both decisions remove the main identity.
    if (updates.length > 1) {
        updates[0].decisionDependencies = updates.slice(1).map((update) => ({
            revisionId: update.revisionId,
            revision: body.revisions![update.revisionId],
        }));
    }
    if (reject && actions.length) actions = updateReviewedFieldCaches(body, actions, 'at' in revision ? revision : undefined);
    const invertibleText = TextX.makeInvertible(actions, { ...body, revisions: undefined });
    // Undo restores the field result inside its existing field and content control.
    let source = 0;
    for (const action of invertibleText) {
        if (action.t === TextXActionType.INSERT) continue;
        if (action.t === TextXActionType.DELETE && action.body?.customRanges?.length) {
            excludeEnclosingRanges(action.body, body, source, source + action.len);
        }
        source += action.len;
    }
    // A full-run replacement alone cannot tell OT which style the reviewer decided.
    const previous = revision.kind === 'format' && revision.target === 'textRun' && !revision.source
        ? [{ revisionId, revision }, ...updates[0].decisionDependencies ?? []]
        : undefined;
    return captureDocumentRevisionAnchors(body, appendRevisionUpdates(invertibleText, updates, previous));
}
