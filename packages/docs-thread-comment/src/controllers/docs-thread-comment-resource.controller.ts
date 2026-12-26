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

import type { DocumentDataModel, IDisposable } from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import type { IThreadComment } from '@univerjs/thread-comment';
import {
    Disposable,
    getRevisionUpdates,
    ICommandService,
    Inject,
    IResourceManagerService,
    IUniverInstanceService,
    JSON1,
    TextX,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import {
    isDocumentCommentReferenceArchived,
    registerDocumentReviewCommentLookup,
    RichTextEditingMutation,
} from '@univerjs/docs';
import {
    createThreadCommentResourceHook,
    IThreadCommentDataSourceService,
    TC_PLUGIN_NAME,
    ThreadCommentModel,
} from '@univerjs/thread-comment';
import { DEFAULT_DOC_SUBUNIT_ID } from '../common/const';

export const DOC_UNIVER_THREAD_COMMENT_PLUGIN = `DOC_${TC_PLUGIN_NAME}`;

// Word anchor metadata is optional. A malformed marker must not discard the
// thread, its replies, or the valid markers on the same anchor.
function normalizeWordMarkers(groups: Record<string, IThreadComment[]>): void {
    for (const comments of Object.values(groups)) {
        for (const comment of comments) {
            const anchor = comment.sourceWordAnchor;
            if (!anchor || anchor.markers === undefined) continue;
            if (!Array.isArray(anchor.markers)) {
                delete anchor.markers;
                continue;
            }
            anchor.markers = anchor.markers.filter((marker) =>
                typeof marker?.kind === 'string' &&
                (marker.scope == null || (Array.isArray(marker.scope) && marker.scope.every((part) => typeof part === 'string'))));
        }
    }
}

export class DocsThreadCommentResourceController extends Disposable {
    constructor(
        @IResourceManagerService private readonly _resourceManagerService: IResourceManagerService,
        @Inject(ThreadCommentModel) private readonly _threadCommentModel: ThreadCommentModel,
        @IThreadCommentDataSourceService private readonly _threadCommentDataSourceService: IThreadCommentDataSourceService,
        @IUniverInstanceService private readonly _instances: IUniverInstanceService,
        @ICommandService commands: ICommandService
    ) {
        super();
        const type = UniverInstanceType.UNIVER_DOC;
        const attach = (doc: DocumentDataModel) => {
            const unitId = doc.getUnitId();
            const unregister = registerDocumentReviewCommentLookup(doc, (id) =>
                this._threadCommentModel.getComment(unitId, DEFAULT_DOC_SUBUNIT_ID, id) ??
                this._threadCommentModel.getUnit(unitId, true).find((thread) =>
                    thread.subUnitId === DEFAULT_DOC_SUBUNIT_ID && thread.root.id === id
                )?.root);
            // The document and the plugin can outlive each other. Detach from both owners on the first disposal.
            const bindings: IDisposable[] = [];
            const cleanup = toDisposable(() => {
                unregister();
                bindings.forEach((binding) => binding.dispose());
            });
            bindings.push(doc.disposeWithMe(cleanup), this.disposeWithMe(cleanup));
        };
        this._instances.getAllUnitsForType<DocumentDataModel>(type).forEach(attach);
        this.disposeWithMe(this._instances.getTypeOfUnitAdded$<DocumentDataModel>(type).subscribe(({ unit }) => attach(unit)));
        this.disposeWithMe(this._threadCommentModel.registerVisibilityFilter((unitId, subUnitId, root) => {
            if (subUnitId !== DEFAULT_DOC_SUBUNIT_ID || !root.sourceWordAnchor) return true;
            const decisions = this._instances.getUnit<DocumentDataModel>(unitId, type)?.getSnapshot().review?.decisions;
            return !isDocumentCommentReferenceArchived(root, decisions);
        }));
        const resource = (archived: boolean) => createThreadCommentResourceHook(this._threadCommentModel, this._threadCommentDataSourceService, DOC_UNIVER_THREAD_COMMENT_PLUGIN, [type], archived);
        const active = resource(false);
        const archived = resource(true);
        this.disposeWithMe(this._resourceManagerService.registerPluginResource({
            ...active,
            toJson: (unitId) => {
                const live = active.toJson(unitId);
                const decisions = this._instances.getUnit<DocumentDataModel>(unitId, type)?.getSnapshot().review?.decisions;
                if (!decisions || !Object.values(decisions).some((record) => record?.commentReferenceId)) return live;
                const hidden = archived.toJson(unitId);
                return hidden === '{}' ? live : JSON.stringify({ ...JSON.parse(live), reviewArchive: JSON.parse(hidden) });
            },
            parseJson: (raw) => {
                const groups = active.parseJson(raw);
                normalizeWordMarkers(groups);
                let dormant: Record<string, IThreadComment[]>;
                try {
                    dormant = archived.parseJson(JSON.stringify(JSON.parse(raw)?.reviewArchive ?? {}));
                } catch {
                    return groups;
                }
                normalizeWordMarkers(dormant);
                for (const [key, roots] of Object.entries(dormant)) groups[key] = [...(groups[key] ?? []), ...roots];
                return groups;
            },
        }));
        this.disposeWithMe(commands.onCommandExecuted((command) => {
            if (command.id !== RichTextEditingMutation.id) return;
            const params = command.params as IRichTextEditingMutationParams;
            if (!params.reviewSubmission && !params.reviewReplay) return;
            const affected = new Set<string>();
            const changed = new Set<string>();
            const cursor = JSON1.type.readCursor(params.actions);
            cursor.traverse(null, (component) => {
                if (component.et !== TextX.id || !Array.isArray(component.e)) return;
                const actions = component.e as Parameters<typeof getRevisionUpdates>[0];
                for (const update of [...getRevisionUpdates(actions), ...getRevisionUpdates(actions, true)]) {
                    changed.add(update.revisionId);
                    if (update.revision?.kind === 'delete' && update.revision.commentReferenceId) affected.add(update.revision.commentReferenceId);
                }
            });
            if (changed.size) {
                const decisions = this._instances.getUnit<DocumentDataModel>(params.unitId, type)?.getSnapshot().review?.decisions;
                for (const record of Object.values(decisions ?? {})) {
                    if (record?.result === 'rejected' && record.commentReferenceId &&
                        Array.isArray(record.enclosingDeletionIds) && record.enclosingDeletionIds.some((id) => changed.has(id))) {
                        affected.add(record.commentReferenceId);
                    }
                }
            }
            for (const id of affected) this._threadCommentModel.refreshThreadVisibility(params.unitId, DEFAULT_DOC_SUBUNIT_ID, id);
        }));
    }
}
