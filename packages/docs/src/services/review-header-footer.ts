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
    IDocumentData,
    IDocumentRevisionAuthor,
    IHeaderData,
    ISectionBreak,
    JSONXActions,
    SectionHeaderFooterReferenceKey,
    TextXAction,
} from '@univerjs/core';
import {
    BooleanNumber,
    DocumentFlavor,
    getRevisionUpdates,
    JSON1,
    JSONX,
    resolveSectionHeaderFooterReference,
    TextX,
    TextXActionType,
    Tools,
    trackDocumentTextActions,
    UpdateDocsAttributeType,
} from '@univerjs/core';
import { getEmptyHeaderFooterBody } from '../utils/header-footer-body';
import { buildLinkActions, buildUnlinkActions } from '../utils/section-header-footer-link';
import { getTopLevelSectionBreaks } from '../utils/sections';

const referenceKeys: SectionHeaderFooterReferenceKey[] = [
    'defaultHeaderId',
    'defaultFooterId',
    'firstPageHeaderId',
    'firstPageFooterId',
    'evenPageHeaderId',
    'evenPageFooterId',
];

function validId(id: unknown): id is string {
    return typeof id === 'string' && id.length > 0 && !['__proto__', 'constructor', 'prototype'].includes(id);
}

/** Word materializes empty header/footer parts without a revision when a user first types in them. */
export function isEmptyHeaderFooterCreation(snapshot: IDocumentData, segmentId: string, actions: JSONXActions): boolean {
    if (segmentId || !actions || !snapshot.body || snapshot.documentStyle.documentFlavor === DocumentFlavor.MODERN) return false;
    const parts = new Map<string, 'headers' | 'footers'>();
    const references = new Map<string, 'headers' | 'footers'>();
    const cursor = JSON1.type.readCursor(actions);
    let valid = true;
    cursor.traverse(null, (component) => {
        if (!valid) return;
        valid = false;
        if (Object.keys(component).length !== 1 || !('i' in component)) return;
        const path = cursor.getPath();
        const [root, id] = path;
        if ((root === 'headers' || root === 'footers') && path.length === 2 && validId(id)) {
            if (parts.has(id) || snapshot.headers?.[id] || snapshot.footers?.[id] || snapshot.notes?.[id]) return;
            const incoming = component.i as unknown as IHeaderData;
            const paragraphId = incoming?.body?.paragraphs?.[0]?.paragraphId;
            const sectionId = incoming?.body?.sectionBreaks?.[0]?.sectionId;
            if (!validId(paragraphId) || !validId(sectionId)) return;
            const expected = { [root === 'headers' ? 'headerId' : 'footerId']: id, body: getEmptyHeaderFooterBody(paragraphId, sectionId) };
            if (!Tools.diffValue(expected, incoming)) return;
            parts.set(id, root);
        } else {
            const key = path[path.length - 1] as SectionHeaderFooterReferenceKey;
            const value = component.i;
            if (!referenceKeys.includes(key) || !validId(value) || references.has(value)) return;
            if (root === 'documentStyle' && path.length === 2) {
                if (snapshot.documentStyle[key] != null) return;
            } else if (root === 'body' && id === 'sectionBreaks' && path.length === 4 && typeof path[2] === 'number') {
                const section = snapshot.body?.sectionBreaks?.[path[2]];
                if (!section || section[key] != null) return;
                const sections = getTopLevelSectionBreaks(snapshot.body!);
                const index = sections.findIndex((s) => s.sectionId === section.sectionId);
                if (index < 0 || resolveSectionHeaderFooterReference(snapshot.documentStyle, sections, index, key).segmentId) return;
            } else {
                return;
            }
            references.set(value, key.endsWith('HeaderId') ? 'headers' : 'footers');
        }
        valid = true;
    });
    return valid && parts.size > 0 && parts.size === references.size && [...parts].every(([id, kind]) => references.get(id) === kind);
}

