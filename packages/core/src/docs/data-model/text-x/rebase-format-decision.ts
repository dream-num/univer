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
    peerId: string
): IDocumentFormatRevision | undefined {
    const [change, ...dependencies] = updates;
    if (!change.decision || change.compoundDecision || dependencies.some((u) => u.revisionId !== peerId)) return;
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
function canReplayRejection(
    revisionId: string,
    revision: IDocumentFormatRevision,
    other: IDocumentFormatRevision
) {
    return revision.properties.every((p) => other.properties.every((q) =>
        !sameProperty(p, q) || q.previousRevisionId === revisionId));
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
    const original = originalFormat(own, first, peers[0].revisionId);
    const other = originalFormat(peers, second, revisionId);
    if (!original || !other || !original.spans.some((a) => other.spans.some((b) => a.start < b.end && b.start < a.end))) {
        return;
    }
    const pending = peers.find((u) => u.revisionId === revisionId);
    const revision = pending ? pending.revision : original;
    if (revision?.kind !== 'format') return;

    const body: IDocumentBody = { dataStream: '', textRuns: [] };
    if (!projectRuns(body, first, 'oldBody') || !projectRuns(body, second, 'body')) return;
    const shared = revision.properties.filter((p) => other.properties.some((q) => sameProperty(p, q)));
    const replayRuns = !shared.length ||
        (decision === 'reject' && !pending && canReplayRejection(revisionId, revision, other));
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
                const independent = properties.filter((p) => !shared.includes(p));
                const restore = properties.filter((p) => shared.includes(p));
                action.body.textRuns = mergeFormatDecisionRuns(
                    runs ?? [],
                    action.body.textRuns,
                    action.len,
                    independent,
                    restore
                );
            }
            action.oldBody = { dataStream: '', textRuns: runs };
        }
        offset += action.len;
    }
    return appendRevisionUpdates(actions, [{ revisionId, revision: null, decision }], [{ revisionId, revision }]);
}
