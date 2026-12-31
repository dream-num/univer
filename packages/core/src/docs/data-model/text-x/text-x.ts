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

import type { ITextRange } from '../../../sheets/typedef';
import type { ICustomRange, IDocumentBody } from '../../../types/interfaces/i-document-data';
import type { IDeleteAction, IDocumentRevisionUpdate, IInsertAction, IRetainAction, TextXAction } from './action-types';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { Tools } from '../../../shared/tools';
import { CustomDecorationType, CustomRangeType } from '../../../types/interfaces/i-document-data';
import { isManagedBookmark } from '../../bookmark-id';
import { DataStreamTreeTokenType } from '../types';
import { ActionIterator } from './action-iterator';
import { PRESERVE_INSERTED_PARAGRAPH_IDS, TextXActionType } from './action-types';
import { textXApply } from './apply';
import {
    normalizeInsertedParagraphIdsForDocument,
    normalizeInsertedSectionIdsForDocument,
    RESTORE_INSERTED_PARAGRAPH_IDS,
} from './apply-utils/common';
import {
    appendRangeUpdates,
    composeRangeUpdate,
    dropRemovedRangeAnchors,
    getChangedPropertyPaths,
    getRangeUpdates,
    moveRangeUpdates,
    reconcileRangeUpdates,
    transformRangeUpdate,
    withoutRangeUpdates,
} from './custom-range-update';
import { isRecordedSplit, preserveConcurrentBreaks, replayParagraphSplits } from './paragraph-split-revision';
import {
    competingDeletionSplits,
    DocumentRevisionConflictError,
    mergeDeletionSplits,
    rebaseCapturedDeletion,
    rebaseDeletionSources,
    splitDeletionAtInput,
    splitDeletionHistory,
} from './rebase-deletion';
import { rebaseTextFormatDecision } from './rebase-format-decision';
import { rebaseFormatEdit, replacesRejectedFormat } from './rebase-format-edit';
import {
    appendRevisionAnchors,
    appendRevisionUpdates,
    composeRevisionAnchors,
    expireRevisionDeleteBodies,
    getRevisionAnchors,
    getRevisionUpdates,
    hasRevisionUpdates,
    moveRevisionUpdates,
    revisionPositionMap,
    takeRevisionDeleteBody,
    transformRevisionAnchors,
    withoutRevisionUpdates,
} from './revision-update';
import { transformBody } from './transform-utils';
import { composeBody, getBodySlice, getBodySliceForTextXAction, isUselessRetainAction } from './utils';

// Field undo values refer to the input document, so they move through the peer edit.
function rebaseDecisionRanges(own: TextXAction[], peer: TextXAction[], transformed: TextXAction[]): void {
    const ranges = own.flatMap((action) => action.t === TextXActionType.RETAIN ? action.oldRangeUpdates ?? [] : []);
    if (!ranges.length) return;
    for (const action of transformed) {
        if (action.t === TextXActionType.RETAIN && action.rangeUpdates) {
            const ids = new Set(action.rangeUpdates.map((update) => update.rangeId));
            const previous = ranges.filter((update) => ids.has(update.rangeId));
            if (previous.length) action.oldRangeUpdates = moveRangeUpdates(previous, peer, true);
        }
    }
}

function onlyHasDataStream(body: IDocumentBody) {
    return Object.keys(body).length === 1;
}

/** A character inserted inside a concurrently moved word follows that word to the destination. */
function inputInsideMove(move: IDocumentRevisionUpdate[], input: IDocumentRevisionUpdate[], edits: TextXAction[], original: TextXAction[]) {
    if (move.length < 2 || input.length !== 1) return;
    const [entry] = input;
    const typed = entry.revision;
    if (typed?.kind !== 'insert' || typed.moveId || typed.spans.length !== 1 || entry.decision || entry.fragmentEdit) return;
    const source = move.find((item) => item.revision?.kind === 'delete');
    const destination = move.find((item) => item.revision?.kind === 'insert' && item.revision.moveId)?.revision;
    if (source?.revision?.kind !== 'delete' || !source.revision.moveId || !source.captured?.length ||
        destination?.kind !== 'insert' || destination.moveId !== source.revision.moveId || destination.spans.length !== source.captured.length) {
        return;
    }
    const [capture] = source.captured;
    const last = source.captured[source.captured.length - 1];
    const shift = destination.spans[0].start - capture.start;
    if (!source.captured.every((s, i) => s.start + shift === destination.spans[i].start && s.end + shift === destination.spans[i].end)) return;
    const [range] = typed.spans;
    const [at, insert] = edits;
    if (edits.length !== 2 || at.t !== TextXActionType.RETAIN || Object.keys(at).length !== 2 ||
        insert.t !== TextXActionType.INSERT || Object.entries(insert.body).some(([key, value]) =>
        key !== 'dataStream' && key !== 'textRuns' && value != null && !(Array.isArray(value) && !value.length)) ||
        Array.from(insert.body.dataStream).some((char) => char.charCodeAt(0) < 32) ||
        at.len !== range.start || range.end !== at.len + insert.len || at.len <= capture.start || at.len >= last.end ||
        capture.fragmentStart !== 0 || source.revision.fragment.dataStream.length !== last.fragmentStart + last.end - last.start ||
        move.some((item) => item.revisionId === entry.revisionId)) {
        return;
    }
    const start = at.len + shift;
    const revision = { ...typed, spans: [{ start, end: start + insert.len }] };
    const old = getRevisionUpdates(original, true);
    if (getRevisionAnchors(original).length || old.some((item) => item.revisionId !== entry.revisionId || item.revision !== null)) return;
    const relocated = appendRevisionUpdates([{ ...at, len: start }, insert], [{ ...entry, revision }], old.length ? old : undefined);
    const captured = source.captured.flatMap((s) => {
        if (s.end <= at.len) return [s];
        if (s.start >= at.len) return [{ ...s, start: s.start + insert.len, end: s.end + insert.len }];
        return [{ ...s, end: at.len }, { start: at.len + insert.len, end: s.end + insert.len, fragmentStart: s.fragmentStart + at.len - s.start }];
    });
    return { relocated, captured, sourceId: source.revisionId };
}

