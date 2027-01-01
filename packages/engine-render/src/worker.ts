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

import './error/diagnostics';

export { getFontStyleString, resolveDocumentDefaultFont } from './basics/tools';
export { setDocsCustomBlockRenderViewportProvider } from './components/docs/custom-block-render-viewport';
export type { DocumentPageReferenceReader, IDocumentPageReferenceResult, IDocumentReferenceLayoutPage } from './components/docs/document-reference-layout';
export { getDocumentReferenceLayoutResolver, registerDocumentReferenceLayoutResolver } from './components/docs/document-reference-layout';
export { registerDocumentHeaderFooterReferenceResolver } from './components/docs/header-footer-reference';
export { resolveDocumentParagraphNumbering } from './components/docs/layout/block/paragraph/linebreaking';
export { measureDocumentNoWrapTextWidth } from './components/docs/layout/doc-no-wrap-measure';
export { getHeaderFooterReferenceOffsetMap } from './components/docs/layout/header-footer-reference-projection';
export { formatNoteNumber, resolveNoteReferences } from './components/docs/layout/note-numbering';
export { FontCache } from './components/docs/layout/shaping-engine/font-cache';
export { getNumberUnitValue } from './components/docs/layout/tools';

export type { IDocumentLayoutPublicationLimits } from './worker-layout';
export { DocumentLayoutSession } from './worker-layout';
