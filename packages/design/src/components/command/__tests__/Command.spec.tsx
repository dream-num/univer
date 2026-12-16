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

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
    CommandShortcut,
} from '../Command';

afterEach(cleanup);

describe('Command', () => {
    it('renders grouped items and selects an enabled result', () => {
        const onSelect = vi.fn();
        render(
            <Command>
                <CommandInput aria-label="Search" />
                <CommandList>
                    <CommandEmpty>None</CommandEmpty>
                    <CommandGroup heading="Actions">
                        <CommandItem value="run" onSelect={onSelect}>
                            Run
                            <CommandShortcut>⌘R</CommandShortcut>
                        </CommandItem>
                    </CommandGroup>
                </CommandList>
            </Command>
        );

        fireEvent.click(screen.getByText('Run'));
        expect(onSelect).toHaveBeenCalledWith('run');
        expect(screen.getByText('⌘R')).toBeTruthy();

        expect(screen.getByRole('combobox').getAttribute('aria-activedescendant')).toBe(screen.getByRole('option').id);
    });

    it('filters by keyword and selects an enabled match with the keyboard after composition', () => {
        const onSelect = vi.fn();
        render(
            <Command label="Actions" loop>
                <CommandInput />
                <CommandList asChild>
                    <section>
                        <CommandEmpty>No actions</CommandEmpty>
                        <CommandGroup asChild heading="Sheet">
                            <section>
                                <CommandItem disabled>Hidden command</CommandItem>
                                <CommandItem value="sum" keywords={['total']} onSelect={onSelect}>Sum</CommandItem>
                                <CommandItem value="sort" onSelect={onSelect}>Sort</CommandItem>
                            </section>
                        </CommandGroup>
                    </section>
                </CommandList>
            </Command>
        );
        const input = screen.getByRole('combobox', { name: 'Actions' });
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onSelect).toHaveBeenLastCalledWith('sort');
        fireEvent.change(input, { target: { value: 'total' } });
        expect(screen.getAllByRole('option').map((item) => item.textContent)).toEqual(['Sum']);
        fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
        expect(onSelect).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onSelect).toHaveBeenLastCalledWith('sum');
        fireEvent.change(input, { target: { value: 'missing' } });
        expect(screen.getByText('No actions')).toBeTruthy();
        fireEvent.change(input, { target: { value: '' } });
        expect(screen.queryByText('No actions')).toBeNull();
        expect(screen.getByRole('option', { name: 'Sort' })).toBeTruthy();
    });
});
