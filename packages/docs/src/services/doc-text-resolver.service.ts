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

import type { DocumentDataModel, IDisposable, IDocumentBody, IDocumentRevisionPosition } from '@univerjs/core';
import { Disposable, toDisposable } from '@univerjs/core';
import { getDocumentRevisionLayout } from '@univerjs/engine-render';
import { Subject } from 'rxjs';

export interface IDocTextReplacement {
    endOffset: number;
    replaceable?: boolean;
    startOffset: number;
    text: string;
}

export interface IDocTextResolver {
    resolve(unitId: string, body: IDocumentBody): readonly IDocTextReplacement[];
}

export interface IResolvedDocTextCharacter {
    endOffset: number;
    replaceable: boolean;
    startOffset: number;
    fragmentStart?: IDocumentRevisionPosition;
    fragmentEnd?: IDocumentRevisionPosition;
}

export interface IResolvedDocText {
    characters: readonly IResolvedDocTextCharacter[];
    text: string;
}

/**
 * Builds a consumer-facing text projection while retaining a mapping back to
 * the native document offsets.
 *
 * Consumers such as find/replace can search the projected text and then use
 * `characters` to focus the native object that supplied a matching character.
 * Resolvers must return half-open, non-overlapping replacements.
 */
export class DocTextResolverService extends Disposable {
    private readonly _resolvers = new Set<IDocTextResolver>();
    private readonly _textChanged$ = new Subject<string>();

    readonly textChanged$ = this._textChanged$.asObservable();

    register(resolver: IDocTextResolver): IDisposable {
        this._resolvers.add(resolver);
        return toDisposable(() => this._resolvers.delete(resolver));
    }

    notifyTextChanged(unitId: string): void {
        this._textChanged$.next(unitId);
    }

    resolveForReview(document: DocumentDataModel, body: IDocumentBody): IResolvedDocText {
        const layout = body.revisions && getDocumentRevisionLayout(document);
        const resolved = this.resolve(document.getUnitId(), layout?.body ?? body);
        if (!layout) return resolved;
        let next = 0;
        const characters = resolved.characters.map((character): IResolvedDocTextCharacter => {
            while (next < layout.markedRuns.length && layout.markedRuns[next].to <= character.startOffset) next++;
            const segments = layout.markedRuns;
            let fragmentStart: IDocumentRevisionPosition | undefined;
            let fragmentEnd: IDocumentRevisionPosition | undefined;
            let touchesFragment = false;
            for (let i = next; i < segments.length && segments[i].from < character.endOffset; i++) {
                const { from, to, run } = segments[i];
                if (run.source !== 'fragment' || !run.revisionId) continue;
                touchesFragment = true;
                if (from <= character.startOffset) fragmentStart = { revisionId: run.revisionId, offset: run.start + character.startOffset - from };
                if (to >= character.endOffset) fragmentEnd = { revisionId: run.revisionId, offset: run.start + character.endOffset - from - 1 };
            }
            return {
                startOffset: layout.offsets[character.startOffset],
                endOffset: layout.offsets[character.endOffset],
                replaceable: layout.view !== 'original' && !touchesFragment && character.replaceable,
                ...(fragmentStart && { fragmentStart }),
                ...(fragmentEnd && { fragmentEnd }),
            };
        });
        return { text: resolved.text, characters };
    }

    resolve(unitId: string, body: IDocumentBody): IResolvedDocText {
        const replacements = this._collectReplacements(unitId, body);
        const characters: IResolvedDocTextCharacter[] = [];
        let text = '';
        let sourceOffset = 0;

        for (const replacement of replacements) {
            const sourceText = body.dataStream.slice(sourceOffset, replacement.startOffset);
            text += sourceText;
            for (let index = sourceOffset; index < replacement.startOffset; index += 1) {
                characters.push({
                    startOffset: index,
                    endOffset: index + 1,
                    replaceable: true,
                });
            }

            text += replacement.text;
            for (let index = 0; index < replacement.text.length; index += 1) {
                characters.push({
                    startOffset: replacement.startOffset,
                    endOffset: replacement.endOffset,
                    replaceable: replacement.replaceable ?? false,
                });
            }
            sourceOffset = replacement.endOffset;
        }

        text += body.dataStream.slice(sourceOffset);
        for (let index = sourceOffset; index < body.dataStream.length; index += 1) {
            characters.push({
                startOffset: index,
                endOffset: index + 1,
                replaceable: true,
            });
        }

        return { characters, text };
    }

    private _collectReplacements(
        unitId: string,
        body: IDocumentBody
    ): IDocTextReplacement[] {
        const candidates = [...this._resolvers]
            .flatMap((resolver) => resolver.resolve(unitId, body))
            .filter((replacement) =>
                Number.isInteger(replacement.startOffset) &&
                Number.isInteger(replacement.endOffset) &&
                replacement.startOffset >= 0 &&
                replacement.endOffset > replacement.startOffset &&
                replacement.endOffset <= body.dataStream.length
            )
            .sort((left, right) =>
                left.startOffset - right.startOffset ||
                right.endOffset - left.endOffset
            );
        const replacements: IDocTextReplacement[] = [];
        let previousEnd = -1;
        for (const candidate of candidates) {
            if (candidate.startOffset < previousEnd) {
                continue;
            }
            replacements.push(candidate);
            previousEnd = candidate.endOffset;
        }
        return replacements;
    }

    override dispose(): void {
        this._textChanged$.complete();
        super.dispose();
    }
}
