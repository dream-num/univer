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

import type { DocumentDataModel, IAccessor, ICommand, ICustomRange, IDocumentBody, ITextRange } from '@univerjs/core';
import type { DocumentSkeleton } from '@univerjs/engine-render';
import {
    BooleanNumber,
    BuildTextUtils,
    CommandType,
    CustomRangeType,
    generateRandomId,
    getBodySlice,
    getBodySliceForTextXAction,
    getRichTextEditPath,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    JSONX,
    LocaleService,
    PRESERVE_INSERTED_PARAGRAPH_IDS,
    SliceBodyType,
    TextX,
    TextXActionType,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocReviewService,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    DocStateChangeManagerService,
    RichTextEditingMutation,
} from '@univerjs/docs';
import { IRenderManagerService } from '@univerjs/engine-render';
import { filter, firstValueFrom, take, timeout } from 'rxjs';
import type { TableOfContentsFormat, TableOfContentsTabLeader } from '../table-of-contents-layout';
import { buildPageNumberOnlyTableOfContentsBody, buildTableOfContentsBody, getDocumentTextWidth } from '../table-of-contents-layout';

export type { ITableOfContentsHeading, TableOfContentsFormat, TableOfContentsTabLeader } from '../table-of-contents-layout';
export { buildPageNumberOnlyTableOfContentsBody, buildTableOfContentsBody, countTableOfContentsHeadings } from '../table-of-contents-layout';

async function replaceBodyRange(
    accessor: IAccessor,
    doc: DocumentDataModel,
    unitId: string,
    selection: ITextRange,
    body: IDocumentBody,
    historyAction: string,
    historyGroupId = generateRandomId()
): Promise<boolean> {
    const textX = new TextX();
    const current = doc.getBody()!;
    const next = body.customRanges?.find((r) => r.rangeType === CustomRangeType.FIELD && r.properties?.fieldType === 'TOC' &&
        r.startIndex === 0 && r.endIndex === body.dataStream.length - 1);
    const existing = next && current.customRanges?.find((r) => r.rangeId === next.rangeId &&
        r.startIndex === selection.startOffset && r.endIndex + 1 === selection.endOffset);
    if (existing && next && accessor.get(DocReviewService).getWriteMode(doc) === 'suggest') {
        // Keep the existing TOC delimiters and identity. Only its entries change on refresh.
        const content = getBodySliceForTextXAction(body, 1, next.endIndex, false);
        content.customRanges = content.customRanges?.filter((r) => r.rangeId !== next.rangeId);
        textX.retain(existing.startIndex + 1);
        if (content.dataStream.length) textX.push({ t: TextXActionType.INSERT, len: content.dataStream.length, body: content, valueRangeId: next.rangeId });
        const oldLength = existing.endIndex - existing.startIndex - 1;
        if (oldLength) textX.push({ t: TextXActionType.DELETE, len: oldLength, valueRangeId: next.rangeId });
        textX.updateCustomRangeProperties({ ...existing, endIndex: existing.startIndex + next.endIndex }, next.properties!);
    } else {
        // A refresh replaces these same TOC paragraphs. Replay their chosen IDs on every peer.
        if (existing && body.paragraphs?.length) Reflect.set(body, PRESERVE_INSERTED_PARAGRAPH_IDS, true);
        textX.push(...BuildTextUtils.selection.delete([selection], current, 0, body));
    }
    const caretOffset = selection.startOffset + body.dataStream.length;
    accessor.get(DocStateChangeManagerService).flushPendingChanges(unitId);
    const group = accessor.get(IUndoRedoService).beginUndoRedoGroup(unitId, historyGroupId, 'append');
    try {
        return Boolean(accessor.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId,
            historyAction,
            actions: JSONX.getInstance().editOp(textX.serialize(), getRichTextEditPath(doc)),
            textRanges: [{
                startOffset: caretOffset,
                endOffset: caretOffset,
                collapsed: true,
            }],
            debounce: false,
            trigger: historyAction,
        }));
    } finally {
        group.dispose();
    }
}

export interface IUpdateTableOfContentsCommandParams {
    unitId?: string;
    rangeId?: string;
    mode?: 'pageNumbersOnly' | 'entireTable';
}

export interface IInsertTableOfContentsCommandParams {
    unitId?: string;
    levels?: number;
    showPageNumbers?: boolean;
    rightAlignPageNumbers?: boolean;
    tabLeader?: TableOfContentsTabLeader;
    format?: TableOfContentsFormat;
    title?: string;
}

export interface IDeleteTableOfContentsCommandParams {
    unitId?: string;
    rangeId?: string;
}

export const UpdateTableOfContentsCommand: ICommand<IUpdateTableOfContentsCommandParams> = {
    id: 'doc.command.update-table-of-contents',
    type: CommandType.COMMAND,
    handler: (accessor, params) => updateTableOfContents(accessor, params),
};

