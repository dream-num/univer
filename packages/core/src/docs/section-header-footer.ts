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

import type { IDocumentStyle, ISectionBreak } from '../types/interfaces/i-document-data';
import { BooleanNumber } from '../types/enum/text-style';
import { DocumentFlavor } from '../types/interfaces/i-document-data';

export type SectionHeaderFooterKind = 'header' | 'footer';
export type SectionHeaderFooterVariant = 'default' | 'first' | 'even';
export type SectionHeaderFooterReferenceKey =
    | 'defaultHeaderId'
    | 'defaultFooterId'
    | 'firstPageHeaderId'
    | 'firstPageFooterId'
    | 'evenPageHeaderId'
    | 'evenPageFooterId';

export interface IResolvedSectionHeaderFooterReference {
    segmentId?: string;
    linkedToPrevious: boolean;
    sourceSectionId?: string;
}

export interface IResolvedSectionHeaderFooterFlags {
    useFirstPageHeaderFooter: BooleanNumber;
    evenAndOddHeaders: BooleanNumber;
}

export interface IResolveEffectiveSectionHeaderFooterOptions {
    pageNumber: number;
    pageNumberStart?: number;
    documentFlavor?: DocumentFlavor;
}

export interface IResolvedEffectiveSectionHeaderFooter extends IResolvedSectionHeaderFooterReference, IResolvedSectionHeaderFooterFlags {
    variant: SectionHeaderFooterVariant;
    referenceKey: SectionHeaderFooterReferenceKey;
}

export function getSectionHeaderFooterReferenceKey(
    kind: SectionHeaderFooterKind,
    variant: SectionHeaderFooterVariant
): SectionHeaderFooterReferenceKey {
    const prefix = variant === 'default' ? 'default' : variant === 'first' ? 'firstPage' : 'evenPage';
    return `${prefix}${kind === 'header' ? 'Header' : 'Footer'}Id` as SectionHeaderFooterReferenceKey;
}

/**
 * Resolves the effective header/footer flags for one section.
 * In traditional documents, an explicit section without `useFirstPageHeaderFooter`
 * defaults to `FALSE` rather than inheriting the document-level flag.
 */
export function resolveSectionHeaderFooterFlags(
    documentStyle: IDocumentStyle,
    section?: Readonly<Partial<ISectionBreak>>,
    documentFlavor: DocumentFlavor | undefined = documentStyle.documentFlavor
): IResolvedSectionHeaderFooterFlags {
    const useFirstPageHeaderFooter = section?.useFirstPageHeaderFooter !== undefined
        ? section.useFirstPageHeaderFooter
        : documentFlavor === DocumentFlavor.TRADITIONAL && section != null
            ? BooleanNumber.FALSE
            : (documentStyle.useFirstPageHeaderFooter ?? BooleanNumber.FALSE);
    const evenAndOddHeaders = section?.evenAndOddHeaders !== undefined
        ? section.evenAndOddHeaders
        : (documentStyle.evenAndOddHeaders ?? BooleanNumber.FALSE);
    return {
        useFirstPageHeaderFooter,
        evenAndOddHeaders,
    };
}

/**
 * Resolves which header/footer variant applies to a physical page number within a section.
 */
export function resolvePageHeaderFooterVariant(
    flags: Readonly<Partial<IResolvedSectionHeaderFooterFlags>>,
    pageNumber: number,
    pageNumberStart = 1
): SectionHeaderFooterVariant {
    if (pageNumber === pageNumberStart && flags.useFirstPageHeaderFooter === BooleanNumber.TRUE) {
        return 'first';
    }
    if (pageNumber % 2 === 0 && flags.evenAndOddHeaders === BooleanNumber.TRUE) {
        return 'even';
    }
    return 'default';
}

/**
 * Resolves the effective header/footer variant, flags, and inherited reference for a page in a section.
 */
export function resolveEffectiveSectionHeaderFooter(
    documentStyle: IDocumentStyle,
    sections: Readonly<ISectionBreak[]>,
    sectionIndex: number,
    kind: SectionHeaderFooterKind,
    options: IResolveEffectiveSectionHeaderFooterOptions
): IResolvedEffectiveSectionHeaderFooter {
    const section = sectionIndex >= 0 && sectionIndex < sections.length ? sections[sectionIndex] : undefined;
    const flags = resolveSectionHeaderFooterFlags(documentStyle, section, options.documentFlavor);
    const pageNumberStart = options.pageNumberStart ?? section?.pageNumberStart ?? documentStyle.pageNumberStart ?? 1;
    const variant = resolvePageHeaderFooterVariant(flags, options.pageNumber, pageNumberStart);
    const referenceKey = getSectionHeaderFooterReferenceKey(kind, variant);
    const reference = resolveSectionHeaderFooterReference(documentStyle, sections, sectionIndex, referenceKey);
    return {
        ...reference,
        ...flags,
        variant,
        referenceKey,
    };
}

/**
 * Resolves one OOXML header/footer reference for a document section.
 * A missing reference after the first section inherits the previous section.
 * Document-level references are defaults for the first section only.
 */
export function resolveSectionHeaderFooterReference(
    documentStyle: IDocumentStyle,
    sections: Readonly<ISectionBreak[]>,
    sectionIndex: number,
    key: SectionHeaderFooterReferenceKey
): IResolvedSectionHeaderFooterReference {
    if (sectionIndex < 0 || sectionIndex >= sections.length) {
        return { linkedToPrevious: false };
    }

    const current = sections[sectionIndex];
    const explicit = current[key];
    if (typeof explicit === 'string' && explicit) {
        return {
            segmentId: explicit,
            linkedToPrevious: false,
            sourceSectionId: current.sectionId,
        };
    }

    if (sectionIndex === 0) {
        const documentDefault = documentStyle[key];
        return {
            ...(typeof documentDefault === 'string' && documentDefault ? { segmentId: documentDefault } : {}),
            linkedToPrevious: false,
        };
    }

    const inherited = resolveSectionHeaderFooterReference(documentStyle, sections, sectionIndex - 1, key);
    return {
        ...(inherited.segmentId ? { segmentId: inherited.segmentId } : {}),
        linkedToPrevious: true,
        sourceSectionId: inherited.sourceSectionId,
    };
}

export function resolveSectionHeaderFooterReferences(
    documentStyle: IDocumentStyle,
    sections: Readonly<ISectionBreak[]>,
    sectionIndex: number
): Pick<ISectionBreak, SectionHeaderFooterReferenceKey> {
    const result: Pick<ISectionBreak, SectionHeaderFooterReferenceKey> = {};
    const keys: SectionHeaderFooterReferenceKey[] = [
        'defaultHeaderId',
        'defaultFooterId',
        'firstPageHeaderId',
        'firstPageFooterId',
        'evenPageHeaderId',
        'evenPageFooterId',
    ];

    for (const key of keys) {
        const { segmentId } = resolveSectionHeaderFooterReference(documentStyle, sections, sectionIndex, key);
        if (segmentId) {
            result[key] = segmentId;
        }
    }
    return result;
}
