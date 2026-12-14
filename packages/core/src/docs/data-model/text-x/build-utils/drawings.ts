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

import type { ITextRange, ITextRangeParam } from '../../../../sheets/typedef';
import type { IDocumentBody, IDocumentData, IDrawingParam } from '../../../../types/interfaces';
import type { DocumentDataModel } from '../../document-data-model';
import type { JSONXActions } from '../../json-x/json-x';
import { createParagraphId } from '../../../paragraph-id';
import { getDrawingTextSegmentId } from '../../drawing-text';
import { JSONX } from '../../json-x/json-x';
import { DataStreamTreeTokenType } from '../../types';
import { TextXActionType } from '../action-types';
import { TextX } from '../text-x';
import { getRichTextEditPath } from '../utils';
import { deleteSelectionTextX } from './text-x-utils';

export interface IAddDrawingParam {
    selection: ITextRangeParam;
    documentDataModel: DocumentDataModel;
    drawings: IDrawingParam[];
}

export function getCustomBlockIdsInSelections(body: IDocumentBody, selections: ITextRange[]): string[] {
    const customBlockIds: string[] = [];
    const { customBlocks = [] } = body;

    for (const selection of selections) {
        const { startOffset, endOffset } = selection;

        if (startOffset == null || endOffset == null) {
            continue;
        }

        for (const customBlock of customBlocks) {
            const { startIndex } = customBlock;

            if (startIndex >= startOffset && startIndex < endOffset) {
                customBlockIds.push(customBlock.blockId);
            }
        }
    }

    return customBlockIds;
}

export function removeDrawingReferences(
    documentData: Pick<IDocumentData, 'body' | 'drawings' | 'drawingsOrder' | 'notes' | 'headers' | 'footers'>,
    selections: ITextRange[],
    body: IDocumentBody | undefined = documentData.body,
    segmentId = ''
): JSONXActions[] {
    if (!body) {
        return [];
    }
    const ids = new Set(getCustomBlockIdsInSelections(body, selections));
    if (!ids.size) return [];
    const retained = new Set<string>();
    const stories = new Map<string, IDocumentBody | undefined>();
    if (!documentData.notes?.[segmentId]) {
        stories.set('', documentData.body);
        for (const group of [documentData.headers, documentData.footers]) {
            for (const [id, story] of Object.entries(group ?? {})) stories.set(id, story.body);
        }
    }
    stories.set(segmentId, body);
    for (const [id, story] of stories) {
        for (const block of story?.customBlocks ?? []) {
            if (id !== segmentId || !selections.some(({ startOffset, endOffset }) => block.startIndex >= startOffset && block.startIndex < endOffset)) {
                retained.add(block.blockId);
            }
        }
        for (const revision of Object.values(story?.revisions ?? {})) {
            if ('fragment' in revision) {
                for (const block of revision.fragment.customBlocks ?? []) retained.add(block.blockId);
            }
        }
    }
    return removeDrawingsById(documentData, ids, segmentId, retained);
}

/** Resolve group membership and live or pending nested drawing anchors in the same drawing store. */
export function getDrawingDependencies(drawings: NonNullable<IDocumentData['drawings']>, segmentId = '') {
    const children = new Map<string, string[]>();
    const textBoxes: string[] = [];
    function addChild(owner: string, child: string) {
        const list = children.get(owner);
        if (list) list.push(child);
        else children.set(owner, [child]);
    }
    for (const drawing of Object.values(drawings)) {
        const { drawingId, groupId, textBox } = drawing;
        if (groupId) addChild(groupId, drawingId);
        if (!textBox) continue;
        textBoxes.push(drawingId);
        // The caller already collected the edited story after the selection or decision.
        if (getDrawingTextSegmentId(drawingId) === segmentId) continue;
        const addBlocks = (body: IDocumentBody) => {
            for (const block of body.customBlocks ?? []) {
                if (!block.noteType) addChild(drawingId, block.blockId);
            }
        };
        addBlocks(textBox.body);
        for (const revision of Object.values(textBox.body.revisions ?? {})) {
            if ('fragment' in revision) addBlocks(revision.fragment);
        }
    }
    // Set iteration also visits newly discovered children, including nested text boxes and groups.
    function expand(ids: Set<string>) {
        for (const id of ids) {
            for (const child of children.get(id) ?? []) ids.add(child);
            const parent = drawings[id]?.groupId;
            if (parent) ids.add(parent);
        }
    }
    return { expand, textBoxes };
}

