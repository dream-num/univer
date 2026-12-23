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
    IDocumentData,
    Nullable,
    SectionHeaderFooterKind,
    SectionHeaderFooterVariant,
} from '@univerjs/core';
import type { ICreateHeaderFooterCommandParams, IHeaderFooterProps } from '@univerjs/docs';
import type { DocumentViewModel } from '@univerjs/engine-render';
import {
    BooleanNumber,
    CommandType,
    generateRandomId,
    ICommandService,
    IUniverInstanceService,
    resolveSectionHeaderFooterReferences,
    UniverInstanceType,
} from '@univerjs/core';
import {
    CreateHeaderFooterCommand,
    DocSelectionManagerService,
    DocSkeletonManagerService,
    getTopLevelSectionBreaks,
    HeaderFooterType,
    resolveHeaderFooterTarget,
} from '@univerjs/docs';
import { DocumentEditArea, IRenderManagerService } from '@univerjs/engine-render';
import { findFirstCursorOffset } from '../../basics/selection';
import { DocSelectionRenderService } from '../../services/selection/doc-selection-render.service';
import { SidebarDocHeaderFooterPanelOperation } from '../operations/doc-header-footer-panel.operation';

export function getHeaderFooterCreateType(
    kind: SectionHeaderFooterKind,
    variant: SectionHeaderFooterVariant
): HeaderFooterType {
    if (kind === 'header') {
        if (variant === 'first') {
            return HeaderFooterType.FIRST_PAGE_HEADER;
        }
        if (variant === 'even') {
            return HeaderFooterType.EVEN_PAGE_HEADER;
        }
        return HeaderFooterType.DEFAULT_HEADER;
    }

    if (variant === 'first') {
        return HeaderFooterType.FIRST_PAGE_FOOTER;
    }
    if (variant === 'even') {
        return HeaderFooterType.EVEN_PAGE_FOOTER;
    }
    return HeaderFooterType.DEFAULT_FOOTER;
}

export interface ICoreHeaderFooterParams {
    unitId: string;
    editArea?: DocumentEditArea;
    createType?: HeaderFooterType;
    segmentId?: string;
    focusSegmentId?: string;
    focusSegmentPage?: number;
    sectionId?: string;
    headerFooterProps?: IHeaderFooterProps;
}

export const CoreHeaderFooterCommandId = 'doc.command.core-header-footer';

/**
 * The command to update header and footer or create them.
 */
