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
    IDocumentRevision,
    IParagraph,
    ISectionBreak,
    ITextRun,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, IRetainAction, TextXAction } from './action-types';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { textXApply } from './apply';
import { normalizeTextRuns, RESTORE_INSERTED_PARAGRAPH_IDS } from './apply-utils/common';
import { updateAttribute } from './apply-utils/update-apply';
import { captureBlockSettings } from './block-setting-revision';
import { getFieldCodeEdit, isListNumberRevision, rejectFieldCodeEdit } from './field-code-revision';
import { isTableFormatRevision, validTableFormatProperties } from './table-format-revision';
import { getTextRunSlice } from './utils';

type FormatTarget = IDocumentFormatRevision['target'];
type Property = IDocumentFormatRevision['properties'][number];
type PropertyBag = Record<string, unknown>;
type FormatChange = Pick<IDocumentFormatRevision, 'properties' | 'spans' | 'target'>;

function bag(value: unknown): PropertyBag {
    return (value ?? {}) as PropertyBag;
}

function propertyPath({ key, parent }: Property): string {
    return parent ? `${parent}.${key}` : key;
}

export function propertiesForSpan(revision: IDocumentFormatRevision, { propertyKeys }: IDocumentFormatRevisionSpan): Property[] {
    return propertyKeys ? revision.properties.filter((p) => propertyKeys.includes(propertyPath(p))) : revision.properties;
}

function safeKey(key: string): boolean {
    return !!key && key !== '__proto__' && key !== 'prototype' && key !== 'constructor';
}

function validKey(target: FormatTarget, { key, parent }: Property): boolean {
    if (!safeKey(key)) return false;
    if (parent) return (parent === 'ts' && target === 'textRun') || (parent === 'paragraphStyle' && target === 'paragraph');
    if (target === 'textRun') return key === 'sId';
    return !['startIndex', 'paragraphId', 'sectionId', 'paragraphStyle'].includes(key);
}

function validTextFormatSpans(revision: IDocumentFormatRevision): boolean {
    return Array.isArray(revision.spans) && revision.spans.every((span) => span && (span.propertyKeys === undefined || (
        Array.isArray(span.propertyKeys) && span.propertyKeys.length > 0 &&
        span.propertyKeys.every((key) => revision.properties.some((p) => p && propertyPath(p) === key)))));
}

export function validFormatProperties(revision: IDocumentFormatRevision): boolean {
    if (!Array.isArray(revision.properties) || !revision.properties.length) return false;
    if (revision.target === 'textRun' && !validTextFormatSpans(revision)) return false;
    if (revision.target === 'blockSetting') {
        const [property] = revision.properties;
        return revision.properties.length === 1 && !!property && !property.parent &&
            (property.key === 'language' || property.key === 'backgroundColor') &&
            (typeof property.before === 'string' || property.before === undefined) &&
            (typeof property.after === 'string' || property.after === undefined) &&
            property.before !== property.after && (property.previousRevisionId === undefined || typeof property.previousRevisionId === 'string');
    }
    if (revision.target === 'fieldCode') return isListNumberRevision(revision) || !!getFieldCodeEdit(revision);
    if (isTableFormatRevision(revision)) return validTableFormatProperties(revision);
    return ['textRun', 'paragraph', 'section'].includes(revision.target) && Array.isArray(revision.properties) &&
        revision.properties.length > 0 && revision.properties.every((prop) =>
        !!prop && typeof prop.key === 'string' && validKey(revision.target, prop) && (prop.previousRevisionId === undefined || typeof prop.previousRevisionId === 'string') && ('before' in prop || 'after' in prop));
}

function diffProperties(target: FormatTarget, before: PropertyBag, after: PropertyBag): Property[] {
    const changes: Property[] = [];
    function diff(left: PropertyBag, right: PropertyBag, parent?: Property['parent']): void {
        for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
            if (!parent && ((key === 'ts' && target === 'textRun') || (key === 'paragraphStyle' && target === 'paragraph'))) {
                diff(bag(left[key]), bag(right[key]), key);
            } else if (left[key] !== right[key] && !Tools.diffValue(left[key], right[key])) {
                const prop = { key, ...(parent && { parent }), ...(left[key] !== undefined && { before: left[key] }), ...(right[key] !== undefined && { after: right[key] }) };
                if (!validKey(target, prop)) throw new Error('Cannot track a change of structural identity.');
                changes.push(prop);
            }
        }
    }
    diff(before, after);
    return changes;
}