/** Undo the original author's insertion at its relocated span, and carry the bare move through history. */
function undoInputInsideMove(projected: IDocumentRevisionUpdate[], undoActions: TextXAction[]) {
    if (projected.length !== 3) return;
    const undo = getRevisionUpdates(undoActions);
    const old = getRevisionUpdates(undoActions, true);
    if (undo.length !== 1 || undo[0].revision !== null || undo[0].decision || old.length !== 1 || old[0].revisionId !== undo[0].revisionId) return;
    const input = projected.find((item) => item.revisionId === undo[0].revisionId);
    const source = projected.find((item) => item.revision?.kind === 'delete' && item.revision.moveId);
    const destination = projected.find((item) => item.revision?.kind === 'insert' && item.revision.moveId);
    if (input?.revision?.kind !== 'insert' || input.revision.moveId || input.revision.spans.length !== 1 ||
        source?.captured?.length !== 2 || !destination || source.revision?.moveId !== destination.revision?.moveId) {
        return;
    }
    const [leading, trailing] = source.captured;
    const [at, remove, extra] = withoutRevisionUpdates(undoActions);
    const [span] = input.revision.spans;
    if (!at || at.t !== TextXActionType.RETAIN || !remove || remove.t !== TextXActionType.DELETE || !remove.body || extra ||
        at.len !== leading.end || trailing.start !== at.len + remove.len || span.end - span.start !== remove.len ||
        old[0].revision?.kind !== 'insert' || old[0].revision.spans.length !== 1 || old[0].revision.spans[0].start !== at.len) {
        return;
    }
    const relocated = appendRevisionUpdates([{ ...at, len: span.start }, remove], undo, [input]);
    const captured = [{ ...leading, end: trailing.end - remove.len }];
    return { relocated, captured, sourceId: source.revisionId, inputId: input.revisionId };
}

/** A review of a comment reference changes just that discussion, even where multiple anchors overlap. */
function invertReviewComment(action: IRetainAction, ids: ReadonlySet<string> | undefined): IRetainAction | undefined {
    const decorations = action.body?.customDecorations;
    if (!ids?.size || !decorations?.length || action.coverType === UpdateDocsAttributeType.REPLACE ||
        Object.entries(action.body!).some(([key, value]) => value != null && key !== 'dataStream' && key !== 'customDecorations') ||
        decorations.some((item) => !ids.has(item.id)) || !action.oldBody) {
        return;
    }
    const previous = action.oldBody.customDecorations ?? [];
    const affected = new Set(decorations.map((item) => item.id));
    const undo = decorations.flatMap((item) => item.type === CustomDecorationType.DELETED
        ? previous.filter((old) => old.id === item.id)
        : [{ ...item, type: CustomDecorationType.DELETED }]);
    return {
        t: TextXActionType.RETAIN,
        len: action.len,
        body: { dataStream: '', customDecorations: undo },
        oldBody: { dataStream: '', customDecorations: [...previous.filter((item) => !affected.has(item.id)), ...decorations.filter((item) => item.type !== CustomDecorationType.DELETED)] },
    };
}

/** A split updates one deletion and creates siblings. Resolve overlapping edits before either half can be applied. */
function touchesSplitDeletion(updates: IDocumentRevisionUpdate[], peers: IDocumentRevisionUpdate[]): boolean {
    if (!peers.length || !updates.some((item) => item.fragmentEdit)) return false;
    const touched = new Set(peers.map((peer) => peer.revisionId));
    return updates.some((item) => item.fragmentEdit && touched.has(item.revisionId));
}

function touchesDecisionSource(decision: IDocumentRevisionUpdate, peers: IDocumentRevisionUpdate[]): boolean {
    return peers.some(({ revision, captured, revisionId, decision: peerDecision }) => {
        if (captured && revision && 'at' in revision && revision.sourceSpans?.some((span) => span.revisionId === decision.revisionId)) return true;
        if (!peerDecision) return false;
        const original = decision.decisionDependencies?.find((dependent) => dependent.revisionId === revisionId)?.revision;
        return !!original && 'at' in original && !!original.sourceSpans?.some((span) => span.revisionId === decision.revisionId);
    });
}

function addCoveredSource(updates: IDocumentRevisionUpdate[], source: IDocumentRevisionUpdate, order?: string[]): void {
    const index = order ? updates.findIndex((item) => order.indexOf(item.revisionId) > order.indexOf(source.revisionId)) : -1;
    if (index < 0) updates.push(source);
    else updates.splice(index, 0, source);
}

function withdrawsSource(update: IDocumentRevisionUpdate, other: IDocumentRevisionUpdate[]): boolean {
    const revision = update.revision;
    return !!update.captured?.length && !!revision && 'at' in revision && !!revision.sourceSpans?.some((span) =>
        other.some((change) => change.revisionId === span.revisionId && !change.revision && !change.decision));
}

function rebaseCoveredInsertions(updates: IDocumentRevisionUpdate[], peers: IDocumentRevisionUpdate[]): void {
    for (const update of updates.filter((item) => item.coveredInsertions)) {
        if (!update.coveredInsertions) continue;
        const remaining = [];
        for (const source of update.coveredInsertions) {
            // Deciding the insertion removes it. Rejecting a holder restores visible inserted text.
            if (peers.some((peer) => peer.revisionId === source.revisionId ||
                (peer.decision === 'reject' && source.holders.includes(peer.revisionId)))) {
                continue;
            }
            const holders = source.holders.filter((id) => !peers.some((peer) => peer.revisionId === id && peer.decision === 'accept'));
            if (holders.length) {
                remaining.push({ ...source, holders });
            } else {
                addCoveredSource(updates, { revisionId: source.revisionId, revision: null }, update.coveredInsertionOrder);
                update.decisionDependencies = [...(update.decisionDependencies ?? [])];
                addCoveredSource(update.decisionDependencies, { revisionId: source.revisionId, revision: source.revision }, update.coveredInsertionOrder);
            }
        }
        if (remaining.length) {
            update.coveredInsertions = remaining;
        } else {
            delete update.coveredInsertions;
            delete update.coveredInsertionOrder;
        }
    }
}

function getValueRangeIds(actions: TextXAction[]): Set<string> {
    return new Set(actions.flatMap((action) => action.t !== TextXActionType.RETAIN && action.valueRangeId ? [action.valueRangeId] : []));
}

function withoutValueRangeMetadata(actions: TextXAction[], suppressed: Set<string>): TextXAction[] {
    return actions.map((action) => {
        if (!action.body?.customRanges?.some((range) => suppressed.has(range.rangeId))) {
            return action;
        }
        const body: IDocumentBody = { ...action.body, customRanges: action.body.customRanges.filter((range) => !suppressed.has(range.rangeId)) };
        if (!body.customRanges?.length) {
            delete body.customRanges;
        }
        return { ...action, body };
    });
}

