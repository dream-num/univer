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
    IDocumentData,
    IDocumentStyle,
    ISectionBreak,
    Nullable,
    SectionHeaderFooterKind,
    SectionHeaderFooterReferenceKey,
    SectionHeaderFooterVariant,
} from '@univerjs/core';
import type { IDocumentSkeletonPage } from '@univerjs/engine-render';
import {
    BooleanNumber,
    getSectionHeaderFooterReferenceKey,
    resolveSectionHeaderFooterReferences,
} from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';
import { getTopLevelSectionBreaks } from '../sections';

export interface IDocPageSectionContext {
    sectionId?: string;
    sectionIndex: number;
    sections: ISectionBreak[];
    section?: ISectionBreak;
    /** Effective config after applying the owning section over document defaults. */
    config: IDocumentStyle & Partial<ISectionBreak>;
}

export interface IDocHeaderFooterTarget {
    kind: Nullable<SectionHeaderFooterKind>;
    variant: Nullable<SectionHeaderFooterVariant>;
    headerFooterId: Nullable<string>;
    sectionId?: string;
}

const HEADER_FOOTER_REFERENCE_KEYS: readonly SectionHeaderFooterReferenceKey[] = [
    'defaultHeaderId',
    'defaultFooterId',
    'firstPageHeaderId',
    'firstPageFooterId',
    'evenPageHeaderId',
    'evenPageFooterId',
];

/**
 * Builds an O(S) lookup map from sectionId to effective header/footer config, matching
 * `resolveSectionHeaderFooterReferences` inheritance and `sections.findIndex` first-match semantics.
 */
export function buildSectionHeaderFooterConfigMap(
    snapshot: IDocumentData,
    sections: readonly ISectionBreak[]
): Map<string, IDocumentStyle & Partial<ISectionBreak>> {
    const map = new Map<string, IDocumentStyle & Partial<ISectionBreak>>();
    const documentStyle = snapshot.documentStyle ?? {};
    const runningRefs: Partial<Record<SectionHeaderFooterReferenceKey, string>> = {};

    for (const key of HEADER_FOOTER_REFERENCE_KEYS) {
        const value = documentStyle[key];
        if (typeof value === 'string' && value) {
            runningRefs[key] = value;
        }
    }

    for (const section of sections) {
        for (const key of HEADER_FOOTER_REFERENCE_KEYS) {
            const explicit = section[key];
            if (typeof explicit === 'string' && explicit) {
                runningRefs[key] = explicit;
            }
        }

        const sectionId = section.sectionId;
        if (sectionId != null && !map.has(sectionId)) {
            map.set(sectionId, {
                ...documentStyle,
                ...section,
                ...runningRefs,
            });
        }
    }

    return map;
}

export function getDocPageSectionContext(
    snapshot: IDocumentData,
    page?: Pick<IDocumentSkeletonPage, 'sectionId'>,
    precomputedSections?: ISectionBreak[]
): IDocPageSectionContext {
    const sections = precomputedSections ?? (snapshot.body ? getTopLevelSectionBreaks(snapshot.body) : []);
    const sectionIndex = page?.sectionId == null ? -1 : sections.findIndex((item) => item.sectionId === page.sectionId);
    const section = sectionIndex < 0 ? undefined : sections[sectionIndex];
    const references = section == null
        ? {}
        : resolveSectionHeaderFooterReferences(snapshot.documentStyle, sections, sectionIndex);

    return {
        sectionId: section?.sectionId,
        sectionIndex,
        sections,
        section,
        config: {
            ...snapshot.documentStyle,
            ...section,
            ...references,
        },
    };
}

/**
 * Resolves the active header/footer variant for a page using canonical Word priority:
 * first page (`useFirstPageHeaderFooter`) -> even page (`evenAndOddHeaders`) -> default.
 */
export function resolveHeaderFooterVariant(
    config: Pick<IDocumentStyle, 'useFirstPageHeaderFooter' | 'evenAndOddHeaders'>,
    pageIndex: number,
    page?: Pick<IDocumentSkeletonPage, 'pageNumber' | 'pageNumberStart'>
): SectionHeaderFooterVariant {
    const isFirstPage = page ? page.pageNumber === page.pageNumberStart : pageIndex === 0;
    if (config.useFirstPageHeaderFooter === BooleanNumber.TRUE && isFirstPage) {
        return 'first';
    }
    const isEvenPage = page ? page.pageNumber % 2 === 0 : pageIndex % 2 === 1;
    if (config.evenAndOddHeaders === BooleanNumber.TRUE && isEvenPage) {
        return 'even';
    }
    return 'default';
}

export function resolveHeaderFooterTargetFromConfig(
    config: IDocumentStyle & Partial<ISectionBreak>,
    editArea: DocumentEditArea,
    pageIndex: number,
    page?: Pick<IDocumentSkeletonPage, 'pageNumber' | 'pageNumberStart'>,
    sectionId?: string
): IDocHeaderFooterTarget {
    if (editArea === DocumentEditArea.BODY) {
        return { kind: null, variant: null, headerFooterId: null, sectionId };
    }

    const isHeader = editArea === DocumentEditArea.HEADER;
    if (!isHeader && editArea !== DocumentEditArea.FOOTER) {
        throw new Error(`Invalid editArea: ${editArea}`);
    }

    const kind: SectionHeaderFooterKind = isHeader ? 'header' : 'footer';
    const variant = resolveHeaderFooterVariant(config, pageIndex, page);
    const key = getSectionHeaderFooterReferenceKey(kind, variant);
    const rawId = config[key];
    const headerFooterId = typeof rawId === 'string' && rawId.length > 0 ? rawId : null;

    return {
        kind,
        variant,
        headerFooterId,
        sectionId,
    };
}

export function resolveHeaderFooterTarget(
    snapshot: IDocumentData,
    editArea: DocumentEditArea,
    pageIndex: number,
    page?: Pick<IDocumentSkeletonPage, 'sectionId' | 'pageNumber' | 'pageNumberStart'>,
    precomputedSections?: ISectionBreak[]
): IDocHeaderFooterTarget {
    const { sectionId, config } = getDocPageSectionContext(snapshot, page, precomputedSections);
    return resolveHeaderFooterTargetFromConfig(config, editArea, pageIndex, page, sectionId);
}
