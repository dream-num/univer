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

import type { DocumentDataModel, IAccessor, IDocumentBlockRange, IMutationInfo, JSONXActions } from '@univerjs/core';
import { generateRandomId, ICommandService, Injector, IUndoRedoService, JSONX, TextX } from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '../mutations/core-editing.mutation';
import { DocReviewService } from '../../services/doc-review.service';
import { DocStateChangeManagerService } from '../../services/doc-state-change-manager.service';
import { RichTextEditingMutation } from '../mutations/core-editing.mutation';

interface IBlockConfigEdit<T extends object> {
    document: DocumentDataModel;
    block: IDocumentBlockRange;
    key: ('language' | 'backgroundColor') & keyof T;
    current: T;
    base: T;
    patch: Partial<T>;
    trigger: string;
    resource: (patch: Partial<T>) => { redo: IMutationInfo; undo: IMutationInfo } | undefined;
    textActions?: JSONXActions;
}

/** Ordinary settings use their owning plugin. Reviewable values travel with edits to the block's opening token. */
export function updateDocumentBlockConfig<T extends object>(accessor: IAccessor, edit: IBlockConfigEdit<T>): boolean {
    const { document, block, key, current, patch } = edit;
    if (document.getSnapshot().disabled) return false;
    const unitId = document.getUnitId();
    const suggesting = accessor.has(DocReviewService) && accessor.get(DocReviewService).getWriteMode(document) === 'suggest';
    const body = document.getBody();
    // A suggestion that restores the plugin default removes the override but still owns this anchor.
    const anchored = suggesting || body?.blockSettings?.some((entry) => entry.startIndex === block.startIndex && entry.key === key) ||
        Object.values(body?.revisions ?? {}).some((revision) => revision.kind === 'format' && revision.target === 'blockSetting' &&
            revision.spans[0]?.start === block.startIndex && revision.properties[0]?.key === key);
    const fields = Object.keys(patch) as Array<keyof T>;
    const changed = fields.filter((field) => patch[field] !== current[field]);
    const resourceFields = anchored ? changed.filter((field) => field !== key) : fields;
    if (suggesting && resourceFields.length) return false;

    let actions = edit.textActions ?? null;
    if (anchored && changed.includes(key)) {
        const value = patch[key];
        if (typeof value !== 'string') return false;
        const text = new TextX().retain(block.startIndex).retain(1, {
            dataStream: '',
            blockSettings: [{ startIndex: 0, key, value: value === edit.base[key] ? null : value }],
        });
        actions = JSONX.compose(JSONX.getInstance().editOp(text.serialize(), ['body']), actions);
    }
    const resource = resourceFields.length && edit.resource(Object.fromEntries(resourceFields.map((field) => [field, patch[field]])) as Partial<T>);
    if (!resource && !actions) return true;

    const commands = accessor.get(ICommandService);
    const injector = accessor.get(Injector);
    const undoRedo = injector.has(IUndoRedoService) ? injector.get(IUndoRedoService) : undefined;
    const state = injector.has(DocStateChangeManagerService) ? injector.get(DocStateChangeManagerService) : undefined;
    state?.flushPendingChanges(unitId);
    const group = actions && resource ? undoRedo?.beginUndoRedoGroup(unitId, generateRandomId(), 'append') : undefined;
    const recordResource = () => {
        if (resource) undoRedo?.pushUndoRedo({ unitID: unitId, redoMutations: [resource.redo], undoMutations: [resource.undo] });
    };
    const rollbackResource = () => {
        if (!resource) return;
        try {
            if (commands.syncExecuteCommand(resource.undo.id, resource.undo.params)) return;
        } catch (error) {
            recordResource();
            throw error;
        }
        // A permission change may also refuse compensation. Keep only the committed resource undoable.
        recordResource();
        throw new Error('Block configuration rollback was refused.');
    };
    try {
        if (resource && !commands.syncExecuteCommand(resource.redo.id, resource.redo.params)) return false;
        if (actions) {
            let applied = false;
            try {
                const params: IRichTextEditingMutationParams = {
                    unitId,
                    actions,
                    textRanges: null,
                    noNeedSetTextRange: true,
                    isEditing: false,
                    trigger: edit.trigger,
                };
                const inverse = commands.syncExecuteCommand<typeof params, IRichTextEditingMutationParams | false>(
                    RichTextEditingMutation.id,
                    params
                );
                // A refused edit can return an empty inverse even after the resource write succeeded.
                applied = !!inverse && !!inverse.actions?.length;
            } finally {
                if (!applied) rollbackResource();
            }
            if (!applied) return false;
        }
        recordResource();
        return true;
    } finally {
        group?.dispose();
    }
}
