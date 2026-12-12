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
    ICustomBlock,
    ICustomColumnGroup,
    ICustomDecoration,
    ICustomRange,
    IDocumentBlockRange,
    IDocumentBody,
    IDocxExportExcludedRange,
    IDocxRawBlock,
    IParagraph,
    ISectionBreak,
    ITextRun,
} from '../../../types/interfaces/i-document-data';
import type { DocumentDataModel } from '../document-data-model';
import type { IRetainAction } from './action-types';
import { merge } from '../../../common/lodash';
import { UpdateDocsAttributeType } from '../../../shared/command-enum';
import { Tools } from '../../../shared/tools';
import { CustomRangeType } from '../../../types/interfaces/i-document-data';
import { getDrawingTextId } from '../drawing-text';
import { DataStreamTreeTokenType } from '../types';
import { PRESERVE_INSERTED_PARAGRAPH_IDS } from './action-types';
import { normalizeTextRuns } from './apply-utils/common';
import { coverTextRuns } from './apply-utils/update-apply';
import { getParagraphContentStartOffsets } from './build-utils/paragraph';

export enum SliceBodyType {
    copy,
    cut,
}

export enum SliceStructuralRangeMode {
    // General slices keep the intersecting portion of each structural range.
    intersect,
    // Mutation and clipboard bodies only carry complete structural ranges.
    contained,
    // ActionIterator splits: keep metadata on the chunk that carries the structural range end.
    ending,
}

function hasStructuralRangeInSlice(startIndex: number, endIndex: number, startOffset: number, endOffset: number, mode: SliceStructuralRangeMode) {
    if (mode === SliceStructuralRangeMode.contained) {
        return startIndex >= startOffset && endIndex <= endOffset;
    }

    if (mode === SliceStructuralRangeMode.ending) {
        return startIndex < endOffset && endIndex > startOffset && endIndex <= endOffset;
    }

    return Math.max(startIndex, startOffset) < Math.min(endIndex, endOffset);
}

function getSlicedStructuralRange(startIndex: number, endIndex: number, startOffset: number, endOffset: number, mode: SliceStructuralRangeMode) {
    if (mode === SliceStructuralRangeMode.intersect) {
        return {
            startIndex: Math.max(startIndex, startOffset) - startOffset,
            endIndex: Math.min(endIndex, endOffset) - startOffset,
        };
    }

    return {
        startIndex: startIndex - startOffset,
        endIndex: endIndex - startOffset,
    };
}

export function getTextRunSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    returnEmptyTextRuns = true
) {
    const { textRuns } = body;

    if (textRuns) {
        const newTextRuns: ITextRun[] = [];

        for (const textRun of textRuns) {
            const { st, ed } = textRun;

            if (Tools.hasIntersectionBetweenTwoRanges(st, ed, startOffset, endOffset)) {
                const clonedTextRun = Tools.deepClone(textRun);
                if (startOffset >= st && startOffset <= ed) {
                    newTextRuns.push({
                        ...clonedTextRun,
                        st: startOffset,
                        ed: Math.min(endOffset, ed),
                    });
                } else if (endOffset >= st && endOffset <= ed) {
                    newTextRuns.push({
                        ...clonedTextRun,
                        st: Math.max(startOffset, st),
                        ed: endOffset,
                    });
                } else {
                    newTextRuns.push(clonedTextRun);
                }
            }
        }

        return normalizeTextRuns(
            newTextRuns.map((tr) => {
                const { st, ed } = tr;
                return {
                    ...tr,
                    st: st - startOffset,
                    ed: ed - startOffset,
                };
            })
        );
    } else if (returnEmptyTextRuns) {
        // In the case of no style before, add the style, removeTextRuns will be empty,
        // in this case, you need to add an empty textRun for undo.
        return [{
            st: 0,
            ed: endOffset - startOffset,
            ts: {},
        }];
    }
}

