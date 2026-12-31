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

import type { DocumentDataModel, ICommand } from '@univerjs/core';
import {
    BuildTextUtils,
    CommandType,
    CustomRangeType,
    getBodySlice,
    ICommandService,
    IUniverInstanceService,
    JSONX,
    TextX,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSelectionManagerService, replaceSelectionFactory } from '@univerjs/docs';
import { DocHyperLinkCommandId } from '@univerjs/docs-hyper-link';
import { getDocHyperLinkTargetProperties } from '../../utils/hyper-link-target';

export interface IUpdateDocHyperLinkCommandParams {
    unitId: string;
    linkId: string;
    payload: string;
    label: string;
    segmentId: string;
}

export const UpdateDocHyperLinkCommand: ICommand<IUpdateDocHyperLinkCommandParams> = {
    id: DocHyperLinkCommandId.Update,
    type: CommandType.COMMAND,
    handler(accessor, params) {
        if (!params) {
            return false;
        }
        const { unitId, payload, segmentId, linkId } = params;
        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const currentSelection = docSelectionManagerService.getActiveTextRange();
        const doc = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        if (!currentSelection || !doc) {
            return false;
        }

        const oldBody = doc.getSelfOrHeaderFooterModel(segmentId)?.getBody();
        if (!oldBody) {
            return false;
        }

        const oldLink = oldBody.customRanges?.find((range) => range.rangeId === linkId && range.rangeType === CustomRangeType.HYPERLINK);

        const original = getBodySlice(oldBody, currentSelection.startOffset!, currentSelection.endOffset!);
        const unchangedLabel = params.label === BuildTextUtils.transform.getPlainText(original.dataStream).replace(/[\u001F\u001E]/g, '');
        const textRun = original.textRuns?.[0];
        if (textRun && !unchangedLabel) {
            textRun.ed = params.label.length;
        }

        const target = getDocHyperLinkTargetProperties(payload, doc.getBody(), oldLink?.properties);
        const start = currentSelection.startOffset!;
        const end = currentSelection.endOffset!;
        // Word's Edit Hyperlink dialog assigns TextToDisplay directly. Typing in
        // the label continues to use normal text suggestions.
        const renameOnly = !unchangedLabel && !!oldLink && oldLink.startIndex === start && oldLink.endIndex + 1 === end &&
            Object.entries(target).every(([key, value]) => oldLink.properties?.[key] === value) &&
            !(oldLink.properties?.url && !('url' in target)) &&
            /^[^\u0000-\u001F]+$/u.test(params.label) && /^[^\u0000-\u001F]+$/u.test(original.dataStream) &&
            !oldBody.customRanges?.some((range) => range !== oldLink && range.startIndex < end && start <= range.endIndex) &&
            !oldBody.customDecorations?.some((range) => range.startIndex < end && start <= range.endIndex);
        const replaceSelection = replaceSelectionFactory(accessor, {
            unitId,
            body: {
                ...(unchangedLabel ? original : { dataStream: params.label, textRuns: textRun ? [textRun] : undefined }),
                customRanges: [...(unchangedLabel ? original.customRanges?.filter((range) => range.rangeId !== linkId) ?? [] : []), {
                    rangeId: linkId,
                    rangeType: CustomRangeType.HYPERLINK,
                    startIndex: 0,
                    endIndex: (unchangedLabel ? original.dataStream.length : params.label.length) - 1,
                    properties: {
                        ...target,
                        ...(oldLink?.properties?.textStyleMode ? { textStyleMode: oldLink.properties.textStyleMode } : null),
                        ...(oldLink?.properties?.textColorMode ? { textColorMode: oldLink.properties.textColorMode } : null),
                    },
                }],
            },
            selection: {
                startOffset: currentSelection.startOffset!,
                endOffset: currentSelection.endOffset!,
                collapsed: false,
                segmentId,
            },
        });

        if (!replaceSelection) {
            return false;
        }

        if (renameOnly && oldLink) {
            const label = params.label;
            const edit = new TextX().retain(start).insert(label.length, {
                dataStream: label,
                ...(textRun ? { textRuns: [textRun] } : {}),
                customRanges: [{ ...oldLink, startIndex: 0, endIndex: label.length - 1 }],
            }).delete(end - start);
            replaceSelection.params.actions = JSONX.getInstance().editOp(edit.serialize());
            replaceSelection.params.writeMode = 'direct';
        }
        return commandService.syncExecuteCommand(replaceSelection.id, replaceSelection.params);
    },
};