async function updateTableOfContents(
    accessor: IAccessor,
    params?: IUpdateTableOfContentsCommandParams,
    historyGroupId = generateRandomId()
): Promise<boolean> {
    const instanceService = accessor.get(IUniverInstanceService);
    const doc = params?.unitId
        ? instanceService.getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC)
        : instanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
    const body = doc?.getBody();
    const selection = accessor.get(DocSelectionManagerService).getActiveTextRange();
    const toc = params?.rangeId
        ? body?.customRanges?.find((range) => range.rangeId === params.rangeId && isTableOfContentsRange(range))
        : findTableOfContentsAtOffset(body, selection?.startOffset);
    const unitId = doc?.getUnitId();
    if (!doc || !body || !toc || toc.properties?.locked === BooleanNumber.TRUE || !unitId) {
        return false;
    }
    const render = accessor.get(IRenderManagerService).getRenderUnitById(unitId);
    const renderInjector = render?.getInjector?.();
    if (!render || !renderInjector?.has(DocSkeletonManagerService)) {
        return false;
    }

    const skeleton = render.with(DocSkeletonManagerService).getSkeleton();
    if (!await waitForCompleteLayout(skeleton)) {
        return false;
    }
    let updated = false;
    for (let iteration = 0; iteration < 3; iteration += 1) {
        const currentBody = doc.getBody();
        const currentToc = currentBody?.customRanges?.find((range) => range.rangeId === toc.rangeId && isTableOfContentsRange(range));
        if (!currentBody || !currentToc || currentToc.properties?.locked === BooleanNumber.TRUE) {
            return false;
        }
        const resolvePageNumber = (offset: number) => {
            const pageIndex = skeleton.findBodyPageIndexByCharIndex(offset);
            return skeleton.getSkeletonData()?.pages[pageIndex]?.pageNumber;
        };
        const replacement = params?.mode === 'pageNumbersOnly'
            ? buildPageNumberOnlyTableOfContentsBody(currentBody, currentToc, resolvePageNumber)
            : buildTableOfContentsBody(currentBody, currentToc, resolvePageNumber, undefined, {
                documentStyle: doc.getDocumentStyle(),
                locale: accessor.get(LocaleService).getCurrentLocale(),
                styles: doc.getSnapshot().styles,
                lists: doc.getSnapshot().lists,
                tableSource: doc.getSnapshot().tableSource,
                availableWidth: getDocumentTextWidth(currentBody, currentToc.startIndex, doc.getDocumentStyle()),
            });
        if (!replacement) {
            return false;
        }
        // An accurate page-only update must not create history or restart pagination.
        // Compare metadata too: identical visible text can still have stale field caches.
        if (params?.mode === 'pageNumbersOnly' && Tools.diffValue(
            getBodySlice(currentBody, currentToc.startIndex, currentToc.endIndex + 1, true, SliceBodyType.cut),
            replacement
        )) {
            return true;
        }
        if (updated && currentBody.dataStream.slice(currentToc.startIndex, currentToc.endIndex + 1) === replacement.dataStream) {
            return true;
        }
        const generation = skeleton.getLayoutProgress()?.generation ?? -1;
        updated = await replaceBodyRange(accessor, doc, unitId, {
            startOffset: currentToc.startIndex,
            endOffset: currentToc.endIndex + 1,
            collapsed: false,
        }, replacement, UpdateTableOfContentsCommand.id, historyGroupId);
        if (!updated || iteration === 2) {
            return updated;
        }
        if (!await waitForNextCompleteLayout(skeleton, generation)) {
            return false;
        }
    }
    return updated;
}

export const DeleteTableOfContentsCommand: ICommand<IDeleteTableOfContentsCommandParams> = {
    id: 'doc.command.delete-table-of-contents',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        const instanceService = accessor.get(IUniverInstanceService);
        const doc = params?.unitId
            ? instanceService.getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC)
            : instanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        const body = doc?.getBody();
        const selection = accessor.get(DocSelectionManagerService).getActiveTextRange();
        const toc = params?.rangeId
            ? body?.customRanges?.find((range) => range.rangeId === params.rangeId && isTableOfContentsRange(range))
            : findTableOfContentsAtOffset(body, selection?.startOffset);
        const unitId = doc?.getUnitId();
        if (!toc || !unitId) {
            return false;
        }

        return replaceBodyRange(accessor, doc!, unitId, {
            startOffset: toc.startIndex,
            endOffset: toc.endIndex + 1,
            collapsed: false,
        }, { dataStream: '' }, DeleteTableOfContentsCommand.id);
    },
};