export function getTableSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    mode = SliceStructuralRangeMode.intersect
) {
    const { tables = [] } = body;
    const newTables = [];
    for (const table of tables) {
        const clonedTable = Tools.deepClone(table);
        const { startIndex, endIndex } = clonedTable;

        if (hasStructuralRangeInSlice(startIndex, endIndex, startOffset, endOffset, mode)) {
            newTables.push({
                ...clonedTable,
                ...getSlicedStructuralRange(startIndex, endIndex, startOffset, endOffset, mode),
            });
        }
    }
    return newTables;
}

export function getBlockRangeSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    mode = SliceStructuralRangeMode.intersect
) {
    const { blockRanges = [] } = body;
    const newBlockRanges: IDocumentBlockRange[] = [];

    for (const blockRange of blockRanges) {
        const { startIndex, endIndex } = blockRange;
        const included = mode === SliceStructuralRangeMode.contained
            ? startIndex >= startOffset && endIndex < endOffset
            : hasStructuralRangeInSlice(startIndex, endIndex, startOffset, endOffset, mode);

        if (!included) {
            continue;
        }

        newBlockRanges.push({
            ...blockRange,
            ...getSlicedStructuralRange(startIndex, endIndex, startOffset, endOffset, mode),
        });
    }

    return newBlockRanges;
}

export function getColumnGroupSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    mode = SliceStructuralRangeMode.intersect
) {
    const { columnGroups = [] } = body;
    const newColumnGroups: ICustomColumnGroup[] = [];

    for (const columnGroup of columnGroups) {
        const clonedColumnGroup = Tools.deepClone(columnGroup);
        const { startIndex, endIndex } = clonedColumnGroup;
        if (body.dataStream[startIndex] !== DataStreamTreeTokenType.COLUMN_GROUP_START) {
            continue;
        }

        if (hasStructuralRangeInSlice(startIndex, endIndex, startOffset, endOffset, mode)) {
            newColumnGroups.push({
                ...clonedColumnGroup,
                ...getSlicedStructuralRange(startIndex, endIndex, startOffset, endOffset, mode),
            });
        }
    }

    return newColumnGroups;
}

export function getParagraphsSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    type = SliceBodyType.cut
) {
    const { paragraphs = [] } = body;
    const newParagraphs: IParagraph[] = [];

    if (type === SliceBodyType.cut) {
        for (const paragraph of paragraphs) {
            const { startIndex } = paragraph;
            if (startIndex >= startOffset && startIndex < endOffset) {
                newParagraphs.push(Tools.deepClone(paragraph));
            }
        }

        if (newParagraphs.length) {
            return newParagraphs.map((p) => ({
                ...p,
                startIndex: p.startIndex - startOffset,
            }));
        }

        return;
    }

    const sortedParagraphs = [...paragraphs].sort((a, b) => a.startIndex - b.startIndex);
    const paragraphStartOffsets = getParagraphContentStartOffsets(body);

    for (const paragraph of sortedParagraphs) {
        const paragraphStart = paragraphStartOffsets.get(paragraph.startIndex) ?? 0;
        const paragraphEnd = paragraph.startIndex;
        const paragraphMarkInRange = paragraphEnd >= startOffset && paragraphEnd < endOffset;
        const paragraphTextIntersectsRange = Math.max(paragraphStart, startOffset) < Math.min(paragraphEnd, endOffset);

        if (paragraphMarkInRange || paragraphTextIntersectsRange) {
            const copy = Tools.deepClone(paragraph);
            copy.startIndex = Math.min(Math.max(paragraphEnd, startOffset), endOffset);
            newParagraphs.push(copy);
        }
    }

    if (newParagraphs.length) {
        return newParagraphs.map((p) => ({
            ...p,
            startIndex: p.startIndex - startOffset,
        }));
    }
}

export function getSectionBreakSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number
) {
    const { sectionBreaks = [] } = body;
    const newSectionBreaks: ISectionBreak[] = [];

    for (const sectionBreak of sectionBreaks) {
        const { startIndex } = sectionBreak;
        if (startIndex >= startOffset && startIndex <= endOffset) {
            newSectionBreaks.push(Tools.deepClone(sectionBreak));
        }
    }

    if (newSectionBreaks.length) {
        return newSectionBreaks.map((sb) => ({
            ...sb,
            startIndex: sb.startIndex - startOffset,
        }));
    }
}

