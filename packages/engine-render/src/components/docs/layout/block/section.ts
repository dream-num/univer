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

import type { Nullable } from '@univerjs/core';
import { DataStreamTreeNodeType } from '@univerjs/core';
import type { IDocumentSkeletonPage } from '../../../../basics/i-document-skeleton-cached';
import type { ISectionBreakConfig } from '../../../../basics/interfaces';
import type { DataStreamTreeNode } from '../../view-model/data-stream-tree-node';
import type { DocumentViewModel } from '../../view-model/document-view-model';
import type { ILayoutContext } from '../tools';
import { createSkeletonPage, getNextSkeletonPageNumber } from '../model/page';
import { FloatObjectType, isDirtyAnchorExhausted, markDetachedFloatObjects } from '../tools';
import { dealWithBlockError } from './block-error';
import { appendColumnGroupBlockLine, createColumnGroupSkeleton } from './column';
import { clearCommittedLineUndoWindow } from './paragraph/float-placement';
import { dealWidthParagraph } from './paragraph/paragraph-layout';

export interface IDealWithSectionOptions {
    startParagraphIndex?: number;
    maxParagraphs?: number;
    reuseParagraph?: (paragraph: DataStreamTreeNode, page: IDocumentSkeletonPage) => boolean;
}

export function dealWithSection(
    ctx: ILayoutContext,
    viewModel: DocumentViewModel,
    sectionNode: DataStreamTreeNode,
    curPage: IDocumentSkeletonPage,
    sectionBreakConfig: ISectionBreakConfig,
    layoutAnchor: Nullable<number>,
    options?: IDealWithSectionOptions
) {
    const allCurrentSkeletonPages: IDocumentSkeletonPage[] = [];
    const renderedBlockIdMap = new Map<string, boolean>();

    let paragraphStartIndex = options?.startParagraphIndex ?? 0;

    if (layoutAnchor != null) {
        const { startIndex, endIndex } = sectionNode;
        if (layoutAnchor >= startIndex && layoutAnchor <= endIndex) {
            for (let pi = 0; pi < sectionNode.children.length; pi++) {
                const paragraph = sectionNode.children[pi];
                if (paragraph.endIndex === layoutAnchor) {
                    paragraphStartIndex = pi;
                    break;
                }
            }
        }
    }

    const paragraphEndIndex = Math.min(
        sectionNode.children.length,
        paragraphStartIndex + (options?.maxParagraphs ?? Number.POSITIVE_INFINITY)
    );

    for (let i = paragraphStartIndex; i < paragraphEndIndex; i++) {
        const paragraphNode = sectionNode.children[i];
        if (viewModel.getCollapsedHeadingAtOffset(paragraphNode.startIndex)) {
            continue;
        }
        let skeletonPages: IDocumentSkeletonPage[] = [];
        let currentPageCache = curPage;
        if (allCurrentSkeletonPages.length > 0) {
            currentPageCache = allCurrentSkeletonPages[allCurrentSkeletonPages.length - 1];
        }

        if (paragraphNode.nodeType === DataStreamTreeNodeType.PARAGRAPH) {
            // Paragraph
            // Opening the anchor paragraph on a new page is a one-shot relayout instruction.
            // Keeping it would advance the paragraph by one more page on every dirty-layout retry.
            if (
                ctx.paragraphsOpenNewPage.delete(paragraphNode.endIndex) &&
                currentPageCache.sections.some((section) => section.columns.some((column) => column.lines.length > 0))
            ) {
                currentPageCache = createSkeletonPage(
                    ctx,
                    sectionBreakConfig,
                    ctx.skeletonResourceReference,
                    getNextSkeletonPageNumber(currentPageCache, sectionBreakConfig),
                    undefined,
                    currentPageCache
                );
            }
            skeletonPages = options?.reuseParagraph?.(paragraphNode, currentPageCache)
                ? [currentPageCache]
                : dealWidthParagraph(
                    ctx,
                    viewModel,
                    paragraphNode,
                    currentPageCache,
                    sectionBreakConfig,
                    sectionNode.children[i + 1]?.nodeType === DataStreamTreeNodeType.PARAGRAPH
                        ? sectionNode.children[i + 1]
                        : undefined
                );
        }

        if (paragraphNode.nodeType === DataStreamTreeNodeType.COLUMN_GROUP) {
            const columnGroupSkeleton = createColumnGroupSkeleton(
                ctx,
                currentPageCache,
                viewModel,
                paragraphNode,
                sectionBreakConfig
            );

            if (columnGroupSkeleton && appendColumnGroupBlockLine(currentPageCache, columnGroupSkeleton)) {
                skeletonPages = [currentPageCache];
            }
        }

        if (skeletonPages.length === 0) {
            skeletonPages = dealWithBlockError();
        }

        _pushPage(allCurrentSkeletonPages, skeletonPages);

        if (ctx.isDirty) {
            const dirtyAnchor = ctx.layoutStartPointer[curPage.segmentId];
            if (dirtyAnchor != null && isDirtyAnchorExhausted(ctx, curPage.segmentId, dirtyAnchor)) {
                ctx.isDirty = false;
                ctx.layoutStartPointer[curPage.segmentId] = null;
            } else {
                break;
            }
        }
    }

    const { segmentId } = curPage;

    if (ctx.isDirty && ctx.layoutStartPointer[segmentId] != null) {
        // Rollback the skeleton to the layout start point.
        clearCommittedLineUndoWindow(ctx);
        const removedPages = rollbackSectionPages(
            ctx.layoutStartPointer[segmentId] as number,
            allCurrentSkeletonPages,
            getRetainedFloatTableIds(ctx, segmentId)
        );
        markDetachedFloatObjects(ctx, removedPages);
    }

    return {
        pages: allCurrentSkeletonPages,
        renderedBlockIdMap,
        nextParagraphIndex: paragraphEndIndex,
        complete: paragraphEndIndex >= sectionNode.children.length,
    };
}

