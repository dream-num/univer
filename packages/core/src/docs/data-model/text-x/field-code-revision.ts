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
    ITextRun,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { CustomRangeType } from '../../../types/interfaces/i-document-data';
import { TextXActionType } from './action-types';
import { getRangeUpdates, withoutRangeUpdates } from './custom-range-update';
import { hyperlinkInstruction } from './hyperlink-revision';
import { TextX } from './text-x';

interface IFieldCodeEdit {
    offset: number;
    text: string;
    deleted: boolean;
}

export function isListNumberRevision(revision: IDocumentFormatRevision): boolean {
    const [property] = revision.properties;
    return revision.properties.length === 1 && property?.key === 'originalNumber' && typeof property.before === 'string' &&
        property.after === undefined && !property.parent && !property.previousRevisionId;
}

export function getFieldCodeEdit(revision: IDocumentFormatRevision): IFieldCodeEdit | undefined {
    const [property] = revision.properties;
    if (revision.properties.length !== 1 || property?.key !== 'instruction' || property.parent || property.previousRevisionId) return;
    if ((property.before === undefined) === (property.after === undefined)) return;
    const value = property.before ?? property.after;
    if (!value || typeof value !== 'object' || !('offset' in value) || typeof value.offset !== 'number' ||
        !Number.isSafeInteger(value.offset) || value.offset < 0 || !('text' in value) || typeof value.text !== 'string' || !value.text) {
        return;
    }
    return { offset: value.offset, text: value.text, deleted: property.before !== undefined };
}

function fieldResult(body: IDocumentBody, start: number, end: number): string {
    return body.dataStream.slice(start + 1, end).replace(/[\u001E\u001F\n]/gu, '');
}

/** Only maintain an existing derived cache when a decision changes its visible result. */
export function updateReviewedFieldCaches(body: IDocumentBody, actions: TextXAction[], restoring?: IDocumentDeleteRevision): TextXAction[] {
    const original = restoring?.previousFieldCache;
    const fields = body.customRanges?.filter((range) => range.rangeType === CustomRangeType.FIELD &&
        (typeof range.properties?.cachedResult === 'string' || range.rangeId === original?.rangeId));
    if (!fields?.length) return actions;
    let source = 0;
    const touched = new Set<string>();
    for (const action of actions) {
        if (action.t !== TextXActionType.RETAIN) {
            const end = source + (action.t === TextXActionType.DELETE ? action.len : 0);
            for (const field of fields) {
                if (source <= field.endIndex && end > field.startIndex) touched.add(field.rangeId);
            }
        }
        if (action.t !== TextXActionType.INSERT) source += action.len;
    }
    if (!touched.size) return actions;
    const projected = TextX.apply(Tools.deepClone({ ...body, revisions: undefined }), actions);
    const caches = new TextX();
    for (const field of projected.customRanges ?? []) {
        if (!touched.has(field.rangeId) || field.rangeType !== CustomRangeType.FIELD) continue;
        const cachedResult = fieldResult(projected, field.startIndex, field.endIndex);
        if (original && restoring && field.rangeId === original.rangeId && field.startIndex + 1 === restoring.at.offset) {
            const properties = { ...field.properties };
            if (original.dirty === undefined) delete properties.dirty;
            else properties.dirty = original.dirty;
            if (original.cachedResult === undefined) delete properties.cachedResult;
            else properties.cachedResult = original.cachedResult;
            caches.updateCustomRangeProperties(field, properties);
        } else if (cachedResult !== field.properties?.cachedResult) {
            caches.updateCustomRangeProperties(field, { ...field.properties, cachedResult });
        }
    }
    const updates = caches.serialize();
    return updates.length ? TextX.compose(actions, updates) : actions;
}

/**
 * A field's displayed result is edited as text. Only its derived cache and
 * an explicitly reviewed instruction may be updated alongside that text.
 */
