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

export { createBookmarkRangeId } from './bookmark-id';
export * from './data-model';
export {
    cloneBodyWithFreshParagraphIds,
    cloneParagraphWithId,
    createParagraphId,
    PARAGRAPH_ID_PREFIX,
} from './paragraph-id';
export type { IParagraphIdScope } from './paragraph-id';
export {
    cloneSectionBreakWithId,
    createSectionId,
    SECTION_ID_PREFIX,
} from './section-break-id';
export {
    getSectionHeaderFooterReferenceKey,
    resolveEffectiveSectionHeaderFooter,
    resolvePageHeaderFooterVariant,
    resolveSectionHeaderFooterFlags,
    resolveSectionHeaderFooterReference,
    resolveSectionHeaderFooterReferences,
} from './section-header-footer';
export type {
    IResolvedEffectiveSectionHeaderFooter,
    IResolvedSectionHeaderFooterFlags,
    IResolvedSectionHeaderFooterReference,
    IResolveEffectiveSectionHeaderFooterOptions,
    SectionHeaderFooterKind,
    SectionHeaderFooterReferenceKey,
    SectionHeaderFooterVariant,
} from './section-header-footer';