function restoreComposedFieldRanges(inserted: TextXAction[], changes: TextXAction[], composed: TextXAction[]): TextXAction[] {
    const complete = new Map<string, number>();
    for (const actions of [inserted, changes]) {
        for (const action of actions) {
            if (action.t !== TextXActionType.INSERT) {
                continue;
            }
            for (const range of action.body.customRanges ?? []) {
                if (range.rangeType === CustomRangeType.FIELD &&
                    action.body.dataStream[range.startIndex] === DataStreamTreeTokenType.CUSTOM_RANGE_START &&
                    action.body.dataStream[range.endIndex] === DataStreamTreeTokenType.CUSTOM_RANGE_END) {
                    complete.set(range.rangeId, (complete.get(range.rangeId) ?? 0) + 1);
                }
            }
        }
    }
    if (!complete.size) {
        return composed;
    }
    const fragments = new Map<string, { range: ICustomRange; count: number; startToken: string; endToken: string }>();
    let offset = 0;
    for (const action of composed) {
        if (action.t === TextXActionType.INSERT) {
            for (const range of action.body.customRanges ?? []) {
                if (complete.get(range.rangeId) !== 1) {
                    continue;
                }
                const startIndex = offset + range.startIndex;
                const endIndex = offset + range.endIndex;
                const previous = fragments.get(range.rangeId);
                if (previous) {
                    previous.range.endIndex = endIndex;
                    previous.endToken = action.body.dataStream[range.endIndex];
                    previous.count++;
                } else {
                    fragments.set(range.rangeId, { range: { ...Tools.deepClone(range), startIndex, endIndex }, count: 1, startToken: action.body.dataStream[range.startIndex], endToken: action.body.dataStream[range.endIndex] });
                }
            }
        }
        if (action.t !== TextXActionType.DELETE) {
            offset += action.len;
        }
    }
    const restored = [...fragments.values()].filter((item) => item.count > 1 &&
        item.startToken === DataStreamTreeTokenType.CUSTOM_RANGE_START && item.endToken === DataStreamTreeTokenType.CUSTOM_RANGE_END);
    if (!restored.length) {
        return composed;
    }
    const updates = new Map(getRangeUpdates(composed).map((update) => [update.rangeId, update]));
    const ids = new Set(restored.map(({ range }) => range.rangeId));
    const pending = new Set(ids);
    const actions = composed.map((action) => {
        if (!action.body?.customRanges?.some((range) => ids.has(range.rangeId))) {
            return action;
        }
        // Keep the first fragment's position in the metadata array, then restore its bounds.
        const body = { ...action.body, customRanges: action.body.customRanges.filter((range) => !ids.has(range.rangeId) || pending.delete(range.rangeId)) };
        if (!body.customRanges.length) {
            Reflect.deleteProperty(body, 'customRanges');
        }
        return { ...action, body };
    });
    // A new field's delimiters can be split by its first result insertion.
    return appendRangeUpdates(actions, restored.map(({ range }) => updates.has(range.rangeId)
        ? composeRangeUpdate({ rangeId: range.rangeId, range }, updates.get(range.rangeId)!)
        : { rangeId: range.rangeId, range }));
}

function insertedAnchorPriority(first: TextXAction, second: TextXAction, priority: TPriority): boolean {
    if (first?.t !== TextXActionType.INSERT || second?.t !== TextXActionType.INSERT) {
        return priority === 'left';
    }
    const firstText = first.body.dataStream;
    const secondText = second.body.dataStream;
    if (firstText === secondText) {
        return priority === 'left';
    }
    // Restored delimiters enclose text typed at the collapsed boundary. Neither
    // side of a removed delimiter remains distinguishable as a text position.
    if (firstText === DataStreamTreeTokenType.CUSTOM_RANGE_START || secondText === DataStreamTreeTokenType.CUSTOM_RANGE_END) {
        return true;
    }
    if (firstText === DataStreamTreeTokenType.CUSTOM_RANGE_END || secondText === DataStreamTreeTokenType.CUSTOM_RANGE_START) {
        return false;
    }
    return priority === 'left';
}

function normalizeInsertActionParagraphIds(
    body: IDocumentBody,
    doc: IDocumentBody,
    currentIndex: number,
    reservedParagraphIds: Set<string>,
    actions: TextXAction[]
) {
    const splitsParagraph = normalizeInsertedParagraphIdsForDocument(doc.paragraphs, body.paragraphs, currentIndex, {
        freshenSplitParagraph: false,
        preserveExplicitParagraphIds: Boolean((body as IDocumentBody & Record<string, unknown>)[PRESERVE_INSERTED_PARAGRAPH_IDS]),
        reservedParagraphIds,
        dataStream: doc.dataStream,
    });
    // Concurrent inline input can move a paragraph-boundary insertion inside the
    // paragraph. Preserve its resolved identities instead of treating it as a split.
    if (body.paragraphs?.length && !splitsParagraph && !isRecordedSplit(body, getRevisionUpdates(actions))) {
        Reflect.set(body, PRESERVE_INSERTED_PARAGRAPH_IDS, true);
    }
}

export type TPriority = 'left' | 'right';

export class TextX {
    // static name = 'text-x';

    static id = 'text-x';

    static uri = 'https://github.com/dream-num/univer#text-x';

    static apply(doc: IDocumentBody, actions: TextXAction[]): IDocumentBody {
        expireRevisionDeleteBodies(doc);
        return textXApply(doc, doc.paragraphs && hasRevisionUpdates(actions) ? replayParagraphSplits(doc, actions) : actions);
    }

