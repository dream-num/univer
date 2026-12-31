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

import type { ICustomBlock, IDocumentBody, IDocumentData, IDrawings } from '@univerjs/core';

function projectDrawings(drawings: IDrawings): IDrawings {
    return Object.fromEntries(Object.entries(drawings).map(([id, drawing]) => {
        // The renderer hydrates drawing origins from the authoritative model.
        // Pagination only needs their geometry, including wrapping and effects.
        if ('source' in drawing && typeof drawing.source === 'string' && drawing.source.startsWith('data:image/')) {
            const { source: _source, ...geometry } = drawing;
            return [id, geometry];
        }
        return [id, drawing];
    }));
}

function projectCustomBlock(block: ICustomBlock): ICustomBlock {
    const {
        docxRawXml: _docxRawXml,
        docxExportTs: _docxExportTs,
        ...layoutBlock
    } = block;
    return layoutBlock;
}

function projectDocumentBody(body: IDocumentBody): IDocumentBody {
    const {
        docxRawCustomBlocks: _docxRawCustomBlocks,
        docxRawBlocks: _docxRawBlocks,
        docxExportExcludedRanges: _docxExportExcludedRanges,
        payloads: _payloads,
        customBlocks,
        ...layoutBody
    } = body;
    return {
        ...layoutBody,
        ...(customBlocks == null ? {} : { customBlocks: customBlocks.map(projectCustomBlock) }),
    };
}

function projectStories<T extends { body: IDocumentBody; drawings?: IDrawings }>(stories: Record<string, T>): Record<string, T> {
    return Object.fromEntries(Object.entries(stories).map(([id, story]) => [
        id,
        {
            ...story,
            body: projectDocumentBody(story.body),
            ...(story.drawings == null ? {} : { drawings: projectDrawings(story.drawings) }),
        },
    ]));
}

/**
 * Builds the model snapshot owned by the layout Worker. Exchange-only payloads
 * remain in the authoritative Main model and are deliberately excluded from
 * the structured-clone boundary because they do not affect document geometry.
 */
export function createDocumentLayoutSnapshot(snapshot: IDocumentData): IDocumentData {
    const { resources, body, drawings, headers, footers, footnotes, endnotes, ...layoutSnapshot } = snapshot;
    // Resolve the Word Bi defaults before dropping the exchange resource.
    if (resources?.some((resource) => resource.name === 'DOC_WORD_STYLES_PLUGIN' && resource.data)) {
        layoutSnapshot.documentStyle = {
            ...snapshot.documentStyle,
            textStyle: { complexScriptBold: false, complexScriptItalic: false, ...snapshot.documentStyle.textStyle },
        };
    }
    return {
        ...layoutSnapshot,
        ...(drawings == null ? {} : { drawings: projectDrawings(drawings) }),
        ...(body == null ? {} : { body: projectDocumentBody(body) }),
        ...(headers == null ? {} : { headers: projectStories(headers) }),
        ...(footers == null ? {} : { footers: projectStories(footers) }),
        ...(footnotes == null ? {} : { footnotes: projectStories(footnotes) }),
        ...(endnotes == null ? {} : { endnotes: projectStories(endnotes) }),
    };
}
