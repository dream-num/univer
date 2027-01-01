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

import type { IDocumentData, IDocumentStyle, ISectionBreak, Nullable } from '@univerjs/core';
import type { DocumentViewModel, IDocumentSkeletonPage } from '@univerjs/engine-render';
import {
    resolvePageHeaderFooterVariant,
    resolveSectionHeaderFooterFlags,
    resolveSectionHeaderFooterReferences,
} from '@univerjs/core';
import { getTopLevelSectionBreaks, HeaderFooterType } from '@univerjs/docs';
import { DocumentEditArea } from '@univerjs/engine-render';

export interface IDocPageSectionContext {
    sectionId?: string;
    sectionIndex: number;
    sections: ISectionBreak[];
    section?: ISectionBreak;
    /** Effective config after applying the owning section over document defaults. */
    config: IDocumentStyle & Partial<ISectionBreak>;
}

export interface IHeaderFooterTarget {
    createType: Nullable<HeaderFooterType>;
    headerFooterId: Nullable<string>;
    sectionId?: string;
}

export function getDocPageSectionContext(
    snapshot: IDocumentData,
    page?: Pick<IDocumentSkeletonPage, 'sectionId'>
): IDocPageSectionContext {
    const sections = snapshot.body ? getTopLevelSectionBreaks(snapshot.body) : [];
    const sectionIndex = page?.sectionId == null ? -1 : sections.findIndex((item) => item.sectionId === page.sectionId);
    const section = sectionIndex < 0 ? undefined : sections[sectionIndex];
    const references = section == null
        ? {}
        : resolveSectionHeaderFooterReferences(snapshot.documentStyle, sections, sectionIndex);
    const config: IDocumentStyle & Partial<ISectionBreak> = {
        ...snapshot.documentStyle,
        ...section,
        ...references,
    };
    if (section != null) {
        const flags = resolveSectionHeaderFooterFlags(
            snapshot.documentStyle,
            section,
            snapshot.documentStyle.documentFlavor
        );
        if (section.useFirstPageHeaderFooter !== undefined || snapshot.documentStyle.useFirstPageHeaderFooter !== undefined) {
            config.useFirstPageHeaderFooter = flags.useFirstPageHeaderFooter;
        }
        if (section.evenAndOddHeaders !== undefined || snapshot.documentStyle.evenAndOddHeaders !== undefined) {
            config.evenAndOddHeaders = flags.evenAndOddHeaders;
        }
    }

    return {
        sectionId: section?.sectionId,
        sectionIndex,
        sections,
        section,
        config,
    };
}

export function getHeaderFooterTarget(
    viewModel: DocumentViewModel,
    editArea: DocumentEditArea,
    segmentPage: number,
    page?: IDocumentSkeletonPage
): IHeaderFooterTarget {
    const snapshot = viewModel.getDataModel().getSnapshot();
    const { sectionId, config } = getDocPageSectionContext(snapshot, page);
    const {
        defaultHeaderId,
        defaultFooterId,
        evenPageHeaderId,
        evenPageFooterId,
        firstPageHeaderId,
        firstPageFooterId,
        evenAndOddHeaders,
        useFirstPageHeaderFooter,
    } = config;
    const pageNumberStart = page?.pageNumberStart ?? config.pageNumberStart ?? 1;
    const pageNumber = page ? page.pageNumber : pageNumberStart + segmentPage;

    if (editArea === DocumentEditArea.BODY) {
        return { createType: null, headerFooterId: null, sectionId };
    }

    const isHeader = editArea === DocumentEditArea.HEADER;
    if (!isHeader && editArea !== DocumentEditArea.FOOTER) {
        throw new Error(`Invalid editArea: ${editArea}`);
    }
    const variants = isHeader
        ? {
            first: [firstPageHeaderId, HeaderFooterType.FIRST_PAGE_HEADER] as const,
            even: [evenPageHeaderId, HeaderFooterType.EVEN_PAGE_HEADER] as const,
            default: [defaultHeaderId, HeaderFooterType.DEFAULT_HEADER] as const,
        }
        : {
            first: [firstPageFooterId, HeaderFooterType.FIRST_PAGE_FOOTER] as const,
            even: [evenPageFooterId, HeaderFooterType.EVEN_PAGE_FOOTER] as const,
            default: [defaultFooterId, HeaderFooterType.DEFAULT_FOOTER] as const,
        };
    const variant = resolvePageHeaderFooterVariant(
        { useFirstPageHeaderFooter, evenAndOddHeaders },
        pageNumber,
        pageNumberStart
    );
    const [headerFooterId, createType] = variants[variant];

    return {
        createType: headerFooterId ? null : createType,
        headerFooterId: headerFooterId ?? null,
        sectionId,
    };
}
