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
    IDocDrawingBase,
    IDocumentBody,
    IDocumentData,
    IMutationInfo,
    ISectionBreak,
    JSONXActions,
    SectionHeaderFooterKind,
    SectionHeaderFooterReferenceKey,
    SectionHeaderFooterVariant,
} from '@univerjs/core';
import {
    CommandType,
    DocumentFlavor,
    DrawingTypeEnum,
    generateRandomId,
    getSectionHeaderFooterReferenceKey,
    ICommandService,
    IUniverInstanceService,
    JSONX,
    resolveSectionHeaderFooterReference,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '../mutations/core-editing.mutation';
import { getTopLevelSectionBreaks } from '../../utils/sections';
import { RichTextEditingMutation } from '../mutations/core-editing.mutation';
import { getEmptyHeaderFooterBody } from './create-header-footer.command';

export interface ISetSectionHeaderFooterLinkCommandParams {
    unitId: string;
    sectionId: string;
    kind: SectionHeaderFooterKind;
    variant: SectionHeaderFooterVariant;
    linkedToPrevious: boolean;
    /** Stable id to use when unlinking. Generated automatically when omitted. */
    segmentId?: string;
}

interface ISectionHeaderFooterLinkContext {
    snapshot: IDocumentData;
    sections: ISectionBreak[];
    sectionIndex: number;
    storageIndex: number;
    key: SectionHeaderFooterReferenceKey;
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

        const mutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: RichTextEditingMutation.id,
            params: {
                unitId: params.unitId,
                actions: rawActions.reduce((actions, action) => JSONX.compose(actions, action as JSONXActions), null as JSONXActions),
                textRanges: null,
                noNeedSetTextRange: true,
                debounce: true,
                isEditing: false,
                trigger: SetSectionHeaderFooterLinkCommand.id,
            },
        };
        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams | false
        >(mutation.id, mutation.params);
        return Boolean(result && !JSONX.isNoop(result.actions) && (!Array.isArray(result.actions) || result.actions.length > 0));
    },
};

function isSelfContainedDrawingType(drawingType: DrawingTypeEnum | undefined): boolean {
    return drawingType === DrawingTypeEnum.DRAWING_IMAGE
        || drawingType === DrawingTypeEnum.DRAWING_VECTOR_TEXT
        || drawingType === DrawingTypeEnum.DRAWING_GROUP;
}

/**
 * Only drawings stored completely inside `snapshot.drawings` (images, vector text,
 * and groups composed solely of those) can safely be cloned with new IDs or deleted
 * during header/footer link transitions without desyncing external plugin models
 * (such as shapes, charts, OLEs, or float DOM blocks).
 */
function collectSelfContainedDrawingIds(
    rootIds: Iterable<string>,
    drawings: Record<string, IDocDrawingBase> | undefined
): string[] {
    if (!drawings) {
        return [];
    }
    const result: string[] = [];
    const seen = new Set<string>();
    for (const rootId of rootIds) {
        if (!drawings[rootId] || seen.has(rootId)) {
            continue;
        }
        const componentIds = expandGroupDrawingIds([rootId], drawings);
        if (!componentIds.every((id) => isSelfContainedDrawingType(drawings[id]?.drawingType))) {
            continue;
        }
        for (const id of componentIds) {
            if (!seen.has(id)) {
                seen.add(id);
                result.push(id);
            }
        }
    }
    return result;
}

function collectBodyDrawingIds(body: IDocumentBody | undefined, drawings: Record<string, IDocDrawingBase> | undefined): string[] {
    if (!body?.customBlocks?.length || !drawings) {
        return [];
    }
    const result: string[] = [];
    const seen = new Set<string>();
    for (const block of body.customBlocks) {
        if (drawings[block.blockId] && !seen.has(block.blockId)) {
            seen.add(block.blockId);
            result.push(block.blockId);
        }
    }
    return result;
}

