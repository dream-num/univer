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

import type { DocumentDataModel, IDocumentStyle } from '@univerjs/core';
import type { IHeaderFooterProps, IRichTextEditingMutationParams } from '@univerjs/docs';
import type { IDocumentSkeletonPage } from '@univerjs/engine-render';
import {
    BooleanNumber,
    generateRandomId,
    getSectionHeaderFooterReferenceKey,
    ICommandService,
    IConfirmService,
    IUniverInstanceService,
    LocaleService,
    resolveSectionHeaderFooterReference,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import { MessageType } from '@univerjs/design';
import {
    canUnlinkHeaderFooter,
    DocReviewService,
    DocSkeletonManagerService,
    isDirectHeaderFooterReplacement,
    RichTextEditingMutation,
    SetSectionHeaderFooterLinkCommand,
} from '@univerjs/docs';
import { DocumentEditArea, IRenderManagerService } from '@univerjs/engine-render';
import { ILayoutService, IMessageService, useDependency } from '@univerjs/ui';
import { useEffect, useReducer, useRef } from 'react';
import type { LocaleKey } from '../../../locale/types';
import {
    CloseHeaderFooterCommand,
    CoreHeaderFooterCommandId,
} from '../../../commands/commands/doc-header-footer.command';
import { DocSelectionRenderService } from '../../../services/selection/doc-selection-render.service';
import { getDocPageSectionContext } from '../../../utils/section-header-footer';

function getSegmentId(documentStyle: IDocumentStyle, editArea: DocumentEditArea, pageIndex: number, page?: IDocumentSkeletonPage): string {
    const {
        useFirstPageHeaderFooter,
        evenAndOddHeaders,
        defaultHeaderId,
        defaultFooterId,
        firstPageHeaderId,
        firstPageFooterId,
        evenPageHeaderId,
        evenPageFooterId,
    } = documentStyle;
    const isFirstPage = page ? page.pageNumber === page.pageNumberStart : pageIndex === 0;
    const isEvenPage = page ? page.pageNumber % 2 === 0 : pageIndex % 2 === 1;

    if (editArea === DocumentEditArea.HEADER) {
        if (useFirstPageHeaderFooter === BooleanNumber.TRUE) {
            if (isFirstPage) {
                return firstPageHeaderId!;
            } else {
                return evenAndOddHeaders === BooleanNumber.TRUE && isEvenPage ? evenPageHeaderId! : defaultHeaderId!;
            }
        } else {
            return evenAndOddHeaders === BooleanNumber.TRUE && isEvenPage ? evenPageHeaderId! : defaultHeaderId!;
        }
    } else {
        if (useFirstPageHeaderFooter === BooleanNumber.TRUE) {
            if (isFirstPage) {
                return firstPageFooterId!;
            } else {
                return evenAndOddHeaders === BooleanNumber.TRUE && isEvenPage ? evenPageFooterId! : defaultFooterId!;
            }
        } else {
            return evenAndOddHeaders === BooleanNumber.TRUE && isEvenPage ? evenPageFooterId! : defaultFooterId!;
        }
    }
}

export function useHeaderFooterOptions(unitId: string) {
    const univerInstanceService = useDependency(IUniverInstanceService);
    const renderManagerService = useDependency(IRenderManagerService);
    const commandService = useDependency(ICommandService);

    const layoutService = useDependency(ILayoutService);
    const messageService = useDependency(IMessageService);
    const confirmService = useDependency(IConfirmService);
    const review = useDependency(DocReviewService);
    const localeService = useDependency(LocaleService);

    const docSelectionRenderService = renderManagerService.getRenderUnitById(unitId)!.with(DocSelectionRenderService)!;
    const docDataModel = univerInstanceService.getUnit<DocumentDataModel>(unitId, UniverInstanceType.UNIVER_DOC);

    const getCurrentSectionContext = () => {
        const snapshot = docDataModel?.getSnapshot();
        const docSkeletonManagerService = renderManagerService.getRenderUnitById(unitId)?.with(DocSkeletonManagerService);
        const page = docSkeletonManagerService?.getSkeleton?.()?.getSkeletonData()?.pages[docSelectionRenderService.getSegmentPage()];
        return snapshot == null ? undefined : { ...getDocPageSectionContext(snapshot, page), page };
    };
    const [, refresh] = useReducer((revision: number) => revision + 1, 0);
    const pendingLinkRef = useRef<ReturnType<typeof getLinkTarget>>(undefined);
    useEffect(() => {
        const commandListener = commandService.onCommandExecuted((command) => {
            if (command.id === RichTextEditingMutation.id && (command.params as IRichTextEditingMutationParams | undefined)?.unitId === unitId) {
                refresh();
            }
        });
        const segmentListener = docSelectionRenderService.segmentContext$.subscribe(() => refresh());
        const focusListener = univerInstanceService.focused$.subscribe((focusedId) => {
            if (focusedId !== unitId) pendingLinkRef.current = undefined;
        });
        return () => {
            pendingLinkRef.current = undefined;
            focusListener.unsubscribe();
            commandListener.dispose();
            segmentListener.unsubscribe();
        };
    }, [commandService, docSelectionRenderService, unitId, univerInstanceService]);
    const sectionContext = getCurrentSectionContext();
    const config = sectionContext?.config;
    const options: IHeaderFooterProps = {
        marginHeader: config?.marginHeader ?? 0,
        marginFooter: config?.marginFooter ?? 0,
        useFirstPageHeaderFooter: config?.useFirstPageHeaderFooter ?? BooleanNumber.FALSE,
        evenAndOddHeaders: config?.evenAndOddHeaders ?? BooleanNumber.FALSE,
    };
    const editArea = renderManagerService.getRenderUnitById(unitId)?.with(DocSkeletonManagerService)?.getViewModel()?.getEditArea();
    const headerFooterKind = editArea === DocumentEditArea.FOOTER ? 'footer' : 'header';
    const variant = getHeaderFooterVariant(
        sectionContext?.config ?? {},
        docSelectionRenderService.getSegmentPage(),
        sectionContext?.page
    );
    const referenceKey = getSectionHeaderFooterReferenceKey(headerFooterKind, variant);
    const canLinkToPrevious = (sectionContext?.sectionIndex ?? -1) > 0;
    const linkedToPrevious = canLinkToPrevious && !sectionContext?.section?.[referenceKey];

    const handleCheckboxChange = async (val: boolean, type: 'useFirstPageHeaderFooter' | 'evenAndOddHeaders') => {
        const sectionContext = getCurrentSectionContext();
        const documentStyle = sectionContext?.config;
        const docSkeletonManagerService = renderManagerService.getRenderUnitById(unitId)?.with(DocSkeletonManagerService);
        const viewModel = docSkeletonManagerService?.getViewModel();

        if (documentStyle == null || viewModel == null) {
            return;
        }

        const editArea = viewModel.getEditArea();

        let needCreateHeaderFooter = false;
        const segmentPage = docSelectionRenderService.getSegmentPage();
        const isFirstSectionPage = sectionContext?.page
            ? sectionContext.page.pageNumber === sectionContext.page.pageNumberStart
            : segmentPage === 0;
        const isEvenPage = sectionContext?.page ? sectionContext.page.pageNumber % 2 === 0 : segmentPage % 2 === 1;
        let needChangeSegmentId = false;
        if (type === 'useFirstPageHeaderFooter' && val === true) {
            if (editArea === DocumentEditArea.HEADER && !documentStyle.firstPageHeaderId) {
                needCreateHeaderFooter = true;
            } else if (editArea === DocumentEditArea.FOOTER && !documentStyle.firstPageFooterId) {
                needCreateHeaderFooter = true;
            }

            if (needCreateHeaderFooter && isFirstSectionPage) {
                needChangeSegmentId = true;
            }
        }

        if (type === 'evenAndOddHeaders' && val === true) {
            if (editArea === DocumentEditArea.HEADER && !documentStyle.evenPageHeaderId) {
                needCreateHeaderFooter = true;
            } else if (editArea === DocumentEditArea.FOOTER && !documentStyle.evenPageFooterId) {
                needCreateHeaderFooter = true;
            }

            if (needCreateHeaderFooter && isEvenPage) {
                needChangeSegmentId = true;
            }
        }

        if (needCreateHeaderFooter) {
            const SEGMENT_ID_LEN = 6;
            const segmentId = generateRandomId(SEGMENT_ID_LEN);
            // Set segment id first, then exec command.
            if (needChangeSegmentId) {
                docSelectionRenderService.setSegment(segmentId);
            }

            await commandService.executeCommand(CoreHeaderFooterCommandId, {
                unitId,
                segmentId,
                headerFooterProps: {
                    [type]: val ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                },
                sectionId: sectionContext?.sectionId,
            });
        } else {
            const segmentPageIndex = docSelectionRenderService.getSegmentPage();
            const prevSegmentId = docSelectionRenderService.getSegment();

            const needFocusSegmentId = getSegmentId(
                {
                    ...documentStyle,
                    [type]: val ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                },
                editArea,
                segmentPageIndex,
                sectionContext?.page
            );

            if (needFocusSegmentId && needFocusSegmentId !== prevSegmentId) {
                docSelectionRenderService.setSegment(needFocusSegmentId);
            }

            await commandService.executeCommand(CoreHeaderFooterCommandId, {
                unitId,
                headerFooterProps: {
                    [type]: val ? BooleanNumber.TRUE : BooleanNumber.FALSE,
                },
                sectionId: sectionContext?.sectionId,
            });
        }

        layoutService.focus();
    };

    const handleMarginChange = async (val: number, type: 'marginHeader' | 'marginFooter') => {
        await commandService.executeCommand(CoreHeaderFooterCommandId, {
            unitId,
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

    const getLinkTarget = () => {
        if (!docDataModel || univerInstanceService.getFocusedUnit() !== docDataModel) return;
        const context = getCurrentSectionContext();
        if (!context?.sectionId || context.sectionIndex <= 0) {
            return;
        }
        const currentEditArea = renderManagerService.getRenderUnitById(unitId)?.with(DocSkeletonManagerService)?.getViewModel()?.getEditArea();
        const kind = currentEditArea === DocumentEditArea.FOOTER ? 'footer' : 'header';
        const currentVariant = getHeaderFooterVariant(context.config, docSelectionRenderService.getSegmentPage(), context.page);
        const key = getSectionHeaderFooterReferenceKey(kind, currentVariant);
        const currentSegmentId = context.section?.[key];
        const previousSegmentId = resolveSectionHeaderFooterReference(
            docDataModel.getDocumentStyle(),
            context.sections,
            context.sectionIndex - 1,
            key
        ).segmentId;
        const resources = kind === 'header' ? docDataModel.getSnapshot().headers : docDataModel.getSnapshot().footers;
        const current = currentSegmentId ? resources?.[currentSegmentId] : undefined;
        const previous = previousSegmentId ? resources?.[previousSegmentId] : undefined;
        return {
            sectionId: context.sectionId,
            previousSectionId: context.sections[context.sectionIndex - 1].sectionId,
            kind,
            variant: currentVariant,
            currentSegmentId,
            previousSegmentId,
            current,
            previous,
            writeMode: review.getWriteMode(docDataModel),
            resources: review.getStoryResources(docDataModel, current?.body, previous?.body),
        };
    };

    const handleLinkToPreviousChange = async (linked: boolean) => {
        const target = getLinkTarget();
        if (!target) return;
        if (!linked && !canUnlinkHeaderFooter(target.previous?.body)) {
            messageService.show({
                type: MessageType.Warning,
                content: localeService.t<LocaleKey>('docs-ui.headerFooter.resolveBeforeUnlink'),
            });
            return;
        }
        if (linked) {
            // The dialog only authorizes replacing the stories that were shown when it opened.
            const pending = Tools.deepClone(target);
            pendingLinkRef.current = pending;
            const direct = pending.writeMode === 'suggest' && isDirectHeaderFooterReplacement(pending.current?.body, pending.previous?.body);
            const question = localeService.t<LocaleKey>('docs-ui.headerFooter.confirmLinkToPrevious');
            const confirmed = await confirmService.confirm({
                id: 'doc.confirm.link-header-footer',
                title: { title: localeService.t<LocaleKey>('docs-ui.headerFooter.linkToPrevious') },
                children: {
                    title: direct ? localeService.t<LocaleKey>('docs-ui.headerFooter.confirmDirectLink', question) : question,
                },
            });
            if (pendingLinkRef.current !== pending) return;
            pendingLinkRef.current = undefined;
            if (!confirmed || !Tools.diffValue(pending, getLinkTarget())) return;
        }
        const segmentId = generateRandomId(6);
        const success = await commandService.executeCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId,
            sectionId: target.sectionId,
            kind: target.kind,
            variant: target.variant,
            linkedToPrevious: linked,
            ...(linked ? {} : { segmentId }),
        });
        if (!success || univerInstanceService.getFocusedUnit() !== docDataModel) {
            return;
        }
        docSelectionRenderService.setSegment(linked ? target.previousSegmentId ?? '' : segmentId);
        layoutService.focus();
    };

    return { canLinkToPrevious, linkedToPrevious, options, handleLinkToPreviousChange, handleCheckboxChange, handleMarginChange, closeHeaderFooter };
}

function getHeaderFooterVariant(documentStyle: IDocumentStyle, pageIndex: number, page?: IDocumentSkeletonPage) {
    const isFirstPage = page ? page.pageNumber === page.pageNumberStart : pageIndex === 0;
    const isEvenPage = page ? page.pageNumber % 2 === 0 : pageIndex % 2 === 1;
    if (documentStyle.useFirstPageHeaderFooter === BooleanNumber.TRUE && isFirstPage) {
        return 'first' as const;
    }
    if (documentStyle.evenAndOddHeaders === BooleanNumber.TRUE && isEvenPage) {
        return 'even' as const;
    }
    return 'default' as const;
}
