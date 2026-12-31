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

import type { ICustomRange, IDocumentBody } from '@univerjs/core';
import { CustomRangeType } from '@univerjs/core';
import type {
    IDocumentPageCharacterIndex,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonLine,
    IDocumentSkeletonPage,
} from '../../../basics/i-document-skeleton-cached';
import { GlyphType } from '../../../basics/i-document-skeleton-cached';

/** Maps ordinary shaped field text back to the shared editable story, including empty caches. */
export function getHeaderFooterReferenceOffsetMap(original: IDocumentBody, projected: IDocumentBody): number[] | undefined {
    const ranges = (original.customRanges ?? []).filter((range) => range.rangeType === CustomRangeType.FIELD).sort((left, right) => left.startIndex - right.startIndex || right.endIndex - left.endIndex);
    const fields: ICustomRange[] = [];
    const parents: ICustomRange[] = [];
    const children = new Map<ICustomRange, ICustomRange[]>();
    for (const field of ranges) {
        while (parents.length && parents[parents.length - 1].endIndex <= field.startIndex) {
            parents.pop();
        }
        const parent = parents[parents.length - 1];
        if (parent) {
            if (field.startIndex <= parent.startIndex || field.endIndex >= parent.endIndex) {
                return undefined;
            }
            const nested = children.get(parent) ?? [];
            nested.push(field);
            children.set(parent, nested);
        } else {
            fields.push(field);
        }
        parents.push(field);
    }
    const targets = new Map((projected.customRanges ?? []).filter((range) => range.rangeType === CustomRangeType.FIELD).map((range) => [range.rangeId, range]));
    const offsets: number[] = [];
    const mapFields = (nested: ICustomRange[], sourceStart: number, sourceEnd: number, targetStart: number, targetEnd: number, depth: number): boolean => {
        if (depth > 32) {
            return false;
        }
        let source = sourceStart;
        let destination = targetStart;
        for (const field of nested) {
            const target = targets.get(field.rangeId);
            if (!target || target.startIndex < destination || target.endIndex < target.startIndex + 1 ||
                target.endIndex >= targetEnd || field.endIndex >= sourceEnd ||
                field.startIndex < source || field.endIndex < field.startIndex + 1 ||
                original.dataStream.slice(source, field.startIndex + 1) !== projected.dataStream.slice(destination, target.startIndex + 1)) {
                return false;
            }
            for (let index = destination; index <= target.startIndex; index++) {
                offsets[index] = source + index - destination;
            }
            // Keep literal directory text precise when only a nested field result changes.
            if (!mapFields(children.get(field) ?? [], field.startIndex + 1, field.endIndex, target.startIndex + 1, target.endIndex, depth + 1)) {
                const before = field.endIndex - field.startIndex - 1;
                const after = target.endIndex - target.startIndex - 1;
                for (let index = 0; index <= after; index++) {
                    offsets[target.startIndex + 1 + index] = after ? field.startIndex + 1 + Math.floor(index * before / after) : field.endIndex;
                }
            }
            source = field.endIndex;
            destination = target.endIndex;
        }
        if (original.dataStream.slice(source, sourceEnd) !== projected.dataStream.slice(destination, targetEnd)) {
            return false;
        }
        for (let index = destination; index <= targetEnd; index++) {
            offsets[index] = source + index - destination;
        }
        return true;
    };
    return mapFields(fields, 0, original.dataStream.length, 0, projected.dataStream.length, 0) ? offsets : undefined;
}

/** Worker keeps native field coordinates until its next edit consumes the checkpoint. */
export function setReferenceCoordinate<T, K extends keyof T>(target: T, key: K, value: T[K], undo?: Array<() => void>): void {
    if (target[key] === value) {
        return;
    }
    if (undo) {
        const previous = target[key];
        const owned = Object.prototype.hasOwnProperty.call(target, key);
        undo.push(() => {
            if (owned) {
                target[key] = previous;
            } else {
                delete target[key];
            }
        });
    }
    target[key] = value;
}