export function getCustomBlockSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number
) {
    return getCustomBlockMetadataSlice(body.customBlocks ?? [], startOffset, endOffset);
}

function getDocxRawCustomBlockSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number
) {
    return getCustomBlockMetadataSlice(body.docxRawCustomBlocks ?? [], startOffset, endOffset);
}

function getCustomBlockMetadataSlice(
    customBlocks: ICustomBlock[],
    startOffset: number,
    endOffset: number
) {
    const newCustomBlocks: ICustomBlock[] = [];

    for (const block of customBlocks) {
        const { startIndex } = block;
        if (startIndex >= startOffset && startIndex < endOffset) {
            newCustomBlocks.push(Tools.deepClone(block));
        }
    }

    if (newCustomBlocks.length) {
        return newCustomBlocks.map((b) => ({
            ...b,
            startIndex: b.startIndex - startOffset,
        }));
    }
}

function getDocxRawBlockSlice(body: IDocumentBody, startOffset: number, endOffset: number): IDocxRawBlock[] {
    return (body.docxRawBlocks ?? [])
        .filter((rawBlock) => rawBlock.startIndex >= startOffset && rawBlock.startIndex < endOffset)
        .map((rawBlock) => ({ ...Tools.deepClone(rawBlock), startIndex: rawBlock.startIndex - startOffset }));
}

function getDocxExportExcludedRangeSlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number
): IDocxExportExcludedRange[] {
    return (body.docxExportExcludedRanges ?? []).flatMap((range) => {
        const start = Math.max(range.start, startOffset);
        const end = Math.min(range.end, endOffset);
        return end > start ? [{ start: start - startOffset, end: end - startOffset }] : [];
    });
}

export function getBodySlice(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    returnEmptyArray = true,
    type = SliceBodyType.cut,
    structuralRangeMode = SliceStructuralRangeMode.intersect
): IDocumentBody {
    const { dataStream } = body;

    const docBody: IDocumentBody = {
        dataStream: dataStream.slice(startOffset, endOffset),
    };

    if (body.renderedPageBreaks != null) {
        docBody.renderedPageBreaks = body.renderedPageBreaks
            .filter((offset) => offset >= startOffset && offset < endOffset)
            .map((offset) => offset - startOffset);
    }

    if ((body as IDocumentBody & Record<string, unknown>)[PRESERVE_INSERTED_PARAGRAPH_IDS]) {
        (docBody as IDocumentBody & Record<string, unknown>)[PRESERVE_INSERTED_PARAGRAPH_IDS] = true;
    }

    if (body.blockSettings?.length) {
        const settings = body.blockSettings.filter(({ startIndex }) => startOffset <= startIndex && startIndex < endOffset);
        if (settings.length) docBody.blockSettings = settings.map((setting) => ({ ...setting, startIndex: setting.startIndex - startOffset }));
    }

    docBody.textRuns = getTextRunSlice(body, startOffset, endOffset, returnEmptyArray);

    const newTables = getTableSlice(body, startOffset, endOffset, structuralRangeMode);
    if (newTables.length) {
        docBody.tables = newTables;
    }

    const newBlockRanges = getBlockRangeSlice(body, startOffset, endOffset, structuralRangeMode);
    if (newBlockRanges.length) {
        docBody.blockRanges = newBlockRanges;
    }

    const newColumnGroups = getColumnGroupSlice(body, startOffset, endOffset, structuralRangeMode);
    if (newColumnGroups.length) {
        docBody.columnGroups = newColumnGroups;
    }

    docBody.paragraphs = getParagraphsSlice(body, startOffset, endOffset, type);
    const sectionBreaks = getSectionBreakSlice(body, startOffset, endOffset - 1);
    if (sectionBreaks) {
        docBody.sectionBreaks = sectionBreaks;
    } else if (returnEmptyArray) {
        docBody.sectionBreaks = [];
    }

    if (type === SliceBodyType.cut) {
        const customDecorations = getCustomDecorationSlice(body, startOffset, endOffset);
        if (customDecorations) {
            docBody.customDecorations = customDecorations;
        } else if (returnEmptyArray) {
            docBody.customDecorations = [];
        }
    }
    const { customRanges } = getCustomRangeSlice(body, startOffset, endOffset);
    if (customRanges) {
        docBody.customRanges = type === SliceBodyType.copy
            ? customRanges.filter((range) =>
                range.rangeType !== CustomRangeType.FIELD ||
                (
                    docBody.dataStream[range.startIndex] === DataStreamTreeTokenType.CUSTOM_RANGE_START &&
                    docBody.dataStream[range.endIndex] === DataStreamTreeTokenType.CUSTOM_RANGE_END
                )
            )
            : customRanges;
    } else if (returnEmptyArray) {
        docBody.customRanges = [];
    }

    docBody.customBlocks = getCustomBlockSlice(body, startOffset, endOffset);
    if (body.docxRawCustomBlocks != null) {
        docBody.docxRawCustomBlocks = getDocxRawCustomBlockSlice(body, startOffset, endOffset) ?? [];
    }
    if (body.docxRawBlocks != null) {
        docBody.docxRawBlocks = getDocxRawBlockSlice(body, startOffset, endOffset);
    }
    if (body.docxExportExcludedRanges != null) {
        docBody.docxExportExcludedRanges = getDocxExportExcludedRangeSlice(body, startOffset, endOffset);
    }

    return docBody;
}

