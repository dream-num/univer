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
    ICommand,
    IDocumentBody,
    IMutationInfo,
    IParagraphBorder,
    ITextRangeParam,
} from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import {
    BuildTextUtils,
    CommandType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    getRichTextEditPath,
    ICommandService,
    IUniverInstanceService,
    JSONX,
    PresetListType,
    resolveDocumentParagraphBullet,
    TextX,
    TextXActionType,
    UniverInstanceType,
    UpdateDocsAttributeType,
} from '@univerjs/core';
import {
    DocReviewService,
    DocSelectionManagerService,
    generateParagraphs,
    getRichTextEditCommandId,
    SetHeadingCollapsedCommand,
} from '@univerjs/docs';
import { DocumentViewModel } from '@univerjs/engine-render';
import { getTextRunAtPosition, isTopLevelStructuralGap } from '../../basics/paragraph';
import { DocMenuStyleService } from '../../services/doc-menu-style.service';

export { generateParagraphs };

export enum BreakLineInsertionMode {
    SplitParagraph = 'split-paragraph',
    InsertGap = 'insert-gap',
}

interface IBreakLineCommandParams {
    horizontalLine?: IParagraphBorder;
    insertionMode?: BreakLineInsertionMode;
    textRange?: ITextRangeParam;
    unitId?: string;
}