    // eslint-disable-next-line complexity
    static compose(thisActions: TextXAction[], otherActions: TextXAction[]): TextXAction[] {
        if (hasRevisionUpdates(thisActions) || hasRevisionUpdates(otherActions)) {
            if (!thisActions.length) return otherActions;
            if (!otherActions.length) return thisActions;
            const first = withoutRevisionUpdates(thisActions);
            const second = withoutRevisionUpdates(otherActions);
            const updates = new Map(moveRevisionUpdates(getRevisionUpdates(thisActions), second).map((update) => [update.revisionId, update]));
            for (const update of getRevisionUpdates(otherActions)) updates.set(update.revisionId, update);
            // A compound includes more than the competing decision. It must not be
            // elided as a duplicate single-target decision after a later rebase.
            const composed = appendRevisionUpdates(TextX.compose(first, second), Array.from(updates.values(), (update) => {
                if (!update.decision) return update;
                return { ...update, compoundDecision: true };
            }));
            return appendRevisionAnchors(composed, composeRevisionAnchors(thisActions, otherActions));
        }
        const thisUpdates = getRangeUpdates(thisActions);
        const otherUpdates = getRangeUpdates(otherActions);
        if (thisUpdates.length || otherUpdates.length) {
            const thisText = withoutRangeUpdates(thisActions);
            const otherText = withoutRangeUpdates(otherActions);
            const updates = new Map(moveRangeUpdates(thisUpdates, otherText).map((update) => [update.rangeId, update]));
            for (const update of otherUpdates) {
                updates.set(update.rangeId, composeRangeUpdate(updates.get(update.rangeId), update));
            }
            return restoreComposedFieldRanges(thisActions, otherActions, appendRangeUpdates(TextX.compose(thisText, otherText), Array.from(updates.values())));
        }
        const thisIter = new ActionIterator(thisActions);
        const otherIter = new ActionIterator(otherActions);

        const textX = new TextX();

        while (thisIter.hasNext() || otherIter.hasNext()) {
            if (otherIter.peekType() === TextXActionType.INSERT) {
                textX.push(otherIter.next());
            } else if (thisIter.peekType() === TextXActionType.DELETE) {
                textX.push(thisIter.next());
            } else {
                const length = Math.min(thisIter.peekLength(), otherIter.peekLength());
                const thisAction = thisIter.next(length);
                const otherAction = otherIter.next(length);

                if (thisAction.t === TextXActionType.INSERT && otherAction.t === TextXActionType.RETAIN) {
                    if (otherAction.body == null) {
                        textX.push(thisAction);
                    } else {
                        textX.push({
                            ...thisAction,
                            body: composeBody(thisAction.body, otherAction.body, otherAction.coverType),
                        });
                    }
                } else if (thisAction.t === TextXActionType.RETAIN && otherAction.t === TextXActionType.RETAIN) {
                    if (thisAction.body == null && otherAction.body == null) {
                        textX.push(thisAction.len !== Number.POSITIVE_INFINITY ? thisAction : otherAction); // or otherAction
                    } else if (thisAction.body && otherAction.body) {
                        const coverType = thisAction.coverType === UpdateDocsAttributeType.REPLACE || otherAction.coverType === UpdateDocsAttributeType.REPLACE
                            ? UpdateDocsAttributeType.REPLACE
                            : UpdateDocsAttributeType.COVER;

                        textX.push({
                            ...thisAction,
                            t: TextXActionType.RETAIN,
                            coverType,
                            body: composeBody(thisAction.body, otherAction.body, otherAction.coverType),
                        });
                    } else {
                        textX.push(thisAction.body ? thisAction : otherAction);
                    }
                } else if (thisAction.t === TextXActionType.RETAIN && otherAction.t === TextXActionType.DELETE) {
                    textX.push(otherAction);
                } else if (thisAction.t === TextXActionType.INSERT && otherAction.t === TextXActionType.DELETE) {
                    // Nothing need to do, they are just cancel off.
                }
                // else {
                //     // I think exec will never go here.
                //     throw new Error('unknown compose case');
                // }
            }
        }

        textX.trimEndUselessRetainAction();

        return restoreComposedFieldRanges(thisActions, otherActions, textX.serialize());
    }