export function getBodySliceForTextXAction(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    returnEmptyArray = true,
    type = SliceBodyType.cut
): IDocumentBody {
    return getBodySlice(body, startOffset, endOffset, returnEmptyArray, type, SliceStructuralRangeMode.contained);
}

export function getBodySliceForSplitTextXAction(
    body: IDocumentBody,
    startOffset: number,
    endOffset: number,
    returnEmptyArray = true,
    type = SliceBodyType.cut
): IDocumentBody {
    return getBodySlice(body, startOffset, endOffset, returnEmptyArray, type, SliceStructuralRangeMode.ending);
}

function shiftBodyMetadata(body: IDocumentBody, leftOffset: number, rightOffset: number): void {
    if (body.renderedPageBreaks != null) {
        body.renderedPageBreaks = body.renderedPageBreaks.map((offset) => offset + leftOffset);
    }
    body.textRuns?.forEach((textRun) => {
        textRun.st += leftOffset;
        textRun.ed += leftOffset;
    });
    body.paragraphs?.forEach((paragraph) => {
        paragraph.startIndex += leftOffset;
    });
    body.customBlocks?.forEach((customBlock) => {
        customBlock.startIndex += leftOffset;
    });
    body.docxRawCustomBlocks?.forEach((customBlock) => {
        customBlock.startIndex += leftOffset;
    });
    body.docxRawBlocks?.forEach((rawBlock) => {
        rawBlock.startIndex += leftOffset;
    });
    body.docxExportExcludedRanges?.forEach((range) => {
        range.start += leftOffset;
        range.end += leftOffset;
    });
    body.customRanges?.forEach((range) => {
        range.startIndex += leftOffset;
        range.endIndex += leftOffset;
    });
    body.customDecorations?.forEach((decoration) => {
        decoration.startIndex += leftOffset;
        decoration.endIndex += rightOffset;
    });
    body.tables?.forEach((table) => {
        table.startIndex += leftOffset;
        table.endIndex += rightOffset;
    });
    body.columnGroups?.forEach((columnGroup) => {
        columnGroup.startIndex += leftOffset;
        columnGroup.endIndex += rightOffset;
    });
}