export function getRetainedFloatTableIds(ctx: ILayoutContext, segmentId: string): Set<string> {
    const retainedTableIds = new Set<string>();
    for (const [id, entry] of ctx.floatObjectsCache) {
        if (entry.floatObject.type === FloatObjectType.TABLE && entry.page.segmentId === segmentId) {
            retainedTableIds.add(id);
        }
    }
    return retainedTableIds;
}

// Roll back pages to the state it was in before the dirty paragraph.
export function rollbackSectionPages(
    paragraphIndex: number,
    allCurrentSkeletonPages: IDocumentSkeletonPage[],
    retainedTableIds?: ReadonlySet<string>
): IDocumentSkeletonPage[] {
    let findFirstDirtyLine = false;
    let removedPages: IDocumentSkeletonPage[] = [];
    for (let pageIndex = 0; pageIndex < allCurrentSkeletonPages.length; pageIndex++) {
        const page = allCurrentSkeletonPages[pageIndex];

        for (let sectionIndex = 0; sectionIndex < page.sections.length; sectionIndex++) {
            const section = page.sections[sectionIndex];

            for (let columnIndex = 0; columnIndex < section.columns.length; columnIndex++) {
                const column = section.columns[columnIndex];

                for (let lineIndex = 0; lineIndex < column.lines.length; lineIndex++) {
                    const line = column.lines[lineIndex];

                    if (line.paragraphIndex === paragraphIndex) {
                        findFirstDirtyLine = true;
                        column.lines.splice(lineIndex);
                        break;
                    }
                }

                if (findFirstDirtyLine) {
                    // Reflow invalidates line content. Later columns retain their section-defined widths and offsets.
                    if (column.lines.length === 0 && columnIndex > 0) {
                        section.columns[columnIndex - 1].isFull = false;
                    }
                    column.isFull = false;
                    for (let i = columnIndex + 1; i < section.columns.length; i++) {
                        section.columns[i].lines.length = 0;
                        section.columns[i].isFull = false;
                    }
                    break;
                }
            }

            if (findFirstDirtyLine) {
                const sectionSplitIndex = sectionIndex + 1;
                page.sections.splice(sectionSplitIndex);
                break;
            }
        }

        if (findFirstDirtyLine) {
            for (const [tableId, table] of page.skeTables.entries()) {
                const sourceTableId = table.tableSource?.tableId;
                const isRetained = retainedTableIds?.has(tableId) === true ||
                    (sourceTableId != null && retainedTableIds?.has(sourceTableId) === true);
                if (table.ed >= paragraphIndex && !isRetained) {
                    page.skeTables.delete(tableId);
                }
            }
            // Even if all the rows are removed, leave an empty page with an empty section and column.
            // This is because this keeps the image cache(skeDrawings) on the page.
            const pageSplitIndex = pageIndex + 1;
            removedPages = allCurrentSkeletonPages.splice(Math.max(pageSplitIndex, 1));
            break;
        }
    }

    return removedPages;
}

function _pushPage(allCurrentSkeletonPages: IDocumentSkeletonPage[], blockSkeletonPages: IDocumentSkeletonPage[]) {
    const lastIndex = allCurrentSkeletonPages.length - 1;
    const lastOldPage = allCurrentSkeletonPages[lastIndex];
    const firstNewPage = blockSkeletonPages[0];

    if (lastOldPage === firstNewPage) {
        blockSkeletonPages.splice(0, 1);
    }

    allCurrentSkeletonPages.push(...blockSkeletonPages);
}
