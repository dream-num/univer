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

import { regexp } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import {
    ALL_VISIBLE_SPANS,
    createVisibleSpanBuffer,
    EditFieldBits,
    editFieldBitsUtils,
    finalizeVisibleSpans,
    matchVisibleSpans,
    pushFieldBound,
    pushVisibleSpan,
    replaceVisibleSpans,
    resetVisibleSpans,
} from '../visible-spans';

describe('visible span buffer', () => {
    it('matches and replaces only inside visible spans and reports touched semantic fields', () => {
        const buffer = createVisibleSpanBuffer();
        // Text: "2024/07/24", visible span only covers trailing "24" of year [2, 4)
        pushFieldBound(buffer, 0, 4, EditFieldBits.Year);
        pushVisibleSpan(buffer, 2, 4);
        finalizeVisibleSpans(buffer, 10);

        expect(matchVisibleSpans('2024/07/24', '2', false, false, false, buffer)).toBe(true);
        expect(matchVisibleSpans('2024/07/24', '07', false, false, false, buffer)).toBe(false);
        expect(matchVisibleSpans('2024/07/24', '2024', false, false, false, buffer)).toBe(false);

        const replaced = replaceVisibleSpans(
            '2024/07/24',
            '2',
            '3',
            regexp.createLiteralRegExp('2', 'gi'),
            false,
            false,
            false,
            buffer
        );
        expect(replaced).toEqual({ text: '2034/07/24', touchedFields: EditFieldBits.Year });
        expect(editFieldBitsUtils.has(replaced!.touchedFields, EditFieldBits.Year)).toBe(true);
        expect(editFieldBitsUtils.has(replaced!.touchedFields, EditFieldBits.Day)).toBe(false);
    });

    it('tracks touched fields accurately for single-field, cross-field, and whole-cell matches', () => {
        const buffer = createVisibleSpanBuffer();
        // Text: "01:00:12.1"
        pushFieldBound(buffer, 0, 2, EditFieldBits.Hour);
        pushFieldBound(buffer, 3, 5, EditFieldBits.Minute);
        pushFieldBound(buffer, 6, 8, EditFieldBits.Second);
        pushFieldBound(buffer, 9, 10, EditFieldBits.Fraction);
        pushVisibleSpan(buffer, 0, 10);
        finalizeVisibleSpans(buffer, 10);

        expect(
            replaceVisibleSpans('01:00:12.1', '12', '13', regexp.createLiteralRegExp('12', 'gi'), false, false, false, buffer)
        ).toEqual({ text: '01:00:13.1', touchedFields: EditFieldBits.Second });

        expect(
            replaceVisibleSpans('01:00:12.1', '12.1', '13.1', regexp.createLiteralRegExp('12.1', 'gi'), false, false, false, buffer)
        ).toEqual({ text: '01:00:13.1', touchedFields: EditFieldBits.Second | EditFieldBits.Fraction });

        const whole = replaceVisibleSpans('01:00:12.1', '01:00:12.1', '02:00:13.1', regexp.createLiteralRegExp('01:00:12.1', 'gi'), false, true, false, buffer);
        expect(whole).toEqual({
            text: '02:00:13.1',
            touchedFields: EditFieldBits.Hour | EditFieldBits.Minute | EditFieldBits.Second | EditFieldBits.Fraction,
        });
        expect(editFieldBitsUtils.hasAny(whole!.touchedFields, EditFieldBits.Second | EditFieldBits.Fraction)).toBe(true);
        expect(editFieldBitsUtils.remove(whole!.touchedFields, EditFieldBits.Fraction)).toBe(
            EditFieldBits.Hour | EditFieldBits.Minute | EditFieldBits.Second
        );
    });

    it('merges contiguous visible spans so a match crossing the join replaces cleanly', () => {
        const buffer = createVisibleSpanBuffer();
        pushVisibleSpan(buffer, 0, 4);
        pushVisibleSpan(buffer, 4, 10);
        finalizeVisibleSpans(buffer, 10);

        expect(matchVisibleSpans('2024/07/09', '4/07', false, false, false, buffer)).toBe(true);
        const replaced = replaceVisibleSpans(
            '2024/07/09',
            '4/07',
            '5/08',
            regexp.createLiteralRegExp('4/07', 'gi'),
            false,
            false,
            false,
            buffer
        );
        expect(replaced).toEqual({ text: '2025/08/09', touchedFields: EditFieldBits.None });
    });

    it('preserves literal $ sequences in replacement strings across visible spans', () => {
        const buffer = createVisibleSpanBuffer();
        resetVisibleSpans(buffer);
        buffer.count = ALL_VISIBLE_SPANS;

        const replaced = replaceVisibleSpans(
            'price',
            'price',
            '$100 $$ $&',
            regexp.createLiteralRegExp('price', 'gi'),
            false,
            false,
            true,
            buffer
        );
        expect(replaced).toEqual({ text: '$100 $$ $&', touchedFields: EditFieldBits.None });
    });
});