function nextRunBoundary(run: ITextRun | undefined, start: number, length: number): number {
    if (!run) return length;
    return run.st > start ? run.st : run.ed;
}

/** Partition sorted run lists at every boundary, including inherited (unformatted) gaps. */
function visitRuns(
    before: ITextRun[],
    after: ITextRun[],
    length: number,
    visit: (start: number, end: number, oldRun?: ITextRun, newRun?: ITextRun, baseRun?: ITextRun) => void,
    base: ITextRun[] = []
): void {
    let a = 0;
    let b = 0;
    let c = 0;
    for (let start = 0; start < length;) {
        while (a < before.length && before[a].ed <= start) a++;
        while (b < after.length && after[b].ed <= start) b++;
        while (c < base.length && base[c].ed <= start) c++;
        const left = before[a];
        const right = after[b];
        const original = base[c];
        const end = Math.min(
            length,
            nextRunBoundary(left, start, length),
            nextRunBoundary(right, start, length),
            nextRunBoundary(original, start, length)
        );
        visit(
            start,
            end,
            left?.st <= start ? left : undefined,
            right?.st <= start ? right : undefined,
            original?.st <= start ? original : undefined
        );
        start = end;
    }
}

function runStyle(run?: ITextRun): PropertyBag {
    // Omit absent fields just as serialization does. A transformed decision
    // can reach validation in memory without another wire round trip.
    const style: PropertyBag = {};
    if (run?.ts !== undefined) style.ts = run.ts;
    if (run?.sId !== undefined) style.sId = run.sId;
    return style;
}

function segmentItems<T extends IParagraph | ISectionBreak>(items: T[] | undefined, start: number, end: number): T[] | undefined {
    return items?.filter((item) => item.startIndex >= start && item.startIndex < end)
        .map((item) => ({ ...item, startIndex: item.startIndex - start }));
}

export function captureFormatChanges(body: IDocumentBody, action: IRetainAction, source: number, result: number): FormatChange[] {
    const edit = action.body!;
    const { len } = action;
    if (edit.blockSettings) return captureBlockSettings(body, edit, len, source, result);
    // TextX may include an empty inline-object slice alongside a run or section change.
    const emptyBlocks = !edit.customBlocks?.length && !body.customBlocks?.some((block) =>
        source <= block.startIndex && block.startIndex < source + len);
    if (!len || source + len > body.dataStream.length || edit.dataStream !== '' ||
        Object.keys(edit).some((key) => !(key === 'customBlocks' && emptyBlocks) &&
            !['dataStream', 'textRuns', 'paragraphs', 'sectionBreaks', RESTORE_INSERTED_PARAGRAPH_IDS].includes(key))) {
        throw new Error('Unsupported tracked attribute change.');
    }
    const before: IDocumentBody = { dataStream: body.dataStream.slice(source, source + len) };
    if (edit.textRuns) {
        if (edit.textRuns.some(({ st, ed }) => !Number.isInteger(st) || !Number.isInteger(ed) || st < 0 || ed <= st || ed > len)) {
            throw new Error('Invalid tracked formatting range.');
        }
        before.textRuns = getTextRunSlice(body, source, source + len, false);
    }
    if (edit.paragraphs) before.paragraphs = segmentItems(body.paragraphs, source, source + len);
    if (edit.sectionBreaks) before.sectionBreaks = segmentItems(body.sectionBreaks, source, source + len);
    const after = Tools.deepClone(before);
    updateAttribute(after, Tools.deepClone(edit), len, 0, action.coverType ?? UpdateDocsAttributeType.COVER);
    const changes: FormatChange[] = [];
    function compare(target: FormatTarget, start: number, end: number, left: PropertyBag, right: PropertyBag): void {
        const properties = diffProperties(target, left, right);
        if (!properties.length) return;
        const last = changes[changes.length - 1];
        if (target === 'textRun' && last?.target === target && last.spans[0].end === result + start &&
            Tools.diffValue(last.properties, properties)) {
            last.spans[0].end = result + end;
        } else {
            changes.push({ target, properties, spans: [{ start: result + start, end: result + end }] });
        }
    }
    if (edit.textRuns) {
        visitRuns(before.textRuns ?? [], after.textRuns ?? [], len, (st, ed, left, right) =>
            compare('textRun', st, ed, runStyle(left), runStyle(right)));
    }
    for (const [key, target] of [['paragraphs', 'paragraph'], ['sectionBreaks', 'section']] as const) {
        if (!edit[key]) continue;
        const previous = before[key] ?? [];
        const next = after[key] ?? [];
        if (previous.length !== next.length) throw new Error('Cannot add or remove structural metadata as formatting.');
        for (let i = 0; i < next.length; i++) {
            const index = previous[i].startIndex;
            if (index !== next[i].startIndex || !Number.isInteger(index) || index < 0 || index >= len) throw new Error('Invalid tracked structure.');
            compare(target, index, index + 1, bag(previous[i]), bag(next[i]));
        }
    }
    return edit.textRuns && body.revisions && source === result ? splitFormatChanges(changes, body.revisions) : changes;
}