    /**
     * |(this↓ \| other→) | **insert** | **retain** | **delete** |
     * | ---------------- | ---------- | ---------- | ---------- |
     * |    **insert**    |   Case 1   |   Case 2   |   Case 2   |
     * |    **retain**    |   Case 1   |   Case 5   |   Case 4   |
     * |    **delete**    |   Case 1   |   Case 3   |   Case 3   |
     *
     * Case 1: When the other action type is an insert operation,
     *         the insert operation is retained regardless of the type of action this action
     * Case 2: When this action type is an insert operation and the other action type is a
     *         non-insert operation, you need to retain the length of this action insert
     * Case 3: When this action is a delete operation, there are two scenarios:
     *      1) When other is a delete operation, since it is a delete operation, this has
     *         already been deleted, so the target does not need to be in delete, and it can
     *         be continued directly
     *      2) When other is the retain operation, although this action delete occurs first,
     *         the delete priority is higher, so the delete operation is retained, and the origin
     *         delete has been applied, so it is directly continued
     * Case 4: other is the delete operation, this is the retain operation, and the target delete operation
     *         is kept
     * Case 5: When both other and this are retain operations
     *      1) If the other body attribute does not exist, directly retain length
     *      2) If the other body property exists, then execute the TransformBody logic to override it
     */
    // priority - if true, this actions takes priority over other, that is, this actions are considered to happen "first".
    // thisActions is the target action.
    static transform(thisActions: TextXAction[], otherActions: TextXAction[], priority: TPriority = 'right'): TextXAction[] {
        if (hasRevisionUpdates(thisActions) || hasRevisionUpdates(otherActions)) {
            const first = withoutRevisionUpdates(thisActions);
            const second = withoutRevisionUpdates(otherActions);
            const own = getRevisionUpdates(thisActions);
            const peers = getRevisionUpdates(otherActions);
            const undoSplit = peers.some((u) => u.splitSource) && splitDeletionHistory(otherActions, thisActions);
            if (undoSplit) return undoSplit.inverse;
            const undoSplitPeer = own.some((u) => u.splitSource) && splitDeletionHistory(thisActions, otherActions);
            if (undoSplitPeer) return undoSplitPeer.before;
            const undo = undoInputInsideMove(peers, thisActions);
            if (undo) return undo.relocated;
            const undoPeer = undoInputInsideMove(own, otherActions);
            if (undoPeer) {
                const bare = TextX.compose(TextX.compose(TextX.invert(second), thisActions), undoPeer.relocated);
                const updates = getRevisionUpdates(bare).filter((item) => item.revisionId !== undoPeer.inputId).map((item) => item.revisionId === undoPeer.sourceId ? { ...item, captured: undoPeer.captured } : item);
                return appendRevisionAnchors(appendRevisionUpdates(withoutRevisionUpdates(bare), updates), getRevisionAnchors(bare));
            }
            const input = inputInsideMove(peers, own, first, thisActions);
            if (input) return input.relocated;
            const movedInput = inputInsideMove(own, peers, second, otherActions);
            if (movedInput) {
                // Express both delivery orders as the original move followed by the same input.
                const removeInput = TextX.invert(second);
                const moved = TextX.compose(TextX.compose(removeInput, thisActions), movedInput.relocated);
                const updates = getRevisionUpdates(moved).map((item) => item.revisionId === movedInput.sourceId
                    ? { ...item, captured: movedInput.captured }
                    : item);
                return appendRevisionAnchors(appendRevisionUpdates(withoutRevisionUpdates(moved), updates), getRevisionAnchors(moved));
            }
            if (touchesSplitDeletion(own, peers) || touchesSplitDeletion(peers, own)) {
                throw new DocumentRevisionConflictError('The deleted text changed concurrently. Refresh before submitting it.');
            }
            const ownDecisions = own.filter((update) => update.decision);
            const peerDecisions = peers.filter((update) => update.decision);
            if (ownDecisions.some((update) => touchesDecisionSource(update, peers)) || peerDecisions.some((update) => touchesDecisionSource(update, own))) {
                throw new DocumentRevisionConflictError('The source of this decision changed concurrently. Refresh before submitting it.');
            }
            const peerDecision = peerDecisions.find((peer) => ownDecisions.some((item) => item.revisionId === peer.revisionId));
            const ownDecision = peerDecision ? ownDecisions.find((item) => item.revisionId === peerDecision.revisionId) : ownDecisions[0];
            if (ownDecision && peerDecision) {
                if (ownDecision.compoundDecision || peerDecision.compoundDecision) {
                    throw new DocumentRevisionConflictError('A concurrent decision changed an edit in this transaction. Refresh before submitting it.');
                }
                if (ownDecision.decision === peerDecision.decision || priority === 'right') return [];
                const rollback = appendRevisionUpdates(TextX.invert(second), peerDecision.decisionDependencies ?? []);
                return TextX.compose(rollback, thisActions);
            }
            if (ownDecisions.length === 1 && peerDecisions.length === 1) {
                const after = priority === 'left'
                    ? rebaseTextFormatDecision(otherActions, thisActions, peers, own)
                    : rebaseTextFormatDecision(thisActions, otherActions, own, peers);
                if (after) {
                    if (priority === 'right') return after;
                    // Apply the same pair in server order on the optimistic client.
                    return TextX.compose(TextX.invert(otherActions), TextX.compose(thisActions, after));
                }
            }
            const restore = peers.find((update) => update.restoreOrder !== undefined);
            let textPriority = priority;
            if (restore?.restoreOrder !== undefined && ownDecision?.restoreOrder !== undefined) {
                const order = ownDecision.restoreOrder - restore.restoreOrder;
                textPriority = (order < 0 || (order === 0 && ownDecision.revisionId < restore.revisionId)) ? 'left' : 'right';
            }
            const splits = competingDeletionSplits(own, peers);
            if (splits?.order) textPriority = splits.order < 0 ? 'left' : 'right';
            // A rejection restores the old style. It must not overwrite the new author's explicit edit.
            if (!ownDecision && replacesRejectedFormat(own, peerDecisions[0], otherActions)) {
                textPriority = 'left';
            } else if (!peerDecisions.length && replacesRejectedFormat(peers, ownDecision, thisActions)) {
                textPriority = 'right';
            }
            const opposite = textPriority === 'left' ? 'right' : 'left';
            const concurrent = new Map(peers.map((update) => [update.revisionId, update]));
            const updates = own.filter((update) => {
                const peer = concurrent.get(update.revisionId);
                if (!peer || update.revision === null) return true;
                return peer.revision !== null && priority === 'left';
            });
            const rebaseDecision = !!ownDecision && !second.some((action) =>
                action.t === TextXActionType.RETAIN ? action.rangeUpdates?.length : action.valueRangeId);
            // Slicing an intact Word fragment loses paragraph identity flags and empty
            // collections that the server expects when rebuilding a review decision.
            const after = rebaseDecision && !getRangeUpdates(first).length
                ? TextX._transform(second, first, opposite, false, true)
                : TextX.transform(first, second, textPriority);
            if (!own.length) preserveConcurrentBreaks(first, after, peers);
            const peerAfterOwn = TextX.transform(second, first, opposite);
            if (rebaseDecision) rebaseDecisionRanges(first, second, after);
            // Withdrawing a suggestion removes its text even when a later deletion
            // holds it. Neither replay direction may restore the withdrawn source.
            const moved = updates.filter((u) => !splits || !splits.left.includes(u)).flatMap((update) => {
                const split = splitDeletionAtInput(update, second, peers, after);
                if (split) return split;
                const firstWriter = priority === 'left' && !withdrawsSource(update, peers);
                return moveRevisionUpdates([rebaseCapturedDeletion(update, second, firstWriter).update], peerAfterOwn);
            });
            if (splits) moved.push(...mergeDeletionSplits(splits, after, peerAfterOwn));
            const peerMove = revisionPositionMap(after);
            for (const item of peers) {
                const split = splitDeletionAtInput(item, first, own, peerAfterOwn);
                if (split) {
                    for (const [index, { captured: _captured, ...piece }] of split.entries()) {
                        if (index === 0) delete piece.createsSplit;
                        moved.push(piece);
                    }
                } else if (priority === 'left' || withdrawsSource(item, own)) {
                    const clipped = rebaseCapturedDeletion(item, first, false);
                    if (clipped.clipped) {
                        const { revisionId, revision } = clipped.update;
                        moved.push({ revisionId, revision: revision && peerMove(revision) });
                    }
                }
            }
            for (const update of moved) {
                if (update.decisionDependencies) update.decisionDependencies = moveRevisionUpdates(update.decisionDependencies, second);
                if (update.formatPeers) update.formatPeers = moveRevisionUpdates(update.formatPeers, second);
                if (update.formatResets) update.formatResets = moveRevisionUpdates(update.formatResets, second);
            }
            rebaseCoveredInsertions(moved, peers);
            // An undo restores the deleted characters. Its captured ranges describe the restored
            // document, while the old revision anchor still belongs to the document before undo.
            const previous = getRevisionUpdates(thisActions, true).map((item) => {
                if (!item.captured?.length || !own.some((change) => change.revisionId === item.revisionId && change.revision === null)) return item;
                return rebaseCapturedDeletion(item, peerAfterOwn, priority === 'left').update;
            });
            const old = moveRevisionUpdates(previous, second);
            rebaseDeletionSources(thisActions, peers, moved, old);
            rebaseFormatEdit(moved, old, own, thisActions, peers);
            rebaseFormatEdit(moved, old, peers, otherActions, own);
            const peerDecisionsOnly = peers.filter((peer) => peer.decision);
            const restored = old.flatMap((update) => update.coveredInsertions?.map((source) => ({ source, order: update.coveredInsertionOrder })) ?? []);
            rebaseCoveredInsertions(old, peerDecisionsOnly);
            for (const { source, order } of restored) {
                if (old.some((entry) => entry.revisionId === source.revisionId && entry.revision === null) &&
                    peers.some((entry) => entry.revisionId === source.revisionId && entry.revision === null)) {
                    addCoveredSource(moved, { revisionId: source.revisionId, revision: source.revision }, order);
                }
            }
            return appendRevisionAnchors(
                appendRevisionUpdates(moved.some((u) => u.splitSource && u.captured)
                    ? after.filter((a) => a.len || a.t !== TextXActionType.INSERT || Object.entries(a.body).some(([key, value]) =>
                        key !== 'dataStream' && value != null && !(Array.isArray(value) && !value.length)))
                    : after, moved, old.length ? old : undefined),
                transformRevisionAnchors(thisActions, otherActions, after, peerAfterOwn, priority === 'left', rebaseDecision)
            );
        }
        const thisUpdates = getRangeUpdates(thisActions);
        const otherUpdates = getRangeUpdates(otherActions);
        if (thisUpdates.length || otherUpdates.length) {
            const thisText = withoutRangeUpdates(thisActions);
            const otherText = withoutRangeUpdates(otherActions);
            const otherAfterThis = TextX._transform(thisText, otherText, priority, true);
            const movedUpdates = moveRangeUpdates(thisUpdates, otherAfterThis, true);
            const updates = movedUpdates.flatMap((update) => transformRangeUpdate(
                update,
                otherUpdates.find((item) => item.rangeId === update.rangeId),
                priority
            ));
            const suppressed = movedUpdates.flatMap((update) => update.range &&
                otherUpdates.some((other) => other.rangeId === update.rangeId && !other.range)
                ? [update.range]
                : []);
            return dropRemovedRangeAnchors(
                reconcileRangeUpdates(TextX._transform(otherText, thisText, priority === 'left' ? 'right' : 'left', true), otherUpdates),
                suppressed,
                updates
            );
        }
        return this._transform(otherActions, thisActions, priority === 'left' ? 'right' : 'left');
    }