/** Convert the section-property paths used by the header/footer ribbon to ordinary tracked section formatting. */
export function getHeaderFooterFormatEdit(snapshot: IDocumentData, segmentId: string, actions: JSONXActions): JSONXActions {
    if (segmentId || !actions || !snapshot.body?.sectionBreaks?.length) return null;
    const sections = snapshot.body.sectionBreaks;
    const changed = new Map<number, ISectionBreak>();
    let valid = true;
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        if (!valid) return;
        valid = false;
        const path = cursor.getPath();
        const key = path[path.length - 1];
        if (key !== 'marginHeader' && key !== 'marginFooter' && key !== 'useFirstPageHeaderFooter') return;
        if (Object.keys(component).some((k) => k !== 'r' && k !== 'i')) return;
        let targets: ISectionBreak[];
        if (path.length === 4 && path[0] === 'body' && path[1] === 'sectionBreaks' && typeof path[2] === 'number' && sections[path[2]]) {
            targets = [sections[path[2]]];
        } else if (path.length === 2 && path[0] === 'documentStyle') {
            targets = getTopLevelSectionBreaks(snapshot.body!).filter((section) => section[key] === undefined);
        } else {
            return;
        }
        if (!targets.length) return;
        for (const target of targets) {
            const section = changed.get(target.startIndex) ?? { ...target };
            if ('i' in component) {
                const value = component.i;
                if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return;
                if (key === 'useFirstPageHeaderFooter' && value !== BooleanNumber.TRUE && value !== BooleanNumber.FALSE) return;
                section[key] = value;
            } else {
                delete section[key];
            }
            changed.set(target.startIndex, section);
        }
        valid = true;
    });
    if (!valid || !changed.size) return null;
    const text = new TextX();
    let offset = 0;
    for (const [start, section] of [...changed].sort(([left], [right]) => left - right)) {
        text.retain(start - offset).retain(1, { dataStream: '', sectionBreaks: [{ ...section, startIndex: 0 }] }, UpdateDocsAttributeType.REPLACE);
        offset = start + 1;
    }
    return JSONX.getInstance().editOp(text.serialize(), ['body']);
}

/** First-page layout is a section revision. Word applies the odd/even setting to the document. */
export function buildHeaderFooterOptionEdit(snapshot: IDocumentData, segmentId: string, actions: JSONXActions, author: IDocumentRevisionAuthor, date: string, createId: () => string): JSONXActions {
    if (segmentId || !snapshot.body || !actions || snapshot.documentStyle.documentFlavor === DocumentFlavor.MODERN) return null;
    const body = snapshot.body;
    const sections = getTopLevelSectionBreaks(body);
    if (!sections.length) return null;
    const json = JSONX.getInstance();
    const setup = JSON1.type.writeCursor();
    const changed = new Map<number, ISectionBreak>();
    let oddEven: BooleanNumber | undefined;
    let valid = true;
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        if (!valid) return;
        const path = cursor.getPath();
        const key = path[path.length - 1];
        if (path.length === 1 && path[0] === 'body' && component.et === TextX.id && Array.isArray(component.e)) {
            if (component.e.some((a: TextXAction) => a.t !== TextXActionType.RETAIN || a.len !== 0 || a.body)) valid = false;
            return;
        }
        if (key !== 'useFirstPageHeaderFooter' && key !== 'evenAndOddHeaders') {
            setup.mergeTree([...path, component]);
            return;
        }
        const root = path.length === 2 && path[0] === 'documentStyle';
        const section = path.length === 4 && path[0] === 'body' && path[1] === 'sectionBreaks' && typeof path[2] === 'number' && body.sectionBreaks?.[path[2]];
        const owner = root ? snapshot.documentStyle : section;
        const value = component.i;
        if (!owner || (section && !sections.includes(section)) || (value !== BooleanNumber.TRUE && value !== BooleanNumber.FALSE) ||
            Object.keys(component).some((k) => k !== 'i' && k !== 'r') || owner[key] !== component.r) {
            valid = false;
            return;
        }
        if (key === 'evenAndOddHeaders') {
            if (oddEven !== undefined && oddEven !== value) valid = false;
            oddEven = value;
        } else {
            const targets = section ? [section] : sections.filter((s) => s[key] === undefined);
            for (const target of targets) changed.set(target.startIndex, { ...target, [key]: value });
        }
    });
    if (!valid || (!changed.size && oddEven === undefined)) return null;
    const creation = setup.get();
    if (creation && !isEmptyHeaderFooterCreation(snapshot, segmentId, creation)) return null;
    let result = creation;
    function set(path: (string | number)[], old: unknown, value: BooleanNumber): void {
        if (old === value) return;
        result = JSONX.compose(result, old === undefined ? json.insertOp(path, value) : json.replaceOp(path, old, value));
    }
    if (oddEven !== undefined) {
        set(['documentStyle', 'evenAndOddHeaders'], snapshot.documentStyle.evenAndOddHeaders, oddEven);
        for (const section of sections) {
            if (section.evenAndOddHeaders === undefined) continue;
            const index = body.sectionBreaks!.indexOf(section);
            set(['body', 'sectionBreaks', index, 'evenAndOddHeaders'], section.evenAndOddHeaders, oddEven);
        }
    }
    if (!changed.size) return result;
    const text = new TextX();
    let offset = 0;
    for (const [start, section] of [...changed].sort(([left], [right]) => left - right)) {
        const index = body.sectionBreaks!.findIndex((s) => s.startIndex === start);
        set(['body', 'sectionBreaks', index, 'useFirstPageHeaderFooter'], body.sectionBreaks![index].useFirstPageHeaderFooter, section.useFirstPageHeaderFooter!);
        text.retain(start - offset).retain(1, { dataStream: '', sectionBreaks: [{ ...section, startIndex: 0 }] }, UpdateDocsAttributeType.REPLACE);
        offset = start + 1;
    }
    const updates = getRevisionUpdates(trackDocumentTextActions(body, text.serialize(), author, createId, date));
    return updates.length ? JSONX.compose(result, json.editOp([{ t: TextXActionType.RETAIN, len: 0, revisionUpdates: updates }], ['body'])) : result;
}

