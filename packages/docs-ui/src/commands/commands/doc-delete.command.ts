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
    DocumentDataModel,
    IAccessor,
    ICommand,
    IDocumentBlockRange,
    IDocumentBody,
    IMultiCommand,
    IMutationInfo,
    IParagraph,
    ITextRange,
    ITextStyle,
    JSONXActions,
    Nullable,
} from '@univerjs/core';
import type {
    IDeleteTextCommandParams,
    IRichTextEditingMutationParams,
    IUpdateTextCommandParams,
} from '@univerjs/docs';
import type { DocumentSkeleton, IRectRangeWithStyle, ITextRangeWithStyle } from '@univerjs/engine-render';
import {
    BlockType,
    BuildTextUtils,
    checkParagraphHasIndentByStyle,
    CommandType,
    DataStreamTreeTokenType,
    DeleteDirection,
    Direction,
    getBlockRangeInterval,
    getParagraphContentStartOffset,
    getRichTextEditPath,
    HorizontalAlign,
    ICommandService,
    IUniverInstanceService,
    JSONX,
    PositionedObjectLayoutType,
    resolveDocumentParagraphBullet,
    sequenceExecuteAsync,
    SHEET_EDITOR_UNITS,
    TextX,
    TextXActionType,
    Tools,
    UniverInstanceType,
    UpdateDocsAttributeType,
} from '@univerjs/core';
import {
    DeleteTextCommand,
    DocHistoryAction,
    DocReviewService,
    DocSelectionManagerService,
    getRichTextEditCommandId,
    SetHeadingCollapsedCommand,
    UpdateTextCommand,
} from '@univerjs/docs';
import { isFirstGlyph } from '@univerjs/engine-render';
import { DocAutoFormatService } from '../../services/doc-auto-format.service';
import { DocMenuStyleService } from '../../services/doc-menu-style.service';
import { IEditorService } from '../../services/editor/editor-manager.service';
import { isHorizontalLineParagraph } from '../../utils/horizontal-line';
import { MoveSelectionOperation } from '../operations/doc-cursor.operation';
import { getCommandSkeleton } from '../util';
import { CutContentCommand } from './clipboard.inner.command';
import { captureTextFormat } from './format-painter.command';
import { getCurrentParagraph } from './util';

export interface IDeleteCustomBlockParams {
    direction: DeleteDirection;
    range: ITextRangeWithStyle;
    unitId: string;
    drawingId: string;
}

// The activeRange need collapsed.
export const DeleteCustomBlockCommand: ICommand<IDeleteCustomBlockParams> = {
    id: 'doc.command.delete-custom-block',
    type: CommandType.COMMAND,
    handler: async (accessor, params: IDeleteCustomBlockParams) => {
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);

        const { direction, range, unitId, drawingId } = params;
        const activeRange = docSelectionManagerService.getActiveTextRange();
        const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);

        if (activeRange == null || documentDataModel == null) {
            return false;
        }

        const { startOffset, segmentId, style } = activeRange;

        const cursor = direction === DeleteDirection.LEFT ? startOffset - 1 : startOffset;

        const textRanges = [
            {
                startOffset: cursor,
                endOffset: cursor,
                style,
            },
        ] as ITextRangeWithStyle[];

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: getRichTextEditCommandId(commandService, unitId),
            params: {
                unitId,
                actions: [],
                textRanges,
                prevTextRanges: [range],
            },
        };

        const textX = new TextX();
        const jsonX = JSONX.getInstance();
        const rawActions: JSONXActions = [];

        if (startOffset > 0) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: direction === DeleteDirection.LEFT ? startOffset - 1 : startOffset,
            });
        }

        textX.push({
            t: TextXActionType.DELETE,
            len: 1,
        });

        const path = getRichTextEditPath(documentDataModel, segmentId);
        rawActions.push(jsonX.editOp(textX.serialize(), path)!);

        const drawing = (documentDataModel.getDrawings() ?? {})[drawingId];
        const drawingOrder = documentDataModel.getDrawingsOrder();
        const drawingIndex = drawingOrder!.indexOf(drawingId);

        const removeDrawingAction = jsonX.removeOp(['drawings', drawingId], drawing);
        const removeDrawingOrderAction = jsonX.removeOp(['drawingsOrder', drawingIndex], drawingId);

        rawActions.push(removeDrawingAction!);
        rawActions.push(removeDrawingOrderAction!);

        doMutation.params.actions = rawActions.reduce((acc, cur) => {
            return JSONX.compose(acc, cur as JSONXActions);
        }, null as JSONXActions);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