    // otherActions is the actions to be transformed.
    static _transform(thisActions: TextXAction[], otherActions: TextXAction[], priority: TPriority = 'right', rangeAnchorAffinity = false, preserveWholeBodies = false): TextXAction[] {
        const thisValues = getValueRangeIds(thisActions);
        const conflicts = new Set(Array.from(getValueRangeIds(otherActions)).filter((id) => thisValues.has(id)));
        const thisIter = new ActionIterator(conflicts.size && priority === 'right' ? withoutValueRangeMetadata(thisActions, conflicts) : thisActions);
        const otherIter = new ActionIterator(
            conflicts.size && priority === 'left' ? withoutValueRangeMetadata(otherActions, conflicts) : otherActions,
            preserveWholeBodies
        );

        const textX = new TextX();

        while (thisIter.hasNext() || otherIter.hasNext()) {
            if (
                thisIter.peekType() === TextXActionType.INSERT &&
                ((rangeAnchorAffinity ? insertedAnchorPriority(thisIter.peek(), otherIter.peek(), priority) : priority === 'left') || otherIter.peekType() !== TextXActionType.INSERT)
            ) {
                const thisAction = thisIter.next();
                if (thisAction.t === TextXActionType.INSERT && thisAction.valueRangeId && conflicts.has(thisAction.valueRangeId) && priority === 'right') {
                    textX.push({ t: TextXActionType.DELETE, len: thisAction.len, valueRangeId: thisAction.valueRangeId });
                } else {
                    textX.retain(thisAction.len);
                }
            } else if (otherIter.peekType() === TextXActionType.INSERT) {
                const otherAction = otherIter.next();
                if (otherAction.t !== TextXActionType.INSERT || !otherAction.valueRangeId || !conflicts.has(otherAction.valueRangeId) || priority !== 'left') {
                    textX.push(otherAction);
                }
            } else {
                const length = Math.min(thisIter.peekLength(), otherIter.peekLength());
                const thisAction = thisIter.next(length);
                const otherAction = otherIter.next(length);

                // handle this-delete case.
                if (thisAction.t === TextXActionType.DELETE) {
                    continue;
                }

                // handle other-delete case.
                if (otherAction.t === TextXActionType.DELETE) {
                    textX.push(otherAction);
                    continue;
                }

                // handle this-retain + other-retain case.
                if (thisAction.body == null || otherAction.body == null) {
                    // An exhausted iterator represents the remaining source with an unbounded retain.
                    textX.push({ ...otherAction, len: length });
                } else {
                    const { coverType, body } = transformBody(thisAction as IRetainAction, otherAction as IRetainAction, priority === 'left');
                    textX.push({
                        ...otherAction,
                        t: TextXActionType.RETAIN,
                        coverType,
                        body,
                    });
                }
            }
        }

        textX.trimEndUselessRetainAction();

        return textX.serialize();
    }

    /**
     * Used to transform selection. Why not named transformSelection?
     * Because Univer Doc supports multiple Selections in one document, user need to encapsulate transformSelections at the application layer.
     */
    static transformPosition(thisActions: TextXAction[], index: number, priority = false): number {
        const thisIter = new ActionIterator(thisActions);

        let offset = 0;

        while (thisIter.hasNext() && offset <= index) {
            const length = thisIter.peekLength();
            const nextType = thisIter.peekType();
            thisIter.next();

            if (nextType === TextXActionType.DELETE) {
                index -= Math.min(length, index - offset);
                continue;
            } else if (nextType === TextXActionType.INSERT && (offset < index || !priority)) {
                index += length;
            }
            offset += length;
        }

        return index;
    }

    static isNoop(actions: TextXAction[]) {
        return actions.length === 0;
    }

    static invert(actions: TextXAction[], commentReferences?: ReadonlySet<string>): TextXAction[] {
        if (hasRevisionUpdates(actions)) {
            if (actions.some((action) => action.t === TextXActionType.RETAIN && action.revisionUpdates?.length && !action.oldRevisionUpdates)) {
                throw new Error('makeInvertible must capture document revisions before inversion.');
            }
            const next = getRevisionUpdates(actions);
            const editedFragments = new Set(next.filter((item) => item.fragmentEdit).map((item) => item.revisionId));
            const previous = getRevisionUpdates(actions, true).map((item) =>
                editedFragments.has(item.revisionId) ? { ...item, fragmentEdit: true as const } : item);
            const references = new Set([...previous, ...next].flatMap(({ revision }) =>
                revision?.kind === 'delete' && revision.commentReferenceId ? [revision.commentReferenceId] : []));
            return appendRevisionAnchors(
                appendRevisionUpdates(TextX.invert(withoutRevisionUpdates(actions), references), previous, next),
                getRevisionAnchors(actions).map(({ before, after, ...anchor }) => ({ ...anchor, before: after, after: before }))
            );
        }
        if (getRangeUpdates(actions).length) {
            const restored = actions.flatMap((action) => {
                if (action.t !== TextXActionType.RETAIN || !action.rangeUpdates) {
                    return [];
                }
                if (!action.oldRangeUpdates) {
                    throw new Error('makeInvertible must capture custom ranges before inversion.');
                }
                return action.oldRangeUpdates;
            });
            return appendRangeUpdates(TextX.invert(withoutRangeUpdates(actions), commentReferences), Tools.deepClone(restored));
        }
        const invertedActions: TextXAction[] = [];

        for (const action of actions) {
            if (action.t === TextXActionType.INSERT) {
                invertedActions.push({
                    t: TextXActionType.DELETE,
                    len: action.len,
                    body: action.body,
                    valueRangeId: action.valueRangeId,
                });
            } else if (action.t === TextXActionType.DELETE) {
                if (action.body == null) {
                    throw new Error('Can not invert DELETE action without body property, makeInvertible must be called first.');
                }

                const restored = action.body.paragraphs?.length
                    ? { ...action.body, [RESTORE_INSERTED_PARAGRAPH_IDS]: true, [PRESERVE_INSERTED_PARAGRAPH_IDS]: true }
                    : action.body;
                invertedActions.push({
                    t: TextXActionType.INSERT,
                    body: restored,
                    len: action.len,
                    valueRangeId: action.valueRangeId,
                });
            } else {
                if (action.body != null) {
                    if (action.oldBody == null) {
                        throw new Error('Can not invert RETAIN action without oldBody property, makeInvertible must be called first.');
                    }

                    invertedActions.push(invertReviewComment(action, commentReferences) ?? {
                        t: TextXActionType.RETAIN,
                        body: action.oldBody,
                        oldBody: action.body,
                        len: action.len,
                        coverType: UpdateDocsAttributeType.REPLACE,
                    });
                } else {
                    invertedActions.push(action);
                }
            }
        }

        return invertedActions;
    }