export const BreakLineCommand: ICommand<IBreakLineCommandParams> = {
    id: 'doc.command.break-line',

    type: CommandType.COMMAND,

    // eslint-disable-next-line max-lines-per-function, complexity
    handler: (accessor, params: IBreakLineCommandParams) => {
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);
        const docMenuStyleService = accessor.get(DocMenuStyleService);
        const selectionParams = params?.unitId
            ? { unitId: params.unitId, subUnitId: params.unitId }
            : undefined;
        const targetTextRanges = docSelectionManagerService.getTextRanges(selectionParams) ?? [];
        const activeTextRange = params?.textRange ?? (selectionParams
            ? targetTextRanges.find((range) => range.isActive)
            : docSelectionManagerService.getActiveTextRange());
        const rectRanges = docSelectionManagerService.getRectRanges(selectionParams);
        if (activeTextRange == null) {
            return false;
        }

        // Just reset the cursor to the active text range start when select both text range and rect range.
        if (rectRanges && rectRanges.length) {
            const { startOffset } = activeTextRange;

            docSelectionManagerService.replaceDocRanges([{
                startOffset,
                endOffset: startOffset,
            }], selectionParams);

            return true;
        }

        const { horizontalLine, insertionMode = BreakLineInsertionMode.SplitParagraph } = params ?? {};
        const { segmentId } = activeTextRange;
        const docDataModel = params?.unitId
            ? univerInstanceService.getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC)
            : univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        let originBody = docDataModel?.getSelfOrHeaderFooterModel(segmentId ?? '')?.getBody();

        if (docDataModel == null || originBody == null) {
            return false;
        }

        const unitId = docDataModel.getUnitId();

        const { startOffset, endOffset } = activeTextRange;

        const paragraphs = originBody.paragraphs ?? [];
        const isBareStructuralGap = isTopLevelStructuralGap(originBody.dataStream, startOffset) &&
            originBody.dataStream[startOffset] !== DataStreamTreeTokenType.PARAGRAPH;
        const insertsAtStructuralGap = insertionMode === BreakLineInsertionMode.InsertGap || isBareStructuralGap;
        let prevParagraph = insertsAtStructuralGap
            ? undefined
            : paragraphs.find((p) => p.startIndex >= startOffset);

        if (!prevParagraph && !insertsAtStructuralGap) {
            return false;
        }
        if (!segmentId && prevParagraph?.headingCollapsed &&
            docDataModel.getSnapshot().documentStyle.documentFlavor === DocumentFlavor.MODERN) {
            const paragraphId = prevParagraph.paragraphId;
            const viewModel = new DocumentViewModel(docDataModel);
            try {
                const isHeading = viewModel.getHeadingSections().some((section) => section.paragraphId === paragraphId);
                if (isHeading) {
                    if (!commandService.syncExecuteCommand(SetHeadingCollapsedCommand.id, { unitId, paragraphId, collapsed: false })) {
                        return false;
                    }
                    originBody = docDataModel.getBody();
                    prevParagraph = originBody?.paragraphs?.find((paragraph) => paragraph.startIndex >= startOffset);
                    if (!originBody || !prevParagraph) {
                        return false;
                    }
                }
            } finally {
                viewModel.dispose();
            }
        }
        const isAtParagraphEnd = startOffset === prevParagraph?.startIndex;
        const prevParagraphIndex = prevParagraph?.startIndex;
        const defaultTextStyle = docMenuStyleService.getDefaultStyle();
        const styleCache = docMenuStyleService.getStyleCache();
        const curTextRun = getTextRunAtPosition(originBody, endOffset, defaultTextStyle, styleCache);
        const insertBody: IDocumentBody = {
            dataStream: DataStreamTreeTokenType.PARAGRAPH,
            paragraphs: generateParagraphs(
                DataStreamTreeTokenType.PARAGRAPH,
                prevParagraph,
                horizontalLine
            ),
            textRuns: [{
                st: 0,
                ed: 1,
                ts: {
                    ...curTextRun.ts,
                },
            }],
        };

        if (docDataModel == null) {
            return false;
        }

        const activeRange = selectionParams
            ? targetTextRanges.find((range) => range.isActive)
            : docSelectionManagerService.getActiveTextRange();

        if (originBody == null) {
            return false;
        }
        const { collapsed } = activeTextRange;
        const cursorMove = insertsAtStructuralGap ? 0 : insertBody.dataStream.length;
        const textRanges = [
            {
                startOffset: startOffset + cursorMove,
                endOffset: startOffset + cursorMove,
                style: activeRange?.style,
                collapsed,
            },
        ];

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: getRichTextEditCommandId(commandService, unitId),
            params: {
                unitId,
                actions: [],
                textRanges,
                debounce: true,
                trigger: BreakLineCommand.id,
            },
        };

        const textX = new TextX();
        const jsonX = JSONX.getInstance();

        if (collapsed) {
            if (startOffset > 0) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: startOffset,
                });
            }

            textX.push({
                t: TextXActionType.INSERT,
                body: insertBody,
                len: insertBody.dataStream.length,
            });
        } else {
            const dos = BuildTextUtils.selection.delete([activeTextRange], originBody, 0, insertBody);
            textX.push(...dos);
        }

        const preserveEmptyParagraphStyle = collapsed && isAtParagraphEnd;
        const previousBullet = prevParagraph && resolveDocumentParagraphBullet(docDataModel.getSnapshot(), prevParagraph);
        const resetParagraphType = previousBullet?.listType === PresetListType.CHECK_LIST_CHECKED ||
            prevParagraph?.paragraphStyle?.headingId;

        const tracking = accessor.has(DocReviewService) && accessor.get(DocReviewService).getWriteMode(docDataModel) === 'suggest';
        // At the end of a heading Word tracks both the inserted mark and the following paragraph's style.
        const resetTrackedParagraph = previousBullet?.listType === PresetListType.CHECK_LIST_CHECKED ||
            (preserveEmptyParagraphStyle && Boolean(prevParagraph?.paragraphStyle?.headingId));
        if (prevParagraph && (resetTrackedParagraph || (!tracking && (preserveEmptyParagraphStyle || resetParagraphType)))) {
            if (prevParagraphIndex != null && activeTextRange.endOffset < prevParagraphIndex) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: prevParagraphIndex - activeTextRange.endOffset,
                });
            }

            textX.push({
                t: TextXActionType.RETAIN,
                len: 1,
                body: {
                    dataStream: '',
                    ...(preserveEmptyParagraphStyle && !tracking)
                        ? {
                            textRuns: [{
                                st: 0,
                                ed: 1,
                                ts: { ...curTextRun.ts },
                            }],
                        }
                        : null,
                    ...resetParagraphType
                        ? {
                            paragraphs: [
                                {
                                    ...prevParagraph,
                                    styleId: isAtParagraphEnd && prevParagraph.paragraphStyle?.headingId ? undefined : prevParagraph.styleId,
                                    paragraphStyle: {
                                        ...prevParagraph.paragraphStyle,
                                        ...isAtParagraphEnd
                                            ? {
                                                headingId: undefined,
                                                namedStyleType: undefined,
                                            }
                                            : null,
                                    },
                                    startIndex: 0,
                                    bullet: prevParagraph.paragraphStyle?.headingId
                                        ? undefined
                                        : {
                                            ...prevParagraph.bullet!,
                                            listType: PresetListType.CHECK_LIST,
                                        },
                                },
                            ],
                        }
                        : null,
                },
                coverType: UpdateDocsAttributeType.REPLACE,
            });
        }

        doMutation.params.textRanges = [{
            startOffset: startOffset + cursorMove,
            endOffset: startOffset + cursorMove,
            collapsed,
            segmentId,
        }];

        const path = getRichTextEditPath(docDataModel, segmentId);
        doMutation.params.segmentId = segmentId;
        doMutation.params.actions = jsonX.editOp(textX.serialize(), path);
        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};