// Equal styles can straddle an earlier proposal. Each property needs one baseline per resulting span.
function splitFormatChanges(changes: FormatChange[], revisions: NonNullable<IDocumentBody['revisions']>): FormatChange[] {
    const formats = Object.values(revisions).filter((r): r is IDocumentFormatRevision =>
        r.kind === 'format' && r.target === 'textRun');
    if (!formats.length) return changes;
    return changes.flatMap((change) => {
        if (change.target !== 'textRun') return change;
        const { start, end } = change.spans[0];
        const boundaries = new Set<number>();
        for (const format of formats) {
            if (!format.properties.some((p) => change.properties.some((q) => sameProperty(p, q)))) continue;
            for (const span of format.spans) {
                if (start < span.start && span.start < end) boundaries.add(span.start);
                if (start < span.end && span.end < end) boundaries.add(span.end);
            }
        }
        if (!boundaries.size) return change;
        const edges = [start, ...Array.from(boundaries).sort((a, b) => a - b), end];
        return edges.slice(1).map((edge, i) => ({
            ...change,
            spans: [{ start: edges[i], end: edge }],
            properties: change.properties.map((property) => ({ ...property })),
        }));
    });
}

export function sameProperty(a: Property, b: Property): boolean {
    return a.key === b.key && a.parent === b.parent;
}

/** Word keeps the first previous property set when an author continues formatting the same run. */
export function continueFormatRevision(body: IDocumentBody, next: IDocumentFormatRevision): IDocumentRevisionUpdate | undefined {
    if (!body.revisions) return;
    const owners: Array<[string, IDocumentFormatRevision]> = [];
    const held = new Set<string>();
    for (const [id, revision] of Object.entries(body.revisions)) {
        if ('at' in revision) {
            revision.sourceFormats?.forEach((part) => held.add(part.revisionId));
        } else if (revision.kind === 'format' && revision.target === next.target &&
            revision.spans.some((a) => next.spans.some((b) => a.start < b.end && b.start < a.end))) {
            owners.push([id, revision]);
        }
    }
    // A deletion can hold part of a previous change. Its visible spans still
    // provide the baseline, but editing them must not change the hidden text.
    const covering = owners.filter(([, r]) => next.spans.every((span) =>
        r.spans.some((part) => part.start <= span.start && span.end <= part.end)));
    const exact = covering.filter(([id, r]) => !held.has(id) && Tools.diffValue(r.spans, next.spans));
    if (owners.length === 1 && exact.length === 1 && next.author.id) {
        const [revisionId, previous] = exact[0];
        if (!previous.source && previous.author.id === next.author.id) {
            const properties = previous.properties.map((p) => ({ ...p }));
            for (const value of next.properties) {
                const index = properties.findIndex((p) => sameProperty(p, value));
                if (index < 0) {
                    properties.push(value);
                    continue;
                }
                if (!Tools.diffValue(properties[index].after, value.before)) return;
                if (Tools.diffValue(properties[index].before, value.after)) {
                    properties.splice(index, 1);
                } else if (value.after === undefined) {
                    delete properties[index].after;
                } else {
                    properties[index].after = value.after;
                }
            }
            return { revisionId, revision: properties.length ? { ...previous, properties } : null };
        }
    }
    for (const property of next.properties) {
        const owners = covering.filter(([, r]) => next.spans.every((span) => r.spans.some((part) =>
            part.start <= span.start && span.end <= part.end && propertiesForSpan(r, part).some((p) => sameProperty(p, property)))));
        const candidates = owners.filter(([, r]) => r.properties.some((p) => sameProperty(p, property) && Tools.diffValue(p.after, property.before)));
        const predecessors = new Set(owners.flatMap(([, r]) => r.properties.filter((p) => sameProperty(p, property)).map((p) => p.previousRevisionId)));
        const tips = candidates.filter(([id]) => !predecessors.has(id));
        if (tips.length === 1) property.previousRevisionId = tips[0][0];
    }
}