export const CoreHeaderFooterCommand: ICommand<ICoreHeaderFooterParams> = {
    id: CoreHeaderFooterCommandId,
    type: CommandType.COMMAND,

    handler: async (accessor, params: ICoreHeaderFooterParams) => {
        const commandService = accessor.get(ICommandService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const renderManagerService = accessor.get(IRenderManagerService);
        const {
            unitId,
            editArea: requestedEditArea,
            segmentId,
            focusSegmentId,
            focusSegmentPage,
            createType,
            headerFooterProps,
            sectionId: requestedSectionId,
        } = params;
        const docSkeletonManagerService = renderManagerService.getRenderUnitById(unitId)?.with(DocSkeletonManagerService);
        const docDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        const docViewModel = docSkeletonManagerService?.getViewModel();

        if (docDataModel == null || docViewModel == null) {
            return false;
        }

        const editArea = requestedEditArea ?? docViewModel.getEditArea();

        const snapshot = docDataModel.getSnapshot();
        const sectionId = requestedSectionId;
        const sections = snapshot.body ? getTopLevelSectionBreaks(snapshot.body) : [];
        const sectionIndex = sectionId == null ? -1 : sections.findIndex((section) => section.sectionId === sectionId);
        const section = sectionIndex < 0 ? undefined : sections[sectionIndex];
        const headerFooterConfig = sectionId == null
            ? snapshot.documentStyle
            : {
                ...snapshot.documentStyle,
                ...section,
                ...resolveSectionHeaderFooterReferences(snapshot.documentStyle, sections, sectionIndex),
            };

        let resolvedCreateType = createType;

        if (headerFooterProps != null) {
            Object.keys(headerFooterProps).forEach((key) => {
                const value = headerFooterProps[key as keyof IHeaderFooterProps];

                // need create first page header/footer if useFirstPageHeaderFooter is true and firstPageHeaderId is not set.
                if (resolvedCreateType == null && key === 'useFirstPageHeaderFooter' && value === BooleanNumber.TRUE && !(editArea === DocumentEditArea.HEADER ? headerFooterConfig.firstPageHeaderId : headerFooterConfig.firstPageFooterId)) {
                    resolvedCreateType = editArea === DocumentEditArea.HEADER ? HeaderFooterType.FIRST_PAGE_HEADER : HeaderFooterType.FIRST_PAGE_FOOTER;
                } else if (resolvedCreateType == null && key === 'evenAndOddHeaders' && value === BooleanNumber.TRUE && !(editArea === DocumentEditArea.HEADER ? headerFooterConfig.evenPageHeaderId : headerFooterConfig.evenPageFooterId)) {
                    resolvedCreateType = editArea === DocumentEditArea.HEADER ? HeaderFooterType.EVEN_PAGE_HEADER : HeaderFooterType.EVEN_PAGE_FOOTER;
                }
            });
        }

        const result = commandService.syncExecuteCommand<ICreateHeaderFooterCommandParams>(CreateHeaderFooterCommand.id, {
            unitId,
            segmentId,
            focusSegmentId,
            focusSegmentPage,
            createType: resolvedCreateType,
            headerFooterProps,
            createMode: sectionId == null ? 'pair' : 'single',
            sectionId,
        });

        return result;
    },
};

interface IOpenHeaderFooterPanelParams {
    editArea?: DocumentEditArea.HEADER | DocumentEditArea.FOOTER;
}

export const OpenHeaderFooterPanelCommand: ICommand<IOpenHeaderFooterPanelParams> = {
    id: 'doc.command.open-header-footer-panel',
    type: CommandType.COMMAND,

    handler: async (accessor, params: IOpenHeaderFooterPanelParams) => {
        const commandService = accessor.get(ICommandService);
        const instanceService = accessor.get(IUniverInstanceService);
        const renderManagerService = accessor.get(IRenderManagerService);
        const docDataModel = instanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        if (docDataModel == null) {
            return false;
        }
        const unitId = docDataModel.getUnitId();
        const renderObject = renderManagerService.getRenderUnitById(unitId);
        const skeletonManager = renderObject?.with(DocSkeletonManagerService);
        const skeleton = skeletonManager?.getSkeleton();
        const selectionRenderService = renderObject?.with(DocSelectionRenderService);
        const pages = skeleton?.getSkeletonData()?.pages;
        if (selectionRenderService == null || !pages?.length) {
            return false;
        }

        const currentPage = selectionRenderService.getSegmentPage();
        const pageNumber = currentPage >= 0 && currentPage < pages.length ? currentPage : 0;
        const page = pages[pageNumber];
        const editArea = params?.editArea ?? DocumentEditArea.HEADER;
        const { kind, variant, headerFooterId, sectionId } = resolveHeaderFooterTarget(
            docDataModel.getSnapshot(),
            editArea,
            pageNumber,
            page
        );

        if (headerFooterId == null) {
            if (kind == null || variant == null) {
                return false;
            }
            const segmentId = generateRandomId(6);
            const created = await commandService.executeCommand(CoreHeaderFooterCommand.id, {
                unitId,
                editArea,
                createType: getHeaderFooterCreateType(kind, variant),
                segmentId,
                focusSegmentId: segmentId,
                focusSegmentPage: pageNumber,
                sectionId,
            });
            if (!created) {
                return false;
            }
        } else {
            const segmentSnapshot = docDataModel.getSelfOrHeaderFooterModel(headerFooterId)?.getSnapshot();
            if (!segmentSnapshot) {
                return false;
            }
            const offset = findFirstCursorOffset(segmentSnapshot);
            accessor.get(DocSelectionManagerService).replaceDocRanges([{
                startOffset: offset,
                endOffset: offset,
                collapsed: true,
                segmentId: headerFooterId,
                segmentPage: pageNumber,
            }], { unitId, subUnitId: unitId });
        }

        selectionRenderService.focus();
        return commandService.executeCommand(SidebarDocHeaderFooterPanelOperation.id, { value: 'open' });
    },
};

export function isHeaderFooterEditingOrPending(
    snapshot: Nullable<IDocumentData>,
    viewModel: Nullable<Pick<DocumentViewModel, 'getEditArea'>>,
    selectionRenderService: Nullable<Pick<DocSelectionRenderService, 'currentSegment' | 'getPendingSegmentId'>>
): boolean {
    const area = viewModel?.getEditArea();
    if (area === DocumentEditArea.HEADER || area === DocumentEditArea.FOOTER) {
        return true;
    }
    if (selectionRenderService?.currentSegment?.isHeaderFooter) {
        return true;
    }
    const pendingSegmentId = selectionRenderService?.getPendingSegmentId?.();
    if (!pendingSegmentId || snapshot == null) {
        return false;
    }
    return snapshot.headers?.[pendingSegmentId]?.body != null ||
        snapshot.footers?.[pendingSegmentId]?.body != null;
}

function isBackgroundDocumentUnit(instanceService: IUniverInstanceService, unitId: string): boolean {
    const currentDocUnit = instanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
    if (currentDocUnit != null && currentDocUnit.getUnitId() !== unitId) {
        return true;
    }
    const focusedUnit = instanceService.getFocusedUnit();
    return focusedUnit?.type === UniverInstanceType.UNIVER_DOC && focusedUnit.getUnitId() !== unitId;
}

interface ICloseHeaderFooterParams {
    unitId?: string;
}

export const CloseHeaderFooterCommand: ICommand<ICloseHeaderFooterParams> = {
    id: 'doc.command.close-header-footer',

    type: CommandType.COMMAND,

    // eslint-disable-next-line max-lines-per-function -- cohesive close header/footer flow with guarded body caret restoration
    handler: async (accessor, params: ICloseHeaderFooterParams) => {
        const commandService = accessor.get(ICommandService);
        const renderManagerService = accessor.get(IRenderManagerService);
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const instanceService = accessor.get(IUniverInstanceService);

        const unitId = params?.unitId ?? instanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)?.getUnitId();

        if (unitId == null) {
            return false;
        }

        const renderObject = renderManagerService.getRenderUnitById(unitId);
        if (renderObject == null) {
            return false;
        }

        const docSkeletonManagerService = renderObject.with(DocSkeletonManagerService);
        const viewModel = docSkeletonManagerService?.getViewModel();

        if (viewModel == null) {
            return false;
        }

        const docDataModel = instanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
        const docSelectionRenderService = renderObject.with(DocSelectionRenderService);
        if (!isHeaderFooterEditingOrPending(docDataModel?.getSnapshot(), viewModel, docSelectionRenderService)) {
            return false;
        }

        const skeleton = docSkeletonManagerService?.getSkeleton();
        if (skeleton == null) {
            return false;
        }

        const selectionTarget = { unitId, subUnitId: unitId };

        docSelectionRenderService.currentSegment.switchToBody();
        docSelectionManagerService.replaceDocRanges([], selectionTarget); // Clear text selection on target unit only.
        const currentSelection = docSelectionManagerService.getSelectionInfo(selectionTarget);
        if (currentSelection != null && currentSelection.segmentId !== '') {
            // Headless fallback when no selection render controller subscribes to refreshSelection$.
            docSelectionManagerService.replaceSelectionInfoWithoutRefresh({
                ...currentSelection,
                textRanges: [],
                rectRanges: [],
                segmentId: '',
                segmentPage: -1,
                isEditing: false,
            }, selectionTarget);
        }
        // Switching edit areas does not change document content. Reuse the
        // published body pages instead of synchronously paginating a large
        // document again. An uninitialized skeleton still needs its first
        // calculation.
        const publishedPageCount = typeof skeleton.getSkeletonData === 'function'
            ? skeleton.getSkeletonData()?.pages.length ?? 0
            : 0;
        if (publishedPageCount === 0) {
            skeleton.calculate();
        }
        renderObject.mainComponent?.makeDirty(true);

        const clearedSelection = docSelectionManagerService.getSelectionInfo(selectionTarget);
        queueMicrotask(() => {
            const docDataModel = instanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);
            const snapshot = docDataModel?.getSnapshot();
            if (snapshot == null) {
                return;
            }
            const activeRender = renderManagerService.getRenderUnitById(unitId);
            if (activeRender !== renderObject) {
                return;
            }
            const activeViewModel = activeRender.with(DocSkeletonManagerService)?.getViewModel();
            if (activeViewModel != null && activeViewModel.getEditArea() !== DocumentEditArea.BODY) {
                return;
            }
            if (docSelectionManagerService.getSelectionInfo(selectionTarget) !== clearedSelection) {
                return;
            }
            const offset = findFirstCursorOffset(snapshot);
            docSelectionManagerService.replaceDocRanges([
                {
                    startOffset: offset,
                    endOffset: offset,
                    segmentId: '',
                },
            ], selectionTarget);
        });

        if (!isBackgroundDocumentUnit(instanceService, unitId)) {
            await commandService.executeCommand(SidebarDocHeaderFooterPanelOperation.id, { value: 'close' });
        }

        return true;
    },
};
