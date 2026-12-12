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

import type { DocumentDataModel, IAccessor, ICommand, IMutation, IMutationInfo, ITextRangeParam, JSONXActions } from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import type { IThreadComment, ThreadCommentContent } from '@univerjs/thread-comment';
import {
    BuildTextUtils,
    CommandType,
    CustomDecorationType,
    generateRandomId,
    getRichTextEditPath,
    ICommandService,
    IConfigService,
    IPermissionService,
    IUniverInstanceService,
    JSONX,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import {
    canEditDocumentTargets,
    getDocumentCommentPermission,
    getDocumentEditTargetObjectIds,
    RichTextEditingMutation,
    transformDocumentTextRanges,
} from '@univerjs/docs';
import {
    AddCommentMutation,
    getDT,
    IThreadCommentDataSourceService,
    normalizeThreadCommentContent,
    ThreadCommentModel,
} from '@univerjs/thread-comment';
import type { IUniverDocsThreadCommentConfig } from '../../config/config';
import { DEFAULT_DOC_SUBUNIT_ID } from '../../common/const';
import { DOCS_THREAD_COMMENT_PLUGIN_CONFIG_KEY } from '../../config/config';

export interface IAddDocTextRangeCommentParams {
    unitId: string;
    comment: IThreadComment;
    range: ITextRangeParam;
}

/** Parameters accepted by the document text-range Facade. */
export interface ICreateDocTextRangeCommentParams {
    unitId: string;
    range: ITextRangeParam;
    content: ThreadCommentContent;
    attachments?: string[];
    id?: string;
    threadId?: string;
    personId?: string;
    dateTime?: Date;
}

interface IValidTextRange extends ITextRangeParam {
    startOffset: number;
    endOffset: number;
}

export interface IPreparedDocTextRangeComment {
    comment: IThreadComment;
    commentMutation: IMutationInfo;
    deriveDocumentCommentAnchor?: boolean;
    decorationMutationParams: IDocCommentDecorationMutationParams;
}

export interface IDocCommentDecorationMutationParams {
    unitId: string;
    actions: JSONXActions;
    segmentId?: string;
}

/** Applies document comment decoration actions without render or selection services. */
export const AddDocCommentDecorationMutation: IMutation<
    IDocCommentDecorationMutationParams,
    IDocCommentDecorationMutationParams | false
> = {
    id: 'docs-thread-comment.mutation.add-decoration',
    type: CommandType.MUTATION,
    handler(accessor, params) {
        if (!params || JSONX.isNoop(params.actions)) {
            return false;
        }
        const document = accessor.get(IUniverInstanceService)
            .getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC);
        if (!document) {
            return false;
        }
        const undoActions = JSONX.invertWithDoc(params.actions, document.getSnapshot());
        document.apply(params.actions);
        return { ...params, actions: undoActions };
    },
};

function getValidRange(accessor: IAccessor, unitId: string, range: ITextRangeParam): IValidTextRange | null {
    const { startOffset, endOffset } = range;
    if (!Number.isInteger(startOffset) || !Number.isInteger(endOffset) || startOffset < 0 || endOffset <= startOffset) {
        return null;
    }

    const document = accessor.get(IUniverInstanceService).getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
    const body = document?.getSelfOrHeaderFooterModel(range.segmentId)?.getBody();
    if (!body || endOffset > body.dataStream.length) {
        return null;
    }

    return { ...range, startOffset, endOffset, collapsed: false };
}

/** Never compensate a collab echo or a reused ID that already belongs to a published thread. */
async function discardUnanchoredRoot(
    source: IThreadCommentDataSourceService,
    model: ThreadCommentModel,
    unitId: string,
    saved: IThreadComment
): Promise<void> {
    const { id, threadId, subUnitId } = saved;
    if (!id || !threadId || saved.parentId || saved.unitId !== unitId || subUnitId !== DEFAULT_DOC_SUBUNIT_ID ||
        model.getComment(unitId, subUnitId, id) || model.getRootComment(unitId, subUnitId, threadId)) {
        return;
    }
    try {
        await source.deleteComment(unitId, subUnitId, threadId, id);
    } catch {
        // A failed cleanup must never publish an orphan or remove a different thread.
    }
}

function trackCommentRange(commands: ICommandService, document: DocumentDataModel, range: IValidTextRange) {
    const unitId = document.getUnitId();
    const getText = () => document.getSelfOrHeaderFooterModel(range.segmentId)?.getBody()?.dataStream;
    let stream = getText();
    const selected = stream?.slice(range.startOffset, range.endOffset);
    const listener = commands.onCommandExecuted((info) => {
        if (info.id !== RichTextEditingMutation.id) {
            return;
        }
        const edit = info.params as IRichTextEditingMutationParams;
        if (edit.unitId !== unitId || !edit.actions) {
            return;
        }
        // An insertion at either boundary belongs outside the originally selected text.
        const [start] = transformDocumentTextRanges(edit.actions, [range], 'right');
        const [end] = transformDocumentTextRanges(edit.actions, [range], 'left');
        range.startOffset = start.startOffset;
        range.endOffset = end.endOffset;
        stream = getText();
    });
    return {
        dispose: () => listener.dispose(),
        isCurrent: () => stream !== undefined && stream === getText() &&
            range.endOffset > range.startOffset && range.endOffset <= stream.length &&
            stream.slice(range.startOffset, range.endOffset) === selected,
    };
}