// A reset can disappear when its predecessor is rejected. Accepting a
// repeated value can also settle an earlier copy. Keep later edits linked
// to the nearest pending predecessor, without changing their saved baseline.
function reconnectFormats(body: IDocumentBody, updates: IDocumentRevisionUpdate[], decided: IDocumentFormatRevision) {
    const removed = new Map<string, Property[]>();
    const changed = new Map<string, IDocumentRevisionUpdate>();
    for (const update of updates.slice(1)) {
        const previous = body.revisions?.[update.revisionId];
        if (previous?.kind !== 'format' || previous.target !== 'textRun') continue;
        const remaining = update.revision?.kind === 'format' ? update.revision.properties : [];
        const retired = previous.properties.filter((p) => !remaining.some((q) => sameProperty(p, q)));
        if (retired.length) removed.set(update.revisionId, retired);
        changed.set(update.revisionId, update);
    }
    if (!removed.size) return;
    for (const [revisionId, original] of Object.entries(body.revisions ?? {})) {
        if (revisionId === updates[0].revisionId) continue;
        const update = changed.get(revisionId);
        const revision = update ? update.revision : original;
        if (revision?.kind !== 'format' || revision.target !== 'textRun') continue;
        const properties = revision.properties.map((p) => {
            let previous = p.previousRevisionId;
            for (let i = 0; previous && i < removed.size; i++) {
                const retired = removed.get(previous)?.find((q) => sameProperty(p, q));
                if (!retired) break;
                previous = retired.previousRevisionId === updates[0].revisionId
                    ? decided.properties.find((q) => sameProperty(p, q))?.previousRevisionId
                    : retired.previousRevisionId;
            }
            if (previous === p.previousRevisionId) return p;
            const { previousRevisionId: _id, ...rest } = p;
            return previous ? { ...rest, previousRevisionId: previous } : rest;
        });
        if (properties.every((p, i) => p === revision.properties[i])) continue;
        if (update) update.revision = { ...revision, properties };
        else updates.push({ revisionId, revision: { ...revision, properties } });
    }
}

// Once text is deleted, its format spans share coordinates only within that deletion.
function overlapsInDeletedText(body: IDocumentBody, earlierId: string, laterId: string, property: Property): boolean {
    const key = propertyPath(property);
    const covers = (span: IDocumentFormatRevisionSpan) => !span.propertyKeys || span.propertyKeys.includes(key);
    for (const deletion of Object.values(body.revisions ?? {})) {
        if (!('at' in deletion) || !deletion.sourceFormats) continue;
        const spans = deletion.sourceFormats;
        for (const earlier of spans) {
            if (earlier.revisionId !== earlierId || !covers(earlier)) continue;
            if (spans.some((later) => later.revisionId === laterId && covers(later) &&
                later.start < earlier.end && earlier.start < later.end)) {
                return true;
            }
        }
    }
    return false;
}

/** Following proposals inherit the effective baseline of the decision on their predecessor. */
export function rebaseFollowingFormats(body: IDocumentBody, id: string, revision: IDocumentFormatRevision, reject: boolean): IDocumentRevisionUpdate[] {
    const updates: IDocumentRevisionUpdate[] = [];
    const text = revision.target === 'textRun';
    for (const [revisionId, next] of Object.entries(body.revisions ?? {})) {
        if (next.kind !== 'format' || next.target !== revision.target || revisionId === id) continue;
        if (!next.properties.some((p) => p.previousRevisionId === id)) continue;
        const properties = next.properties.flatMap((property) => {
            if (property.previousRevisionId !== id) return [property];
            const original = revision.properties.find((p) => sameProperty(property, p));

            const updated: Property = { ...property };
            delete updated.previousRevisionId;
            if (!original) return [updated];

            // Only the inherited baseline follows a rejection. A later accepted
            // value can already have removed this property from the overlap.
            let inherited = !text;
            if (text && Tools.diffValue(original.after, property.before)) {
                const visible = revision.spans.some((span) => propertiesForSpan(revision, span).includes(original) &&
                    next.spans.some((s) => s.start < span.end && span.start < s.end));
                inherited = visible || overlapsInDeletedText(body, id, revisionId, original);
            }
            if (!inherited && !original.previousRevisionId) return [property];
            if (reject && inherited) {
                if (Tools.diffValue(original.before, updated.after)) return [];
                if (original.before === undefined) delete updated.before;
                else updated.before = original.before;
            }
            if (original.previousRevisionId && (text || reject)) {
                updated.previousRevisionId = original.previousRevisionId;
            }
            return [updated];
        });
        if (properties.length === next.properties.length && properties.every((p, i) => p === next.properties[i])) continue;
        updates.push({ revisionId, revision: properties.length ? { ...next, properties } : null });
    }
    return updates;
}

