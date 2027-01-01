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
    IParagraph,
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
    DocSelectionManagerService,
    generateParagraphs,
    RichTextEditingMutation,
    SetHeadingCollapsedCommand,
} from '@univerjs/docs';
import { DocumentViewModel } from '@univerjs/engine-render';
import { getTextRunAtPosition, isTopLevelStructuralGap } from '../../basics/paragraph';
import { DocMenuStyleService } from '../../services/doc-menu-style.service';

export { generateParagraphs };

// IParagraphProperties.outlineLevel uses the OOXML body-text value to exclude a paragraph from the outline.
const BODY_TEXT_OUTLINE_LEVEL = 9;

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

        const { startOffset, endOffset, collapsed } = activeTextRange;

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
        // At the end of a paragraph its mark owns the existing paragraph and heading
        // targets. Keep that mark in place. A horizontal rule decorates the left side.
        const appendParagraph = collapsed && isAtParagraphEnd && !horizontalLine;
        const defaultTextStyle = docMenuStyleService.getDefaultStyle();
        const styleCache = docMenuStyleService.getStyleCache();
        const curTextRun = getTextRunAtPosition(originBody, endOffset, defaultTextStyle, styleCache);
        const insertParagraphs = generateParagraphs(DataStreamTreeTokenType.PARAGRAPH, prevParagraph, horizontalLine);
        const appendedStyle = appendParagraph ? insertParagraphs[0].paragraphStyle : undefined;
        if (appendedStyle?.outlineLevel != null && appendedStyle.outlineLevel < BODY_TEXT_OUTLINE_LEVEL) {
            delete appendedStyle.outlineLevel;
        }

        const previousBullet = prevParagraph && resolveDocumentParagraphBullet(docDataModel.getSnapshot(), prevParagraph);
        const isHeading = Boolean(prevParagraph?.paragraphStyle?.headingId);
        let nextParagraph: IParagraph | undefined;
        if (prevParagraph && (isHeading || previousBullet?.listType === PresetListType.CHECK_LIST_CHECKED)) {
            nextParagraph = appendParagraph ? insertParagraphs[0] : { ...prevParagraph, startIndex: 0 };
            if (isHeading) {
                nextParagraph.bullet = undefined;
                if (isAtParagraphEnd) {
                    nextParagraph.styleId = undefined;
                    nextParagraph.paragraphStyle = {
                        ...nextParagraph.paragraphStyle,
                        headingId: undefined,
                        namedStyleType: undefined,
                    };
                }
            } else {
                nextParagraph.bullet = { ...nextParagraph.bullet, listType: PresetListType.CHECK_LIST };
            }
        }

        const insertBody: IDocumentBody = {
            dataStream: DataStreamTreeTokenType.PARAGRAPH,
            paragraphs: insertParagraphs,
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
            id: RichTextEditingMutation.id,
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
            const insertOffset = appendParagraph ? startOffset + 1 : startOffset;
            if (insertOffset > 0) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: insertOffset,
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
        if (!appendParagraph && prevParagraph && (preserveEmptyParagraphStyle || nextParagraph)) {
            if (endOffset < prevParagraph.startIndex) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: prevParagraph.startIndex - endOffset,
                });
            }

            textX.push({
                t: TextXActionType.RETAIN,
                len: 1,
                body: {
                    dataStream: '',
                    ...(preserveEmptyParagraphStyle ? { textRuns: [{ st: 0, ed: 1, ts: { ...curTextRun.ts } }] } : null),
                    ...(nextParagraph ? { paragraphs: [nextParagraph] } : null),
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