export function normalizeBody(body: IDocumentBody): IDocumentBody {
    const { dataStream, textRuns, customRanges } = body;
    let leftOffset = 0;
    let rightOffset = 0;

    customRanges?.forEach((range) => {
        if (range.startIndex < 0) {
            leftOffset = Math.max(leftOffset, -range.startIndex);
        }

        if (range.endIndex > dataStream.length - 1) {
            rightOffset = Math.max(rightOffset, range.endIndex - dataStream.length + 1);
        }
    });

    const newData = `${dataStream}`;

    if (textRuns) {
        if (textRuns[0]) {
            textRuns[0].st = textRuns[0].st - leftOffset;
        }

        if (textRuns[textRuns.length - 1]) {
            textRuns[textRuns.length - 1].ed = textRuns[textRuns.length - 1].ed + rightOffset;
        }
    }

    shiftBodyMetadata(body, leftOffset, rightOffset);

    return {
        ...body,
        dataStream: newData,
    };
}

export function getCustomRangeSlice(body: IDocumentBody, startOffset: number, endOffset: number) {
    if (body.customRanges == null) {
        return {};
    }

    const { customRanges } = body;
    const leftOffset = 0;
    const rightOffset = 0;
    const relativeCustomRanges = customRanges
        .filter((customRange) => Math.max(customRange.startIndex, startOffset) <= Math.min(customRange.endIndex, endOffset - 1))
        .map((range) => ({
            ...range,
            startIndex: Math.max(range.startIndex, startOffset),
            endIndex: Math.min(range.endIndex, endOffset - 1),
        }));

    return {
        customRanges: relativeCustomRanges.map((range) => ({
            ...range,
            startIndex: range.startIndex - startOffset,
            endIndex: range.endIndex - startOffset,
        })),
        leftOffset,
        rightOffset,
    };
}

export function getCustomDecorationSlice(body: IDocumentBody, startOffset: number, endOffset: number) {
    if (body.customDecorations == null) {
        return;
    }

    const { customDecorations = [] } = body;
    const customDecorationSlice: ICustomDecoration[] = [];
    customDecorations.forEach((range) => {
        // 34 35
        // ranges and selection has overlap
        if (Math.max(range.startIndex, startOffset) <= Math.min(range.endIndex, endOffset - 1)) {
            const copy = Tools.deepClone(range);
            customDecorationSlice.push({
                ...copy,
                startIndex: Math.max(copy.startIndex - startOffset, 0),
                endIndex: Math.min(copy.endIndex, endOffset - 1) - startOffset,
            });
        }
    });

    return customDecorationSlice;
}

function composeTextRuns(
    updateDataTextRuns: ITextRun[] | undefined,
    originTextRuns: ITextRun[] | undefined,
    coverType: UpdateDocsAttributeType
): ITextRun[] | undefined {
    if (updateDataTextRuns == null || originTextRuns == null) {
        return updateDataTextRuns ?? originTextRuns;
    }

    return coverTextRuns(updateDataTextRuns, originTextRuns, coverType);
}

function composeCustomRanges(
    updateDataCustomRanges: ICustomRange[] | undefined,
    originCustomRanges: ICustomRange[] | undefined,
    coverType: UpdateDocsAttributeType
): ICustomRange[] | undefined {
    if (updateDataCustomRanges == null || originCustomRanges == null) {
        return updateDataCustomRanges ?? originCustomRanges;
    }

    if (originCustomRanges.length === 0 || updateDataCustomRanges.length === 0) {
        return updateDataCustomRanges;
    }

    if (coverType === UpdateDocsAttributeType.REPLACE) {
        return updateDataCustomRanges.map((range) => ({ ...range }));
    }

    const updates = new Map(updateDataCustomRanges.map((range) => [range.rangeId, range]));
    // Hyperlinks are exclusive: a replacement can have a new id at the same
    // boundaries. Nested FIELD/SDT entities still compose by their own ids.
    const composed = originCustomRanges.filter((range) => !updateDataCustomRanges.some((update) =>
        range.rangeType === CustomRangeType.HYPERLINK &&
        update.rangeType === CustomRangeType.HYPERLINK &&
        update.rangeId !== range.rangeId &&
        update.startIndex === range.startIndex && update.endIndex === range.endIndex
    )).map((range) => {
        const update = updates.get(range.rangeId);
        if (update == null) {
            return range;
        }
        updates.delete(range.rangeId);
        return { ...range, ...update };
    });
    return [...composed, ...updates.values()];
}