function restoreProperties(current: PropertyBag, properties: Property[]): PropertyBag {
    const restored = { ...current };
    for (const { key, parent, before, after } of properties) {
        const fields = parent ? { ...bag(restored[parent]) } : restored;
        if (!Tools.diffValue(fields[key], after)) continue;
        if (before === undefined) delete fields[key];
        else fields[key] = Tools.deepClone(before);
        if (parent) {
            if (Object.keys(fields).length) restored[parent] = fields;
            else delete restored[parent];
        }
    }
    return restored;
}

function competingProperty(a: Property, b: Property): boolean {
    return sameProperty(a, b) && a.previousRevisionId === b.previousRevisionId && Tools.diffValue(a.before, b.before);
}

function settlesFormat(body: IDocumentBody, earlierId: string, earlier: Property, accepted: Property): boolean {
    return (competingProperty(earlier, accepted) && Tools.diffValue(earlier.after, accepted.after)) ||
        repeatsFormat(body, earlierId, earlier, accepted);
}

// A batch can retire all or part of another proposal. Both the reviewer and
// the server must project the same earlier decision before checking its peer.
export function linkDuplicateTextFormats(body: IDocumentBody, link: (id: string, peer: string) => void) {
    const ranges = Object.entries(body.revisions ?? {}).flatMap(([id, revision]) => {
        if (revision.kind !== 'format' || revision.target !== 'textRun' || revision.source) return [];
        return revision.spans.map((span) => ({ ...span, id, properties: propertiesForSpan(revision, span) }));
    });
    ranges.sort((a, b) => a.start - b.start);
    for (const [index, range] of ranges.entries()) {
        for (let i = index + 1; i < ranges.length && ranges[i].start < range.end; i++) {
            const peer = ranges[i];
            if (peer.id === range.id) continue;
            const linked = range.properties.some((p) => peer.properties.some((q) =>
                settlesFormat(body, range.id, p, q) || settlesFormat(body, peer.id, q, p)));
            if (!linked) continue;
            link(range.id, peer.id);
            link(peer.id, range.id);
        }
    }
}

function formatSlices(revision: IDocumentFormatRevision): FormatChange[] {
    return revision.spans.map((span) => ({
        target: revision.target,
        spans: [span],
        properties: propertiesForSpan(revision, span),
    }));
}

function propertiesAt(revision: IDocumentFormatRevision, start: number, end: number): Property[] {
    const span = revision.spans.find((part) => part.start <= start && end <= part.end);
    return span ? propertiesForSpan(revision, span) : [];
}

// A later edit can return to the same value after an intervening change.
// Follow the property lineage, never the order of keys in a replica's snapshot.
function repeatsFormat(body: IDocumentBody, earlierId: string, earlier: Property, later: Property): boolean {
    return sameProperty(earlier, later) && Tools.diffValue(earlier.after, later.after) &&
        followsFormat(body, earlierId, later);
}

export function followsFormat(body: IDocumentBody, earlierId: string, later: Property): boolean {
    if (!later.previousRevisionId) return false;
    const visited = new Set<string>();
    let previous: string | undefined = later.previousRevisionId;
    while (previous && !visited.has(previous)) {
        if (previous === earlierId) return true;
        visited.add(previous);
        const revision: IDocumentRevision | undefined = body.revisions?.[previous];
        if (revision?.kind !== 'format' || revision.target !== 'textRun') break;
        previous = revision.properties.find((p) => sameProperty(p, later))?.previousRevisionId;
    }
    return false;
}

