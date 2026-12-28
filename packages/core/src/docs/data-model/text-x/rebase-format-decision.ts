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
import {
    decideCompetingTextFormats,
    decideTextFormat,
    followsFormat,
    mergeFormatDecisionRuns,
    propertiesForSpan,
    restoreFormatActions,
    sameProperty,
} from './format-revision';
import { appendRevisionUpdates, getRevisionUpdates, withoutRevisionUpdates } from './revision-update';
import { getTextRunSlice } from './utils';

function overlaps(a: IDocumentFormatRevision, b: IDocumentFormatRevision) {
    return a.spans.some((left) => b.spans.some((right) => left.start < right.end && right.start < left.end));
}

function originalFormat(
    updates: IDocumentRevisionUpdate[],
    actions: TextXAction[],
    peers: IDocumentRevisionUpdate[],
    peerActions: TextXAction[]
): IDocumentFormatRevision | undefined {
    const [change, ...dependencies] = updates;
    if (!change.decision || change.compoundDecision) return;
    if (dependencies.some((u) => u.revisionId !== peers[0].revisionId)) {
        // One edit can create adjacent proposals with different predecessors.
        // Carry an independent sibling only if the peer cannot change its spans.
        const linked = dependencies.some((u) => u.revisionId === peers[0].revisionId);
        const peer = getRevisionUpdates(peerActions, true).find((u) => u.revisionId === peers[0].revisionId)?.revision;
        if (peer?.kind !== 'format') return;
        const touched = new Set(peers.slice(1).map((u) => u.revisionId));
        for (const { revisionId, revision } of change.decisionDependencies ?? []) {
            if (revision?.kind !== 'format' || revision.target !== 'textRun' || revision.source) return;
            if (touched.has(revisionId)) return;
            if (!linked && overlaps(revision, peer)) return;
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

// Either rejection can uncover a third author's format. Choose the visible
// value for each overlap exactly as a fresh decision on the committed runs would.
function rebaseCompetingRejection(
    body: IDocumentBody,
    own: IDocumentRevisionUpdate,
    peer: IDocumentRevisionUpdate,
    revision: IDocumentFormatRevision,
    retiredBy?: IDocumentFormatRevision
) {
    if (!own.formatPeers && !peer.formatPeers) return;
    const revisions: Record<string, IDocumentFormatRevision> = Object.create(null);
    for (const item of [...own.formatPeers ?? [], ...peer.formatPeers ?? []]) {
        if (item.revisionId === own.revisionId || item.revisionId === peer.revisionId) continue;
        if (item.revision?.kind === 'format') revisions[item.revisionId] = item.revision;
    }
    // A reset retired by the other rejection now has the original baseline.
    // Only a remaining competitor may replace its value.
    let projected = revision;
    if (retiredBy) {
        const properties: IDocumentFormatRevision['properties'] = [];
        for (const property of revision.properties) {
            const previous = retiredBy.properties.find((p) => sameProperty(p, property));
            if (!previous) return;
            properties.push({ ...previous, after: property.after });
        }
        projected = { ...revision, properties };
    }
    const change: IDocumentRevisionUpdate = { revisionId: own.revisionId, revision: null, decision: 'reject' };
    const actions = decideCompetingTextFormats({ ...body, revisions }, own.revisionId, projected, true, [change]);
    if (actions) return { actions, formatPeers: change.formatPeers };
}

// Replay dependent edits in commit order. The inverse entries already carry
// the affected proposals, including predecessors retired by the first vote.
export function rebaseFollowingDecision(
    first: TextXAction[],
    second: TextXAction[],
    own: IDocumentRevisionUpdate,
    peer: IDocumentRevisionUpdate[]
) {
    const other = peer[0];
    if (!own.decision || !other.decision || own.compoundDecision || other.compoundDecision) return;
    // An acceptance with a run edit resolves concurrent alternatives, not
    // just a predecessor chain. It needs the competing-format transform.
    if (own.decision === 'accept' && first.some((a) => a.t === TextXActionType.RETAIN && a.body)) return;
    if (other.decision === 'accept' && second.some((a) => a.t === TextXActionType.RETAIN && a.body)) return;
    const revisions: Record<string, IDocumentFormatRevision> = Object.create(null);
    const body: IDocumentBody = { dataStream: '', textRuns: [], revisions };
    for (const action of [first, second]) {
        for (const { revisionId, revision } of getRevisionUpdates(action, true)) {
            if (revision?.kind !== 'format' || revision.target !== 'textRun' || revision.source) return;
            revisions[revisionId] = revision;
        }
    }
    const { revisionId, decision } = own;
    const current = revisions[revisionId];
    const previous = revisions[other.revisionId];
    if (!current || !previous || !overlaps(current, previous)) return;
    const related = current.properties.some((p) => followsFormat(body, other.revisionId, p)) ||
        previous.properties.some((p) => followsFormat(body, revisionId, p));
    if (!related) return;
    for (const candidate of [...own.formatPeers ?? [], ...other.formatPeers ?? []]) {
        if (!revisions[candidate.revisionId]) return;
    }
    for (const { revisionId, revision } of peer) {
        if (revision?.kind === 'format') revisions[revisionId] = revision;
        else delete revisions[revisionId];
    }
    const revision = revisions[revisionId];
    if (!revision || !projectRuns(body, first, 'oldBody') || !projectRuns(body, second, 'body')) return;
    const change: IDocumentRevisionUpdate = { revisionId, revision: null, decision };
    const updates = [change];
    const reject = decision === 'reject';
    const actions = decideTextFormat(body, revisionId, revision, reject, updates) ??
        (reject ? restoreFormatActions(body, revision) : []);
    if (!updateDecisionRuns(body, actions, revision, change, undefined)) return;
    const dependencies = updates.slice(1).map(({ revisionId }) => ({ revisionId, revision: revisions[revisionId] }));
    if (dependencies.length) change.decisionDependencies = dependencies;
    return appendRevisionUpdates(actions, updates, [{ revisionId, revision }, ...dependencies]);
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
    const original = originalFormat(own, first, peers, second);
    const other = originalFormat(peers, second, own, first);
    if (!original || !other || !overlaps(original, other)) return;
    const pending = peers.find((u) => u.revisionId === revisionId);
    const body: IDocumentBody = { dataStream: '', textRuns: [] };
    if (!projectRuns(body, first, 'oldBody') || !projectRuns(body, second, 'body')) return;

    const retired = pending?.revision === null && peers[0].decision === 'reject' &&
        original.properties.every((p) => p.previousRevisionId === peers[0].revisionId);
    const revision = retired ? original : pending ? pending.revision : original;
    if (revision?.kind !== 'format') return;

    if (decision === 'reject' && peers[0].decision === 'reject') {
        const projected = rebaseCompetingRejection(body, own[0], peers[0], revision, retired ? other : undefined);
        if (projected) {
            if (!updateDecisionRuns(body, projected.actions, revision, own[0], undefined)) return;
            return appendFormatDecision(projected.actions, own, revision, peers[0].revisionId, projected.formatPeers);
        }
    }
    if (retired) return appendFormatDecision([], own, original, peers[0].revisionId);
    const shared = revision.properties.some((p) => other.properties.some((q) => sameProperty(p, q)));
    const replayRuns = !shared || (!pending && canReplayDecision(revisionId, revision, other));
    // A decision without a run edit leaves the original slices and their inverse intact.
    if (replayRuns && !second.some((action) => action.t === TextXActionType.RETAIN && action.body)) {
        return appendFormatDecision(withoutRevisionUpdates(first), own, revision, peers[0].revisionId);
    }
    // For two competing accepts the first committed value owns the overlap.
    let actions: TextXAction[] = [];
    if (replayRuns || (decision === 'accept' && priority && peers[0].decision === 'accept')) {
        actions = Tools.deepClone(withoutRevisionUpdates(first));
    } else if (decision === 'reject') {
        actions = restoreFormatActions(body, revision);
    }
    if (!updateDecisionRuns(body, actions, revision, own[0], replayRuns ? other : undefined)) return;
    return appendFormatDecision(actions, own, revision, peers[0].revisionId);
}

function updateDecisionRuns(
    body: IDocumentBody,
    actions: TextXAction[],
    revision: IDocumentFormatRevision,
    { revisionId, decision }: IDocumentRevisionUpdate,
    replayAgainst: IDocumentFormatRevision | undefined
): boolean {
    let offset = 0;
    for (const action of actions) {
        if (action.t !== TextXActionType.RETAIN) return false;
        if (action.body) {
            const runs = getTextRunSlice(body, offset, offset + action.len);
            if (replayAgainst && action.body.textRuns) {
                const span = revision.spans.find((s) => s.start <= offset && offset < s.end);
                if (!span) return false;
                const properties = propertiesForSpan(revision, span);
                // A later suggestion with multiple predecessors has no unique
                // owner. Only restore the baseline for an explicit link.
                const linked = properties.filter((p) => replayAgainst.properties.some((q) =>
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
    return true;
}

function appendFormatDecision(
    actions: TextXAction[],
    own: IDocumentRevisionUpdate[],
    revision: IDocumentFormatRevision,
    peerId: string,
    candidates = own[0].formatPeers
) {
    const { revisionId, decision } = own[0];
    // A decision may retire several proposals. Keep its remaining dependencies
    // and their inverse in sync when the peer has already decided one of them.
    const remaining = own.slice(1).filter((u) => u.revisionId !== peerId);
    const dependencies = own[0].decisionDependencies?.filter((u) => u.revisionId !== peerId) ?? [];
    const change: IDocumentRevisionUpdate = { revisionId, revision: null, decision };
    const alternatives = candidates?.filter((u) => u.revisionId !== peerId);
    if (alternatives?.length) change.formatPeers = alternatives;
    if (dependencies.length) change.decisionDependencies = dependencies;
    return appendRevisionUpdates(actions, [change, ...remaining], [{ revisionId, revision }, ...dependencies]);
}