function expandGroupDrawingIds(
    rootIds: Iterable<string>,
    drawings: Record<string, IDocDrawingBase> | undefined
): string[] {
    if (!drawings) {
        return [];
    }
    const ordered: string[] = [];
    const seen = new Set<string>();
    const queue: string[] = [];
    for (const id of rootIds) {
        if (drawings[id] && !seen.has(id)) {
            seen.add(id);
            ordered.push(id);
            queue.push(id);
        }
    }
    for (let index = 0; index < queue.length; index++) {
        const parentId = queue[index];
        for (const candidate of Object.values(drawings)) {
            if (candidate.groupId === parentId && !seen.has(candidate.drawingId)) {
                seen.add(candidate.drawingId);
                ordered.push(candidate.drawingId);
                queue.push(candidate.drawingId);
            }
        }
    }
    return ordered;
}

function collectReferencedDrawingIdsExcludingSegment(
    snapshot: IDocumentData,
    excludedKind: SectionHeaderFooterKind,
    excludedSegmentId: string
): Set<string> {
    const drawings = snapshot.drawings;
    const roots = new Set<string>();
    const addBody = (body: IDocumentBody | undefined) => {
        for (const id of collectBodyDrawingIds(body, drawings)) {
            roots.add(id);
        }
    };
    addBody(snapshot.body);
    for (const [id, header] of Object.entries(snapshot.headers ?? {})) {
        if (excludedKind === 'header' && id === excludedSegmentId) {
            continue;
        }
        addBody(header.body);
    }
    for (const [id, footer] of Object.entries(snapshot.footers ?? {})) {
        if (excludedKind === 'footer' && id === excludedSegmentId) {
            continue;
        }
        addBody(footer.body);
    }
    for (const note of Object.values(snapshot.notes ?? {})) {
        addBody(note.body);
    }
    return new Set(expandGroupDrawingIds(roots, drawings));
}

function allocateUniqueDrawingId(existingIds: Set<string>): string {
    let candidate = generateRandomId(6);
    while (existingIds.has(candidate)) {
        candidate = generateRandomId(6);
    }
    existingIds.add(candidate);
    return candidate;
}

function buildLinkActions(context: ISectionHeaderFooterLinkContext, kind: SectionHeaderFooterKind): JSONXActions | null {
    const { snapshot, sections, sectionIndex, storageIndex, key } = context;
    const section = sections[sectionIndex];
    const explicitSegmentId = section[key];
    if (typeof explicitSegmentId !== 'string' || !explicitSegmentId) {
        return null;
    }

    const jsonX = JSONX.getInstance();
    const actions: JSONXActions = [jsonX.removeOp(['body', 'sectionBreaks', storageIndex, key], explicitSegmentId)!];
    const referenceKeys = kind === 'header'
        ? ['defaultHeaderId', 'firstPageHeaderId', 'evenPageHeaderId'] as const
        : ['defaultFooterId', 'firstPageFooterId', 'evenPageFooterId'] as const;
    const referencedByDocument = referenceKeys.some((referenceKey) => snapshot.documentStyle[referenceKey] === explicitSegmentId);
    const referencedBySection = sections.some((item) => referenceKeys.some((referenceKey) => (
        !(item.sectionId === section.sectionId && referenceKey === key) && item[referenceKey] === explicitSegmentId
    )));
    const resources = kind === 'header' ? snapshot.headers : snapshot.footers;
    const removedResource = resources?.[explicitSegmentId];
    if (!referencedByDocument && !referencedBySection && removedResource) {
        actions.push(jsonX.removeOp([kind === 'header' ? 'headers' : 'footers', explicitSegmentId], removedResource)!);
        const removedDrawingIds = collectSelfContainedDrawingIds(
            collectBodyDrawingIds(removedResource.body, snapshot.drawings),
            snapshot.drawings
        );
        if (removedDrawingIds.length > 0 && snapshot.drawings) {
            const stillReferenced = collectReferencedDrawingIdsExcludingSegment(snapshot, kind, explicitSegmentId);
            const unreferencedIds = new Set(removedDrawingIds.filter((id) => !stillReferenced.has(id)));
            if (unreferencedIds.size > 0) {
                const order = snapshot.drawingsOrder ?? [];
                const orderIndices = order
                    .map((id, index) => (unreferencedIds.has(id) ? index : -1))
                    .filter((index) => index >= 0)
                    .sort((left, right) => right - left);
                for (const index of orderIndices) {
                    actions.push(jsonX.removeOp(['drawingsOrder', index], order[index])!);
                }
                for (const drawingId of unreferencedIds) {
                    if (snapshot.drawings[drawingId]) {
                        actions.push(jsonX.removeOp(['drawings', drawingId], snapshot.drawings[drawingId])!);
                    }
                }
            }
        }
    }
    return actions;
}