export function removeDrawingsById(
    documentData: Pick<IDocumentData, 'drawings' | 'drawingsOrder' | 'notes'>,
    ids: Iterable<string>,
    segmentId: string,
    retained: ReadonlySet<string> = new Set(),
    onRemove?: (id: string, drawing: NonNullable<IDocumentData['drawings']>[string]) => void
): JSONXActions[] {
    const removedIds = new Set(ids);
    if (!removedIds.size) return [];
    const footnote = documentData.notes?.[segmentId];
    const source = footnote ?? documentData;
    const prefix = footnote ? ['notes', segmentId] : [];
    const drawings = source.drawings ?? {};
    const drawingOrder = source.drawingsOrder ?? [];
    const { expand, textBoxes } = getDrawingDependencies(drawings, segmentId);
    // When the last independently anchored child goes away its group may also be unreferenced.
    expand(removedIds);
    const kept = new Set(retained);
    for (const id of textBoxes) {
        if (!removedIds.has(id)) kept.add(id);
    }
    expand(kept);
    const blockIds = [...removedIds].filter((id) => !kept.has(id)).sort((left, right) => drawingOrder.indexOf(right) - drawingOrder.indexOf(left));
    const jsonX = JSONX.getInstance();
    const actions: JSONXActions[] = [];

    for (const blockId of blockIds) {
        const drawing = drawings[blockId];
        if (drawing != null) {
            const removeDrawingAction = jsonX.removeOp([...prefix, 'drawings', blockId], drawing);
            if (removeDrawingAction) {
                actions.push(removeDrawingAction);
                onRemove?.(blockId, drawing);
            }
        }

        const drawingIndex = drawingOrder.indexOf(blockId);
        if (drawingIndex >= 0) {
            const removeDrawingOrderAction = jsonX.removeOp([...prefix, 'drawingsOrder', drawingIndex], blockId);
            if (removeDrawingOrderAction) {
                actions.push(removeDrawingOrderAction);
            }
        }
    }

    return actions;
}

/** Install the resources for newly anchored drawings in their owning story's z-order. */
export function insertDrawingResources(
    snapshot: Pick<IDocumentData, 'drawings' | 'drawingsOrder' | 'notes'>,
    segmentId: string,
    drawings: IDrawingParam[],
    insertAt?: number
): JSONXActions {
    if (!drawings.length) return null;
    const note = snapshot.notes?.[segmentId];
    const source = note ?? snapshot;
    const prefix = note ? ['notes', segmentId] : [];
    const json = JSONX.getInstance();
    let result: JSONXActions = null;
    if (!source.drawings) result = json.insertOp([...prefix, 'drawings'], {});
    if (!source.drawingsOrder) result = JSONX.compose(result, json.insertOp([...prefix, 'drawingsOrder'], []));
    let index = insertAt ?? source.drawingsOrder?.length ?? 0;
    for (const drawing of drawings) {
        result = JSONX.compose(result, json.insertOp([...prefix, 'drawings', drawing.drawingId], drawing));
        result = JSONX.compose(result, json.insertOp([...prefix, 'drawingsOrder', index++], drawing.drawingId));
    }
    return result;
}

