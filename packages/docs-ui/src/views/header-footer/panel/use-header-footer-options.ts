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
import type { IHeaderFooterProps, IRichTextEditingMutationParams } from '@univerjs/docs';
import {
    BooleanNumber,
    generateRandomId,
    getSectionHeaderFooterReferenceKey,
    ICommandService,
    IUniverInstanceService,
    resolveSectionHeaderFooterReference,
    UniverInstanceType,
} from '@univerjs/core';
import {
    DocSegmentKind,
    DocSkeletonManagerService,
    getDocPageSectionContext,
    resolveHeaderFooterTargetFromConfig,
    resolveHeaderFooterVariant,
    RichTextEditingMutation,
    SetSectionHeaderFooterLinkCommand,
} from '@univerjs/docs';
import { DocumentEditArea, IRenderManagerService } from '@univerjs/engine-render';
import { ILayoutService, useDependency } from '@univerjs/ui';
import { useEffect, useReducer } from 'react';
import {
    CloseHeaderFooterCommand,
    CoreHeaderFooterCommandId,
} from '../../../commands/commands/doc-header-footer.command';
import { DocSelectionRenderService } from '../../../services/selection/doc-selection-render.service';

export function useHeaderFooterOptions(unitId: string) {
    const univerInstanceService = useDependency(IUniverInstanceService);
    const renderManagerService = useDependency(IRenderManagerService);
    const commandService = useDependency(ICommandService);

    const layoutService = useDependency(ILayoutService);

    const docSelectionRenderService = renderManagerService.getRenderUnitById(unitId)!.with(DocSelectionRenderService)!;
    const docDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);

    const getCurrentSectionContext = () => {
        const snapshot = docDataModel?.getSnapshot();
        const docSkeletonManagerService = renderManagerService.getRenderUnitById(unitId)?.with(DocSkeletonManagerService);
        const pageIndex = docSelectionRenderService.currentSegment.page;
        const page = docSkeletonManagerService?.getSkeleton?.()?.getSkeletonData()?.pages[pageIndex];
        return snapshot == null ? undefined : { ...getDocPageSectionContext(snapshot, page), page };
    };
    const [, refresh] = useReducer((revision: number) => revision + 1, 0);
    useEffect(() => {
        const commandListener = commandService.onCommandExecuted((command) => {
            if (command.id === RichTextEditingMutation.id && (command.params as IRichTextEditingMutationParams | undefined)?.unitId === unitId) {
                refresh();
            }
        });
        const segmentListener = docSelectionRenderService.currentSegment.state$.subscribe(() => refresh());
        return () => {
            commandListener.dispose();
            segmentListener.unsubscribe();
        };
    }, [commandService, docSelectionRenderService, unitId]);
    const segmentState = docSelectionRenderService.currentSegment.state;
    const sectionContext = getCurrentSectionContext();
    const config = sectionContext?.config;
    const options: IHeaderFooterProps = {
        marginHeader: config?.marginHeader ?? 0,
        marginFooter: config?.marginFooter ?? 0,
        useFirstPageHeaderFooter: config?.useFirstPageHeaderFooter ?? BooleanNumber.FALSE,
        evenAndOddHeaders: config?.evenAndOddHeaders ?? BooleanNumber.FALSE,
    };
    const editArea = segmentState.editArea;
    const headerFooterKind = segmentState.kind === DocSegmentKind.FOOTER ? 'footer' : 'header';
    const variant = resolveHeaderFooterVariant(
        sectionContext?.config ?? {},
        segmentState.page,
        sectionContext?.page
    );
    const referenceKey = getSectionHeaderFooterReferenceKey(headerFooterKind, variant);
    const canLinkToPrevious = (sectionContext?.sectionIndex ?? -1) > 0;
    const linkedToPrevious = canLinkToPrevious && !sectionContext?.section?.[referenceKey];

    const handleCheckboxChange = async (val: boolean, type: 'useFirstPageHeaderFooter' | 'evenAndOddHeaders') => {
        const sectionContext = getCurrentSectionContext();
        const documentStyle = sectionContext?.config;
        const {
            editArea: currentEditArea,
            page: segmentPage,
            id: prevSegmentId,
        } = docSelectionRenderService.currentSegment;

        if (documentStyle == null || currentEditArea === DocumentEditArea.BODY) {
            return;
        }

        const nextValue = val ? BooleanNumber.TRUE : BooleanNumber.FALSE;
        const nextConfig = {
            ...documentStyle,
            [type]: nextValue,
        };
        const createdVariant = type === 'useFirstPageHeaderFooter' ? 'first' : 'even';
        const createdKey = getSectionHeaderFooterReferenceKey(
            currentEditArea === DocumentEditArea.FOOTER ? 'footer' : 'header',
            createdVariant
        );
        const needsCreate = val && !documentStyle[createdKey];
        const nextTarget = resolveHeaderFooterTargetFromConfig(
            nextConfig,
            currentEditArea,
            segmentPage,
            sectionContext?.page,
            sectionContext?.sectionId
        );
        const segmentId = needsCreate ? generateRandomId(6) : undefined;
        const targetSegmentId = nextTarget.headerFooterId ?? (
            needsCreate && nextTarget.variant === createdVariant ? segmentId : undefined
        );
        const shouldFocusTarget = Boolean(targetSegmentId && targetSegmentId !== prevSegmentId);

        await commandService.executeCommand(CoreHeaderFooterCommandId, {
            unitId,
            editArea: currentEditArea,
            ...(segmentId ? { segmentId } : {}),
            focusSegmentId: shouldFocusTarget ? targetSegmentId : undefined,
            focusSegmentPage: shouldFocusTarget ? segmentPage : undefined,
            headerFooterProps: {
                [type]: nextValue,
            },
            sectionId: sectionContext?.sectionId,
        });

        layoutService.focus();
    };

    const handleMarginChange = async (val: number, type: 'marginHeader' | 'marginFooter') => {
        await commandService.executeCommand(CoreHeaderFooterCommandId, {
            unitId,
            editArea: docSelectionRenderService.currentSegment.editArea,
            headerFooterProps: {
                [type]: val,
            },
            sectionId: getCurrentSectionContext()?.sectionId,
        });

        // To make sure input always has focus.
        docSelectionRenderService.blur();
    };

    const closeHeaderFooter = () => {
        return commandService.executeCommand(CloseHeaderFooterCommand.id, {
            unitId,
        });
    };

    const handleLinkToPreviousChange = async (linked: boolean) => {
        const context = getCurrentSectionContext();
        if (!context?.sectionId || context.sectionIndex <= 0 || !docDataModel) {
            return;
        }
        const { editArea: currentEditArea, page: segmentPage } = docSelectionRenderService.currentSegment;
        const kind = currentEditArea === DocumentEditArea.FOOTER ? 'footer' : 'header';
        const currentVariant = resolveHeaderFooterVariant(context.config, segmentPage, context.page);
        const key = getSectionHeaderFooterReferenceKey(kind, currentVariant);
        const segmentId = generateRandomId(6);
        const previousSegmentId = resolveSectionHeaderFooterReference(
            docDataModel.getDocumentStyle(),
            context.sections,
            context.sectionIndex - 1,
            key
        ).segmentId;
        const focusSegmentId = linked ? previousSegmentId ?? '' : segmentId;
        const success = await commandService.executeCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId,
            sectionId: context.sectionId,
            kind,
            variant: currentVariant,
            linkedToPrevious: linked,
            ...(linked ? {} : { segmentId }),
            focusSegmentId,
            ...(focusSegmentId ? { focusSegmentPage: segmentPage } : {}),
        });
        if (!success) {
            return;
        }
        layoutService.focus();
    };

    return { editArea, canLinkToPrevious, linkedToPrevious, options, handleLinkToPreviousChange, handleCheckboxChange, handleMarginChange, closeHeaderFooter };
}