interface IMergeTwoParagraphParams {
    direction: DeleteDirection;
    range: ITextRangeWithStyle;
}

export const MergeTwoParagraphCommand: ICommand<IMergeTwoParagraphParams> = {
    id: 'doc.command.merge-two-paragraph',
    type: CommandType.COMMAND,
    handler: async (accessor, params: IMergeTwoParagraphParams) => {
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);

        const { direction, range } = params;

        const activeRange = docSelectionManagerService.getActiveTextRange();
        const ranges = docSelectionManagerService.getTextRanges();

        if (activeRange == null || ranges == null) {
            return false;
        }
        const { segmentId, style } = activeRange;
        const docDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        const originBody = docDataModel?.getSelfOrHeaderFooterModel(segmentId)?.getBody();
        if (docDataModel == null || originBody == null) {
            return false;
        }

        const dataStream = originBody.dataStream;
        const actualRange = activeRange;
        const unitId = docDataModel.getUnitId();

        const { startOffset, collapsed } = actualRange;
        if (!collapsed) {
            return false;
        }

        const startIndex = direction === DeleteDirection.LEFT ? startOffset : startOffset + 1;

        let curParagraph;
        let nextParagraph;

        for (const paragraph of originBody.paragraphs!) {
            if (paragraph.startIndex >= startIndex) {
                nextParagraph = paragraph;
                break;
            }
            curParagraph = paragraph;
        }

        if (curParagraph == null || nextParagraph == null) {
            return false;
        }

        const cursor = direction === DeleteDirection.LEFT ? startOffset - 1 : startOffset;

        const textRanges = [
            {
                startOffset: cursor,
                endOffset: cursor,
                style,
            },
        ] as ITextRangeWithStyle[];

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: getRichTextEditCommandId(commandService, unitId),
            params: {
                unitId,
                segmentId,
                actions: [],
                textRanges,
                prevTextRanges: [range],
            },
        };

        const textX = new TextX();
        const jsonX = JSONX.getInstance();

        if (curParagraph.startIndex > 0) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: curParagraph.startIndex,
            });
        }

        textX.push({
            t: TextXActionType.DELETE,
            len: 1,
        });

        if (nextParagraph.startIndex > curParagraph.startIndex + 1) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: nextParagraph.startIndex - curParagraph.startIndex - 1,
            });
        }
        const tokens = Object.values(DataStreamTreeTokenType) as string[];
        const lastToken = dataStream[curParagraph.startIndex - 1];
        // The pending deletion carries the removed mark and its paragraph properties for rejection.
        const tracking = accessor.has(DocReviewService) && accessor.get(DocReviewService).getWriteMode(docDataModel) === 'suggest';
        if (!tracking && ((lastToken && !tokens.includes(lastToken)) || lastToken === ' ')) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: 1,
                coverType: UpdateDocsAttributeType.REPLACE,
                body: {
                    dataStream: '',
                    paragraphs: [
                        {
                            ...Tools.deepClone(curParagraph),
                            startIndex: 0,
                        },
                    ],
                },
            });
        }

        const path = getRichTextEditPath(docDataModel, segmentId);
        doMutation.params.actions = jsonX.editOp(textX.serialize(), path);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

