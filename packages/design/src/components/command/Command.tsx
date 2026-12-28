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

import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { SearchIcon } from '@univerjs/icons';
import {
    cloneElement,
    createContext,
    forwardRef,
    isValidElement,
    useCallback,
    useContext,
    useImperativeHandle,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { scrollbarClassName } from '../../helper/class-utilities';
import { clsx } from '../../helper/clsx';
import { createComponentId } from '../../helper/create-component-id';
import { commandScore } from './command-score';

type DivProps = ComponentPropsWithoutRef<'div'> & { asChild?: boolean };

interface ICommandProps extends Omit<DivProps, 'defaultValue'> {
    label?: string;
    value?: string;
    defaultValue?: string;
    onValueChange?: (value: string) => void;
    shouldFilter?: boolean;
    filter?: (value: string, search: string, keywords?: string[]) => number;
    loop?: boolean;
    disablePointerSelection?: boolean;
    vimBindings?: boolean;
}

interface ICommandItem {
    id: string;
    value: string;
    keywords?: string[];
    disabled?: boolean;
    forceMount?: boolean;
    group?: string;
}

interface ICommandContext {
    baseId: string;
    label?: string;
    query: string;
    search: (value: string) => void;
    select: (value: string) => void;
    selected: string;
    selectedId?: string;
    disablePointerSelection?: boolean;
    register: (item: ICommandItem) => () => void;
    scores: Map<string, number>;
    groups: Set<string>;
}

const CommandContext = createContext<ICommandContext>(null!);
const GroupContext = createContext<{ id: string; forceMount?: boolean } | undefined>(undefined);

export const Command = forwardRef<HTMLDivElement, ICommandProps>(function Command(
    {
        asChild,
        className,
        children,
        label,
        value,
        defaultValue,
        onValueChange,
        shouldFilter = true,
        filter = commandScore,
        loop,
        disablePointerSelection,
        vimBindings = true,
        onKeyDown,
        ...props
    },
    ref
) {
    const [generatedId] = useState(createComponentId);
    const baseId = props.id ? `${props.id}-list` : generatedId;
    const [items, setItems] = useState<Map<string, ICommandItem>>(() => new Map());
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(defaultValue ?? '');
    const rootRef = useRef<HTMLDivElement>(null);
    const previousQueryRef = useRef(query);
    useImperativeHandle(ref, () => rootRef.current!);
    const register = useCallback((item: ICommandItem) => {
        setItems((current) => new Map(current).set(item.id, item));
        return () => setItems((current) => {
            const next = new Map(current);
            next.delete(item.id);
            return next;
        });
    }, []);
    const { scores, groups, enabled } = useMemo(() => {
        const scores = new Map<string, number>();
        const groups = new Set<string>();
        const enabled: ICommandItem[] = [];
        for (const item of items.values()) {
            const score = !query || !shouldFilter ? 1 : filter(item.value, query, item.keywords);
            if (score > 0 || item.forceMount) {
                scores.set(item.id, score);
                if (item.group) groups.add(item.group);
                if (!item.disabled) enabled.push(item);
            }
        }
        enabled.sort((a, b) => scores.get(b.id)! - scores.get(a.id)!);
        return { scores, groups, enabled };
    }, [items, filter, query, shouldFilter]);
    const selectedItem = enabled.find((item) => item.value === (value ?? active))
        ?? (value === undefined ? enabled[0] : undefined);
    const selected = selectedItem?.value ?? '';
    const selectedId = selectedItem?.id;
    const select = useCallback((next: string) => {
        if (value === undefined) setActive(next);
        if (next !== selected) onValueChange?.(next);
    }, [selected, value, onValueChange]);

    useLayoutEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        if (query && shouldFilter) {
            // Rank matches inside each group, then rank groups by their best match.
            const groups = new Set<HTMLElement>();
            const ordered = Array.from(items.values()).filter((item) => scores.has(item.id));
            ordered.sort((a, b) => scores.get(b.id)! - scores.get(a.id)!);
            for (const item of ordered) {
                const node = root.ownerDocument.getElementById(item.id);
                if (!node || !root.contains(node)) continue;
                node.parentElement?.appendChild(node);
                const group = node.closest<HTMLElement>('[cmdk-group]');
                if (group) groups.add(group);
            }
            for (const group of groups) group.parentElement?.appendChild(group);
        }
        if (previousQueryRef.current !== query) {
            previousQueryRef.current = query;
            const first = root.querySelector<HTMLElement>('[cmdk-item][aria-disabled="false"]')?.dataset.value ?? '';
            if (value === undefined) setActive(first);
            else if (first !== value) onValueChange?.(first);
        }
    }, [items, scores, query, shouldFilter, value, onValueChange]);

    const context = useMemo(() => ({
        baseId,
        label,
        query,
        search: setQuery,
        select,
        selected,
        selectedId,
        disablePointerSelection,
        register,
        scores,
        groups,
    }), [baseId, label, query, select, selected, selectedId, disablePointerSelection, register, scores, groups]);
    const Root = asChild ? Slot : 'div';
    return (
        <CommandContext.Provider value={context}>
            <Root
                {...props}
                ref={rootRef}
                data-slot="command"
                cmdk-root=""
                tabIndex={-1}
                className={clsx(`
                  univer-flex univer-h-full univer-w-full univer-flex-col univer-overflow-hidden univer-rounded-md
                  univer-bg-gray-0 univer-text-gray-900
                  dark:!univer-bg-gray-700 dark:!univer-text-gray-0
                `, className)}
                onKeyDown={(event) => {
                    onKeyDown?.(event);
                    if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                    const options = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[cmdk-item][aria-disabled="false"]'));
                    const index = options.findIndex((node) => node.id === selectedItem?.id);
                    let next = index;
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        options[index]?.click();
                        return;
                    }
                    const vimKey = vimBindings && event.ctrlKey ? event.key : '';
                    const direction = Number(event.key === 'ArrowDown' || vimKey === 'n' || vimKey === 'j')
                        - Number(event.key === 'ArrowUp' || vimKey === 'p' || vimKey === 'k');
                    if (event.key === 'Home' || (direction < 0 && event.metaKey)) {
                        next = 0;
                    } else if (event.key === 'End' || (direction > 0 && event.metaKey)) {
                        next = options.length - 1;
                    } else if (direction && event.altKey) {
                        const group = options[index]?.closest('[cmdk-group]');
                        next += direction;
                        while (options[next] && options[next].closest('[cmdk-group]') === group) next += direction;
                    } else if (direction) {
                        next += direction;
                    } else {
                        return;
                    }
                    event.preventDefault();
                    if (!options.length) return;
                    next = loop ? (next + options.length) % options.length : Math.max(0, Math.min(next, options.length - 1));
                    const node = options[next];
                    select(node.dataset.value!);
                    node.scrollIntoView?.({ block: 'nearest' });
                }}
            >
                {children}
            </Root>
        </CommandContext.Provider>
    );
});

