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
import type { IDocReviewComments, IDocReviewReplyEditorProps } from '@univerjs/docs-ui';
import type { LocaleKey } from '../locale/types';
import type { IAddDocCommentComment } from '../commands/commands/add-doc-comment.command';
import type { IDeleteDocCommentComment } from '../commands/commands/delete-doc-comment.command';
import { BuildTextUtils, CustomDecorationType, DOCS_COMMENT_EDITOR_UNIT_ID_KEY, ICommandService, Injector, IPermissionService, isInternalEditorID, IUniverInstanceService, LocaleService, UniverInstanceType, UserManagerService } from '@univerjs/core';
import { DocReviewService, DocSelectionManagerService } from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import { DOC_REVIEW_LIST } from '@univerjs/docs-ui';
import { deserializeThreadCommentAnchor, serializeThreadCommentAnchor, ThreadCommentAnchorKind, ThreadCommentModel } from '@univerjs/thread-comment';
import { ThreadCommentDraftService, ThreadCommentEditor, ThreadCommentPanel, ThreadCommentPanelService } from '@univerjs/thread-comment-ui';
import { ComponentManager, useDependency, useObservable } from '@univerjs/ui';
import type { ComponentType } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { debounceTime, filter, map, merge, Observable } from 'rxjs';
import { AddDocCommentComment } from '../commands/commands/add-doc-comment.command';
import { DeleteDocCommentComment } from '../commands/commands/delete-doc-comment.command';
import { StartAddCommentOperation } from '../commands/operations/show-comment-panel.operation';
import { shouldDisableAddComment } from '../menu/menu';
import { DocThreadCommentService } from '../services/doc-thread-comment.service';

export function getDocCommentPanelSubUnitId(draft: { unitId: string; subUnitId: string } | null, unitId: string | undefined): string {
    return draft && draft.unitId === unitId ? draft.subUnitId : DEFAULT_DOC_SUBUNIT_ID;
}

function getAnchoredCommentOffsets(doc: DocumentDataModel) {
    // A cut moves the decoration but can leave the thread's segmentId pointing to its old location.
    // Visit the body first and sort within each segment because offsets are local to that segment.
    const offsets = new Map<string, number>();
    const collect = (segment: DocumentDataModel) => {
        const comments = segment.getCustomDecorations()?.filter((range) => range.type === CustomDecorationType.COMMENT);
        if (!comments?.length) {
            return;
        }
        comments.sort((a, b) => a.startIndex - b.startIndex);
        for (const comment of comments) {
            if (!offsets.has(comment.id)) {
                offsets.set(comment.id, segment === doc ? comment.startIndex : Infinity);
            }
        }
    };
    collect(doc);
    doc.headerModelMap.forEach(collect);
    doc.footerModelMap.forEach(collect);
    doc.noteModelMap.forEach(collect);
    return offsets;
}

function RevisionReplyEditor({ unitId, revisionId, draft, replyTo, onChange, onSubmit, onCancel }: IDocReviewReplyEditorProps) {
    const locale = useDependency(LocaleService);
    const [initial] = useState(() => {
        if (!draft) return undefined;
        const text = BuildTextUtils.transform.fromPlainText(`${draft}\r`);
        text.dataStream += '\n';
        return { text };
    });
    return (
        <ThreadCommentEditor
            type={UniverInstanceType.UNIVER_DOC}
            unitId={unitId}
            subUnitId={DEFAULT_DOC_SUBUNIT_ID}
            editorId={`${DOCS_COMMENT_EDITOR_UNIT_ID_KEY}_REVIEW_${unitId}_${revisionId}`}
            comment={initial}
            placeholder={replyTo ? `@${replyTo}` : locale.t<LocaleKey>('docs-thread-comment-ui.panel.replyToChange')}
            onTextChange={onChange}
            onCancel={onCancel}
            onSave={({ text }) => onSubmit(BuildTextUtils.transform.getPlainText(text.dataStream))}
        />
    );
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
    const currentUser = useObservable(userManagerService.currentUser$, userManagerService.getCurrentUser());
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
    const drawingCommentIds = doc
        ? threadCommentModel.getUnit(doc.getUnitId())
            .filter((thread) => isDrawingComment(thread.root))
            .map((thread) => thread.root.id)
        : [];
    const DocReviewPanel: ComponentType<{ document: DocumentDataModel; comments: IDocReviewComments }> | undefined = useDependency(ComponentManager).get(DOC_REVIEW_LIST);
    const revisionService = useDependency(DocReviewService);
    const panelService = useDependency(ThreadCommentPanelService);
    useEffect(() => {
        if (!doc) return;
        const selection = panelService.activeCommentId$.subscribe((active) => {
            if (active?.unitId === doc.getUnitId() && revisionService.getSelection(doc)) revisionService.select(doc, undefined);
        });
        selection.add(revisionService.changed$.subscribe((changed) => {
            if (changed === doc && revisionService.getSelection(doc) && panelService.activeCommentId?.unitId === doc.getUnitId()) {
                panelService.setActiveComment(null);
            }
        }));
        return () => selection.unsubscribe();
    }, [doc, panelService, revisionService]);
    useObservable(doc?.change$);

    if (!doc) {
        return null;
    }

    const unitId = doc.getUnitId();
    const offsets = getAnchoredCommentOffsets(doc);
    const drawingCommentIds: string[] = [];
    const detachedIds: string[] = [];
    for (const { root, subUnitId } of threadCommentModel.getUnit(unitId)) {
        if (isDrawingComment(root)) {
            drawingCommentIds.push(root.id);
        } else if (subUnitId === DEFAULT_DOC_SUBUNIT_ID && !offsets.has(root.id)) {
            detachedIds.push(root.id);
        }
    }

    return (
        <ThreadCommentPanel
            key={unitId}
            unitId={unitId}
            defaultStatus="unsolved"
            allItemsLabel={DocReviewPanel && locale.t<LocaleKey>('docs-thread-comment-ui.panel.allItems')}
            emptyLabel={DocReviewPanel && locale.t<LocaleKey>('docs-thread-comment-ui.panel.empty')}
            renderList={DocReviewPanel && ((threads, status, empty) => (
                <DocReviewPanel
                    document={doc}
                    comments={{
                        status,
                        empty,
                        userId: currentUser.userID,
                        ReplyEditor: RevisionReplyEditor,
                        items: threads.map(({ comment, content }) => ({
                            key: `comment-${comment.subUnitId}-${comment.id}`,
                            offset: comment.id ? offsets.get(comment.id) ?? Infinity : -1,
                            resolved: !!comment.resolved,
                            content,
                        })),
                    }}
                />
            ))}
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
            showComments={[...offsets.keys(), ...drawingCommentIds, ...detachedIds]}
            onTempCommentClose={() => draftService.cancel()}
            formatRef={(comment) => {
                if (comment.id && !offsets.has(comment.id) && !isDrawingComment(comment)) {
                    return localeService.t<LocaleKey>('docs-thread-comment-ui.panel.textUnavailable');
                }
                const anchor = deserializeThreadCommentAnchor(comment.ref);
                return anchor?.kind === ThreadCommentAnchorKind.DOC_DRAWING ? `#${anchor.elementId}` : comment.ref;
            }}
        />
    );
};