// One review card can still own bold on a whole line but size only on its ends.
function trimAcceptedFormat(
    accepted: IDocumentFormatRevision,
    peer: IDocumentFormatRevision,
    settledBy: (earlier: Property, accepted: Property) => boolean,
    held?: ReadonlySet<string>
): IDocumentFormatRevision | null {
    const slices = splitFormatChanges(formatSlices(peer), { accepted });
    const pending = slices.flatMap(({ spans: [{ start, end }], properties }) => {
        const settled = propertiesAt(accepted, start, end);
        const rest = properties.filter((p) => !settled.some((q) => settledBy(p, q)));
        return rest.length ? [{ start, end, rest }] : [];
    });
    const properties = peer.properties.filter((p) => held?.has(propertyPath(p)) ||
        pending.some(({ rest }) => rest.some((q) => sameProperty(p, q))));
    if (!properties.length) return null;
    const spans: IDocumentFormatRevisionSpan[] = [];
    for (const { start, end, rest } of pending) {
        const propertyKeys = rest.length === properties.length ? undefined : rest.map(propertyPath);
        const last = spans[spans.length - 1];
        if (last?.end === start && Tools.diffValue(last.propertyKeys, propertyKeys)) last.end = end;
        else spans.push({ start, end, ...(propertyKeys && { propertyKeys }) });
    }
    return Tools.diffValue(peer.spans, spans) && properties.length === peer.properties.length ? peer : { ...peer, spans, properties };
}

export function decideTextFormat(
    body: IDocumentBody,
    id: string,
    revision: IDocumentFormatRevision,
    reject: boolean,
    updates: IDocumentRevisionUpdate[]
) {
    updates.push(...rebaseFollowingFormats(body, id, revision, reject));
    const fragments = decideDeletedFormats(body, id, reject, updates);
    const actions = decideCompetingTextFormats(body, id, revision, reject, updates, { held: fragments.held });
    if (updates.length > 1) reconnectFormats(body, updates, revision);
    updates.push(...fragments.updates);
    return actions;
}

// OT chooses one visible value for a property, but both suggestions remain
// reviewable. Switch only between values from the same baseline, and only
// where the two proposals actually overlap.
export function decideCompetingTextFormats(
    body: IDocumentBody,
    id: string,
    revision: IDocumentFormatRevision,
    reject: boolean,
    updates: IDocumentRevisionUpdate[],
    context: { history?: IDocumentBody; held?: ReadonlyMap<string, ReadonlySet<string>> } = {}
): TextXAction[] | undefined {
    // Imported formatting can be repeated in the source and destination
    // of a Word move. Its existing move history determines the outcome.
    if (revision.target !== 'textRun' || revision.source) return;
    const { history = body, held } = context;
    const peers: Record<string, IDocumentFormatRevision> = Object.create(null);
    for (const [peerId, peer] of Object.entries(body.revisions ?? {})) {
        if (id === peerId || peer.kind !== 'format' || peer.target !== 'textRun' || peer.source) continue;
        const overlaps = peer.spans.some((a) => revision.spans.some((b) => a.start < b.end && b.start < a.end));
        if (!overlaps && !held?.has(peerId)) continue;
        const related = peer.properties.some((p) => revision.properties.some((q) =>
            competingProperty(p, q) ||
            (reject ? repeatsFormat(history, id, q, p) : repeatsFormat(history, peerId, p, q))));
        if (related) peers[peerId] = peer;
    }
    const ids = Object.keys(peers).sort();
    if (!ids.length) return;
    if (reject) {
        // A subsequent proposal may hide both values in the visible runs.
        // Keep read-only alternatives separate from the changes undone by this vote.
        updates[0].formatPeers = ids.map((revisionId) => ({ revisionId, revision: peers[revisionId] }));
    } else {
        for (const peerId of ids) {
            const peer = peers[peerId];
            const remaining = trimAcceptedFormat(
                revision,
                peer,
                (p, q) => settlesFormat(history, peerId, p, q),
                held?.get(peerId)
            );
            if (remaining !== peer) updates.push({ revisionId: peerId, revision: remaining });
        }
    }

    const changes = formatSlices(revision);
    const slices = splitFormatChanges(changes, peers);
    const ranges = slices.flatMap(({ spans, properties }) => {
        const { start, end } = spans[0];
        const alternatives = ids.flatMap((key) => {
            const peer = peers[key];
            return propertiesAt(peer, start, end);
        });
        const patches: Property[] = [];
        for (const property of properties) {
            if (reject && alternatives.some((other) => repeatsFormat(history, id, property, other))) continue;
            const alternative = alternatives.find((other) => competingProperty(property, other));
            if (!alternative) {
                if (reject) patches.push(property);
            } else if (!Tools.diffValue(property.after, alternative.after)) {
                patches.push(reject
                    ? { ...property, before: alternative.after }
                    : { ...property, after: alternative.after, before: property.after });
            }
        }
        // Even an identical peer may be rejected concurrently. Retain the original
        // runs so the last rejection can restore the baseline without losing other styles.
        return reject || patches.length ? [{ start, end, properties: patches }] : [];
    });
    return formatActions(body, revision, ranges);
}