/** Word duplicates an inherited story when unlinking and removes the duplicate when relinking. */
export function isReviewHeaderFooterLink(snapshot: IDocumentData, segmentId: string, actions: JSONXActions): boolean {
    if (segmentId || !actions || !snapshot.body || snapshot.documentStyle.documentFlavor !== DocumentFlavor.TRADITIONAL) return false;
    const sections = getTopLevelSectionBreaks(snapshot.body);
    let expected: JSONXActions = null;
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        const [root, collection, storageIndex, reference] = cursor.getPath();
        if (root !== 'body' || collection !== 'sectionBreaks' || typeof storageIndex !== 'number' || cursor.getPath().length !== 4) return;
        const key = reference as SectionHeaderFooterReferenceKey;
        if (!referenceKeys.includes(key)) return;
        const section = snapshot.body!.sectionBreaks?.[storageIndex];
        const sectionIndex = section ? sections.indexOf(section) : -1;
        if (sectionIndex < 1) return;
        const context = { snapshot, sections, sectionIndex, storageIndex, key };
        const kind = key.endsWith('HeaderId') ? 'header' : 'footer';
        const stories = kind === 'header' ? snapshot.headers : snapshot.footers;
        const previousId = resolveSectionHeaderFooterReference(snapshot.documentStyle, sections, sectionIndex - 1, key).segmentId;
        const source = previousId && stories?.[previousId];
        if (!source || Object.keys(source.body.revisions ?? {}).length) return;
        let raw;
        if ('i' in component && validId(component.i) && !snapshot.headers?.[component.i] && !snapshot.footers?.[component.i] && !snapshot.notes?.[component.i]) {
            raw = buildUnlinkActions(context, kind, component.i);
        } else if (!('i' in component) && validId(component.r)) {
            // Dropping a different or still-reviewed story requires editing that story.
            if (!Tools.diffValue(stories?.[component.r]?.body, source.body)) return;
            raw = buildLinkActions(context, kind);
        }
        if (raw) expected = raw.reduce<JSONXActions>((left, right) => JSONX.compose(left, right as JSONXActions), null);
    });
    return !!expected && Tools.diffValue(JSON.parse(JSON.stringify(expected)), JSON.parse(JSON.stringify(actions)));
}
