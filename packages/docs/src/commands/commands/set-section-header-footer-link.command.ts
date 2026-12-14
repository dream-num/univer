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
    JSONXActions,
    SectionHeaderFooterKind,
    SectionHeaderFooterVariant,
} from '@univerjs/core';
import {
    CommandType,
    DocumentFlavor,
    getSectionHeaderFooterReferenceKey,
    ICommandService,
    IPermissionService,
    IUniverInstanceService,
    JSONX,
    resolveSectionHeaderFooterReference,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import { UnitAction } from '@univerjs/protocol';
import type { IRichTextEditingMutationParams } from '../mutations/core-editing.mutation';
import { DocReviewService } from '../../services/doc-review.service';
import { getDocumentPermissionValue } from '../../services/permission/document-permission';
import { buildLinkActions, buildUnlinkActions } from '../../utils/section-header-footer-link';
import { getTopLevelSectionBreaks } from '../../utils/sections';
import { RichTextEditingMutation } from '../mutations/core-editing.mutation';

export interface ISetSectionHeaderFooterLinkCommandParams {
    unitId: string;
    sectionId: string;
    kind: SectionHeaderFooterKind;
    variant: SectionHeaderFooterVariant;
    linkedToPrevious: boolean;
    /** Stable id to use when unlinking. Generated automatically when omitted. */
    segmentId?: string;
}

/** Word replaces a different, unmarked story directly, even while tracking changes. */
export function isDirectHeaderFooterReplacement(current?: IDocumentBody, previous?: IDocumentBody): boolean {
    return !!current && !!previous && !Tools.diffValue(current, previous) &&
        !Object.keys(current.revisions ?? {}).length && !Object.keys(previous.revisions ?? {}).length;
}

export const SetSectionHeaderFooterLinkCommand: ICommand<ISetSectionHeaderFooterLinkCommandParams> = {
    id: 'doc.command.set-section-header-footer-link',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }
        const instanceService = accessor.get(IUniverInstanceService);
        const commandService = accessor.get(ICommandService);
        const documentDataModel = instanceService.getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC);
        const snapshot = documentDataModel?.getSnapshot();
        if (!documentDataModel || !snapshot?.body || snapshot.documentStyle.documentFlavor !== DocumentFlavor.TRADITIONAL) {
            return false;
        }

        const sections = getTopLevelSectionBreaks(snapshot.body);
        const sectionIndex = sections.findIndex((section) => section.sectionId === params.sectionId);
        if (sectionIndex <= 0) {
            return false;
        }
        const storageIndex = snapshot.body.sectionBreaks?.findIndex((item) => item.sectionId === params.sectionId) ?? -1;
        if (storageIndex < 0) {
            return false;
        }

        const key = getSectionHeaderFooterReferenceKey(params.kind, params.variant);
        const context = { snapshot, sections, sectionIndex, storageIndex, key };
        const rawActions = params.linkedToPrevious
            ? buildLinkActions(context, params.kind)
            : buildUnlinkActions(context, params.kind, params.segmentId);
        if (!rawActions) {
            return false;
        }

        let directLink = false;
        if (params.linkedToPrevious && accessor.has(DocReviewService) && accessor.get(DocReviewService).getWriteMode(documentDataModel) === 'suggest') {
            const stories = params.kind === 'header' ? snapshot.headers : snapshot.footers;
            const currentId = sections[sectionIndex][key];
            const previousId = resolveSectionHeaderFooterReference(snapshot.documentStyle, sections, sectionIndex - 1, key).segmentId;
            const current = currentId ? stories?.[currentId]?.body : undefined;
            const previous = previousId ? stories?.[previousId]?.body : undefined;
            if (isDirectHeaderFooterReplacement(current, previous)) {
                if (!getDocumentPermissionValue(accessor.get(IPermissionService), params.unitId, params.unitId, UnitAction.Edit)) return false;
                directLink = true;
            }
        }

        const mutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: RichTextEditingMutation.id,
            params: {
                unitId: params.unitId,
                ...(directLink ? { writeMode: 'direct' as const } : {}),
                actions: rawActions.reduce((actions, action) => JSONX.compose(actions, action as JSONXActions), null as JSONXActions),
                textRanges: null,
                noNeedSetTextRange: true,
                debounce: true,
                isEditing: false,
                trigger: SetSectionHeaderFooterLinkCommand.id,
            },
        };
        return Boolean(commandService.syncExecuteCommand(mutation.id, mutation.params));
    },
};