// Restore shared attributes against the peer's latest value. Replay the actual
// decision for independent ones, which may still be covered by another proposal.
export function mergeFormatDecisionRuns(
    current: ITextRun[],
    decision: IRetainAction,
    independent: Property[],
    shared: Property[]
): ITextRun[] {
    const runs: ITextRun[] = [];
    // A full run can carry an unchanged value from a third proposal. Replay
    // only the decision's own delta, even if the peer changed the run boundaries.
    visitRuns(current, decision.body?.textRuns ?? [], decision.len, (st, ed, active, result, original) => {
        const style = restoreProperties(runStyle(active), shared);
        const changes = diffProperties('textRun', runStyle(result), runStyle(original))
            .filter((change) => independent.some((property) => sameProperty(change, property)));
        const merged = restoreProperties(style, changes);
        if (merged.ts !== undefined || merged.sId !== undefined) runs.push({ ...merged, st, ed });
    }, decision.oldBody?.textRuns);
    return normalizeTextRuns(runs);
}

export function captureDeletedFormat(
    deletion: IDocumentDeleteRevision,
    captured: NonNullable<IDocumentRevisionUpdate['captured']>,
    revisionId: string,
    revision: IDocumentFormatRevision
) {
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

export function sortDeletedFormats(deletion: IDocumentDeleteRevision) {
    // Replicas can receive concurrent proposals in different dictionary orders.
    deletion.sourceFormats?.sort((a, b) => {
        const order = a.start - b.start || a.end - b.end;
        if (order || a.revisionId === b.revisionId) return order;
        return a.revisionId < b.revisionId ? -1 : 1;
    });
}

// A proposal can own properties in the live text and in several deletions.
// Decide each fragment first so a visible trim only retires an exhausted owner.
export function decideDeletedFormats(
    body: IDocumentBody,
    id: string,
    reject: boolean,
    decisions: IDocumentRevisionUpdate[]
) {
    // A rejection can also retire a later reset of the same property.
    const retired = new Set(decisions.filter((update) => update.revision === null).map((update) => update.revisionId));
    const updates: IDocumentRevisionUpdate[] = [];
    const held = new Map<string, Set<string>>();
    for (const [revisionId, deletion] of Object.entries(body.revisions ?? {})) {
        if (!('at' in deletion) || !deletion.sourceFormats?.length) continue;
        const next = decideDeletedFormat(deletion, id, reject, retired, body);
        if (next !== deletion) updates.push({ revisionId, revision: next });
        if (reject) continue;
        // An empty set means the last held span was settled by this acceptance.
        for (const span of deletion.sourceFormats) {
            if (!held.has(span.revisionId)) held.set(span.revisionId, new Set());
        }
        for (const span of next.sourceFormats ?? []) {
            const owner = body.revisions?.[span.revisionId];
            if (owner?.kind !== 'format') continue;
            const keys = held.get(span.revisionId)!;
            for (const property of propertiesForSpan(owner, span)) keys.add(propertyPath(property));
        }
    }
    return { updates, held };
}

// Project each owner into fragment coordinates. Its property history still
// belongs to the document, including intermediate proposals outside this slice.
function fragmentFormats(deletion: IDocumentDeleteRevision, history: IDocumentBody) {
    const formats: Record<string, IDocumentFormatRevision> = Object.create(null);
    for (const { revisionId, ...span } of deletion.sourceFormats ?? []) {
        const owner = history.revisions?.[revisionId];
        if (owner?.kind !== 'format') continue;
        formats[revisionId] ??= { ...owner, spans: [] };
        formats[revisionId].spans.push(span);
    }
    return formats;
}

function decideDeletedFormat(
    deletion: IDocumentDeleteRevision,
    revisionId: string,
    reject: boolean,
    retired: ReadonlySet<string>,
    history: IDocumentBody
): IDocumentDeleteRevision {
    const { sourceFormats } = deletion;
    if (!sourceFormats?.some((part) => retired.has(part.revisionId))) return deletion;

    const updated = { ...deletion };
    const formats = fragmentFormats(deletion, history);
    const target = formats[revisionId];
    const changes: IDocumentRevisionUpdate[] = [{ revisionId, revision: null }];
    if (target) {
        const fragment = { ...deletion.fragment, revisions: formats };
        const actions = decideCompetingTextFormats(fragment, revisionId, target, reject, changes, { history }) ??
            (reject ? restoreFormatActions(fragment, target) : []);
        if (actions.length) updated.fragment = textXApply(Tools.deepClone(deletion.fragment), actions);
    }

    const remaining = sourceFormats.filter((part) =>
        !retired.has(part.revisionId) && !changes.some((change) => change.revisionId === part.revisionId));
    for (const change of changes) {
        const peer = change.revision;
        if (peer?.kind !== 'format' || retired.has(change.revisionId)) continue;
        for (const span of peer.spans) {
            const part = { ...span, revisionId: change.revisionId };
            if (!part.propertyKeys && peer.properties.length < formats[change.revisionId].properties.length) {
                part.propertyKeys = peer.properties.map(propertyPath);
            }
            remaining.push(part);
        }
    }
    if (remaining.length) {
        updated.sourceFormats = remaining;
        if (changes.length > 1) sortDeletedFormats(updated);
    } else {
        delete updated.sourceFormats;
    }
    return updated;
}

/** Reject only the recorded properties, preserving later edits to other formatting on the same text. */
export function restoreFormatActions(body: IDocumentBody, revision: IDocumentFormatRevision): TextXAction[] {
    if (revision.target === 'fieldCode') return rejectFieldCodeEdit(body, '', revision, []);
    if (isTableFormatRevision(revision)) return [];
    const ranges = revision.spans.map((span) => ({ ...span, properties: propertiesForSpan(revision, span) }));
    return formatActions(body, revision, ranges);
}

function formatActions(
    body: IDocumentBody,
    revision: IDocumentFormatRevision,
    ranges: Array<{ start: number; end: number; properties: Property[] }>
): TextXAction[] {
    const actions: TextXAction[] = [];
    let offset = 0;
    for (const { start, end, properties } of ranges) {
        if (offset < start) actions.push({ t: TextXActionType.RETAIN, len: start - offset });
        const update: IDocumentBody = { dataStream: '' };
        if (revision.target === 'blockSetting') {
            const { key, before, after } = revision.properties[0];
            if ((key === 'language' || key === 'backgroundColor') &&
                (body.blockSettings?.find((entry) => entry.startIndex === start && entry.key === key)?.value ?? undefined) === after) {
                update.blockSettings = [{ startIndex: 0, key, value: typeof before === 'string' ? before : null }];
            }
        } else if (revision.target === 'textRun') {
            const runs: ITextRun[] = [];
            visitRuns(getTextRunSlice(body, start, end, false) ?? [], [], end - start, (st, ed, run) => {
                const style = restoreProperties(runStyle(run), properties);
                if (style.ts !== undefined || style.sId !== undefined) runs.push({ ...style, st, ed });
            });
            update.textRuns = runs;
        } else if (revision.target === 'paragraph') {
            update.paragraphs = segmentItems(body.paragraphs, start, end)?.map((p) =>
                restoreProperties(bag(p), revision.properties) as unknown as IParagraph);
            Reflect.set(update, RESTORE_INSERTED_PARAGRAPH_IDS, true);
        } else {
            update.sectionBreaks = segmentItems(body.sectionBreaks, start, end)?.map((s) => restoreProperties(bag(s), revision.properties) as unknown as ISectionBreak);
        }
        actions.push({ t: TextXActionType.RETAIN, len: end - start, body: update, coverType: UpdateDocsAttributeType.REPLACE });
        offset = end;
    }
    return actions;
}