function composeCustomDecorations(
    updateDataCustomDecorations: ICustomDecoration[],
    originCustomDecorations: ICustomDecoration[],
    coverType: UpdateDocsAttributeType
) {
    if (originCustomDecorations.length === 0 || updateDataCustomDecorations.length === 0) {
        return updateDataCustomDecorations;
    }

    if (coverType === UpdateDocsAttributeType.REPLACE) {
        return updateDataCustomDecorations;
    } else {
        return [
            ...updateDataCustomDecorations,
            ...originCustomDecorations.filter((originCustomDecoration) => {
                return !updateDataCustomDecorations.some((updateDataCustomDecoration) => {
                    return originCustomDecoration.id === updateDataCustomDecoration.id;
                });
            }),
        ];
    }
}

export function composeBody(
    thisBody: IDocumentBody,
    otherBody: IDocumentBody,
    coverType: UpdateDocsAttributeType = UpdateDocsAttributeType.COVER
): IDocumentBody {
    if (otherBody.dataStream !== '') {
        throw new Error('Cannot compose other body with non-empty dataStream');
    }

    const retBody: IDocumentBody = {
        dataStream: thisBody.dataStream,
    };

    // Soft-break provenance belongs to the inserted tokens, not to text formatting.
    if (thisBody.renderedPageBreaks != null) {
        retBody.renderedPageBreaks = [...thisBody.renderedPageBreaks];
    }

    if (
        (thisBody as IDocumentBody & Record<string, unknown>)[PRESERVE_INSERTED_PARAGRAPH_IDS] ||
        (otherBody as IDocumentBody & Record<string, unknown>)[PRESERVE_INSERTED_PARAGRAPH_IDS]
    ) {
        (retBody as IDocumentBody & Record<string, unknown>)[PRESERVE_INSERTED_PARAGRAPH_IDS] = true;
    }

    const {
        textRuns: thisTextRuns,
        paragraphs: thisParagraphs = [],
        customRanges: thisCustomRanges,
        customDecorations: thisCustomDecorations = [],
        columnGroups: thisColumnGroups = [],
        blockRanges: thisBlockRanges = [],
    } = thisBody;
    const {
        textRuns: otherTextRuns,
        paragraphs: otherParagraphs = [],
        customRanges: otherCustomRanges,
        customDecorations: otherCustomDecorations = [],
        columnGroups: otherColumnGroups = [],
        blockRanges: otherBlockRanges = [],
    } = otherBody;

    retBody.textRuns = composeTextRuns(otherTextRuns, thisTextRuns, coverType);

    retBody.customRanges = composeCustomRanges(otherCustomRanges, thisCustomRanges, coverType);

    const customDecorations = composeCustomDecorations(otherCustomDecorations, thisCustomDecorations, coverType);
    if (customDecorations.length) {
        retBody.customDecorations = customDecorations;
    }

    const paragraphs: IParagraph[] = [];

    let thisIndex = 0;
    let otherIndex = 0;

    while (thisIndex < thisParagraphs.length && otherIndex < otherParagraphs.length) {
        const thisParagraph = thisParagraphs[thisIndex];
        const otherParagraph = otherParagraphs[otherIndex];

        const { startIndex: thisStart } = thisParagraph;
        const { startIndex: otherStart } = otherParagraph;

        if (thisStart === otherStart) {
            paragraphs.push(merge(thisParagraph, otherParagraph));
            thisIndex++;
            otherIndex++;
        } else if (thisStart < otherStart) {
            paragraphs.push(Tools.deepClone(thisParagraph));
            thisIndex++;
        } else {
            paragraphs.push(Tools.deepClone(otherParagraph));
            otherIndex++;
        }
    }

    if (thisIndex < thisParagraphs.length) {
        paragraphs.push(...thisParagraphs.slice(thisIndex));
    }

    if (otherIndex < otherParagraphs.length) {
        paragraphs.push(...otherParagraphs.slice(otherIndex));
    }

    if (paragraphs.length) {
        retBody.paragraphs = paragraphs;
    }

    if (thisBody.blockSettings?.length || otherBody.blockSettings?.length) {
        const byAnchor = new Map(thisBody.blockSettings?.map((setting) => [setting.startIndex, setting]));
        for (const setting of otherBody.blockSettings ?? []) {
            if (thisBody.dataStream && setting.value === null) byAnchor.delete(setting.startIndex);
            else byAnchor.set(setting.startIndex, setting);
        }
        if (byAnchor.size) retBody.blockSettings = [...byAnchor.values()].sort((left, right) => left.startIndex - right.startIndex);
    }

    const blockRanges = composeDocumentBlockRanges(thisBlockRanges, otherBlockRanges);
    if (blockRanges.length) {
        retBody.blockRanges = blockRanges;
    }

    const columnGroups = composeColumnGroups(thisColumnGroups, otherColumnGroups);
    if (columnGroups.length) {
        retBody.columnGroups = columnGroups;
    }

    return retBody;
}

