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

import { foldWildcardText, parseWildcardPattern } from './compare';

function matchesSegmentAt(text: string, offset: number, segment: ReadonlyArray<string | null>): boolean {
    for (let i = 0; i < segment.length; i++) {
        const token = segment[i];
        if (token === null) {
            continue;
        }
        const unit = text[offset + i];
        // Tokens are single UTF-16 units. An expanding lowercase mapping can only match its original unit.
        if (unit !== token && unit.toLowerCase() !== token) {
            return false;
        }
    }
    return true;
}

/** Match the entire text, including a suffix after the last star. Never backtrack across earlier stars. */
export function createEscapedWildcardMatcher(pattern: string): (value: string) => boolean {
    const { literal, segments } = parseWildcardPattern(foldWildcardText(pattern));
    if (segments.length === 1) {
        const segment = segments[0];
        return (text) => text.length === segment.length && (text === literal || matchesSegmentAt(text, 0, segment));
    }

    return (text) => {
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
            while (!matchesSegmentAt(text, offset, segment)) {
                if (i === 0 || i === segments.length - 1) {
                    return false;
                }
                offset++;
                // An escaped marker has no case variants. Only its actual occurrences can start this segment.
                const first = segment[0];
                if (first === '*' || first === '?' || first === '~') {
                    offset = text.indexOf(first, offset);
                }
                if (offset < 0 || offset > lastStart) {
                    return false;
                }
            }
            offset += segment.length;
        }
        return offset === text.length;
    };
}
