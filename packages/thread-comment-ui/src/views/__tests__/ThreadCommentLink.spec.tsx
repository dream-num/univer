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

import { describe, expect, it } from 'vitest';
import { findCommentLinks } from '../ThreadCommentLink';

describe('findCommentLinks', () => {
    it('finds original link slices between prose, full-width punctuation and paired delimiters', () => {
        const text = '📌看（https://docs.example/a_(b)?x=2#here），然后 [http://[::1]:4383/#/file/42].';
        const links = findCommentLinks(text);
        expect(links.map(({ url }) => url)).toEqual(['https://docs.example/a_(b)?x=2#here', 'http://[::1]:4383/#/file/42']);
        for (const { start, end, url } of links) {
            expect(text.slice(start, end)).toBe(url);
        }
        expect(findCommentLinks('xhttps://one.test https:// ftp://two.test https://invalid:port')).toEqual([]);
    });
});
