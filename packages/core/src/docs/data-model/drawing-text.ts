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

import type { IDocumentBody, IDocumentData, ITextStyle } from '../../types/interfaces/i-document-data';
import { DrawingTypeEnum } from '../../types/interfaces/i-drawing';
import { PARAGRAPH_ID_PREFIX } from '../paragraph-id';

export function getDrawingTextSegmentId(drawingId: string): string {
    return `textBox/${drawingId}`;
}

export function getDrawingTextId(doc: Partial<IDocumentData>, segmentId: string): string | undefined {
    if (!segmentId.startsWith('textBox/') || doc.headers?.[segmentId] || doc.footers?.[segmentId] || doc.notes?.[segmentId]) return;
    const id = segmentId.slice('textBox/'.length);
    return doc.drawings?.[id]?.textBox ? id : undefined;
}

interface ILegacyShapeText {
    text?: string;
    dataModel?: { doc?: { body?: IDocumentBody } };
    fontFamily?: string;
    fontSize?: number;
    color?: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
}

function plainDrawingTextBody(source?: ILegacyShapeText): IDocumentBody {
    const text = (typeof source?.text === 'string' ? source.text : '').replace(/\r\n|\n/g, '\r');
    const dataStream = `${text}\r\n`;
    const paragraphs: NonNullable<IDocumentBody['paragraphs']> = [];
    for (let offset = dataStream.indexOf('\r'); offset !== -1; offset = dataStream.indexOf('\r', offset + 1)) {
        paragraphs.push({
            startIndex: offset,
            paragraphId: `${PARAGRAPH_ID_PREFIX}shape-text-${paragraphs.length}`,
        });
    }
    const style: ITextStyle = {};
    if (source?.fontFamily) style.ff = source.fontFamily;
    if (source?.fontSize !== undefined) style.fs = source.fontSize;
    if (source?.color) style.cl = { rgb: source.color };
    if (source?.bold !== undefined) style.bl = source.bold ? 1 : 0;
    if (source?.italic !== undefined) style.it = source.italic ? 1 : 0;
    if (source?.underline !== undefined) style.ul = { s: source.underline ? 1 : 0 };
    return { dataStream, paragraphs, ...(text && Object.keys(style).length ? { textRuns: [{ st: 0, ed: text.length, ts: style }] } : {}) };
}

/** Older snapshots keep the drawing's Word text story inside the shape resource. */
export function hydrateDocumentDrawingText(doc: Partial<IDocumentData>): void {
    if (!doc.drawings) return;
    const resource = doc.resources?.find((entry) => entry.name === 'DOC_SHAPE_PLUGIN');
    if (!resource?.data) return;
    let shapes: Array<{ id?: string; shapeType?: string; shapeData?: { shapeText?: ILegacyShapeText; formulaBinding?: unknown; smartArt?: unknown } }>;
    try {
        shapes = JSON.parse(resource.data);
    } catch {
        return;
    }
    if (!Array.isArray(shapes)) return;
    for (const shape of shapes) {
        if (!shape?.id) continue;
        const drawing = doc.drawings[shape.id];
        const data = shape?.shapeData;
        if (!drawing || drawing.drawingType !== DrawingTypeEnum.DRAWING_SHAPE || drawing.textBox || data?.formulaBinding || data?.smartArt) continue;
        const text = data?.shapeText;
        const body = text?.dataModel?.doc?.body;
        if (typeof body?.dataStream === 'string') {
            doc.drawings[shape.id] = { ...drawing, textBox: { body } };
        } else if (typeof text?.text === 'string' || shape.shapeType === 'rect') {
            // Plain legacy boxes must produce identical positions and paragraph IDs on every replica.
            doc.drawings[shape.id] = { ...drawing, textBox: { body: plainDrawingTextBody(text) } };
        }
    }
}