export function captureReferenceUpdates(body: IDocumentBody, actions: TextXAction[]): Array<Pick<IDocumentFormatRevision, 'properties' | 'spans' | 'target'>> {
    const projected = TextX.apply(Tools.deepClone(body), withoutRangeUpdates(actions));
    const changes: Array<Pick<IDocumentFormatRevision, 'properties' | 'spans' | 'target'>> = [];
    for (const update of getRangeUpdates(actions)) {
        const previous = projected.customRanges?.find((r) => r.rangeId === update.rangeId);
        const next = update.range;
        // Bookmark definitions are ordinary Word metadata and carry no text revision.
        if ((previous?.rangeType === CustomRangeType.BOOKMARK && (!next || next.rangeType === CustomRangeType.BOOKMARK)) ||
            (!previous && next?.rangeType === CustomRangeType.BOOKMARK)) {
            continue;
        }
        if (previous?.rangeType !== CustomRangeType.FIELD || !next || next.rangeType !== CustomRangeType.FIELD ||
            previous.startIndex !== next.startIndex || previous.endIndex !== next.endIndex ||
            !Tools.diffValue({ ...previous, properties: undefined }, { ...next, properties: undefined })) {
            throw new Error('Unsupported tracked range change.');
        }
        const before = previous.properties ?? {};
        const after = next.properties ?? {};
        const keys = update.propertyPaths?.map((path) => path.length === 1 ? path[0] : '') ??
            [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !Tools.diffValue(before[key], after[key]));
        for (const key of keys) {
            if (key === 'dirty' && (after.dirty === 0 || after.dirty === 1)) continue;
            if (key === 'cachedResult' && after.cachedResult === fieldResult(projected, next.startIndex, next.endIndex)) continue;
            if (key !== 'instruction' || typeof before.instruction !== 'string' || typeof after.instruction !== 'string' ||
                before.instructionParts || after.instructionParts || before.fieldType !== after.fieldType) {
                throw new Error('Unsupported tracked field property.');
            }
            const oldCode: string = before.instruction;
            const newCode: string = after.instruction;
            if (oldCode === newCode) continue;
            // Keep the common prefix and suffix as Unicode characters. Word offsets use UTF-16.
            const oldChars = Array.from(oldCode);
            const newChars = Array.from(newCode);
            let prefix = 0;
            let suffix = 0;
            while (prefix < Math.min(oldChars.length, newChars.length) && oldChars[prefix] === newChars[prefix]) prefix++;
            while (suffix < Math.min(oldChars.length, newChars.length) - prefix &&
                oldChars[oldChars.length - suffix - 1] === newChars[newChars.length - suffix - 1]) {
                suffix++;
            }
            const offset = newChars.slice(0, prefix).join('').length;
            const added = newChars.slice(prefix, newChars.length - suffix).join('');
            const deleted = oldChars.slice(prefix, oldChars.length - suffix).join('');
            const spans = [{ start: next.startIndex, end: next.startIndex + 1 }];
            if (added) changes.push({ target: 'fieldCode', spans, properties: [{ key, after: { offset, text: added } }] });
            if (deleted) changes.push({ target: 'fieldCode', spans, properties: [{ key, before: { offset: offset + added.length, text: deleted } }] });
        }
    }
    return changes;
}

function spliceStyles(runs: ITextRun[], start: number, end: number, shift: number): ITextRun[] {
    const next: ITextRun[] = [];
    for (const run of runs) {
        if (run.st < start) next.push({ ...run, ed: Math.min(run.ed, start) });
        if (run.ed > end) next.push({ ...run, st: Math.max(run.st, end) + shift, ed: run.ed + shift });
    }
    return next;
}

/** Resolve only the hidden instruction. Word tracks a field's displayed result independently. */
export function rejectFieldCodeEdit(body: IDocumentBody, id: string, revision: IDocumentFormatRevision, updates: IDocumentRevisionUpdate[]): TextXAction[] {
    const edit = getFieldCodeEdit(revision);
    const [anchor] = revision.spans;
    const field = body.customRanges?.find((range) => range.rangeType === CustomRangeType.FIELD && range.startIndex === anchor?.start)
        ?? body.customRanges?.find((range) => range.rangeType === CustomRangeType.HYPERLINK && range.startIndex === anchor?.start);
    const code: unknown = field?.rangeType === CustomRangeType.HYPERLINK ? hyperlinkInstruction(field) : field?.properties?.instruction;
    const isListNumber = (r: IDocumentFormatRevision) => field?.rangeType === CustomRangeType.FIELD &&
        field.properties?.fieldType === 'LISTNUM' && isListNumberRevision(r) && r.spans.length === 1 &&
        r.spans[0].end === r.spans[0].start + 1;
    if (isListNumber(revision)) {
        // Word recalculates the display from the remaining fields. The instruction is preserved on either decision.
        return [];
    }
    if (!edit || !field || revision.spans.length !== 1 || anchor.end !== anchor.start + 1 || typeof code !== 'string' ||
        edit.offset > code.length || (!edit.deleted && !code.startsWith(edit.text, edit.offset))) {
        throw new Error('The reviewed field instruction has changed.');
    }
    const end = edit.offset + (edit.deleted ? 0 : edit.text.length);
    const shift = edit.deleted ? edit.text.length : -edit.text.length;
    const instruction = code.slice(0, edit.offset) + (edit.deleted ? edit.text : '') + code.slice(end);
    const properties = { ...field.properties };
    if (field.rangeType === CustomRangeType.HYPERLINK) {
        const url = /^HYPERLINK "([^"]*)"$/u.exec(instruction);
        if (url) {
            properties.url = url[1];
            delete properties.instruction;
        } else {
            properties.instruction = instruction;
        }
    } else {
        properties.instruction = instruction;
        properties.fieldType = instruction.trimStart().split(/\s/u)[0].toUpperCase() || field.properties?.fieldType;
        if (properties.instructionTextRuns) properties.instructionTextRuns = spliceStyles(properties.instructionTextRuns, edit.offset, end, shift);
        if (properties.instructionParts) properties.instructionParts = [instruction];
    }
    for (const [peerId, peer] of Object.entries(body.revisions ?? {})) {
        if (peerId === id || peer.kind !== 'format' || peer.target !== 'fieldCode' || peer.spans[0]?.start !== anchor.start) continue;
        if (isListNumber(peer)) continue;
        const other = getFieldCodeEdit(peer);
        if (!other) throw new Error('Invalid field instruction revision.');
        const order = (peer.source?.order ?? 0) - (revision.source?.order ?? 0);
        if (other.offset < end || (edit.deleted && other.offset === end && (order < 0 || (order === 0 && peerId < id)))) continue;
        const property = { ...peer.properties[0], [other.deleted ? 'before' : 'after']: { offset: other.offset + shift, text: other.text } };
        updates.push({ revisionId: peerId, revision: { ...peer, properties: [property] } });
    }
    return new TextX().updateCustomRangeProperties(field, properties).serialize();
}