interface ICommandInputProps extends Omit<ComponentPropsWithoutRef<'input'>, 'onChange' | 'value' | 'type'> {
    asChild?: boolean;
    value?: string;
    onValueChange?: (value: string) => void;
}

export const CommandInput = forwardRef<HTMLInputElement, ICommandInputProps>(function CommandInput(
    { asChild, value, onValueChange, className, ...props },
    ref
) {
    const { baseId, label, search, query, selectedId } = useContext(CommandContext);
    useLayoutEffect(() => {
        if (value !== undefined) search(value);
    }, [value, search]);
    const Input = asChild ? Slot : 'input';
    return (
        <div
            data-slot="command-input-wrapper"
            className={`
              univer-flex univer-h-10 univer-items-center univer-gap-2 univer-border-0 univer-border-b
              univer-border-solid univer-border-gray-200 univer-px-3
              dark:!univer-border-gray-600
              [&>svg]:univer-size-4 [&>svg]:univer-shrink-0 [&>svg]:univer-text-gray-500
              dark:[&>svg]:!univer-text-gray-300
            `}
        >
            <SearchIcon aria-hidden="true" preserveStrokeWidth />
            <Input
                role="combobox"
                autoComplete="off"
                aria-autocomplete="list"
                aria-expanded
                aria-label={label}
                aria-controls={baseId}
                aria-activedescendant={selectedId}
                {...props}
                ref={ref}
                data-slot="command-input"
                cmdk-input=""
                value={value ?? query}
                onChange={(event) => {
                    const text = event.currentTarget.value;
                    if (value === undefined) search(text);
                    onValueChange?.(text);
                }}
                className={clsx(`
                  univer-h-10 univer-w-full univer-border-none univer-bg-transparent univer-text-sm univer-text-gray-900
                  univer-outline-none
                  placeholder:univer-text-gray-500
                  dark:!univer-text-gray-0
                  dark:placeholder:univer-text-gray-300
                `, className)}
            />
        </div>
    );
});

