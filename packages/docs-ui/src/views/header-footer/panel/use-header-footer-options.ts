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
    DocSelectionManagerService,
    DocSkeletonManagerService,
    getDocPageSectionContext,
    resolveDocSegmentContext,
    resolveHeaderFooterTargetFromConfig,
    resolveHeaderFooterVariant,
    RichTextEditingMutation,
    SetSectionHeaderFooterLinkCommand,
} from '@univerjs/docs';
import { DocumentEditArea, IRenderManagerService } from '@univerjs/engine-render';
import { ILayoutService, useDependency } from '@univerjs/ui';
import { useEffect, useReducer } from 'react';
import { merge } from 'rxjs';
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
    const selections = useDependency(DocSelectionManagerService);

    const docSelectionRenderService = renderManagerService.getRenderUnitById(unitId)!.with(DocSelectionRenderService)!;
    const docDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);

    const getCurrentSectionContext = () => {
        const snapshot = docDataModel?.getSnapshot();
        if (snapshot == null) {
            return;
        }
        const skeleton = renderManagerService.getRenderUnitById(unitId)?.with(DocSkeletonManagerService).getSkeleton();
        const current = docSelectionRenderService.currentSegment;
        const pending = docSelectionRenderService.hasPendingSelection
            ? selections.getSelectionInfo({ unitId, subUnitId: unitId })
            : null;
        const segmentId = pending?.segmentId ?? current.id;
        const segmentPage = pending?.segmentPage ?? current.page;
        const page = skeleton?.getSkeletonData()?.pages[segmentPage];
        const context = getDocPageSectionContext(snapshot, page);
        const editArea = pending ? resolveDocSegmentContext(snapshot, null, pending).editArea : current.editArea;
        // A shared header can appear in several sections. A missing page must
        // never turn a pending section edit into a document-wide change.
        if (pending && (!page || page.isLayoutPlaceholder || page.isMaterializationPlaceholder ||
            (context.sections.length > 0 && !context.sectionId) ||
            resolveHeaderFooterTargetFromConfig(context.config, editArea, segmentPage, page).headerFooterId !== segmentId)) {
            return;
        }
        return { ...context, page, segmentPage, segmentId, editArea };
    };
    const [, refresh] = useReducer((revision: number) => revision + 1, 0);
    useEffect(() => {
        const commandListener = commandService.onCommandExecuted((command) => {
            if (command.id === RichTextEditingMutation.id && (command.params as IRichTextEditingMutationParams | undefined)?.unitId === unitId) {
                refresh();
            }
        });
        const segmentListener = docSelectionRenderService.currentSegment.state$.subscribe(() => refresh());
        let wasPending = docSelectionRenderService.hasPendingSelection;
        const selectionListener = merge(selections.refreshSelection$, selections.textSelection$).subscribe((event) => {
            if (event?.unitId === unitId && event.subUnitId === unitId) {
                const pending = docSelectionRenderService.hasPendingSelection;
                if (pending || wasPending) {
                    refresh();
                }
                wasPending = pending;
            }
        });
        return () => {
            selectionListener.unsubscribe();
            commandListener.dispose();
            segmentListener.unsubscribe();
        };
    }, [commandService, docSelectionRenderService, selections, unitId]);
    const sectionContext = getCurrentSectionContext();
    const config = sectionContext?.config;
    const options: IHeaderFooterProps = {
        marginHeader: config?.marginHeader ?? 0,
        marginFooter: config?.marginFooter ?? 0,
        useFirstPageHeaderFooter: config?.useFirstPageHeaderFooter ?? BooleanNumber.FALSE,
        evenAndOddHeaders: config?.evenAndOddHeaders ?? BooleanNumber.FALSE,
    };
    const editArea = sectionContext?.editArea ?? docSelectionRenderService.currentSegment.editArea;
    const headerFooterKind = editArea === DocumentEditArea.FOOTER ? 'footer' : 'header';
    const variant = resolveHeaderFooterVariant(
        sectionContext?.config ?? {},
        sectionContext?.segmentPage ?? docSelectionRenderService.currentSegment.page,
        sectionContext?.page
    );
    const referenceKey = getSectionHeaderFooterReferenceKey(headerFooterKind, variant);
    const canLinkToPrevious = (sectionContext?.sectionIndex ?? -1) > 0;
    const linkedToPrevious = canLinkToPrevious && !sectionContext?.section?.[referenceKey];

    const handleCheckboxChange = async (val: boolean, type: 'useFirstPageHeaderFooter' | 'evenAndOddHeaders') => {
        const sectionContext = getCurrentSectionContext();
        if (!sectionContext || sectionContext.editArea === DocumentEditArea.BODY) {
            return;
        }
        const { config: documentStyle, editArea: currentEditArea, segmentPage, segmentId: prevSegmentId } = sectionContext;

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
            sectionContext.page,
            sectionContext.sectionId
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
            sectionId: sectionContext.sectionId,
        });

        layoutService.focus();
    };

    const handleMarginChange = async (val: number, type: 'marginHeader' | 'marginFooter') => {
        const context = getCurrentSectionContext();
        if (!context || context.editArea === DocumentEditArea.BODY) {
            return;
        }
        await commandService.executeCommand(CoreHeaderFooterCommandId, {
            unitId,
            editArea: context.editArea,
            headerFooterProps: {
                [type]: val,
            },
            sectionId: context.sectionId,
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
        const { editArea: currentEditArea, segmentPage } = context;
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

    return { editArea, targetUnavailable: !sectionContext, canLinkToPrevious, linkedToPrevious, options, handleLinkToPreviousChange, handleCheckboxChange, handleMarginChange, closeHeaderFooter };
}