export function createReferenceParagraphMapper(original: IDocumentBody, projected: IDocumentBody, offsets: readonly number[]): (index: number) => number {
    const byId = new Map<string | undefined, number>();
    for (const paragraph of original.paragraphs ?? []) {
        if (paragraph.paragraphId && !byId.has(paragraph.paragraphId)) byId.set(paragraph.paragraphId, paragraph.startIndex);
    }
    const byIndex = new Map<number, number>();
    for (const paragraph of projected.paragraphs ?? []) {
        const start = byId.get(paragraph.paragraphId);
        if (start != null && !byIndex.has(paragraph.startIndex)) byIndex.set(paragraph.startIndex, start);
    }
    return (index) => byIndex.get(index) ?? original.paragraphs?.find((paragraph) => paragraph.startIndex >= offsets[index])?.startIndex ?? offsets[index];
}

// Compact child ranges share the top-level page origin and have inclusive ends.
// Keep the published index intact for the Worker's next display-space checkpoint.
function remapCharacterIndex(index: IDocumentPageCharacterIndex, offsets: readonly number[], origin: number): IDocumentPageCharacterIndex {
    const relative = (value: number) => offsets[origin + value] - offsets[origin];
    const ranges: number[] = [];
    for (let i = 0; i < index.ranges.length; i += 2) {
        const start = relative(index.ranges[i]);
        const end = relative(index.ranges[i + 1] + 1);
        if (end > start) ranges.push(start, end - 1);
    }
    const children = index.children?.map((child) => ({
        start: relative(child.start),
        end: relative(child.end + 1) - 1,
        index: remapCharacterIndex(child.index, offsets, origin),
    }));
    return children ? { ranges, children } : { ranges };
}

export function remapHeaderFooterReferenceSkeleton(
    page: IDocumentSkeletonPage,
    original: IDocumentBody,
    projected: IDocumentBody,
    offsets: readonly number[],
    paragraphIndex = createReferenceParagraphMapper(original, projected, offsets),
    undo?: Array<() => void>,
    mapGlyph?: (glyph: IDocumentSkeletonGlyph, index: number, line: IDocumentSkeletonLine) => void
): void {
    const mapRange = (range: { st: number; ed: number }): void => {
        const start = range.st;
        const end = range.ed;
        setReferenceCoordinate(range, 'st', offsets[start], undo);
        setReferenceCoordinate(range, 'ed', Math.max(range.st - 1, offsets[end + 1] - 1), undo);
    };
    for (const section of page.sections) {
        for (const column of section.columns) {
            for (const line of column.lines) {
                setReferenceCoordinate(line, 'paragraphIndex', paragraphIndex(line.paragraphIndex), undo);
                for (const divide of line.divides) {
                    let index = divide.st;
                    for (const glyph of divide.glyphGroup) {
                        if (glyph.glyphType !== GlyphType.LIST) {
                            mapGlyph?.(glyph, index, line);
                            const end = index + glyph.count;
                            const count = glyph.count;
                            setReferenceCoordinate(glyph, 'count', offsets[end] - offsets[index], undo);
                            if (count > 0 && glyph.count === 0) {
                                setReferenceCoordinate(glyph, 'referenceSourceBoundary', true, undo);
                            }
                            index = end;
                        }
                    }
                    mapRange(divide);
                }
                mapRange(line);
            }
            mapRange(column);
        }
        mapRange(section);
    }
    for (const table of page.skeTables.values()) {
        for (const row of table.rows) {
            for (const cell of row.cells) {
                remapHeaderFooterReferenceSkeleton(cell, original, projected, offsets, paragraphIndex, undo, mapGlyph);
            }
            mapRange(row);
        }
        mapRange(table);
    }
    for (const group of page.skeColumnGroups?.values() ?? []) {
        for (const column of group.columns) {
            remapHeaderFooterReferenceSkeleton(column.page, original, projected, offsets, paragraphIndex, undo, mapGlyph);
            mapRange(column);
        }
        mapRange(group);
    }
    if (page.characterIndex) {
        setReferenceCoordinate(page, 'characterIndex', remapCharacterIndex(page.characterIndex, offsets, page.st), undo);
    }
    mapRange(page);
}