export const RemoveHorizontalLineCommand: ICommand = {
    id: 'doc.command.remove-horizontal-line',
    type: CommandType.COMMAND,
    handler: async (accessor) => {
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);

        const activeRange = docSelectionManagerService.getActiveTextRange();
        const ranges = docSelectionManagerService.getTextRanges();

        if (activeRange == null || ranges == null) {
            return false;
        }
        const { segmentId, style } = activeRange;
        const docDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        const originBody = docDataModel?.getSelfOrHeaderFooterModel(segmentId)?.getBody();
        if (docDataModel == null || originBody == null) {
            return false;
        }

        const actualRange = activeRange;
        const unitId = docDataModel.getUnitId();

        const { startOffset, collapsed } = actualRange;
        if (!collapsed) {
            return false;
        }

        const paragraph = originBody.paragraphs?.find((p) => p.startIndex === startOffset - 1);

        if (paragraph == null) {
            return false;
        }

        const textRanges = [
            {
                startOffset,
                endOffset: startOffset,
                style,
            },
        ] as ITextRangeWithStyle[];

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: getRichTextEditCommandId(commandService, unitId),
            params: {
                unitId,
                historyAction: DocHistoryAction.DeleteDivider,
                actions: [],
                textRanges,
            },
        };

        const textX = new TextX();
        const jsonX = JSONX.getInstance();

        if (paragraph.startIndex > 0) {
            textX.push({
                t: TextXActionType.RETAIN,
                len: paragraph.startIndex,
            });
        }

        textX.push({
            t: TextXActionType.RETAIN,
            len: 1,
            coverType: UpdateDocsAttributeType.REPLACE,
            body: {
                dataStream: '',
                paragraphs: [
                    {
                        ...Tools.deepClone({
                            ...paragraph,
                            paragraphStyle: {
                                ...paragraph.paragraphStyle,
                                borderBottom: undefined,
                            },
                        }),
                        startIndex: 0,
                    },
                ],
            },
        });

        const path = getRichTextEditPath(docDataModel, segmentId);
        doMutation.params.actions = jsonX.editOp(textX.serialize(), path);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

export function getCursorWhenDelete(textRanges: Readonly<Nullable<ITextRangeWithStyle[]>>, rectRanges: readonly IRectRangeWithStyle[]): number {
    let cursor = 0;

    if (textRanges == null || textRanges.length === 0) {
        if (typeof rectRanges[0].startOffset === 'number') {
            // Put the cursor at the first rect range start.
            const rectRange = rectRanges[0]!;
            const { spanEntireRow, spanEntireTable } = rectRange;

            if (spanEntireTable) {
                // Put the cursor at the first line of deleted table paragraph.
                cursor = rectRange.startOffset! - 3; // 3 is TABLE START, ROW START, CELL START.
            } else if (spanEntireRow) {
                // Put the cursor at the last row's end cell before deleted rows.
                if (rectRange.startRow > 0) {
                    cursor = rectRange.startOffset! - 6; // 6 is ROW START, CELL START, CELL END, ROW END, \r, \n.
                } else {
                    cursor = rectRange.startOffset!;
                }
            } else {
                cursor = rectRanges[0].startOffset;
            }
        }
    } else if (textRanges.length > 0 && rectRanges.length > 0) {
        const textRange = textRanges[0]!;
        const rectRange = rectRanges[0]!;

        if (textRange.startOffset != null && rectRange.startOffset != null) {
            if (textRange.startOffset < rectRange.startOffset) {
                // Put the cursor at the first text range start.
                cursor = textRange.startOffset;
            } else if (textRange.startOffset >= rectRange.startOffset) {
                const { spanEntireRow, spanEntireTable } = rectRange;

                if (spanEntireTable) {
                    // Put the cursor at the first line of deleted table paragraph.
                    cursor = rectRange.startOffset - 3; // 3 is TABLE START, ROW START, CELL START.
                } else if (spanEntireRow) {
                    // Put the cursor at the last row's end cell before deleted rows.
                    cursor = rectRange.startOffset - 6; // 6 is ROW START, CELL START, CELL END, ROW END, \r, \n.
                }
            }
        }
    }

    return cursor;
}

export function isDeleteOffsetInsideBlockRange(body: IDocumentBody, offset: number): boolean {
    return body.blockRanges?.some((blockRange) => {
        const interval = getBlockRangeInterval(blockRange);
        return interval.startOffset < offset && offset < interval.endOffset - 1;
    }) ?? false;
}

export interface IDeleteBoundaryParams {
    granularity?: 'word' | 'line';
}

function selectDeleteBoundary(accessor: IAccessor, direction: Direction, granularity: 'word' | 'line'): boolean {
    const selections = accessor.get(DocSelectionManagerService);
    if (selections.getActiveTextRange()?.collapsed && !selections.getRectRanges()?.length) {
        accessor.get(ICommandService).syncExecuteCommand(MoveSelectionOperation.id, { direction, granularity });
        return selections.getActiveTextRange()?.collapsed === false;
    }

    return true;
}

