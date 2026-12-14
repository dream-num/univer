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

import type { DocumentDataModel } from '@univerjs/core';
import {
    CustomDecorationType,
    ICommandService,
    Injector,
    IPermissionService,
    isInternalEditorID,
    IUniverInstanceService,
    LocaleService,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { DocSelectionManagerService } from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import {
    deserializeThreadCommentAnchor,
    serializeThreadCommentAnchor,
    ThreadCommentAnchorKind,
    ThreadCommentModel,
} from '@univerjs/thread-comment';
import { ThreadCommentDraftService, ThreadCommentPanel } from '@univerjs/thread-comment-ui';
import { useDependency, useObservable } from '@univerjs/ui';
import { useMemo } from 'react';
import { debounceTime, filter, map, merge, Observable } from 'rxjs';
import type { IAddDocCommentComment } from '../commands/commands/add-doc-comment.command';
import type { IDeleteDocCommentComment } from '../commands/commands/delete-doc-comment.command';
import type { LocaleKey } from '../locale/types';
import { AddDocCommentComment } from '../commands/commands/add-doc-comment.command';
import { DeleteDocCommentComment } from '../commands/commands/delete-doc-comment.command';
import { StartAddCommentOperation } from '../commands/operations/show-comment-panel.operation';
import { shouldDisableAddComment } from '../menu/menu';
import { DocThreadCommentService } from '../services/doc-thread-comment.service';

export function getDocCommentPanelSubUnitId(draft: { unitId: string; subUnitId: string } | null, unitId: string | undefined): string {
    return draft && draft.unitId === unitId ? draft.subUnitId : DEFAULT_DOC_SUBUNIT_ID;
}

export const DocThreadCommentPanel = () => {
    const univerInstanceService = useDependency(IUniverInstanceService);
    const injector = useDependency(Injector);
    const localeService = useDependency(LocaleService);
    useObservable(localeService.currentLocale$);
    const doc$ = useMemo(() => univerInstanceService.getCurrentTypeOfUnit$<DocumentDataModel>(UniverInstanceType.UNIVER_DOC).pipe(filter((doc) => !!doc && !isInternalEditorID(doc.getUnitId()))), [univerInstanceService]);
    const doc = useObservable(doc$);
    const draftService = useDependency(ThreadCommentDraftService);
    const drawingDraft = useObservable(draftService.draft$, draftService.draft);
    const subUnitId$ = useMemo(
        () => new Observable<string>((sub) => sub.next(getDocCommentPanelSubUnitId(drawingDraft, doc?.getUnitId()))),
        [doc, drawingDraft]
    );
    const docSelectionManagerService = useDependency(DocSelectionManagerService);
    const selectionChange$ = useMemo(
        () => docSelectionManagerService.textSelection$.pipe(debounceTime(16)),
        [docSelectionManagerService.textSelection$]
    );
    const permissionService = useDependency(IPermissionService);
    const disableAddChange$ = useMemo(
        () => merge(selectionChange$, permissionService.permissionPointUpdate$),
        [permissionService.permissionPointUpdate$, selectionChange$]
    );
    const disableAdd = useObservable(
        () => disableAddChange$.pipe(map(() => shouldDisableAddComment(injector))),
        shouldDisableAddComment(injector),
        false,
        [disableAddChange$, injector]
    );
    const commandService = useDependency(ICommandService);
    const threadCommentModel = useDependency(ThreadCommentModel);
    useObservable(threadCommentModel.commentUpdate$);
    const docCommentService = useDependency(DocThreadCommentService);
    const textTempComment = useObservable(docCommentService.addingComment$);
    const userManagerService = useDependency(UserManagerService);
    const drawingTempComment = drawingDraft?.anchor.kind === ThreadCommentAnchorKind.DOC_DRAWING && drawingDraft.unitId === doc?.getUnitId()
        ? {
            id: '',
            threadId: '',
            unitId: drawingDraft.unitId,
            subUnitId: drawingDraft.subUnitId,
            ref: serializeThreadCommentAnchor(drawingDraft.anchor),
            dT: '',
            personId: userManagerService.getCurrentUser().userID,
            text: { dataStream: '\r\n' },
        }
        : null;
    const tempComment = drawingTempComment ?? textTempComment;
    const drawingIds = new Set(Object.keys(doc?.getSnapshot().drawings ?? {}));
    const isDrawingComment = (comment: { ref: string }) => {
        const anchor = deserializeThreadCommentAnchor(comment.ref);
        return anchor?.kind === ThreadCommentAnchorKind.DOC_DRAWING
            || (comment.ref.startsWith('#') && drawingIds.has(comment.ref.slice(1)));
    };
    useObservable(doc?.change$);

    if (!doc) {
        return null;
    }

    // Headers and footers share the document's comment subunit but store their own decorations.
    const getCommentIds = (segmentId?: string) => {
        const ranges = doc.getSelfOrHeaderFooterModel(segmentId)?.getCustomDecorations() ?? [];
        const comments = ranges.filter((range) => range.type === CustomDecorationType.COMMENT);
        comments.sort((a, b) => a.startIndex - b.startIndex);
        return new Set(comments.map((range) => range.id));
    };

    const unitId = doc.getUnitId();
    const commentIdsBySegment = new Map([['', getCommentIds()]]);
    const drawingCommentIds: string[] = [];
    const detachedIds: string[] = [];
    for (const { root, subUnitId } of threadCommentModel.getUnit(unitId)) {
        if (isDrawingComment(root)) {
            drawingCommentIds.push(root.id);
        } else if (subUnitId === DEFAULT_DOC_SUBUNIT_ID) {
            const segmentId = root.segmentId ?? '';
            if (!commentIdsBySegment.has(segmentId)) {
                commentIdsBySegment.set(segmentId, getCommentIds(segmentId));
            }
            if (!commentIdsBySegment.get(segmentId)?.has(root.id)) {
                detachedIds.push(root.id);
            }
        }
    }

    // Offsets are local to each segment. Keep the body first and detached discussions last.
    const visibleIds = new Set<string>();
    for (const ids of commentIdsBySegment.values()) {
        for (const id of ids) {
            visibleIds.add(id);
        }
    }
    for (const id of drawingCommentIds) visibleIds.add(id);
    for (const id of detachedIds) visibleIds.add(id);

    return (
        <ThreadCommentPanel
            unitId={unitId}
            subUnitId$={subUnitId$}
            type={UniverInstanceType.UNIVER_DOC}
            onAdd={() => {
                commandService.executeCommand(StartAddCommentOperation.id);
            }}
            getSubUnitName={() => ''}
            disableAdd={disableAdd}
            tempComment={tempComment}
            onAddComment={async (comment) => {
                if (drawingTempComment && !comment.parentId) {
                    return true;
                }
                // attach an comment to an custom-range
                if (!comment.parentId) {
                    const params: IAddDocCommentComment = {
                        unitId,
                        range: textTempComment!,
                        comment,
                    };
                    const success = await commandService.executeCommand(AddDocCommentComment.id, params);
                    if (!success) {
                        throw new Error('Failed to add document comment.');
                    }
                    docCommentService.endAdd();
                    return false;
                }

                return true;
            }}
            onAfterDeleteComment={async (comment) => {
                if (!comment.parentId) {
                    if (isDrawingComment(comment)) {
                        return;
                    }
                    const params: IDeleteDocCommentComment = {
                        unitId,
                        commentId: comment.id,
                        segmentId: comment.segmentId,
                    };
                    await commandService.executeCommand(DeleteDocCommentComment.id, params);
                }
            }}
            showComments={Array.from(visibleIds)}
            onTempCommentClose={() => draftService.cancel()}
            formatRef={(comment) => {
                if (comment.id && !commentIdsBySegment.get(comment.segmentId ?? '')?.has(comment.id) && !isDrawingComment(comment)) {
                    return localeService.t<LocaleKey>('docs-thread-comment-ui.panel.textUnavailable');
                }
                const anchor = deserializeThreadCommentAnchor(comment.ref);
                return anchor?.kind === ThreadCommentAnchorKind.DOC_DRAWING ? `#${anchor.elementId}` : comment.ref;
            }}
        />
    );
};
