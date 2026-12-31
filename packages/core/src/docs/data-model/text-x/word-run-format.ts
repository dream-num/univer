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
    IDocumentFormatRevision,
    IDocumentRevisionAuthor,
    IDocumentRevisionSpan,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { captureFormatChanges, propertiesForSpan, sameProperty } from './format-revision';
import { appendRevisionUpdates, captureDocumentRevisionAnchors } from './revision-update';

type Properties = IDocumentFormatRevision['properties'];
type Piece = IDocumentRevisionSpan & { properties: Properties; owner?: string };

/** A Word run has a single previous property set and a single reviewer. */
function previousProperties(earlier: Properties, later: Properties) {
    const properties = earlier.map((property) => ({ ...property }));
    const reset: Properties = [];
    let overwrites = false;
    for (const change of later) {
        const index = properties.findIndex((p) => sameProperty(p, change));
        if (index < 0) {
            properties.push(change);
            continue;
        }
        const old = properties[index];
        if (!Tools.diffValue(old.after, change.before)) return;
        overwrites = true;
        if (Tools.diffValue(old.before, change.after)) {
            properties.splice(index, 1);
            reset.push(change);
        } else if (change.after === undefined) {
            delete old.after;
        } else {
            old.after = change.after;
        }
    }
    return { properties, reset, overwrites };
}

/** Use the newer ownership rule only for unambiguous runs. Threads and captured deletions keep their anchors. */
export function trackWordRunFormatting(body: IDocumentBody, actions: TextXAction[], author: IDocumentRevisionAuthor, date: string, createId: () => string, replied: ReadonlySet<string>): TextXAction[] | undefined {
    if (!body.revisions || !author.id) return;
    const protectedIds = new Set(replied);
    const moved: IDocumentRevisionSpan[] = [];
    const owners: Array<{ id: string; revision: IDocumentFormatRevision } & IDocumentRevisionSpan> = [];
    for (const [id, revision] of Object.entries(body.revisions)) {
        if ('at' in revision) revision.sourceFormats?.forEach((part) => protectedIds.add(part.revisionId));
        if (revision.kind === 'insert' && revision.moveId) {
            moved.push(...revision.spans);
        }
        if (revision.kind !== 'format' || revision.target !== 'textRun') continue;
        for (const p of revision.properties) {
            if (p.previousRevisionId) {
                protectedIds.add(id);
                protectedIds.add(p.previousRevisionId);
            }
        }
        for (const span of revision.spans) owners.push({ id, revision: { ...revision, properties: propertiesForSpan(revision, span) }, ...span });
    }
    if (!owners.some((owner) => owner.revision.author.id !== author.id)) return;
    owners.sort((a, b) => a.start - b.start);
    const changes: Piece[] = [];
    let offset = 0;
    for (const action of actions) {
        if (action.t !== TextXActionType.RETAIN || !Number.isSafeInteger(action.len) || action.len < 0 || action.rangeUpdates || action.revisionUpdates) return;
        if (action.body) {
            if (!action.body.textRuns || Object.keys(action.body).some((k) => k !== 'dataStream' && k !== 'textRuns')) return;
            for (const change of captureFormatChanges(body, action, offset, offset)) changes.push({ ...change.spans[0], properties: change.properties });
        }
        offset += action.len;
    }
    const pieces: Piece[] = [];
    const cuts = new Map<string, IDocumentRevisionSpan[]>();
    const resets = new Map<string, IDocumentRevisionUpdate[]>();
    let overlapsOtherAuthor = false;
    function append(start: number, end: number, properties: Properties, owner?: string): void {
        if (start >= end || !properties.length) return;
        const last = pieces[pieces.length - 1];
        // A concurrent acceptance may change the baseline of just this owner's range.
        if (last?.end === start && last.owner === owner && Tools.diffValue(last.properties, properties)) {
            last.end = end;
        } else {
            pieces.push({ start, end, properties, owner });
        }
    }
    let first = 0;
    for (const change of changes) {
        while (first < owners.length && owners[first].end <= change.start) first++;
        let at = change.start;
        for (let i = first; i < owners.length && owners[i].start < change.end; i++) {
            const owner = owners[i];
            const start = Math.max(owner.start, change.start);
            const end = Math.min(owner.end, change.end);
            if (end <= start) continue;
            // A move and its earlier formatting remain independently reviewable.
            // Keep the predecessor chain instead of replacing the first author's ID.
            if (start < at || protectedIds.has(owner.id) || moved.some((span) => span.start < end && start < span.end)) {
                return;
            }
            const merged = previousProperties(owner.revision.properties, change.properties);
            if (!merged) return;
            const { properties, reset, overwrites } = merged;
            // Returning to the original value withdraws the old proposal locally.
            // Preserve the writer's intent for OT without creating a second card.
            if (reset.length) {
                const pending = resets.get(owner.id) ?? [];
                pending.push({
                    revisionId: `${owner.id}:reset:${start}`,
                    revision: {
                        kind: 'format',
                        target: 'textRun',
                        author,
                        date,
                        properties: reset,
                        spans: [{ start, end }],
                    },
                });
                resets.set(owner.id, pending);
            }
            append(at, start, change.properties);
            append(start, end, properties, overwrites ? owner.id : undefined);
            const spans = cuts.get(owner.id) ?? [];
            spans.push({ start, end });
            cuts.set(owner.id, spans);
            if (owner.revision.author.id !== author.id) overlapsOtherAuthor = true;
            at = end;
        }
        append(at, change.end, change.properties);
    }
    if (!overlapsOtherAuthor) return;
    const updates: IDocumentRevisionUpdate[] = [];
    for (const [id, removed] of cuts) {
        const revision = body.revisions[id] as IDocumentFormatRevision;
        const spans: IDocumentRevisionSpan[] = [];
        let i = 0;
        for (const span of revision.spans) {
            let at = span.start;
            while (i < removed.length && removed[i].start < span.end) {
                const cut = removed[i++];
                if (cut.start > at) spans.push({ ...span, start: at, end: cut.start });
                at = cut.end;
            }
            if (at < span.end) spans.push({ ...span, start: at });
        }
        const formatResets = resets.get(id);
        updates.push({
            revisionId: id,
            revision: spans.length ? { ...revision, spans } : null,
            ...(formatResets && { formatResets }),
        });
    }
    const used = new Set(Object.keys(body.revisions));
    for (const { start, end, properties } of pieces) {
        const id = createId();
        if (!id || used.has(id)) throw new Error('Duplicate format revision identity.');
        used.add(id);
        updates.push({ revisionId: id, revision: { kind: 'format', target: 'textRun', author, date, properties, spans: [{ start, end }] } });
    }
    return captureDocumentRevisionAnchors(body, appendRevisionUpdates(actions, updates));
}
