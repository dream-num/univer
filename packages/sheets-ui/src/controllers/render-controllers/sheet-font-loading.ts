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

import type { Observable } from 'rxjs';
import { FontCache } from '@univerjs/engine-render';
import { EMPTY, filter, fromEvent, share } from 'rxjs';

// All render units in the same document share the measurement cache and the native event.
const fontChanges = new WeakMap<FontFaceSet, Observable<FontFaceSetLoadEvent>>();

function normalizeFamily(family: string): string {
    return family.trim().replace(/^["']|["']$/g, '').toLowerCase();
}

export function sheetFontChanges(document: Document | null | undefined): Observable<FontFaceSetLoadEvent> {
    if (!document?.fonts?.addEventListener) return EMPTY;
    const fonts = document.fonts;

    let changes = fontChanges.get(fonts);
    if (!changes) {
        const style = document.createElement('span').style;
        changes = fromEvent<FontFaceSetLoadEvent>(fonts, 'loadingdone').pipe(
            filter(({ fontfaces }) => {
                if (!fontfaces.length) return false;
                const families = new Set(fontfaces.map((face) => normalizeFamily(face.family)));
                // Parse shorthands once per cached font style, including fallback lists.
                // The optional NUL suffix distinguishes kerning modes in the measure cache.
                return FontCache.invalidateMetrics((key) => {
                    style.font = '';
                    style.font = key.split('\u0000', 1)[0];
                    const names = style.fontFamily.match(/(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|[^,"'\\])+/g);
                    return names?.some((name) => families.has(normalizeFamily(name))) ?? false;
                }, false);
            }),
            share()
        );
        fontChanges.set(fonts, changes);
    }
    return changes;
}
