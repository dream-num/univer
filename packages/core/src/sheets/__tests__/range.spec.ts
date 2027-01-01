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

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HorizontalAlign, VerticalAlign, WrapStrategy } from '../../types/enum/text-style';
import { createCoreTestBed } from './create-core-test-bed';

describe('Range style reads', () => {
    let bed: ReturnType<typeof createCoreTestBed>;

    beforeEach(() => {
        bed = createCoreTestBed();
    });
    afterEach(() => bed.univer.dispose());

    it('preserves the first grid entry semantics for ranges with no rows or columns', () => {
        const sheet = bed.sheet.getActiveSheet();
        sheet.getCellMatrix().setValue(2, 3, { v: 'outside', s: { ht: HorizontalAlign.CENTER } });
        const emptyRow = sheet.getRange({ startRow: 2, endRow: 2, startColumn: 3, endColumn: 2 });
        expect(emptyRow.getValues()).toEqual([[]]);
        expect(emptyRow.getValue()).toBeUndefined();
        expect(emptyRow.getHorizontalAlignment()).toBeUndefined();
        expect(emptyRow.getBackground()).toBeUndefined();
        expect(emptyRow.getRichTextValue()).toBeUndefined();

        const noRows = sheet.getRange({ startRow: 2, endRow: 1, startColumn: 3, endColumn: 3 });
        expect(noRows.getValues()).toEqual([]);
        expect(() => noRows.getWrapStrategy()).toThrow(TypeError);
    });

    it('reads sparse offset ranges in row order and keeps raw styles distinct from row styles', () => {
        const sheet = bed.sheet.getActiveSheet();
        const cells = sheet.getCellMatrix();
        const style = { ht: HorizontalAlign.CENTER, vt: VerticalAlign.MIDDLE, tb: WrapStrategy.WRAP };
        bed.sheet.getStyles().addCustomStyle('centered', style);
        sheet.setRowStyle(2, 'centered');
        const first = { v: 0, s: 'centered' };
        const last = { v: false, s: { ht: HorizontalAlign.RIGHT, tb: WrapStrategy.CLIP } };
        cells.setValue(2, 3, first);
        cells.setValue(3, 4, last);
        const range = sheet.getRange(2, 3, 3, 4);

        expect(range.getValue()).toBe(first);
        expect(range.getValues()).toEqual([[first, null], [null, last]]);
        expect(range.getTextStyle()).toEqual(style);
        expect(range.getHorizontalAlignment()).toBe(style.ht);
        expect(range.getVerticalAlignment()).toBe(style.vt);
        expect(range.getWrapStrategy()).toBe(style.tb);
        expect(range.getHorizontalAlignments()[1][1]).toBe(last.s.ht);
        expect(range.getWrapStrategies()[1][1]).toBe(last.s.tb);

        cells.realDeleteValue(2, 3);
        expect(range.getValue()).toBeNull();
        expect(range.getTextStyle()).toBeUndefined();
        expect(range.getHorizontalAlignment()).not.toBe(style.ht);
        expect(range.getHorizontalAlignment()).toBe(range.getHorizontalAlignments()[0][0]);
        expect(range.getVerticalAlignment()).toBe(range.getVerticalAlignments()[0][0]);
        expect(range.getWrapStrategy()).toBe(range.getWrapStrategies()[0][0]);
    });
});