export const CommandList = forwardRef<HTMLDivElement, DivProps & { label?: string }>(function CommandList(
    { asChild, label, className, children, ...props },
    ref
) {
    const { baseId, label: commandLabel, selectedId } = useContext(CommandContext);
    const listRef = useRef<HTMLDivElement>(null);
    const sizerRef = useRef<HTMLDivElement>(null);
    useImperativeHandle(ref, () => listRef.current!);
    useLayoutEffect(() => {
        const sizer = sizerRef.current;
        if (!sizer || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => {
            listRef.current?.style.setProperty('--cmdk-list-height', `${sizer.offsetHeight}px`);
        });
        observer.observe(sizer);
        return () => observer.disconnect();
    }, []);
    const List = asChild ? Slot : 'div';
    const child = asChild && isValidElement<{ children?: ReactNode }>(children) ? children : undefined;
    const content = <div ref={sizerRef} cmdk-list-sizer="">{child ? child.props.children : children}</div>;
    return (
        <List
            role="listbox"
            tabIndex={-1}
            aria-activedescendant={selectedId}
            aria-label={label ?? commandLabel}
            {...props}
            ref={listRef}
            id={baseId}
            cmdk-list=""
            data-slot="command-list"
            className={clsx(`
              univer-max-h-72 univer-scroll-py-1 univer-overflow-y-auto univer-overflow-x-hidden univer-p-1
            `, scrollbarClassName, className)}
        >
            {child ? cloneElement(child, {}, content) : content}
        </List>
    );
});

export const CommandEmpty = forwardRef<HTMLDivElement, DivProps>(function CommandEmpty({ asChild, className, ...props }, ref) {
    const { scores } = useContext(CommandContext);
    const Empty = asChild ? Slot : 'div';
    return scores.size
        ? null
        : (
            <Empty
                role="presentation"
                {...props}
                ref={ref}
                cmdk-empty=""
                data-slot="command-empty"
                className={clsx(`
                  univer-py-6 univer-text-center univer-text-sm univer-text-gray-500
                  dark:!univer-text-gray-300
                `, className)}
            />
        );
});

export const CommandGroup = forwardRef<HTMLDivElement, DivProps & { heading?: ReactNode; value?: string; forceMount?: boolean }>(
    function CommandGroup({ asChild, heading, value, forceMount, className, children, ...props }, ref) {
        const [generatedId] = useState(createComponentId);
        const id = props.id ? `${props.id}-heading` : generatedId;
        const { groups, query } = useContext(CommandContext);
        const group = useMemo(() => ({ id, forceMount }), [id, forceMount]);
        const Group = asChild ? Slot : 'div';
        const child = asChild && isValidElement<{ children?: ReactNode }>(children) ? children : undefined;
        const content = (
            <>
                {heading != null && <div aria-hidden id={id} cmdk-group-heading="">{heading}</div>}
                <div role="group" aria-labelledby={heading != null ? id : undefined} cmdk-group-items="">
                    {child ? child.props.children : children}
                </div>
            </>
        );
        return (
            <GroupContext.Provider value={group}>
                <Group
                    role="presentation"
                    {...props}
                    ref={ref}
                    data-value={value}
                    hidden={!!query && !groups.has(id) && !forceMount}
                    cmdk-group=""
                    data-slot="command-group"
                    className={clsx(`
                      univer-overflow-hidden univer-p-1
                      [&_[cmdk-group-heading]]:univer-px-2 [&_[cmdk-group-heading]]:univer-py-1.5
                      [&_[cmdk-group-heading]]:univer-text-xs [&_[cmdk-group-heading]]:univer-font-medium
                      [&_[cmdk-group-heading]]:univer-text-gray-500
                      dark:[&_[cmdk-group-heading]]:!univer-text-gray-300
                    `, className)}
                >
                    {child ? cloneElement(child, {}, content) : content}
                </Group>
            </GroupContext.Provider>
        );
    }
);