/** A visible deletion has no live body length. Process its glyph before resolving adjacent editable text. */
function deleteAtFragment(accessor: IAccessor, doc: DocumentDataModel, skeleton: DocumentSkeleton, range: ITextRangeWithStyle, right: boolean): boolean {
    if (!range.collapsed || !range.startNodePosition) return false;
    const { startOffset, segmentId = '', segmentPage = -1 } = range;
    const edge = skeleton.findAdjacentRevisionCaret(startOffset, range.startNodePosition, right, 0, segmentId, segmentPage);
    const position = edge?.fragmentPosition;
    if (!edge || !position) return false;
    const location = skeleton.findGlyphByPosition(edge)?.reviewLocation;
    if (right && location?.length && accessor.get(ICommandService).syncExecuteCommand<IDeleteTextCommandParams>(DeleteTextCommand.id, {
        unitId: doc.getUnitId(),
        range: { ...range, startNodePosition: edge },
        segmentId,
        direction: DeleteDirection.RIGHT,
        fragmentDelete: { revisionId: position.revisionId, start: position.offset, end: position.offset + location.length },
    })) {
        return true;
    }
    accessor.get(DocSelectionManagerService).replaceDocRanges([{
        startOffset,
        endOffset: startOffset,
        startNodePosition: edge,
        segmentId,
        segmentPage,
        style: range.style,
    }], undefined, false);
    return true;
}