function composeDocumentBlockRanges(
    thisRanges: IDocumentBlockRange[],
    otherRanges: IDocumentBlockRange[]
): IDocumentBlockRange[] {
    if (!thisRanges.length) {
        return otherRanges;
    }

    if (!otherRanges.length) {
        return thisRanges;
    }

    const byId = new Map(thisRanges.map((range) => [range.blockId, Tools.deepClone(range)]));
    otherRanges.forEach((range) => byId.set(range.blockId, Tools.deepClone(range)));

    return Array.from(byId.values()).sort((left, right) => left.startIndex - right.startIndex);
}

function composeColumnGroups(
    thisRanges: ICustomColumnGroup[],
    otherRanges: ICustomColumnGroup[]
): ICustomColumnGroup[] {
    if (!thisRanges.length) {
        return otherRanges;
    }

    if (!otherRanges.length) {
        return thisRanges;
    }

    const byId = new Map(thisRanges.map((range) => [range.columnGroupId, Tools.deepClone(range)]));
    otherRanges.forEach((range) => byId.set(range.columnGroupId, Tools.deepClone(range)));

    return Array.from(byId.values()).sort((left, right) => left.startIndex - right.startIndex);
}

export function isUselessRetainAction(action: IRetainAction): boolean {
    if (action.rangeUpdates?.length || action.revisionUpdates?.length || action.oldRevisionUpdates?.length || action.revisionAnchors?.length) {
        return false;
    }
    const { body } = action;

    if (body?.blockSettings?.length) return false;
    if (body == null) {
        return true;
    }

    const { textRuns, paragraphs, sectionBreaks, customRanges, customBlocks, docxRawCustomBlocks, docxRawBlocks, docxExportExcludedRanges, customDecorations, tables, columnGroups, blockRanges } = body;

    if (textRuns == null && paragraphs == null && sectionBreaks == null && customRanges == null && customBlocks == null && docxRawCustomBlocks == null && docxRawBlocks == null && docxExportExcludedRanges == null && customDecorations == null && tables == null && columnGroups == null && blockRanges == null) {
        return true;
    }

    return false;
}

export function getRichTextEditPath(docDataModel: DocumentDataModel, segmentId = '') {
    if (!segmentId) {
        return ['body'];
    }

    const snapshot = docDataModel.getSnapshot();
    const drawingId = getDrawingTextId(snapshot, segmentId);
    if (drawingId) return ['drawings', drawingId, 'textBox', 'body'];
    const { headers, footers } = snapshot;
    if (snapshot.notes?.[segmentId] != null) {
        return ['notes', segmentId, 'body'];
    }

    if (headers == null && footers == null) {
        throw new Error('Document data model must have headers or footers when update by segment id');
    }

    if (headers?.[segmentId] != null) {
        return ['headers', segmentId, 'body'];
    } else if (footers?.[segmentId] != null) {
        return ['footers', segmentId, 'body'];
    } else {
        throw new Error('Segment id not found in headers or footers');
    }
}
