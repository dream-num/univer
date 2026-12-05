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

import type { IDocumentDeleteRevision, IDocumentRevisionSpan } from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { textXApply } from './apply';
import { revisionPositionMap } from './revision-update';

type ICaptured = NonNullable<IDocumentRevisionUpdate['captured']>[number];

export class DocumentRevisionConflictError extends Error {}

interface IEditRun {
    start: number;
    end: number;
    result: number;
    deleted: boolean;
}

function editRuns(actions: TextXAction[], captured: ICaptured[]): IEditRun[] {
    const runs: IEditRun[] = [];
    let start = 0;
    let result = 0;
    for (const action of actions) {
        if (action.t === TextXActionType.INSERT) {
            if (action.len && captured[0].start < start && start < captured[captured.length - 1].end) {
                throw new DocumentRevisionConflictError('The deletion contains concurrent inserted text. Refresh before submitting it.');
            }
            result += action.len;
        } else if (action.len) {
            const deleted = action.t === TextXActionType.DELETE;
            runs.push({ start, end: start + action.len, result, deleted });
            start += action.len;
            if (!deleted) result += action.len;
        }
    }
    runs.push({ start, end: Number.POSITIVE_INFINITY, result, deleted: false });
    return runs;
}

function applyCuts(revision: IDocumentDeleteRevision, cuts: IDocumentRevisionSpan[]): IDocumentDeleteRevision | null {
    const actions: TextXAction[] = [];
    let cursor = 0;
    for (const cut of cuts) {
        if (cursor < cut.start) actions.push({ t: TextXActionType.RETAIN, len: cut.start - cursor });
        actions.push({ t: TextXActionType.DELETE, len: cut.end - cut.start });
        cursor = cut.end;
    }
    const fragment = textXApply(Tools.deepClone(revision.fragment), actions);
    if (!fragment.dataStream.length) return null;
    const updated = { ...revision, fragment };
    for (const key of ['sourceSpans', 'sourceFormats'] as const) {
        if (!revision[key]) continue;
        const map = revisionPositionMap(actions);
        const spans = revision[key].flatMap((span) => {
            const moved = map({ kind: 'insert', author: revision.author, spans: [span] });
            return 'spans' in moved ? moved.spans.map((part) => ({ ...part, revisionId: span.revisionId })) : [];
        });
        if (spans.length) updated[key] = spans;
        else delete updated[key];
    }
    return updated;
}

/** Transform the actual captured character ranges, including gaps left by an author's
 * own withdrawn text. A common-source character may have at most one pending tombstone.
 */
export function rebaseCapturedDeletion(update: IDocumentRevisionUpdate, actions: TextXAction[], first: boolean): { update: IDocumentRevisionUpdate; clipped: boolean } {
    const revision = update.revision;
    if (!revision || !('at' in revision) || !update.captured?.length) return { update, clipped: false };
    const runs = editRuns(actions, update.captured);
    const cuts: IDocumentRevisionSpan[] = [];
    const moved: ICaptured[] = [];
    let removed = 0;
    let firstSource: number | undefined;
    let runIndex = 0;
    for (const source of update.captured) {
        while (runs[runIndex].end <= source.start) runIndex++;
        for (let index = runIndex; index < runs.length && runs[index].start < source.end; index++) {
            const run = runs[index];
            const start = Math.max(source.start, run.start);
            const end = Math.min(source.end, run.end);
            if (start >= end) continue;
            const fragmentStart = source.fragmentStart + start - source.start;
            if (run.deleted) {
                if (!first) {
                    const last = cuts[cuts.length - 1];
                    if (last?.end === fragmentStart) last.end += end - start;
                    else cuts.push({ start: fragmentStart, end: fragmentStart + end - start });
                    removed += end - start;
                }
            } else {
                const resultStart = run.result + start - run.start;
                firstSource ??= start;
                moved.push({ start: resultStart, end: resultStart + end - start, fragmentStart: fragmentStart - removed });
            }
        }
    }
    if (cuts.some((cut) => cut.start > 0 && cut.end < revision.fragment.dataStream.length)) {
        throw new DocumentRevisionConflictError('Overlapping deletions split this revision. Refresh before submitting it.');
    }
    const next = cuts.length ? applyCuts(revision, cuts) : revision;
    if (next && cuts.length && firstSource !== undefined) next.order = firstSource;
    return { update: { ...update, captured: moved, revision: next }, clipped: cuts.length > 0 };
}