// Handle BACKSPACE key.
export const DeleteLeftCommand: ICommand<IDeleteBoundaryParams> = {
    id: 'doc.command.delete-left',

    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        if (params?.granularity && !selectDeleteBoundary(accessor, Direction.LEFT, params.granularity)) {
            return true;
        }

        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);

        let result = true;

        const docDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        if (docDataModel == null) {
            return false;
        }

        const unitId = docDataModel.getUnitId();
        const docSkeletonManagerService = getCommandSkeleton(accessor, unitId);
        const activeRange = docSelectionManagerService.getActiveTextRange();
        const rectRanges = docSelectionManagerService.getRectRanges();
        const ranges = docSelectionManagerService.getTextRanges();
        const skeleton = docSkeletonManagerService?.getSkeleton();

        if (skeleton == null) {
            return false;
        }

        if (rectRanges?.length) {
            const cursor = getCursorWhenDelete(ranges, rectRanges);
            const segmentId = rectRanges[0].segmentId;
            const textRanges = [
                {
                    startOffset: cursor,
                    endOffset: cursor,
                },
            ];
            return commandService.executeCommand(CutContentCommand.id, {
                segmentId,
                textRanges,
            });
        }

        if (activeRange == null || ranges == null) {
            return false;
        }

        const autoFormatResult = await executeDeleteAutoFormat(accessor, DeleteLeftCommand.id);
        if (autoFormatResult != null) {
            return autoFormatResult;
        }

        const { segmentId, style, segmentPage } = activeRange;

        const body = docDataModel.getSelfOrHeaderFooterModel(segmentId)?.getBody();

        if (body == null) {
            return false;
        }

        if (body.revisions && deleteAtFragment(accessor, docDataModel, skeleton, activeRange, false)) return true;

        if (activeRange.collapsed && !segmentId) {
            const hidden = docSkeletonManagerService?.getViewModel().getCollapsedHeadingAtOffset(activeRange.startOffset - 1);
            if (hidden) {
                return commandService.executeCommand(SetHeadingCollapsedCommand.id, {
                    unitId,
                    paragraphId: hidden.paragraphId,
                    collapsed: false,
                });
            }
        }

        const originalLength = body.dataStream.length;
        const typingStyle = captureDeletedTypingStyle(accessor, docDataModel, body, activeRange);
        const actualRange = activeRange;
        const { startOffset, collapsed } = actualRange;
        if (collapsed && shouldResetEmptyCenteredParagraphAlignment(accessor, docDataModel)) {
            const emptyCenteredParagraph = getEmptyCenteredParagraphAtOffset(body, startOffset);
            if (emptyCenteredParagraph != null) {
                return resetEmptyCenteredParagraphAlignment(commandService, docDataModel, segmentId ?? '', emptyCenteredParagraph, style);
            }
        }

        const curGlyph = skeleton.findNodeByCharIndex(startOffset, segmentId, segmentPage);

        const preGlyph = skeleton.findNodeByCharIndex(startOffset - 1, segmentId, segmentPage);
        const afterParagraphBreak = body.dataStream[startOffset - 1] === DataStreamTreeTokenType.PARAGRAPH;
        // A Worker publication can still describe the paragraph before Enter split it.
        // Resolve the editing target and its list style against the current story.
        const candidate = collapsed && (afterParagraphBreak || startOffset === 0 || isFirstGlyph(curGlyph))
            ? body.paragraphs?.find((item) => item.startIndex >= startOffset)
            : undefined;
        const paragraph = candidate && getParagraphContentStartOffset(body, candidate) === startOffset &&
            !isDeleteOffsetInsideBlockRange(body, startOffset)
            ? candidate
            : undefined;
        const isBullet = paragraph && resolveDocumentParagraphBullet(docDataModel.getSnapshot(), paragraph);
        let cursor = startOffset;

        if (paragraph && (isBullet || checkParagraphHasIndentByStyle(paragraph.paragraphStyle))) {
            const paragraphIndex = paragraph.startIndex;

            const updateParagraph: IParagraph = { ...paragraph, startIndex: 0 };

            const paragraphStyle = paragraph.paragraphStyle;

            if (isBullet) {
                if (resolveDocumentParagraphBullet(docDataModel.getSnapshot(), { styleId: paragraph.styleId })) {
                    updateParagraph.bullet = null;
                } else {
                    delete updateParagraph.bullet;
                }
                if (paragraphStyle) {
                    updateParagraph.paragraphStyle = { ...paragraphStyle };
                    // TODO: It maybe need to update codes bellow when we support nested list.
                    const { hanging } = paragraphStyle;
                    if (hanging) {
                        updateParagraph.paragraphStyle.indentStart = { ...hanging };
                        updateParagraph.paragraphStyle.hanging = undefined;
                    }
                }
            } else {
                const bullet = paragraph.bullet;

                if (bullet) {
                    updateParagraph.bullet = bullet;
                }

                if (paragraphStyle) {
                    updateParagraph.paragraphStyle = { ...paragraphStyle };
                    delete updateParagraph.paragraphStyle.hanging;
                    delete updateParagraph.paragraphStyle.indentStart;
                }
            }

            const textRanges = [
                {
                    startOffset: cursor,
                    endOffset: cursor,
                    collapsed: true,
                    style,
                },
            ];

            result = await commandService.executeCommand<IUpdateTextCommandParams>(UpdateTextCommand.id, {
                unitId: docDataModel.getUnitId(),
                updateBody: {
                    dataStream: '',
                    paragraphs: [{ ...updateParagraph }],
                },
                range: {
                    startOffset: paragraphIndex,
                    endOffset: paragraphIndex + 1,
                    collapsed: true,
                },
                textRanges,
                coverType: UpdateDocsAttributeType.REPLACE,
                segmentId,
            });
        } else {
            if (collapsed === true) {
                if (afterParagraphBreak) {
                    const paragraph = body.paragraphs?.find((p) => p.startIndex === startOffset - 1);
                    const paragraphStart = paragraph == null ? 0 : getParagraphContentStartOffset(body, paragraph);
                    const paragraphDataStream = paragraph == null
                        ? ''
                        : body.dataStream.slice(paragraphStart, paragraph.startIndex + 1);

                    if (isHorizontalLineParagraph(paragraphDataStream, paragraph)) {
                        result = await commandService.executeCommand(RemoveHorizontalLineCommand.id);
                    } else {
                        result = await commandService.executeCommand(MergeTwoParagraphCommand.id, {
                            direction: DeleteDirection.LEFT,
                            range: actualRange,
                        });
                    }
                } else if (preGlyph == null) {
                    return true;
                } else if (preGlyph.streamType === '\b') {
                    const drawing = docDataModel.getSnapshot().drawings?.[preGlyph.drawingId ?? ''];

                    if (drawing == null) {
                        return true;
                    }

                    const customBlock = docDataModel.getBody()?.customBlocks?.find((block) => block.blockId === preGlyph.drawingId);

                    const isInlineDrawingOrCustom = drawing.layoutType === PositionedObjectLayoutType.INLINE || customBlock?.blockType === BlockType.CUSTOM;

                    if (isInlineDrawingOrCustom) {
                        const unitId = docDataModel.getUnitId();
                        result = await commandService.executeCommand(DeleteCustomBlockCommand.id, {
                            direction: DeleteDirection.LEFT,
                            range: activeRange,
                            unitId,
                            drawingId: preGlyph.drawingId,
                        });
                    } else {
                        const prePreGlyph = skeleton.findNodeByCharIndex(startOffset - 2);

                        if (prePreGlyph == null) {
                            return true;
                        }

                        cursor -= preGlyph.count;
                        cursor -= prePreGlyph.count;

                        result = await commandService.executeCommand<IDeleteTextCommandParams>(DeleteTextCommand.id, {
                            unitId: docDataModel.getUnitId(),
                            range: {
                                ...activeRange,
                                startOffset: activeRange.startOffset - 1,
                                endOffset: activeRange.endOffset - 1,
                            },
                            segmentId,
                            direction: DeleteDirection.LEFT,
                            len: prePreGlyph.count,
                        });
                    }
                } else {
                    cursor -= preGlyph.count;
                    result = await commandService.executeCommand<IDeleteTextCommandParams>(DeleteTextCommand.id, {
                        unitId: docDataModel.getUnitId(),
                        range: actualRange,
                        segmentId,
                        direction: DeleteDirection.LEFT,
                        len: preGlyph.count,
                    });
                }
            } else {
                const textRanges = getTextRangesWhenDelete(actualRange, [actualRange]);
                // If the selection is not closed, the effect of Delete and
                // BACKSPACE is the same as CUT, so the CUT command is executed.
                result = await commandService.executeCommand(CutContentCommand.id, {
                    segmentId,
                    textRanges,
                    selections: [actualRange],
                });
            }
        }

        if (result && typingStyle && docDataModel.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.dataStream.length !== originalLength) {
            accessor.get(DocMenuStyleService).setStyleCache(typingStyle);
        }
        return result;
    },
};