export const InsertTableOfContentsCommand: ICommand<IInsertTableOfContentsCommandParams> = {
    id: 'doc.command.insert-table-of-contents',
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        const instanceService = accessor.get(IUniverInstanceService);
        const doc = params?.unitId
            ? instanceService.getUnit<DocumentDataModel>(params.unitId, UniverInstanceType.UNIVER_DOC)
            : instanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        const selection = accessor.get(DocSelectionManagerService).getActiveTextRange();
        const body = doc?.getBody();
        const unitId = doc?.getUnitId();
        const render = unitId ? accessor.get(IRenderManagerService).getRenderUnitById(unitId) : undefined;
        const renderInjector = render?.getInjector?.();
        if (!doc || !body || !unitId || !selection || selection.segmentId || selection.startOffset !== selection.endOffset ||
            findTableOfContentsAtOffset(body, selection.startOffset) || !render || !renderInjector?.has(DocSkeletonManagerService)) {
            return false;
        }

        const skeleton = render.with(DocSkeletonManagerService).getSkeleton();
        if (!await waitForCompleteLayout(skeleton)) {
            return false;
        }
        const levels = Math.min(9, Math.max(1, Math.trunc(params?.levels ?? 3)));
        const showPageNumbers = params?.showPageNumbers ?? true;
        const rightAlignPageNumbers = showPageNumbers && (params?.rightAlignPageNumbers ?? true);
        const tabLeader = params?.tabLeader ?? 'dots';
        const format = params?.format ?? 'fromTemplate';
        const rangeId = generateRandomId();
        const toc: ICustomRange = {
            rangeId,
            rangeType: CustomRangeType.FIELD,
            startIndex: selection.startOffset,
            endIndex: selection.startOffset,
            wholeEntity: false,
            properties: {
                fieldType: 'TOC',
                instruction: buildTableOfContentsInstruction({ levels, showPageNumbers, rightAlignPageNumbers }),
                sourceKind: 'complex',
                showPageNumbers,
                rightAlignPageNumbers,
                tabLeader,
                format,
                title: params?.title,
            },
        };
        const availableWidth = getDocumentTextWidth(body, selection.startOffset, doc.getDocumentStyle());
        const replacement = buildTableOfContentsBody(body, toc, (offset) => {
            const pageIndex = skeleton.findBodyPageIndexByCharIndex(offset);
            return skeleton.getSkeletonData()?.pages[pageIndex]?.pageNumber;
        }, generateRandomId, {
            tabStopOffset: Math.max(72, availableWidth ?? 594.3),
            availableWidth,
            documentStyle: doc.getDocumentStyle(),
            locale: accessor.get(LocaleService).getCurrentLocale(),
            styles: doc.getSnapshot().styles,
            lists: doc.getSnapshot().lists,
            tableSource: doc.getSnapshot().tableSource,
        });
        if (!replacement) {
            return false;
        }

        const historyGroupId = generateRandomId();
        const inserted = await replaceBodyRange(accessor, doc, unitId, {
            startOffset: selection.startOffset,
            endOffset: selection.startOffset,
            collapsed: true,
        }, replacement, InsertTableOfContentsCommand.id, historyGroupId);
        if (!inserted) {
            return false;
        }
        await updateTableOfContents(accessor, {
            unitId,
            rangeId,
            mode: 'entireTable',
        }, historyGroupId);
        return true;
    },
};

export function buildTableOfContentsInstruction(
    options: Pick<IInsertTableOfContentsCommandParams, 'levels' | 'showPageNumbers' | 'rightAlignPageNumbers'> = {}
): string {
    const levels = Math.min(9, Math.max(1, Math.trunc(options.levels ?? 3)));
    const showPageNumbers = options.showPageNumbers ?? true;
    const rightAlignPageNumbers = showPageNumbers && (options.rightAlignPageNumbers ?? true);
    const switches = [
        `\\o "1-${levels}"`,
        '\\h',
        '\\z',
        '\\u',
        ...(!showPageNumbers ? ['\\n'] : []),
        ...(showPageNumbers && !rightAlignPageNumbers ? ['\\p " "'] : []),
    ];
    return `TOC ${switches.join(' ')}`;
}

function isTableOfContentsRange(range: ICustomRange): boolean {
    return range.rangeType === CustomRangeType.FIELD && range.properties?.fieldType === 'TOC';
}

export function findTableOfContentsAtOffset(body: IDocumentBody | null | undefined, offset: number | undefined): ICustomRange | undefined {
    if (offset == null) {
        return undefined;
    }
    return body?.customRanges
        ?.filter((range) => isTableOfContentsRange(range) && range.startIndex <= offset && offset <= range.endIndex)
        .sort((left, right) => left.endIndex - left.startIndex - (right.endIndex - right.startIndex))[0];
}

async function waitForCompleteLayout(skeleton: DocumentSkeleton): Promise<boolean> {
    const progress = skeleton.getLayoutProgress();
    if (progress == null || progress.complete) {
        return true;
    }
    try {
        await firstValueFrom(skeleton.layoutProgress$.pipe(
            filter((next) => next.complete),
            take(1),
            timeout({ first: 30_000 })
        ));
        return true;
    } catch {
        return false;
    }
}

async function waitForNextCompleteLayout(skeleton: DocumentSkeleton, generation: number): Promise<boolean> {
    const progress = skeleton.getLayoutProgress();
    // The synchronous renderer does not publish incremental layout progress.
    // A synchronous completion may also have happened before this subscription.
    if (progress == null || (progress.complete && progress.generation > generation)) {
        return true;
    }
    try {
        await firstValueFrom(skeleton.layoutProgress$.pipe(
            filter((next) => next.generation > generation && next.complete),
            take(1),
            timeout({ first: 30_000 })
        ));
        return true;
    } catch {
        return false;
    }
}