    static makeInvertible(actions: TextXAction[], doc: IDocumentBody): TextXAction[] {
        const invertibleActions: TextXAction[] = [];
        const hasTrackedDeletion = actions.some((action) => action.t === TextXActionType.RETAIN && action.revisionUpdates?.some((update) => update.captured?.length));

        let index = 0;
        const reservedParagraphIds = new Set<string>();
        const reservedSectionIds = new Set<string>();
        const changesText = actions.some((action) => action.t !== TextXActionType.RETAIN || action.body?.customRanges?.length);
        const ranges = doc.customRanges ?? [];
        let rangeIndices: Map<string, number> | undefined;
        let originalOrder: string[] | undefined;
        let bookmarkOrders: IRetainAction['bookmarkOrders'];
        let originalOrderIndex: number | undefined;

        for (const sourceAction of actions) {
            // The forward tracked operation already carries this fragment in its revision.
            const action = hasTrackedDeletion && sourceAction.t === TextXActionType.DELETE ? { ...sourceAction } : sourceAction;
            if (action.t === TextXActionType.RETAIN && action.bookmarkOrders) {
                bookmarkOrders = action.bookmarkOrders;
                originalOrderIndex = undefined;
            }
            if (action.t === TextXActionType.RETAIN && action.rangeUpdates) {
                const positions = rangeIndices ??= new Map(ranges.map((range, index) => [range.rangeId, index]));
                action.oldRangeUpdates = action.rangeUpdates.map((update) => {
                    const { rangeId, range, propertyPaths } = update;
                    const index = positions.get(rangeId) ?? -1;
                    const previous = ranges[index];
                    let nextRangeId = previous ? ranges[index + 1]?.rangeId ?? null : undefined;
                    if (previous?.rangeType === CustomRangeType.BOOKMARK && !propertyPaths) {
                        if (isManagedBookmark(previous)) {
                            nextRangeId = undefined;
                        } else if (range?.rangeType === CustomRangeType.BOOKMARK && update.nextRangeId === undefined) {
                            // A peer may delete the old target before applying this move.
                            if (update.fallbackNextRangeId === undefined) {
                                update.fallbackNextRangeId = nextRangeId;
                                bookmarkOrders ??= action.bookmarkOrders = [];
                                if (originalOrderIndex === undefined) {
                                    // Managed bookmarks have their own stable ordering.
                                    originalOrder ??= ranges.filter((item) => !isManagedBookmark(item)).map((item) => item.rangeId);
                                    originalOrderIndex = bookmarkOrders.push(originalOrder) - 1;
                                }
                                update.fallbackOrderIndex = originalOrderIndex;
                            }
                            if (!changesText) {
                                nextRangeId = undefined;
                            }
                        }
                    }
                    return {
                        rangeId,
                        range: previous ? Tools.deepClone(previous) : null,
                        nextRangeId,
                        propertyPaths: previous ? propertyPaths : undefined,
                    };
                });
            }
            if (action.t === TextXActionType.INSERT) {
                normalizeInsertActionParagraphIds(action.body, doc, index, reservedParagraphIds, actions);
                normalizeInsertedSectionIdsForDocument(doc, action.body, reservedSectionIds);
            }

            if (action.t === TextXActionType.DELETE && (action.body == null || (action.body && action.body.dataStream.length !== action.len))) {
                const captured = hasTrackedDeletion ? takeRevisionDeleteBody(sourceAction, doc, index) : undefined;
                const body = captured ?? getBodySliceForTextXAction(doc, index, index + action.len, false);
                action.len = body.dataStream.length;
                action.body = body;
            }

            if (action.t === TextXActionType.RETAIN && action.body != null) {
                const body = getBodySlice(doc, index, index + action.len, true);

                // Restoring untouched attributes can overwrite peer formatting or
                // reinsert clipped enclosing ranges. Paragraph identities need separate handling below.
                for (const field of Object.keys(body) as Array<keyof IDocumentBody>) {
                    if (field !== 'dataStream' && field !== 'paragraphs' && action.body[field] == null) {
                        Reflect.deleteProperty(body, field);
                    }
                }

                // Text-only formatting must not recreate paragraph identities on undo.
                if (action.body.paragraphs == null) {
                    delete body.paragraphs;
                } else {
                    const previousParagraphs = new Map(body.paragraphs?.map((paragraph) => [paragraph.startIndex, paragraph]));
                    action.body.paragraphs = action.body.paragraphs.map((paragraph) => {
                        const previous = previousParagraphs.get(paragraph.startIndex);
                        if (!previous || (paragraph.paragraphId != null && paragraph.paragraphId !== previous.paragraphId)) {
                            return paragraph;
                        }

                        // Unchanged identities are not formatting intent. Keeping them in
                        // either direction would overwrite a concurrent split's new id.
                        const formatting = { ...paragraph };
                        Reflect.deleteProperty(formatting, 'paragraphId');
                        Reflect.deleteProperty(previous, 'paragraphId');
                        return formatting;
                    });
                }

                if (action.body.blockSettings?.length) {
                    body.blockSettings = action.body.blockSettings.map((entry) => ({
                        ...entry,
                        value: doc.blockSettings?.find((old) => old.startIndex === index + entry.startIndex && old.key === entry.key)?.value ?? null,
                    }));
                }
                action.oldBody = {
                    ...body,
                    dataStream: '',
                };
                action.len = body.dataStream.length;
            }

            invertibleActions.push(action);

            if (action.t !== TextXActionType.INSERT) {
                index += action.len;
            }
        }

        if (!doc.revisions && !hasRevisionUpdates(invertibleActions)) return invertibleActions;
        const text = withoutRevisionUpdates(invertibleActions);
        const updates = getRevisionUpdates(invertibleActions);
        const restoreIds = new Set(updates.map((update) => update.revisionId));
        if (doc.revisions && text.some((action) => action.t === TextXActionType.DELETE)) {
            const forward = revisionPositionMap(text);
            const backward = revisionPositionMap(text, true);
            for (const [id, revision] of Object.entries(doc.revisions)) {
                if (restoreIds.has(id)) continue;
                const restored = backward(forward(revision));
                if ('at' in revision && 'at' in restored
                    ? revision.at.offset !== restored.at.offset :
                    'spans' in revision && 'spans' in restored && !Tools.diffValue(revision.spans, restored.spans)) {
                    restoreIds.add(id);
                }
            }
        }
        const anchors = getRevisionAnchors(invertibleActions);
        for (const { id } of anchors) {
            if (!updates.some((update) => update.revisionId === id)) restoreIds.delete(id);
        }
        // Re-inverting an undo builds the redo. The document holds the fragment,
        // but only the inverse operation knows which source characters it captured.
        const captures = new Map(getRevisionUpdates(actions, true)
            .filter((item) => item.captured?.length)
            .map((item) => [item.revisionId, item.captured]));
        const previous = Array.from(restoreIds, (revisionId) => {
            const revision = Tools.deepClone(doc.revisions?.[revisionId] ?? null);
            const captured = revision && 'at' in revision && captures.get(revisionId);
            return { revisionId, revision, ...(captured ? { captured } : {}) };
        });
        return appendRevisionAnchors(appendRevisionUpdates(text, updates, previous), anchors);
    }