// handle Delete key
export const DeleteRightCommand: ICommand<IDeleteBoundaryParams> = {
    id: 'doc.command.delete-right',
    type: CommandType.COMMAND,

    handler: async (accessor, params) => {
        if (params?.granularity && !selectDeleteBoundary(accessor, Direction.RIGHT, params.granularity)) {
            return true;
        }

        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const docDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        if (!docDataModel) {
            return false;
        }

        const docSkeletonManagerService = getCommandSkeleton(accessor, docDataModel.getUnitId());
        const commandService = accessor.get(ICommandService);

        const activeRange = docSelectionManagerService.getActiveTextRange();
        const rectRanges = docSelectionManagerService.getRectRanges();
        const ranges = docSelectionManagerService.getTextRanges();
        const skeleton = docSkeletonManagerService?.getSkeleton();

        if (rectRanges?.length) {
            const cursor = getCursorWhenDelete(ranges, rectRanges);
            const segmentId = rectRanges[0].segmentId;
            const textRanges = [
                {
                    startOffset: cursor,
                    endOffset: cursor,
                },
            ];
            return commandService.executeCommand(CutContentCommand.id, {
                segmentId,
                textRanges,
            });
        }

        if (activeRange == null || skeleton == null || ranges == null) {
            return false;
        }

        const autoFormatResult = await executeDeleteAutoFormat(accessor, DeleteRightCommand.id);
        if (autoFormatResult != null) {
            return autoFormatResult;
        }

        const { segmentId, style, segmentPage } = activeRange;

        const body = docDataModel?.getSelfOrHeaderFooterModel(segmentId)?.getBody();
        if (!docDataModel || !body) {
            return false;
        }

        if (body.revisions && deleteAtFragment(accessor, docDataModel, skeleton, activeRange, true)) return true;

        if (activeRange.collapsed && !segmentId) {
            const hidden = docSkeletonManagerService?.getViewModel().getCollapsedHeadingAtOffset(activeRange.startOffset + 1);
            if (hidden) {
                return commandService.executeCommand(SetHeadingCollapsedCommand.id, {
                    unitId: docDataModel.getUnitId(),
                    paragraphId: hidden.paragraphId,
                    collapsed: false,
                });
            }
        }

        const actualRange = activeRange;
        const { startOffset, endOffset, collapsed } = actualRange;
        if (collapsed && shouldResetEmptyCenteredParagraphAlignment(accessor, docDataModel)) {
            const emptyCenteredParagraph = getEmptyCenteredParagraphAtOffset(body, startOffset);
            if (emptyCenteredParagraph != null) {
                return resetEmptyCenteredParagraphAlignment(commandService, docDataModel, segmentId ?? '', emptyCenteredParagraph, style);
            }
        }

        // No need to delete when the cursor is at the last position of the last paragraph.
        if (startOffset === body.dataStream.length - 2 && collapsed) {
            return true;
        }

        let result: boolean = false;
        if (collapsed === true) {
            const needDeleteGlyph = skeleton.findNodeByCharIndex(startOffset, segmentId, segmentPage)!;
            const nextGlyph = skeleton.findNodeByCharIndex(startOffset + 1);

            // Handle delete key at cell content end.
            if (needDeleteGlyph.streamType === DataStreamTreeTokenType.PARAGRAPH && nextGlyph?.streamType === DataStreamTreeTokenType.SECTION_BREAK) {
                return false;
            }

            if (needDeleteGlyph.content === '\r') {
                result = await commandService.executeCommand(MergeTwoParagraphCommand.id, {
                    direction: DeleteDirection.RIGHT,
                    range: activeRange,
                });
            } else if (needDeleteGlyph.streamType === '\b') {
                const drawing = docDataModel.getSnapshot().drawings?.[needDeleteGlyph.drawingId ?? ''];

                if (drawing == null) {
                    return true;
                }

                const isInlineDrawing = drawing.layoutType === PositionedObjectLayoutType.INLINE;

                if (isInlineDrawing) {
                    const unitId = docDataModel.getUnitId();
                    result = await commandService.executeCommand(DeleteCustomBlockCommand.id, {
                        direction: DeleteDirection.RIGHT,
                        range: activeRange,
                        unitId,
                        drawingId: needDeleteGlyph.drawingId,
                    });
                } else {
                    if (nextGlyph == null) {
                        return true;
                    }

                    result = await commandService.executeCommand<IDeleteTextCommandParams>(DeleteTextCommand.id, {
                        unitId: docDataModel.getUnitId(),
                        range: {
                            ...activeRange,
                            startOffset: startOffset + 1,
                            endOffset: endOffset + 1,
                        },
                        segmentId,
                        direction: DeleteDirection.RIGHT,
                        len: nextGlyph.count,
                    });
                }
            } else {
                result = await commandService.executeCommand<IDeleteTextCommandParams>(DeleteTextCommand.id, {
                    unitId: docDataModel.getUnitId(),
                    range: actualRange,
                    segmentId,
                    direction: DeleteDirection.RIGHT,
                    len: needDeleteGlyph.count,
                });
            }
        } else {
            const textRanges = getTextRangesWhenDelete(actualRange, [actualRange]);

            // If the selection is not closed, the effect of Delete and
            // BACKSPACE is the same as CUT, so the CUT command is executed.
            result = await commandService.executeCommand(CutContentCommand.id, {
                segmentId,
                textRanges,
                selections: [actualRange],
            });
        }

        return result;
    },
};

