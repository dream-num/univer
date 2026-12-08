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

import { parseWildcardPattern } from './compare';

/** Match the entire text, including a suffix after the last star. Never backtrack across earlier stars. */
export function createEscapedWildcardMatcher(pattern: string): (value: string) => boolean {
    const { literal, segments } = parseWildcardPattern(pattern.toLowerCase());
    if (literal !== null) {
        return (value) => value.toLowerCase() === literal;
    }

    return (value) => {
        const text = value.toLowerCase();
        let offset = 0;
        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            const lastStart = text.length - segment.length;
            if (offset > lastStart) {
                return false;
            }
            if (i > 0 && i === segments.length - 1) {
                offset = lastStart;
            }
            while (!segment.every((char, j) => char === null || char === text[offset + j])) {
                if (i === 0 || ++offset > lastStart) {
                    return false;
                }
            }
            offset += segment.length;
        }
        return offset === text.length;
    };
}