function buildUnlinkActions(
    context: ISectionHeaderFooterLinkContext,
    kind: SectionHeaderFooterKind,
    requestedSegmentId?: string
): JSONXActions | null {
    const { snapshot, sections, sectionIndex, storageIndex, key } = context;
    const explicitSegmentId = sections[sectionIndex][key];
    if (typeof explicitSegmentId === 'string' && explicitSegmentId) {
        return null;
    }

    const sourceSegmentId = resolveSectionHeaderFooterReference(snapshot.documentStyle, sections, sectionIndex - 1, key).segmentId;
    const segmentId = requestedSegmentId ?? generateRandomId(6);
    const resources = kind === 'header' ? snapshot.headers : snapshot.footers;
    if (resources?.[segmentId]) {
        return null;
    }
    const source = sourceSegmentId ? resources?.[sourceSegmentId] : undefined;
    const idKey = kind === 'header' ? 'headerId' : 'footerId';
    const resource = source
        ? { ...Tools.deepClone(source), [idKey]: segmentId }
        : { [idKey]: segmentId, body: getEmptyHeaderFooterBody() };
    const jsonX = JSONX.getInstance();
    const actions: JSONXActions = [];

    const sourceDrawings = snapshot.drawings;
    const sourceDrawingIds = collectSelfContainedDrawingIds(
        collectBodyDrawingIds(resource.body, sourceDrawings),
        sourceDrawings
    );
    if (sourceDrawingIds.length > 0 && sourceDrawings) {
        const usedIds = new Set(Object.keys(sourceDrawings));
        const idMap = new Map<string, string>();
        for (const oldId of sourceDrawingIds) {
            idMap.set(oldId, allocateUniqueDrawingId(usedIds));
        }
        for (const block of resource.body.customBlocks ?? []) {
            const remapped = idMap.get(block.blockId);
            if (remapped) {
                block.blockId = remapped;
            }
        }
        const sourceOrder = snapshot.drawingsOrder ?? [];
        const orderedSourceIds = [
            ...sourceOrder.filter((id) => idMap.has(id)),
            ...sourceDrawingIds.filter((id) => !sourceOrder.includes(id)),
        ];
        const clonedNewIds: string[] = [];
        for (const oldId of orderedSourceIds) {
            const newId = idMap.get(oldId)!;
            const cloned = Tools.deepClone(sourceDrawings[oldId]);
            cloned.drawingId = newId;
            if (cloned.groupId && idMap.has(cloned.groupId)) {
                cloned.groupId = idMap.get(cloned.groupId);
            }
            actions.push(jsonX.insertOp(['drawings', newId], cloned)!);
            clonedNewIds.push(newId);
        }
        if (snapshot.drawingsOrder == null) {
            actions.push(jsonX.insertOp(['drawingsOrder'], clonedNewIds)!);
        } else {
            let insertIndex = snapshot.drawingsOrder.length;
            for (const newId of clonedNewIds) {
                actions.push(jsonX.insertOp(['drawingsOrder', insertIndex], newId)!);
                insertIndex += 1;
            }
        }
    }

    actions.push(
        jsonX.insertOp([kind === 'header' ? 'headers' : 'footers', segmentId], resource)!,
        jsonX.insertOp(['body', 'sectionBreaks', storageIndex, key], segmentId)!
    );
    return actions;
}