/** Preserve input formatting when deleting the final character of a run or paragraph. */
function captureDeletedTypingStyle(
    accessor: IAccessor,
    document: DocumentDataModel,
    body: IDocumentBody,
    range: ITextRangeWithStyle
): ITextStyle | undefined {
    if (!accessor.has(DocMenuStyleService) || SHEET_EDITOR_UNITS.includes(document.getUnitId())) {
        return;
    }
    // Word resolves the surviving caret style for character-by-character deletion in tables.
    // Selection Backspace still retains the first selected character's style.
    if (range.collapsed && body.tables?.some((table) => range.startOffset > table.startIndex && range.startOffset <= table.endIndex)) {
        return;
    }
    const offset = range.collapsed ? range.startOffset - 1 : range.startOffset;
    // Paragraph merging, drawing removal and structural tokens have their own semantics.
    if (offset < 0 || !body.dataStream[offset] || body.dataStream.charCodeAt(offset) < 32) {
        return;
    }
    const service = accessor.get(DocMenuStyleService);
    const snapshot = document.getSnapshot();
    const style = captureTextFormat(body, { startOffset: offset, endOffset: offset + 1 }, service.getDefaultStyle(), snapshot.lists, snapshot).textStyle;
    const previousStyle = body.textRuns?.find((run) => run.st < offset && run.ed >= offset)?.ts;
    // Undefined properties deliberately mask formatting inherited from the surviving left run.
    const resetStyle = Object.fromEntries(Object.keys(previousStyle ?? {}).map((key) => [key, undefined]));
    return { ...resetStyle, ...style };
}

async function executeDeleteAutoFormat(accessor: IAccessor, commandId: string): Promise<boolean | null> {
    if (!accessor.has(DocAutoFormatService)) {
        return null;
    }

    const commandService = accessor.get(ICommandService);
    const mutations = accessor.get(DocAutoFormatService).onAutoFormat(commandId);
    if (!mutations.length) {
        return null;
    }

    return (await sequenceExecuteAsync(mutations, commandService)).result;
}