/** Builds the model mutations shared by headless and UI document comment commands. */
export async function prepareDocTextRangeComment(
    accessor: IAccessor,
    params: IAddDocTextRangeCommentParams
): Promise<IPreparedDocTextRangeComment | null> {
    const range = getValidRange(accessor, params.unitId, params.range);
    if (!range) {
        return null;
    }

    const { unitId } = params;
    const instances = accessor.get(IUniverInstanceService);
    const document = instances.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
    const permissions = accessor.get(IPermissionService);
    const source = accessor.get(IThreadCommentDataSourceService);
    const model = accessor.get(ThreadCommentModel);
    if (!document) {
        return null;
    }
    const deriveDocumentCommentAnchor = !canEditDocumentTargets(permissions, unitId, []);
    const canAnchor = () => {
        if (instances.getUnit(unitId) !== document || document.getSnapshot().disabled || !getDocumentCommentPermission(permissions, unitId)) {
            return false;
        }
        if (deriveDocumentCommentAnchor) {
            const config = accessor.get(IConfigService).getConfig<IUniverDocsThreadCommentConfig>(DOCS_THREAD_COMMENT_PLUGIN_CONFIG_KEY);
            return config?.serverAddsCommentAnchor === true;
        }
        return canEditDocumentTargets(permissions, unitId, () => getDocumentEditTargetObjectIds(document, range.segmentId ?? '', range));
    };
    if (!canAnchor() || model.getComment(unitId, DEFAULT_DOC_SUBUNIT_ID, params.comment.id)) {
        return null;
    }

    const tracking = trackCommentRange(accessor.get(ICommandService), document, range);
    const provider = source.dataSource;
    let savedComment: IThreadComment;
    try {
        savedComment = await source.addComment(params.comment);
    } finally {
        tracking.dispose();
    }
    if (source.dataSource !== provider || model.getComment(unitId, DEFAULT_DOC_SUBUNIT_ID, savedComment.id)) {
        return null;
    }
    if (!tracking.isCurrent() || !canAnchor()) {
        await discardUnanchoredRoot(source, model, unitId, savedComment);
        return null;
    }
    const comment: IThreadComment = {
        ...params.comment,
        ...savedComment,
        unitId: params.unitId,
        subUnitId: DEFAULT_DOC_SUBUNIT_ID,
        startOffset: range.startOffset,
        endOffset: range.endOffset,
        segmentId: range.segmentId,
        collapsed: false,
    };
    const textX = BuildTextUtils.customDecoration.add({
        ranges: [range],
        id: comment.id,
        type: CustomDecorationType.COMMENT,
    });
    const decorationMutationParams: IDocCommentDecorationMutationParams = {
        unitId: params.unitId,
        actions: JSONX.getInstance().editOp(textX.serialize(), getRichTextEditPath(document, range.segmentId)),
        segmentId: range.segmentId,
    };

    return {
        comment,
        deriveDocumentCommentAnchor,
        commentMutation: {
            id: AddCommentMutation.id,
            params: { unitId, subUnitId: DEFAULT_DOC_SUBUNIT_ID, comment, ...(deriveDocumentCommentAnchor ? { deriveDocumentCommentAnchor } : {}) },
        },
        decorationMutationParams,
    };
}

/** Apply the anchor before publishing a root. Only the server may derive a shared anchor for a commenter. */
export async function executeDocTextRangeComment(
    accessor: IAccessor,
    prepared: IPreparedDocTextRangeComment,
    decoration: IMutationInfo
): Promise<boolean> {
    const { commentMutation, deriveDocumentCommentAnchor, comment } = prepared;
    const commands = accessor.get(ICommandService);
    const local = deriveDocumentCommentAnchor ? { onlyLocal: true, fromCollab: true } : undefined;
    let added = false;
    try {
        const undo = commands.syncExecuteCommand<object, IDocCommentDecorationMutationParams | false>(decoration.id, decoration.params, local);
        if (!undo || JSONX.isNoop(undo.actions)) {
            return false;
        }
        try {
            added = commands.syncExecuteCommand(commentMutation.id, commentMutation.params);
            return added;
        } finally {
            if (!added) {
                commands.syncExecuteCommand(decoration.id, undo, local);
            }
        }
    } finally {
        if (!added) {
            await discardUnanchoredRoot(accessor.get(IThreadCommentDataSourceService), accessor.get(ThreadCommentModel), comment.unitId, comment);
        }
    }
}

/**
 * Creates a root comment and document decoration for an explicit text range.
 * This model command is safe to execute without loading document UI packages.
 */
export const CreateDocTextRangeCommentCommand: ICommand<ICreateDocTextRangeCommentParams> = {
    id: 'docs.command.create-text-range-comment',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        if (!params) {
            return false;
        }

        const range = getValidRange(accessor, params.unitId, params.range);
        if (!range) {
            return false;
        }
        const document = accessor.get(IUniverInstanceService).getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC);
        const body = document?.getSelfOrHeaderFooterModel(range.segmentId)?.getBody();
        if (!body) {
            return false;
        }

        const id = params.id ?? generateRandomId();
        const comment: IThreadComment = {
            id,
            threadId: params.threadId ?? id,
            unitId: params.unitId,
            subUnitId: DEFAULT_DOC_SUBUNIT_ID,
            ref: BuildTextUtils.transform.getPlainText(body.dataStream.slice(range.startOffset, range.endOffset)),
            text: normalizeThreadCommentContent(params.content, params.attachments),
            attachments: params.attachments ?? [],
            dT: getDT(params.dateTime),
            personId: params.personId ?? accessor.get(UserManagerService).getCurrentUser().userID,
            startOffset: range.startOffset,
            endOffset: range.endOffset,
            segmentId: range.segmentId,
            collapsed: false,
        };
        const prepared = await prepareDocTextRangeComment(accessor, { unitId: params.unitId, range, comment });
        if (!prepared) {
            return false;
        }
        return executeDocTextRangeComment(accessor, prepared, {
            id: AddDocCommentDecorationMutation.id,
            params: prepared.decorationMutationParams,
        });
    },
};