interface ICommandItemProps extends Omit<DivProps, 'onSelect'> {
    value?: string;
    keywords?: string[];
    disabled?: boolean;
    forceMount?: boolean;
    onSelect?: (value: string) => void;
}

export const CommandItem = forwardRef<HTMLDivElement, ICommandItemProps>(function CommandItem(
    { asChild, value, keywords, disabled, forceMount, onSelect, className, children, onClick, onPointerMove, ...props },
    ref
) {
    const { register, selected, scores, select, query, disablePointerSelection } = useContext(CommandContext);
    const group = useContext(GroupContext);
    const [generatedId] = useState(createComponentId);
    const id = props.id ?? generatedId;
    const elementRef = useRef<HTMLDivElement>(null);
    useImperativeHandle(ref, () => elementRef.current!);
    const [inferredValue, setInferredValue] = useState(typeof children === 'string' ? children.trim() : '');
    const text = value?.trim() ?? inferredValue;
    useLayoutEffect(() => {
        if (value === undefined && elementRef.current) setInferredValue(elementRef.current.textContent?.trim() ?? '');
    }, [children, value]);
    useLayoutEffect(() => register({
        id,
        value: text,
        keywords,
        disabled,
        group: group?.id,
        forceMount: forceMount || group?.forceMount,
    }), [id, text, keywords, disabled, group, forceMount, register]);
    const Item = asChild ? Slot : 'div';
    if (query && !scores.has(id) && !forceMount && !group?.forceMount && (text || value !== undefined)) return null;
    return (
        <Item
            role="option"
            {...props}
            ref={elementRef}
            id={id}
            cmdk-item=""
            data-slot="command-item"
            data-value={text}
            aria-selected={selected === text}
            aria-disabled={!!disabled}
            data-selected={selected === text}
            data-disabled={!!disabled}
            onPointerMove={(event) => {
                onPointerMove?.(event);
                if (!disabled && !disablePointerSelection && !event.defaultPrevented) select(text);
            }}
            onClick={(event) => {
                onClick?.(event);
                if (!disabled && !event.defaultPrevented) {
                    select(text);
                    onSelect?.(text);
                }
            }}
            className={clsx(`
              univer-relative univer-flex univer-cursor-default univer-select-none univer-items-center univer-gap-2
              univer-rounded univer-px-2 univer-py-1.5 univer-text-sm univer-outline-none univer-transition-colors
              univer-duration-200
              data-[disabled=true]:univer-pointer-events-none
              data-[selected=true]:univer-bg-gray-100
              data-[disabled=true]:univer-opacity-50
              motion-reduce:univer-transition-none
              dark:data-[selected=true]:!univer-bg-gray-600
            `, className)}
        >
            {children}
        </Item>
    );
});

export const CommandSeparator = forwardRef<HTMLDivElement, DivProps & { alwaysRender?: boolean }>(
    function CommandSeparator({ asChild, alwaysRender, className, ...props }, ref) {
        const { query } = useContext(CommandContext);
        const Separator = asChild ? Slot : 'div';
        return query && !alwaysRender
            ? null
            : (
                <Separator
                    role="separator"
                    {...props}
                    ref={ref}
                    cmdk-separator=""
                    data-slot="command-separator"
                    className={clsx(`
                      univer-my-1 univer-h-px univer-bg-gray-200
                      dark:!univer-bg-gray-600
                    `, className)}
                />
            );
    }
);

export function CommandShortcut({ className, ...props }: ComponentPropsWithoutRef<'span'>) {
    return (
        <span
            data-slot="command-shortcut"
            className={clsx(`
              univer-ml-auto univer-text-xs univer-tracking-widest univer-text-gray-500
              rtl:univer-ml-0 rtl:univer-mr-auto
              dark:!univer-text-gray-300
            `, className)}
            {...props}
        />
    );
}
