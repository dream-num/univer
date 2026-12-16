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
import { Accordion } from '../Accordion';

afterEach(cleanup);

describe('Accordion', () => {
    it('should render all items and only open one at a time', () => {
        const items = [
            { label: 'Item 1', children: <div>Content 1</div> },
            { label: 'Item 2', children: <div>Content 2</div> },
            { label: 'Item 3', children: <div>Content 3</div> },
        ];
        const { getByRole, queryAllByRole } = render(<Accordion items={items} />);
        expect(queryAllByRole('region')).toHaveLength(0);

        fireEvent.click(getByRole('button', { name: 'Item 1' }));
        expect(getByRole('region').textContent).toBe('Content 1');

        const second = getByRole('button', { name: 'Item 2' });
        fireEvent.click(second);
        expect(getByRole('region').textContent).toBe('Content 2');

        fireEvent.click(second);
        expect(queryAllByRole('region')).toHaveLength(0);
    });

    it('exposes WAI-ARIA trigger/region relationships and honors controlled openIndex including null', () => {
        const onOpenIndexChange = vi.fn();
        const items = [
            { id: 'first', label: 'Section A', children: <div>Body A</div> },
            { id: 'second', label: 'Section B', children: <div>Body B</div> },
        ];

        const { getByRole, rerender } = render(
            <Accordion items={items} defaultOpenIndex={0} openIndex={null} onOpenIndexChange={onOpenIndexChange} />
        );

        const triggerA = getByRole('button', { name: 'Section A' });
        expect(triggerA.getAttribute('aria-expanded')).toBe('false');
        const panelAId = triggerA.getAttribute('aria-controls');
        expect(panelAId).toBeTruthy();

        const panelA = document.getElementById(panelAId!);
        expect(panelA?.getAttribute('role')).toBe('region');
        expect(panelA?.getAttribute('aria-labelledby')).toBe(triggerA.id);
        expect(panelA?.getAttribute('aria-hidden')).toBe('true');

        fireEvent.click(triggerA);
        expect(onOpenIndexChange).toHaveBeenCalledWith(0);
        // Remains collapsed while controlled openIndex stays null
        expect(triggerA.getAttribute('aria-expanded')).toBe('false');

        rerender(
            <Accordion items={items} defaultOpenIndex={0} openIndex={0} onOpenIndexChange={onOpenIndexChange} />
        );
        expect(triggerA.getAttribute('aria-expanded')).toBe('true');
        expect(panelA?.getAttribute('aria-hidden')).toBe('false');
    });
});
