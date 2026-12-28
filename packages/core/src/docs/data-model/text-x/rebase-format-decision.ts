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

import type { IDocumentBody, IDocumentFormatRevision } from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { Tools } from '../../../shared/tools';
import { TextXActionType } from './action-types';
import { updateAttribute } from './apply-utils/update-apply';
import { mergeFormatDecisionRuns, propertiesForSpan, restoreFormatActions, sameProperty } from './format-revision';
import { appendRevisionUpdates, getRevisionUpdates, withoutRevisionUpdates } from './revision-update';
import { getTextRunSlice } from './utils';

function originalFormat(
    updates: IDocumentRevisionUpdate[],
    actions: TextXAction[],
    peers: IDocumentRevisionUpdate[]
): IDocumentFormatRevision | undefined {
    const [change, ...dependencies] = updates;
    if (!change.decision || change.compoundDecision) return;
    if (dependencies.some((u) => u.revisionId !== peers[0].revisionId)) {
        // Only carry unrelated text formats through a decision on a dependency.
        // Concurrent edits to the same dependent revision need fresh ranges.
        if (!dependencies.some((u) => u.revisionId === peers[0].revisionId)) return;
        const touched = new Set(peers.slice(1).map((u) => u.revisionId));
        for (const { revisionId, revision } of change.decisionDependencies ?? []) {
            if (revision?.kind !== 'format' || revision.target !== 'textRun' || revision.source) return;
            if (touched.has(revisionId)) return;
        }
    }
    const original = getRevisionUpdates(actions, true).find((u) => u.revisionId === change.revisionId)?.revision;
    if (original?.kind === 'format' && original.target === 'textRun' && !original.source) return original;
}

// Project only the affected run slices. No document text or full snapshot is needed.
function projectRuns(body: IDocumentBody, actions: TextXAction[], direction: 'body' | 'oldBody'): boolean {
    let offset = 0;
    for (const action of actions) {
        if (action.t !== TextXActionType.RETAIN || action.rangeUpdates || action.revisionAnchors) return false;
        if (action.body) {
            const slice = action[direction];
            if (action.coverType !== UpdateDocsAttributeType.REPLACE || !slice?.textRuns ||
                Object.keys(action.body).some((key) => key !== 'dataStream' && key !== 'textRuns')) {
                return false;
            }
            updateAttribute(body, Tools.deepClone(slice), action.len, offset, action.coverType);
        }
        offset += action.len;
    }
    return true;
}

// A later change to one attribute does not own the run boundaries of other
// attributes. A competing proposal or a trimmed revision needs fresh ranges.
function canReplayDecision(
    revisionId: string,
    revision: IDocumentFormatRevision,
    other: IDocumentFormatRevision
) {
    return revision.properties.every((p) => other.properties.every((q) =>
        !sameProperty(p, q) || q.previousRevisionId === revisionId ||
        (!q.previousRevisionId && Tools.diffValue(p.after, q.before))));
}

// A format decision writes complete runs, even when it decides just one property.
// Replay that intent on the peer's runs, including the inverse required by the server.
export function rebaseTextFormatDecision(
    first: TextXAction[],
    second: TextXAction[],
    priority: boolean
): TextXAction[] | undefined {
    const own = getRevisionUpdates(first);
    const peers = getRevisionUpdates(second);
    const { revisionId, decision } = own[0];
    const original = originalFormat(own, first, peers);
    const other = originalFormat(peers, second, own);
    if (!original || !other || !original.spans.some((a) => other.spans.some((b) => a.start < b.end && b.start < a.end))) {
        return;
    }
    const pending = peers.find((u) => u.revisionId === revisionId);
    const revision = pending ? pending.revision : original;
    if (revision?.kind !== 'format') return;

    const body: IDocumentBody = { dataStream: '', textRuns: [] };
    if (!projectRuns(body, first, 'oldBody') || !projectRuns(body, second, 'body')) return;
    const shared = revision.properties.some((p) => other.properties.some((q) => sameProperty(p, q)));
    const replayRuns = !shared || (!pending && canReplayDecision(revisionId, revision, other));
    // For two competing accepts the first committed value owns the overlap.
    let actions: TextXAction[] = [];
    if (replayRuns || (decision === 'accept' && priority && peers[0].decision === 'accept')) {
        actions = Tools.deepClone(withoutRevisionUpdates(first));
    } else if (decision === 'reject') {
        actions = restoreFormatActions(body, revision);
    }
    let offset = 0;
    for (const action of actions) {
        if (action.t !== TextXActionType.RETAIN) return;
        if (action.body) {
            const runs = getTextRunSlice(body, offset, offset + action.len);
            if (replayRuns && action.body.textRuns) {
                const span = revision.spans.find((s) => s.start <= offset && offset < s.end);
                if (!span) return;
                const properties = propertiesForSpan(revision, span);
                // A later suggestion with multiple predecessors has no unique
                // owner. Only restore the baseline for an explicit link.
                const linked = properties.filter((p) => other.properties.some((q) =>
                    q.previousRevisionId === revisionId && sameProperty(p, q)));
                const independent = properties.filter((p) => !linked.includes(p));
                action.body.textRuns = mergeFormatDecisionRuns(
                    runs ?? [],
                    action,
                    independent,
                    decision === 'reject' ? linked : []
                );
            }
            action.oldBody = { dataStream: '', textRuns: runs };
        }
        offset += action.len;
    }
    return appendFormatDecision(actions, own, revision, peers[0].revisionId);
}

function appendFormatDecision(
    actions: TextXAction[],
    own: IDocumentRevisionUpdate[],
    revision: IDocumentFormatRevision,
    peerId: string
) {
    const { revisionId, decision } = own[0];
    // A decision may retire several proposals. Keep its remaining dependencies
    // and their inverse in sync when the peer has already decided one of them.
    const remaining = own.slice(1).filter((u) => u.revisionId !== peerId);
    const dependencies = own[0].decisionDependencies?.filter((u) => u.revisionId !== peerId) ?? [];
    const change: IDocumentRevisionUpdate = { revisionId, revision: null, decision };
    if (dependencies.length) change.decisionDependencies = dependencies;
    return appendRevisionUpdates(actions, [change, ...remaining], [{ revisionId, revision }, ...dependencies]);
}
