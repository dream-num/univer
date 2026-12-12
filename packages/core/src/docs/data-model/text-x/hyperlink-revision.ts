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
    ICustomRange,
    IDocumentBody,
    IDocumentFormatRevision,
    IDocumentRevisionSpan,
} from '../../../types/interfaces/i-document-data';
import type { IRetainAction, TextXAction } from './action-types';
import { Tools } from '../../../shared/tools';
import { CustomRangeType } from '../../../types/interfaces/i-document-data';
import { TextXActionType } from './action-types';
import { TextX } from './text-x';
import { getBodySliceForTextXAction } from './utils';

export function hyperlinkInstruction(link: ICustomRange): string | undefined {
    const url: unknown = link.properties?.url;
    if (link.rangeType !== CustomRangeType.HYPERLINK || typeof url !== 'string' || /["\u0000-\u001F]/u.test(url)) return;
    return typeof link.properties?.instruction === 'string' ? link.properties.instruction : `HYPERLINK "${url}"`;
}

function linkShape(link: ICustomRange, ignoreUrl = false) {
    const properties = { ...link.properties };
    if (ignoreUrl) delete properties.url;
    return { ...link, properties, wholeEntity: !!link.wholeEntity };
}

type LinkCodeChange = Pick<IDocumentFormatRevision, 'properties' | 'spans' | 'target'>;

export function inheritDocumentHyperlink(body: IDocumentBody, offset: number, inserted: IDocumentBody): IDocumentBody {
    if (inserted.customRanges?.length || !inserted.dataStream || /[\u0000-\u001F]/u.test(inserted.dataStream)) return inserted;
    const link = body.customRanges?.find((range) => range.rangeType === CustomRangeType.HYPERLINK &&
        range.startIndex < offset && offset <= range.endIndex);
    return link ? { ...inserted, customRanges: [{ ...link, startIndex: 0, endIndex: inserted.dataStream.length - 1 }] } : inserted;
}

/**
 * Word owns the selected label when a new hyperlink is inserted. Changing an
 * existing link preserves its original rich text in the deletion fragment.
 */
export function prepareHyperlinkEdits(body: IDocumentBody, actions: TextXAction[]): { edits: TextXAction[]; added: Map<IRetainAction, IDocumentRevisionSpan[]>; codes: Map<IRetainAction, LinkCodeChange[]> } {
    const edits: TextXAction[] = [];
    const added = new Map<IRetainAction, IDocumentRevisionSpan[]>();
    const codes = new Map<IRetainAction, LinkCodeChange[]>();
    let source = 0;
    let result = 0;
    for (const action of actions) {
        if (action.t === TextXActionType.INSERT) {
            const inserted = inheritDocumentHyperlink(body, source, action.body);
            edits.push(inserted === action.body ? action : { ...action, body: inserted });
            result += action.len;
            continue;
        }
        if (action.t === TextXActionType.DELETE) {
            edits.push(action);
            source += action.len;
            continue;
        }
        if (!action.body?.customRanges || !action.len) {
            edits.push(action);
        } else {
            const before = getBodySliceForTextXAction(body, source, source + action.len, false);
            const after = TextX.apply(Tools.deepClone(before), [Tools.deepClone(action)]);
            const foreign = (value: IDocumentBody) => (value.customRanges ?? []).filter((r) => r.rangeType !== CustomRangeType.HYPERLINK);
            if (!Tools.diffValue(foreign(before), foreign(after)) ||
                !Tools.diffValue(before.customDecorations ?? [], after.customDecorations ?? [])) {
                throw new Error('Unsupported tracked attribute change.');
            }
            const oldLinks = (before.customRanges ?? []).filter((r) => r.rangeType === CustomRangeType.HYPERLINK);
            const newLinks = (after.customRanges ?? []).filter((r) => r.rangeType === CustomRangeType.HYPERLINK);
            const original = oldLinks.length === 1 && hyperlinkInstruction(oldLinks[0]);
            const changed = newLinks.length === 1 && hyperlinkInstruction(newLinks[0]);
            if (original && changed && original !== changed && Tools.diffValue(linkShape(oldLinks[0], true), linkShape(newLinks[0], true))) {
                const link = body.customRanges?.find((range) => range.rangeId === oldLinks[0].rangeId);
                if (!link || link.startIndex !== source + oldLinks[0].startIndex || link.endIndex !== source + oldLinks[0].endIndex ||
                    body.customRanges?.some((other) => other.rangeType === CustomRangeType.FIELD && other.startIndex === link.startIndex) ||
                    Object.values(body.revisions ?? {}).some((rev) => rev.kind === 'format' && rev.target === 'fieldCode' &&
                        rev.spans[0]?.start === link.startIndex)) {
                    throw new Error('The hyperlink instruction is already under review.');
                }
                const start = result + newLinks[0].startIndex;
                const spans = [{ start, end: start + 1 }];
                codes.set(action, [
                    { target: 'fieldCode', spans, properties: [{ key: 'instruction', after: { offset: 0, text: changed } }] },
                    { target: 'fieldCode', spans, properties: [{ key: 'instruction', before: { offset: changed.length, text: original } }] },
                ]);
                edits.push(action);
            } else if (Tools.diffValue(oldLinks.map((r) => linkShape(r)), newLinks.map((r) => linkShape(r)))) {
                const { customRanges: _ranges, customDecorations: _decorations, ...rest } = action.body;
                edits.push({ ...action, body: rest });
            } else if (!oldLinks.length && newLinks.length && Object.keys(action.body).every((key) => ['dataStream', 'customRanges'].includes(key))) {
                const spans = newLinks.map((link) => ({ start: result + link.startIndex, end: result + link.endIndex + 1 }));
                if (Object.values(body.revisions ?? {}).some((revision) => revision.kind === 'insert' &&
                    revision.spans.some((span) => span.start < source + action.len && source < span.end))) {
                    throw new Error('A pending insertion already owns this link label.');
                }
                added.set(action, spans);
                edits.push(action);
            } else {
                // Only a complete link can be replaced independently of its neighbours.
                const inside = body.customRanges?.filter((r) => r.startIndex < source + action.len && r.endIndex >= source) ?? [];
                if (inside.some((r) => r.startIndex < source || r.endIndex >= source + action.len) || !oldLinks.length ||
                    before.dataStream.includes('\r')) {
                    throw new Error('Unsupported partial tracked hyperlink.');
                }
                edits.push({ t: TextXActionType.INSERT, len: action.len, body: after }, { t: TextXActionType.DELETE, len: action.len });
            }
        }
        source += action.len;
        result += action.len;
    }
    return { edits, added, codes };
}
