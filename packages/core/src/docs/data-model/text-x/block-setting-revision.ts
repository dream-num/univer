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
    DocumentBlockRangeType,
    IDocumentBody,
    IDocumentFormatRevision,
} from '../../../types/interfaces/i-document-data';
import type { IDocumentRevisionUpdate, TextXAction } from './action-types';
import { DataStreamTreeTokenType } from '../types';
import { TextXActionType } from './action-types';

type FormatChange = Pick<IDocumentFormatRevision, 'target' | 'properties' | 'spans'>;

export function isBlockSettingKey(blockType: DocumentBlockRangeType | undefined, key: string): boolean {
    return (blockType === 'code' && key === 'language') || (blockType === 'callout' && key === 'backgroundColor');
}

export function captureBlockSettings(body: IDocumentBody, edit: IDocumentBody, len: number, source: number, result: number): FormatChange[] {
    if (!Array.isArray(edit.blockSettings) || edit.dataStream !== '' || Object.keys(edit).some((key) => key !== 'dataStream' && key !== 'blockSettings')) {
        throw new Error('Unexpected attributes in block setting change.');
    }
    const seen = new Set<number>();
    const changes: FormatChange[] = [];
    for (const entry of edit.blockSettings) {
        if (!entry || Object.keys(entry).some((key) => !['startIndex', 'key', 'value'].includes(key))) throw new Error('Invalid block setting properties.');
        const { startIndex, key, value } = entry;
        const at = source + startIndex;
        const block = body.blockRanges?.find((entry) => entry.startIndex === at);
        if (!Number.isInteger(startIndex) || startIndex < 0 || startIndex >= len || seen.has(at) || body.dataStream[at] !== DataStreamTreeTokenType.BLOCK_START ||
            !isBlockSettingKey(block?.blockType, key) ||
            !(value === null || typeof value === 'string')) {
            throw new Error('Invalid block setting change.');
        }
        seen.add(at);
        const before = body.blockSettings?.find((entry) => entry.startIndex === at && entry.key === key)?.value ?? null;
        if (before !== value) {
            changes.push({
                target: 'blockSetting',
                spans: [{ start: result + startIndex, end: result + startIndex + 1 }],
                properties: [{ key, ...(before !== null && { before }), ...(value !== null && { after: value }) }],
            });
        }
    }
    return changes;
}

/** Simultaneous writes share a baseline. Keep the remaining proposal visible and remember an accepted value for a later rejection. */
export function decideCompetingBlockSettings(
    body: IDocumentBody,
    id: string,
    revision: IDocumentFormatRevision,
    reject: boolean,
    updates: IDocumentRevisionUpdate[]
): TextXAction[] | undefined {
    const start = revision.spans[0]?.start;
    const property = revision.properties[0];
    if (revision.target !== 'blockSetting' || start === undefined) return;
    const key = property.key;
    if (key !== 'language' && key !== 'backgroundColor') return;
    const current = body.blockSettings?.find((entry) => entry.startIndex === start && entry.key === key)?.value;
    const alternatives: Array<{ id: string; value: unknown }> = [];
    let competing = false;
    for (const [peerId, peer] of Object.entries(body.revisions ?? {})) {
        if (peerId === id || peer.kind !== 'format' || peer.target !== 'blockSetting' || peer.spans[0]?.start !== start) continue;
        const other = peer.properties[0];
        if (other.key !== key || other.before !== property.before || other.previousRevisionId !== property.previousRevisionId) continue;
        competing = true;
        if (!reject) {
            if (other.after === property.after) {
                updates.push({ revisionId: peerId, revision: null });
                continue;
            }
            const { before: _before, previousRevisionId: _previous, ...remaining } = other;
            updates.push({ revisionId: peerId, revision: { ...peer, properties: [
                { ...remaining, ...(property.after !== undefined && { before: property.after }) },
            ] } });
        }
        alternatives.push({ id: peerId, value: other.after });
    }
    if (!competing) return;
    if (current !== property.after || alternatives.some((other) => other.value === current)) return [];
    alternatives.sort((left, right) => {
        if (left.id === right.id) return 0;
        return left.id < right.id ? -1 : 1;
    });
    const fallback = reject ? property.before : property.after;
    const value = alternatives.length ? alternatives[0].value : fallback;
    if (value === current) return [];
    return [
        ...(start ? [{ t: TextXActionType.RETAIN as const, len: start }] : []),
        { t: TextXActionType.RETAIN, len: 1, body: { dataStream: '', blockSettings: [{ startIndex: 0, key, value: typeof value === 'string' ? value : null }] } },
    ];
}