// get cursor position when BACKSPACE/DELETE excuse the CutContentCommand.
function getTextRangesWhenDelete(activeRange: ITextRangeWithStyle, ranges: readonly ITextRange[]) {
    let cursor = activeRange.endOffset;

    for (const range of ranges) {
        const { startOffset, endOffset } = range;

        if (startOffset == null || endOffset == null) {
            continue;
        }

        if (endOffset <= activeRange.endOffset) {
            cursor -= endOffset - startOffset;
        }
    }

    const textRanges = [
        {
            startOffset: cursor,
            endOffset: cursor,
            style: activeRange.style,
        },
    ];

    return textRanges;
}

function getEmptyCenteredParagraphAtOffset(body: IDocumentBody, offset: number) {
    const paragraphs = body.paragraphs ?? [];
    for (let i = 0; i < paragraphs.length; i++) {
        const paragraph = paragraphs[i];
        const paragraphTextStart = i === 0 ? 0 : paragraphs[i - 1].startIndex + 1;
        if (
            paragraph.startIndex === paragraphTextStart &&
            paragraph.startIndex === offset &&
            paragraph.paragraphStyle?.horizontalAlign === HorizontalAlign.CENTER
        ) {
            return paragraph;
        }
    }
}

function shouldResetEmptyCenteredParagraphAlignment(accessor: IAccessor, docDataModel: DocumentDataModel) {
    const unitId = docDataModel.getUnitId();
    const isEditor = accessor.has(IEditorService) && accessor.get(IEditorService).isEditor(unitId);
    return !isEditor && !SHEET_EDITOR_UNITS.includes(unitId);
}

function resetEmptyCenteredParagraphAlignment(
    commandService: ICommandService,
    docDataModel: DocumentDataModel,
    segmentId: string,
    paragraph: IParagraph,
    style: ITextRangeWithStyle['style']
) {
    return commandService.executeCommand<IUpdateTextCommandParams>(UpdateTextCommand.id, {
        unitId: docDataModel.getUnitId(),
        updateBody: {
            dataStream: '',
            paragraphs: [{
                ...paragraph,
                startIndex: 0,
                paragraphStyle: {
                    ...paragraph.paragraphStyle,
                    horizontalAlign: HorizontalAlign.LEFT,
                },
            }],
        },
        range: {
            startOffset: paragraph.startIndex,
            endOffset: paragraph.startIndex + 1,
            collapsed: true,
        },
        textRanges: [{
            startOffset: paragraph.startIndex,
            endOffset: paragraph.startIndex,
            collapsed: true,
            style,
        }],
        coverType: UpdateDocsAttributeType.REPLACE,
        segmentId,
    });
}

export interface IDeleteCurrentParagraphCommandParams {
    unitId?: string;
    blockRange?: IDocumentBlockRange;
}

export const DeleteCurrentParagraphCommand: IMultiCommand<IDeleteCurrentParagraphCommandParams> = {
    id: 'doc.command.delete-current-paragraph',
    name: 'doc.command.delete-current-paragraph',
    multi: true,
    priority: 0,
    type: CommandType.COMMAND,
    handler: async (accessor) => {
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);
        const docDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        if (!docDataModel) {
            return false;
        }

        const dataStream = docDataModel.getBody()?.dataStream ?? '';
        const paragraph = getCurrentParagraph(accessor);

        if (!paragraph) {
            return false;
        }

        const actions = BuildTextUtils.selection.delete(
            [{
                startOffset: paragraph.paragraphStart,
                endOffset: dataStream[paragraph.paragraphEnd + 1] === '\n'
                    ? paragraph.paragraphEnd
                    : paragraph.paragraphEnd + 1,
                collapsed: false,
            }],
            docDataModel.getBody()!,
            0,
            undefined,
            true
        );

        const path = getRichTextEditPath(docDataModel);

        const params: IRichTextEditingMutationParams = {
            unitId: docDataModel.getUnitId(),
            actions: JSONX.getInstance().editOp(actions, path),
            textRanges: [{
                startOffset: paragraph.paragraphStart,
                endOffset: paragraph.paragraphStart,
                collapsed: true,
            }],
        };

        return commandService.syncExecuteCommand(getRichTextEditCommandId(commandService, params.unitId), params);
    },
};
