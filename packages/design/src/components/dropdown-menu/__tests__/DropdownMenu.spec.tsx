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

import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigProvider } from '../../config-provider/ConfigProvider';
import { DropdownMenu } from '../DropdownMenu';
import { DropdownMenuShortcut } from '../DropdownMenuPrimitive';
import '@testing-library/jest-dom/vitest';

afterEach(cleanup);

describe('DropdownMenu', () => {
    it('should render with normal items', () => {
        const items = [
            { type: 'item' as const, children: 'Item 1' },
            { type: 'item' as const, children: 'Item 2', disabled: true, variant: 'destructive' as const },
        ];
        const { getByRole } = render(
            <DropdownMenu open items={items}>
                <button type="button">Trigger</button>
            </DropdownMenu>
        );
        expect(getByRole('menuitem', { name: 'Item 1' })).toBeVisible();
        expect(getByRole('menuitem', { name: 'Item 2' })).toHaveAttribute('aria-disabled', 'true');
    });

    it('keeps disabled submenus closed for pointer and keyboard input', () => {
        const { getByRole, queryByRole } = render(
            <DropdownMenu
                open
                items={[{
                    type: 'subItem',
                    children: 'More',
                    disabled: true,
                    options: [{ type: 'item', children: 'Sub item' }],
                }]}
            >
                <button type="button">Trigger</button>
            </DropdownMenu>
        );
        const submenu = getByRole('menuitem', { name: 'More' });

        fireEvent.click(submenu);
        fireEvent.keyDown(submenu, { key: 'ArrowRight' });

        expect(submenu).toHaveAttribute('aria-disabled', 'true');
        expect(queryByRole('menuitem', { name: 'Sub item' })).not.toBeInTheDocument();
    });

    it('should render custom content without wrapping it as a menu item', () => {
        const items = [
            {
                type: 'custom' as const,
                children: <input aria-label="Insert count" defaultValue="1" />,
            },
        ];

        const { getByLabelText } = render(
            <DropdownMenu open items={items}>
                <button type="button">Trigger</button>
            </DropdownMenu>
        );

        const input = getByLabelText('Insert count');
        expect(input).toBeInTheDocument();
        expect(input.closest('[role="menuitem"]')).toBeNull();
    });

    it('should invoke onSelect callbacks for item/checkbox/radio', () => {
        const onItemSelect = vi.fn();
        const onCheckboxSelect = vi.fn();
        const onRadioSelect = vi.fn();

        const items = [
            { type: 'item' as const, children: 'Run', onSelect: onItemSelect },
            { type: 'checkbox' as const, value: 'c1', label: 'Check', checked: false, onSelect: onCheckboxSelect },
            {
                type: 'radio' as const,
                value: 'a',
                onSelect: onRadioSelect,
                options: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }],
            },
        ];

        const portalHost = document.createElement('div');
        render(
            <ConfigProvider mountContainer={portalHost}>
                <DropdownMenu open items={items}>
                    <button type="button">Trigger</button>
                </DropdownMenu>
            </ConfigProvider>
        );

        const { getByText } = within(portalHost);
        fireEvent.click(getByText('Run'));
        fireEvent.click(getByText('Check'));
        fireEvent.click(getByText('B'));

        expect(onItemSelect).toHaveBeenCalled();
        expect(onCheckboxSelect).toHaveBeenCalledWith('c1');
        expect(onRadioSelect).toHaveBeenCalledWith('b');
    });

    it('keeps valid radio options usable when another option has no value', () => {
        const select = vi.fn();
        const host = document.createElement('div');
        render(
            <ConfigProvider mountContainer={host}>
                <DropdownMenu
                    open
                    items={[{
                        type: 'radio',
                        value: 'a',
                        onSelect: select,
                        options: [{ label: 'Missing Value' }, { label: 'Available', value: 'b' }],
                    }]}
                >
                    <button type="button">Trigger</button>
                </DropdownMenu>
            </ConfigProvider>
        );
        expect(within(host).queryByText('Missing Value')).toBeNull();
        fireEvent.click(within(host).getByText('Available'));
        expect(select).toHaveBeenCalledWith('b');
    });

    it('uses logical RTL-safe classes for checkbox, radio, sub-trigger and shortcut primitives', () => {
        const { getByRole, getByText } = render(
            <DropdownMenu
                open
                items={[
                    { type: 'checkbox', value: 'c1', label: 'Check Item', checked: true },
                    { type: 'radio', value: 'a', options: [{ label: 'Radio Item', value: 'a' }] },
                    { type: 'subItem', children: 'Sub Menu', options: [{ type: 'item', children: 'Leaf' }] },
                    {
                        type: 'item',
                        children: (
                            <>
                                Save
                                <DropdownMenuShortcut>⌘S</DropdownMenuShortcut>
                            </>
                        ),
                    },
                ]}
            >
                <button type="button">Trigger</button>
            </DropdownMenu>
        );

        const checkboxItem = getByRole('menuitemcheckbox', { name: 'Check Item' });
        expect(checkboxItem).toHaveClass('univer-pl-8', 'univer-pr-2', 'rtl:univer-pr-8', 'rtl:univer-pl-2');
        expect(checkboxItem.querySelector('.rtl\\:univer-right-2')).not.toBeNull();
        expect(checkboxItem.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');

        const radioItem = getByRole('menuitemradio', { name: 'Radio Item' });
        expect(radioItem).toHaveClass('univer-pl-8', 'univer-pr-2', 'rtl:univer-pr-8', 'rtl:univer-pl-2');
        expect(radioItem.querySelector('.rtl\\:univer-right-2')).not.toBeNull();

        const subTrigger = getByRole('menuitem', { name: 'Sub Menu' });
        const subArrow = subTrigger.querySelector('svg');
        expect(subArrow).toHaveAttribute('aria-hidden', 'true');
        expect(subArrow?.getAttribute('class')).toContain('rtl:univer-rotate-180');

        const shortcut = getByText('⌘S');
        expect(shortcut).toHaveClass('univer-ml-auto', 'rtl:univer-mr-auto', 'univer-text-xs', 'univer-text-gray-500');
    });
});
