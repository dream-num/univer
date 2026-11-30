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
import type { ExcelFilterxml } from '..';
import type { IRegisteredFunctionCase } from '../../../__tests__/registered-function-case';
import type { BaseValueObject } from '../../../../engine/value-object/base-value-object';
import { expectRegisteredFunctionResult, getRegisteredFunction } from '../../../__tests__/registered-function-case';
import { ArrayValueObject } from '../../../../engine/value-object/array-value-object';
import { StringValueObject } from '../../../../engine/value-object/primitive-object';
import { FUNCTION_NAMES_WEB } from '../../function-names';

const cases: IRegisteredFunctionCase[] = [
    {
        label: 'extracts descendant text nodes as a column array',
        args: ['<k><m>A</m><m>B &amp; C</m></k>', '//m'],
        expected: [['A'], ['B & C']],
    },
    { label: 'supports an absolute child path', args: ['<k><m>A</m></k>', '/k/m'], expected: 'A' },
];

describe('FILTERXML', () => {
    it.each(cases)('$label', (testCase) => {
        expectRegisteredFunctionResult(FUNCTION_NAMES_WEB.FILTERXML, testCase);
    });
});

function calculate(xml: string, path: string) {
    const executor = getRegisteredFunction<ExcelFilterxml>(FUNCTION_NAMES_WEB.FILTERXML);
    const result = executor.calculate(
        StringValueObject.create(xml),
        StringValueObject.create(path)
    );
    return result instanceof ArrayValueObject
        ? Array.from({ length: result.getRowCount() }, (_, row) => (result.get(row, 0) as BaseValueObject | null)?.getValue())
        : result.getValue();
}

describe('ExcelFilterxml', () => {
    it.each([
        ['<r><g><x>1</x><x>2</x></g><g><x>3</x></g></r>', '//x[1]', [1, 3]],
        ['<r><g><x>1</x><x>2</x></g><g><x>3</x></g></r>', '(//x)[last()]', 3],
        ['<r><x id="a">alpha</x><x id="b">beta</x></r>', '//x[@id="b"]', 'beta'],
        ['<r><x id="a">alpha</x><x id="b">beta</x></r>', '//x[contains(.,"et")]/@id', 'b'],
        ['<r><x id="a">alpha</x><x id="b">beta</x></r>', '//x/@id|//x[1]|//x[1]', ['alpha', 'a', 'b']],
        ['<r xmlns:p="urn:x"><p:x>1</p:x><q:x xmlns:q="urn:x">2</q:x></r>', '//p:x', [1, 2]],
        ['<r xmlns:p="urn:x"><p:x>1</p:x></r>', '//*[local-name()="x"]', 1],
        ['<r><x id="plain"/><p:x xmlns:p="urn:catalog" id="tagged"/></r>', '//*[namespace-uri()]/@id', 'tagged'],
        ['<r><x id="plain"/><p:x xmlns:p="urn:catalog" id="tagged"/></r>', '//*[namespace-uri()=""]/@id', 'plain'],
        ['<r><x id="plain"/><p:x xmlns:p="urn:catalog" id="tagged"/></r>', '//*[contains(namespace-uri(),"catalog")]/@id', 'tagged'],
        ['<r><x id="">1</x><x>2</x></r>', '//x[@id]', 1],
        ['<r><x> a <q/> b<![CDATA[ c ]]></x><x xml:space="preserve">  d  </x></r>', '//x', ['ab c ', '  d  ']],
        ['<r><x id="cdata">alpha<![CDATA[beta]]>gamma</x><x id="plain">alphabetagamma</x><x id="comment">alpha<!-- split --><![CDATA[beta]]>gamma</x></r>', '//x[text()="alphabetagamma"]/@id', ['cdata', 'plain']],
        ['<r><x id="spaced"> <![CDATA[beta]]> </x></r>', '//x[text()=" beta "]/@id', 'spaced'],
        ['<r><x id="spaced"> <![CDATA[]]> </x><x id="empty"><![CDATA[]]></x></r>', '//x[text()]/@id', 'spaced'],
        ['<r><x id="spaced"> <![CDATA[]]> </x></r>', '//x[text()="  "]/@id', 'spaced'],
        ['<r><x> </x><x>hello</x><x><![CDATA[  ]]></x></r>', '//x[text()]', ['hello', '  ']],
        ['<r><x xml:space="preserve"> </x><x>&#x20;</x><x> <![CDATA[  ]]> </x></r>', '//x[text()]', [' ', '#VALUE!', '  ']],
        ['<r><x>&#x1f642;</x><x>&amp;lt;</x><x/></r>', '/r/x', ['🙂', '&lt;', '#VALUE!']],
        ['<r><x>1</x><x id="b">2</x><x>3</x><end/></r>', '/r/end/preceding-sibling::x[2][@id="b"]', 2],
        ['<r><x>1</x><x id="b">2</x><x>3</x><end/></r>', '/r/end/preceding-sibling::x[1][@id="b"]', '#VALUE!'],
        ['<r><x>1</x><x id="b">2</x><x>3</x><end/></r>', '/r/end/preceding-sibling::x[@id="b"][1]', 2],
        ['<r><x>1</x><x>2</x><end/></r>', '/r/end/preceding-sibling::x[last()]', 1],
        ['<r id="a"><x>1</x></r>', '/r/@id/following-sibling::*[1]', '#VALUE!'],
        ['<r><x>1</x></r><r/>', '//x', '#VALUE!'],
        ['<!DOCTYPE r><r><x>1</x></r>', '//x', '#VALUE!'],
        ['<r><x a="1" a="2"/></r>', '//x', '#VALUE!'],
        ['<r><x>&unknown;</x></r>', '//x', '#VALUE!'],
        ['<r xmlns="urn:a"><x>1</x><g xmlns=""><x>2</x></g></r>', '//x', '#VALUE!'],
        ['<r><x>1</x></r>', 'count(//x)', '#VALUE!'],
    ])('calculates %s using %s', (xml, path, expected) => {
        expect(calculate(xml, path)).toEqual(expected);
    });

    it('reads the adjacent prices in a long XML catalog in either direction', () => {
        const prices = Array.from({ length: 400 }, (_, row) => row + 1);
        const entries = prices.map((price) => `<key>p${price}</key><integer>${price}</integer><key>sku${price}</key><string>sku</string>`);
        const xml = `<dict>${entries.join('')}</dict>`;
        expect(calculate(xml, '/dict/key[starts-with(.,"p")]/following-sibling::integer[1]')).toEqual(prices);
        expect(calculate(xml, '/dict/key[starts-with(.,"sku")]/preceding-sibling::integer[position()=1]')).toEqual(prices);
    });
});