export const addDrawing = (param: IAddDrawingParam) => {
    const { selection, documentDataModel, drawings } = param;
    const { collapsed, startOffset, segmentId } = selection;
    const textX = new TextX();
    const jsonX = JSONX.getInstance();
    const rawActions: JSONXActions = [];
    const body = documentDataModel.getSelfOrHeaderFooterModel(segmentId)?.getBody();

    if (!body) {
        return false;
    }

    const snapshot = documentDataModel.getSnapshot();
    const footnote = snapshot.notes?.[segmentId ?? ''];
    const source = footnote ?? snapshot;
    const drawingOrder = source.drawingsOrder ?? [];
    let insertDrawingIndex = drawingOrder.length;
    const insertOffset = collapsed ? normalizeDrawingInsertOffset(body, startOffset ?? 0) : (startOffset ?? 0);

    // Step 1: Insert placeholder `\b` in dataStream and add drawing to customBlocks.
    if (collapsed) {
        if (insertOffset > 0) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: insertOffset,
            });
        }
    } else {
        const dos = deleteSelectionTextX([selection], body, 0, null, false);
        textX.push(...dos);

        const removals = removeDrawingReferences(snapshot, [selection], body, segmentId);
        for (const action of removals) {
            // A single anchor can own several entries in the drawing order.
            if (Array.isArray(action) && action[footnote ? 2 : 0] === 'drawingsOrder') insertDrawingIndex--;
            if (action) {
                rawActions.push(action);
            }
        }
    }

    const insertBody = buildDrawingInsertBody(body, drawings, insertOffset);
    textX.push({
        t: TextXActionType.INSERT,
        body: insertBody,
        len: insertBody.dataStream.length,
    });

    const path = getRichTextEditPath(documentDataModel, segmentId);
    const placeHolderAction = jsonX.editOp(textX.serialize(), path);

    rawActions.push(placeHolderAction!);

    // Step 2: add drawing to drawings and drawingsOrder fields.
    const edit = rawActions.reduce((acc, cur) => {
        return JSONX.compose(acc, cur as JSONXActions);
    }, null as JSONXActions);
    return JSONX.compose(edit, insertDrawingResources(snapshot, segmentId ?? '', drawings, insertDrawingIndex));
};

function normalizeDrawingInsertOffset(body: IDocumentBody, offset: number): number {
    const { dataStream } = body;
    if (offset === 0 && dataStream[0] === DataStreamTreeTokenType.PARAGRAPH) {
        return 1;
    }

    if (
        dataStream[offset] === DataStreamTreeTokenType.SECTION_BREAK &&
        dataStream[offset - 1] === DataStreamTreeTokenType.PARAGRAPH &&
        isInsideTableCell(dataStream, offset)
    ) {
        return offset - 1;
    }

    return offset;
}

function isInsideTableCell(dataStream: string, offset: number): boolean {
    let cellDepth = 0;
    for (let index = 0; index < offset; index++) {
        if (dataStream[index] === DataStreamTreeTokenType.TABLE_CELL_START) {
            cellDepth++;
        } else if (dataStream[index] === DataStreamTreeTokenType.TABLE_CELL_END) {
            cellDepth = Math.max(0, cellDepth - 1);
        }
    }

    return cellDepth > 0;
}

function buildDrawingInsertBody(body: IDocumentBody, drawings: IDrawingParam[], insertOffset: number): IDocumentBody {
    const placeholders = DataStreamTreeTokenType.CUSTOM_BLOCK.repeat(drawings.length);
    const needsTrailingParagraph = body.dataStream[insertOffset] === DataStreamTreeTokenType.SECTION_BREAK || body.dataStream[insertOffset] === undefined;
    const dataStream = needsTrailingParagraph ? `${placeholders}${DataStreamTreeTokenType.PARAGRAPH}` : placeholders;

    return {
        dataStream,
        customBlocks: drawings.map((drawing, i) => ({
            startIndex: i,
            blockId: drawing.drawingId,
        })),
        ...(needsTrailingParagraph
            ? {
                paragraphs: [{
                    startIndex: placeholders.length,
                    paragraphId: createParagraphId(new Set(body.paragraphs?.map((paragraph) => paragraph.paragraphId))),
                }],
            }
            : {}),
    };
}
