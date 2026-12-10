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

import type { DocumentDataModel, IDisposable, IDocumentData, JSONXActions } from '@univerjs/core';
import { DocumentFlavor, toDisposable } from '@univerjs/core';

export interface IDocumentReferenceLayoutPage {
    start: number;
    end: number;
    label: string;
    number: number;
    headerId?: string;
    footerId?: string;
    drawingIds?: string[];
    notes?: { noteId: string; start: number; end: number }[];
}

export interface IDocumentPageReferenceResult {
    /** Original body offsets including the field delimiters. */
    start: number;
    end: number;
    value: string;
}

export type DocumentPageReferenceReader = (page: IDocumentReferenceLayoutPage) => IDocumentPageReferenceResult[];

export interface IDocumentReferenceLayoutResolver {
    readonly workerId?: string;
    /** Stable projection until the plugin-owned reference data changes. */
    getWorkerResources?(document: IDocumentData): IDocumentData['resources'];
    /** Carry a read-only projection across an ordered edit applied to its registered model. */
    onModelMutation?(actions: JSONXActions, previousRevision: number): void;
    /** Resolve independent fields as their bookmark pages settle in this edit generation. */
    createPageReader?(document: IDocumentData, previous: IDocumentData): DocumentPageReferenceReader | undefined;
    hasReferences(document: IDocumentData): boolean;
    project(document: IDocumentData, pages: IDocumentReferenceLayoutPage[]): IDocumentData | undefined;
}

const resolvers = new WeakMap<DocumentDataModel, { resolver: IDocumentReferenceLayoutResolver }>();

export function registerDocumentReferenceLayoutResolver(model: DocumentDataModel, resolver: IDocumentReferenceLayoutResolver): IDisposable {
    const registration = { resolver };
    resolvers.set(model, registration);
    return toDisposable(() => {
        if (resolvers.get(model) === registration) {
            resolvers.delete(model);
        }
    });
}

/** Reuse the registered reference resolver when laying out an isolated copy of the document. */
export function getDocumentReferenceLayoutResolver(model: DocumentDataModel): IDocumentReferenceLayoutResolver | undefined {
    return resolvers.get(model)?.resolver;
}

export function hasDocumentReferenceLayout(model: DocumentDataModel): boolean {
    const resolver = getDocumentReferenceLayoutResolver(model);
    if (!resolver) {
        return false;
    }
    const document = model.getSnapshot();
    return document.documentStyle.documentFlavor === DocumentFlavor.TRADITIONAL && resolver.hasReferences(document);
}