    private _actions: TextXAction[] = [];

    /** Revision coordinates are relative to the result of this text operation. */
    updateRevisions(updates: NonNullable<IRetainAction['revisionUpdates']>): this {
        if (updates.length) this.push({ t: TextXActionType.RETAIN, len: 0, revisionUpdates: updates });
        return this;
    }

    /** Edits only changed property leaves; does not replace range identity, bounds or peer properties. */
    updateCustomRangeProperties(range: ICustomRange, properties: NonNullable<ICustomRange['properties']>): this {
        const propertyPaths = getChangedPropertyPaths(range.properties ?? {}, properties);
        if (propertyPaths.length) {
            this.updateCustomRanges([{ rangeId: range.rangeId, range: { ...range, properties }, propertyPaths }]);
        }
        return this;
    }

    /** Updates identities after all text edits; range positions refer to the resulting document. */
    updateCustomRanges(updates: NonNullable<IRetainAction['rangeUpdates']>): this {
        this.push({ t: TextXActionType.RETAIN, len: 0, rangeUpdates: updates });
        return this;
    }

    insert(len: number, body: IDocumentBody): this {
        const insertAction: IInsertAction = {
            t: TextXActionType.INSERT,
            body,
            len,
        };

        this.push(insertAction);
        return this;
    }

    retain(len: number, body?: IDocumentBody, coverType?: UpdateDocsAttributeType): this {
        const retainAction: IRetainAction = {
            t: TextXActionType.RETAIN,
            len,
        };

        if (body != null) {
            retainAction.body = body;
        }

        if (coverType != null) {
            retainAction.coverType = coverType;
        }

        this.push(retainAction);

        return this;
    }

    delete(len: number): this {
        const deleteAction: IDeleteAction = {
            t: TextXActionType.DELETE,
            len,
        };

        this.push(deleteAction);

        return this;
    }

    empty(): this {
        this._actions = [];
        return this;
    }

    serialize(): TextXAction[] {
        return this._actions;
    }

    // eslint-disable-next-line complexity
    push(...args: TextXAction[]): this {
        if (args.length > 1) {
            for (const ac of args) {
                this.push(ac);
            }

            return this;
        }

        let index = this._actions.length;
        let lastAction = this._actions[index - 1];

        const newAction = Tools.deepClone(args[0]);

        // Nothing need to do, if the retain 0 and body is null.
        if (newAction.t === TextXActionType.RETAIN && newAction.len === 0 && newAction.body == null && !newAction.rangeUpdates && !newAction.revisionUpdates && !newAction.oldRevisionUpdates && !newAction.revisionAnchors) {
            return this;
        }

        if (typeof lastAction === 'object') {
            // Keep invertible deletions with rich bodies separate to preserve their metadata.
            if (lastAction.t === TextXActionType.DELETE && newAction.t === TextXActionType.DELETE &&
                !lastAction.body && !newAction.body && lastAction.valueRangeId === newAction.valueRangeId) {
                lastAction.len += newAction.len;

                return this;
            }

            // Since it does not matter if we insert before or after deleting at the same index,
            // always prefer to insert first
            if (lastAction.t === TextXActionType.DELETE && newAction.t === TextXActionType.INSERT) {
                index -= 1;
                lastAction = this._actions[index - 1];

                if (lastAction == null) {
                    this._actions.unshift(newAction);

                    return this;
                }
            }

            // if lastAction and newAction are both retain action and has no body, merge the two actions and return this.
            if (lastAction.t === TextXActionType.RETAIN && newAction.t === TextXActionType.RETAIN && lastAction.body == null && newAction.body == null && !lastAction.rangeUpdates && !newAction.rangeUpdates &&
                !lastAction.revisionUpdates && !newAction.revisionUpdates && !lastAction.oldRevisionUpdates && !newAction.oldRevisionUpdates && !lastAction.revisionAnchors && !newAction.revisionAnchors) {
                lastAction.len += newAction.len;

                return this;
            }

            // Both are insert action, and has no styles, merge it.
            if (lastAction.t === TextXActionType.INSERT && onlyHasDataStream(lastAction.body) && newAction.t === TextXActionType.INSERT && onlyHasDataStream(newAction.body) && lastAction.valueRangeId === newAction.valueRangeId) {
                lastAction.len += newAction.len;
                lastAction.body.dataStream += newAction.body.dataStream;

                return this;
            }
        }

        if (index === this._actions.length) {
            this._actions.push(newAction);
        } else {
            this._actions.splice(index, 0, newAction);
        }

        return this;
    }

    protected trimEndUselessRetainAction(): this {
        let lastAction = this._actions[this._actions.length - 1];

        while (lastAction && lastAction.t === TextXActionType.RETAIN && isUselessRetainAction(lastAction)) {
            this._actions.pop();

            lastAction = this._actions[this._actions.length - 1];
        }

        return this;
    }
}

export type TextXSelection = TextX & {
    selections?: ITextRange[];
};

// FIXME: @Jocs, Use to avoid storybook error. and move the static name property to here.
Object.defineProperty(TextX, 'name', {
    value: 'text-x',
});
