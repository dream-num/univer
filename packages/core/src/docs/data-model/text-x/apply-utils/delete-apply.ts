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

import type { IDocumentBody } from '../../../../types/interfaces/i-document-data';
import { deleteContent } from '../../../../shared/doc-tool';
import {
    deleteBlockRanges,
    deleteColumnGroups,
    deleteCustomBlocks,
    deleteCustomDecorations,
    deleteCustomRanges,
    deleteDocxExportExcludedRanges,
    deleteDocxRawBlocks,
    deleteDocxRawCustomBlocks,
    deleteParagraphs,
    deleteSectionBreaks,
    deleteTables,
    deleteTextRuns,
} from './common';

export function updateAttributeByDelete(body: IDocumentBody, textLength: number, currentIndex: number): IDocumentBody {
    const { dataStream } = body;

    const startIndex = currentIndex;
    const endIndex = currentIndex + textLength;

    const removedRenderedPageBreaks = body.renderedPageBreaks
        ?.filter((offset) => offset >= startIndex && offset < endIndex)
        .map((offset) => offset - startIndex);
    if (body.renderedPageBreaks != null) {
        body.renderedPageBreaks = body.renderedPageBreaks
            .filter((offset) => offset < startIndex || offset >= endIndex)
            .map((offset) => offset >= endIndex ? offset - textLength : offset);
    }

    const removedSettings = body.blockSettings?.filter(({ startIndex: at }) => startIndex <= at && at < endIndex)
        .map((entry) => ({ ...entry, startIndex: entry.startIndex - startIndex }));
    if (body.blockSettings?.length) {
        body.blockSettings = body.blockSettings.filter(({ startIndex: at }) => at < startIndex || at >= endIndex)
            .map((entry) => entry.startIndex < startIndex ? entry : { ...entry, startIndex: entry.startIndex - textLength });
        if (!body.blockSettings.length) delete body.blockSettings;
    }

    const removeTextRuns = deleteTextRuns(body, textLength, currentIndex);

    const removeParagraphs = deleteParagraphs(body, textLength, currentIndex);

    const removeSectionBreaks = deleteSectionBreaks(body, textLength, currentIndex);

    const removeCustomBlocks = deleteCustomBlocks(body, textLength, currentIndex);

    const removeDocxRawCustomBlocks = deleteDocxRawCustomBlocks(body, textLength, currentIndex);

    const removeDocxRawBlocks = deleteDocxRawBlocks(body, textLength, currentIndex);

    const removeDocxExportExcludedRanges = deleteDocxExportExcludedRanges(body, textLength, currentIndex);

    const removeTables = deleteTables(body, textLength, currentIndex);

    const removeColumnGroups = deleteColumnGroups(body, textLength, currentIndex);

    const removeBlockRanges = deleteBlockRanges(body, textLength, currentIndex);

    const removeCustomRanges = deleteCustomRanges(body, textLength, currentIndex);

    const removeCustomDecorations = deleteCustomDecorations(body, textLength, currentIndex);

    let removeDataStream = '';
    if (dataStream) {
        body.dataStream = deleteContent(dataStream, startIndex, endIndex);
        removeDataStream = dataStream.slice(startIndex, endIndex);
    }

    return {
        dataStream: removeDataStream,
        ...(removedSettings?.length && { blockSettings: removedSettings }),
        renderedPageBreaks: removedRenderedPageBreaks,
        textRuns: removeTextRuns,
        paragraphs: removeParagraphs,
        sectionBreaks: removeSectionBreaks,
        customBlocks: removeCustomBlocks,
        docxRawCustomBlocks: removeDocxRawCustomBlocks,
        docxRawBlocks: removeDocxRawBlocks,
        docxExportExcludedRanges: removeDocxExportExcludedRanges,
        tables: removeTables,
        columnGroups: removeColumnGroups,
        blockRanges: removeBlockRanges,
        customRanges: removeCustomRanges,
        customDecorations: removeCustomDecorations,
    };
}
