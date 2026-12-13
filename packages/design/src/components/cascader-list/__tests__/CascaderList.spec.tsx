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

import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigProvider } from '../../config-provider/ConfigProvider';
import { CascaderList } from '../CascaderList';

afterEach(cleanup);

describe('CascaderList', () => {
    it('should select parent and child options', () => {
        const onChange = vi.fn();
        const options = [
            {
                label: 'A',
                value: 'a',
                children: [
                    { label: 'A-1', value: 'a-1' },
                    { label: 'A-2', value: 'a-2' },
                ],
            },
            {
                label: 'B',
                value: 'b',
            },
        ];

        const { getByText, rerender } = render(<CascaderList value={[]} options={options} onChange={onChange} />);
        fireEvent.click(getByText('A'));
        expect(onChange).toHaveBeenCalledWith(['a']);

        rerender(<CascaderList value={['a']} options={options} onChange={onChange} />);
        fireEvent.click(getByText('A-2'));
        expect(onChange).toHaveBeenCalledWith(['a', 'a-2']);
    });

    it('should ignore same value click and rewrite path when parent changes', () => {
        const onChange = vi.fn();
        const options = [
            {
                label: 'A',
                value: 'a',
                children: [{ label: 'A-1', value: 'a-1' }],
            },
            {
                label: 'B',
                value: 'b',
                children: [{ label: 'B-1', value: 'b-1' }],
            },
        ];

        const { getByText } = render(
            <CascaderList value={['a', 'a-1']} options={options} onChange={onChange} />
        );

        fireEvent.click(getByText('A'));
        expect(onChange).not.toHaveBeenCalledWith(['a', 'a-1']);

        fireEvent.click(getByText('B'));
        expect(onChange).toHaveBeenCalledWith(['b']);
    });

    it('updates columns when options change and supports keyboard option navigation', () => {
        const onChange = vi.fn();
        const initialOptions = [
            { label: 'A', value: 'a', children: [{ label: 'A-1', value: 'a-1' }] },
            { label: 'B', value: 'b' },
        ];
        const updatedOptions = [
            { label: 'A', value: 'a', children: [{ label: 'A-Updated', value: 'a-u' }] },
            { label: 'B', value: 'b' },
        ];

        const { getByRole, getByText, rerender } = render(
            <CascaderList value={['a']} options={initialOptions} onChange={onChange} />
        );

        const optionA = getByRole('option', { name: 'A' });
        const optionB = getByRole('option', { name: 'B' });
        expect(optionA.getAttribute('aria-selected')).toBe('true');

        optionA.focus();
        fireEvent.keyDown(optionA, { key: 'ArrowDown' });
        expect(document.activeElement).toBe(optionB);

        rerender(<CascaderList value={['a']} options={updatedOptions} onChange={onChange} />);
        expect(getByText('A-Updated')).toBeTruthy();
    });

    it.each(['ltr', 'rtl'] as const)('moves focus into the selected branch with the %s arrow keys', (direction) => {
        const onChange = vi.fn();
        const options = [
            { label: 'A', value: 'a', children: [{ label: 'A-1', value: 'a-1' }] },
            { label: 'B', value: 'b', children: [{ label: 'B-1', value: 'b-1' }] },
        ];
        const list = (value: string[]) => (
            <ConfigProvider direction={direction} mountContainer={document.body}>
                <CascaderList value={value} options={options} onChange={onChange} />
            </ConfigProvider>
        );
        const forward = direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
        const { getByRole, rerender } = render(list([]));

        for (const parent of ['A', 'B']) {
            const option = getByRole('option', { name: parent });
            option.focus();
            fireEvent.keyDown(option, { key: forward });
            expect(onChange).toHaveBeenLastCalledWith([parent.toLowerCase()]);
            rerender(list([parent.toLowerCase()]));
            expect(document.activeElement).toBe(getByRole('option', { name: `${parent}-1` }));
        }
    });
});
