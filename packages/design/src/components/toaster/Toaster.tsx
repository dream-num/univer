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

import type { CSSProperties, ReactNode } from 'react';
import { CloseIcon, ErrorIcon, InfoIcon, LoadingMultiIcon, SuccessIcon, WarningIcon } from '@univerjs/icons';
import {
    forwardRef,
    isValidElement,
    useCallback,
    useContext,
    useEffect,
    useImperativeHandle,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import type { IToast, IToastOptions, ToastPosition, ToastType } from './toast';
import { notificationClassName } from '../../helper/class-utilities';
import { clsx } from '../../helper/clsx';
import { Button } from '../button/Button';
import { ConfigContext } from '../config-provider/ConfigProvider';
import { closeToast, subscribeToasts, toast } from './toast';

type Edge = 'top' | 'right' | 'bottom' | 'left';
type Offset = number | string | Partial<Record<Edge, number | string>>;

export interface IToasterProps {
    id?: string;
    invert?: boolean;
    theme?: 'light' | 'dark' | 'system';
    position?: ToastPosition;
    hotkey?: string[];
    richColors?: boolean;
    expand?: boolean;
    duration?: number;
    gap?: number;
    visibleToasts?: number;
    closeButton?: boolean;
    toastOptions?: IToastOptions & { closeButtonAriaLabel?: string };
    className?: string;
    style?: CSSProperties;
    offset?: Offset;
    mobileOffset?: Offset;
    dir?: 'rtl' | 'ltr' | 'auto';
    swipeDirections?: Edge[];
    icons?: Partial<Record<'success' | 'info' | 'warning' | 'error' | 'loading' | 'close', ReactNode>>;
    customAriaLabel?: string;
    containerAriaLabel?: string;
}

const icons: Partial<Record<ToastType, ReactNode>> = {
    success: <SuccessIcon />,
    info: <InfoIcon />,
    warning: <WarningIcon />,
    error: <ErrorIcon />,
    loading: <LoadingMultiIcon />,
};
const defaultHotkey = ['altKey', 'KeyT'];

function offsetFor(offset: Offset | undefined, edge: Edge) {
    const value = typeof offset === 'object' ? offset[edge] : offset;
    return typeof value === 'number' ? `${value}px` : value;
}

function ToastItem({ item, options, paused, index, expanded, position, restoreFocus }: {
    item: IToast;
    options: IToasterProps;
    paused: boolean;
    index: number;
    expanded: boolean;
    position: ToastPosition;
    restoreFocus: () => void;
}) {
    const { locale } = useContext(ConfigContext);
    const { toastOptions = {} } = options;
    const classNames = {
        content: 'univer-leading-normal',
        success: '[&_[data-icon]]:univer-text-green-600 dark:[&_[data-icon]]:!univer-text-green-400',
        info: '[&_[data-icon]]:univer-text-primary-600 dark:[&_[data-icon]]:!univer-text-primary-300',
        error: '[&_[data-icon]]:univer-text-red-600 dark:[&_[data-icon]]:!univer-text-red-400',
        warning: '[&_[data-icon]]:univer-text-yellow-600 dark:[&_[data-icon]]:!univer-text-yellow-400',
        ...toastOptions.classNames,
        ...item.classNames,
    };
    const duration = item.duration ?? toastOptions.duration ?? options.duration ?? 4000;
    const itemRef = useRef<HTMLLIElement>(null);
    useLayoutEffect(() => {
        const element = itemRef.current;
        return () => {
            if (element?.contains(element.ownerDocument.activeElement)) restoreFocus();
        };
    }, [restoreFocus]);

    const remainingRef = useRef(duration);
    const pointerRef = useRef<{ x: number; y: number } | null>(null);
    useEffect(() => {
        remainingRef.current = duration;
    }, [item, duration]);
    useEffect(() => {
        if (paused || item.type === 'loading' || !Number.isFinite(duration)) return;
        const start = Date.now();
        const timer = setTimeout(() => closeToast(item.id, true), Math.max(0, remainingRef.current));
        return () => {
            clearTimeout(timer);
            remainingRef.current -= Date.now() - start;
        };
    }, [item, duration, paused]);

    function actionButton(kind: 'action' | 'cancel') {
        const action = item[kind];
        if (!action || typeof action !== 'object' || !('label' in action) || isValidElement(action)) return action as ReactNode;
        const key = kind === 'action' ? 'actionButton' : 'cancelButton';
        const styleKey = `${key}Style` as const;
        const style = action.actionButtonStyle ?? item[styleKey] ?? toastOptions[styleKey];
        const variant = kind === 'action' ? 'primary' : 'default';
        // The default Button's dark colors take precedence over inline cancel styles.
        const customCancel = kind === 'cancel' && !!style;
        return (
            <Button
                type="button"
                size="small"
                variant={customCancel ? null : variant}
                data-button=""
                data-cancel={kind === 'cancel' || undefined}
                className={clsx(customCancel && 'univer-border-transparent univer-bg-gray-100 univer-text-gray-900', classNames[key])}
                style={style}
                onClick={(event) => {
                    action.onClick(event);
                    if (!event.defaultPrevented) closeToast(item.id);
                }}
            >
                {action.label}
            </Button>
        );
    }
    const closeButton = item.closeButton ?? toastOptions.closeButton ?? options.closeButton;
    const icon = item.icon !== undefined ? item.icon : item.type && (options.icons?.[item.type as keyof NonNullable<IToasterProps['icons']>] ?? icons[item.type]);
    const visible = index < (options.visibleToasts ?? 5);
    const description = typeof item.description === 'function' ? item.description() : item.description;
    return (
        <li
            ref={itemRef}
            tabIndex={visible ? 0 : -1}
            data-sonner-toast=""
            data-type={item.type}
            data-visible={visible}
            data-expanded={expanded}
            data-styled={!(item.unstyled ?? toastOptions.unstyled)}
            data-rich-colors={item.richColors ?? options.richColors}
            data-invert={item.invert ?? options.invert}
            data-testid={item.testId}
            aria-hidden={!visible}
            className={clsx(toastOptions.className, classNames.toast, classNames[item.type ?? 'default'], item.className)}
            style={{ zIndex: 1 + (options.visibleToasts ?? 5) - index, '--toast-index': index, ...toastOptions.style, ...item.style } as CSSProperties}
            onPointerDown={(event) => { pointerRef.current = { x: event.clientX, y: event.clientY }; }}
            onPointerCancel={() => { pointerRef.current = null; }}
            onPointerUp={(event) => {
                const start = pointerRef.current;
                pointerRef.current = null;
                if (!start || item.dismissible === false) return;
                const dx = event.clientX - start.x;
                const dy = event.clientY - start.y;
                const edge = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'top' : 'bottom');
                const directions = options.swipeDirections ?? position.split('-');
                if (Math.max(Math.abs(dx), Math.abs(dy)) >= 45 && directions.includes(edge)) closeToast(item.id);
            }}
        >
            {item.jsx ?? (
                <>
                    {icon && <span data-icon="" className={clsx(classNames.icon, item.type === 'loading' && classNames.loader)}>{icon}</span>}
                    <div data-content="" className={classNames.content}>
                        <div data-title="" className={classNames.title}>{typeof item.title === 'function' ? item.title() : item.title}</div>
                        {description != null && <div data-description="" className={clsx(toastOptions.descriptionClassName, item.descriptionClassName, classNames.description)}>{description}</div>}
                    </div>
                    {actionButton('cancel')}
                    {actionButton('action')}
                    {closeButton && item.dismissible !== false && (
                        <Button
                            type="button"
                            size="small"
                            variant={null}
                            data-close-button=""
                            aria-label={toastOptions.closeButtonAriaLabel ?? locale?.Accessibility?.close}
                            className={clsx(`
                              univer-size-6 univer-border-transparent univer-bg-transparent univer-p-1
                              univer-text-inherit
                              hover:univer-opacity-80
                            `, classNames.closeButton)}
                            onClick={() => closeToast(item.id)}
                        >
                            {options.icons?.close ?? <CloseIcon />}
                        </Button>
                    )}
                </>
            )}
        </li>
    );
}

export const Toaster = forwardRef<HTMLElement, IToasterProps>(function Toaster(options, ref) {
    const [items, setItems] = useState(toast.getToasts);
    const [hovered, setHovered] = useState<ToastPosition>();
    const [focused, setFocused] = useState<ToastPosition>();
    const { locale } = useContext(ConfigContext);
    const [hidden, setHidden] = useState(false);
    const regionRef = useRef<HTMLElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);
    useImperativeHandle(ref, () => regionRef.current!);
    const restoreFocus = useCallback(() => {
        previousFocusRef.current?.focus();
        previousFocusRef.current = null;
        setFocused(undefined);
    }, []);
    useEffect(() => {
        const update = () => setItems(toast.getToasts());
        const unsubscribe = subscribeToasts(update);
        update();
        return unsubscribe;
    }, []);
    const { id, position = 'bottom-right', gap, hotkey = defaultHotkey, theme = 'light' } = options;
    useEffect(() => {
        const doc = regionRef.current!.ownerDocument;
        const visibility = () => setHidden(doc.hidden);
        const keydown = (event: KeyboardEvent) => {
            if (hotkey.every((key) => key === event.code || event[key as 'altKey'] === true)) {
                const item = regionRef.current?.querySelector<HTMLElement>('[data-visible="true"]');
                if (item && !regionRef.current?.contains(doc.activeElement)) {
                    previousFocusRef.current = doc.activeElement as HTMLElement;
                    item.focus();
                }
            } else if (event.key === 'Escape' && regionRef.current?.contains(doc.activeElement)) {
                restoreFocus();
            }
        };
        visibility();
        doc.addEventListener('visibilitychange', visibility);
        doc.addEventListener('keydown', keydown);
        return () => {
            doc.removeEventListener('visibilitychange', visibility);
            doc.removeEventListener('keydown', keydown);
        };
    }, [hotkey, restoreFocus]);
    const [systemDark, setSystemDark] = useState(false);
    useEffect(() => {
        if (theme !== 'system' || !window.matchMedia) return;
        const query = window.matchMedia('(prefers-color-scheme: dark)');
        const update = () => setSystemDark(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, [theme]);

    const groups = new Map<ToastPosition, IToast[]>();
    for (const item of items) {
        if (item.toasterId !== id) continue;
        const key = item.position ?? position;
        const group = groups.get(key) ?? [];
        group.unshift(item);
        groups.set(key, group);
    }
    return (
        <section
            ref={regionRef}
            aria-live="polite"
            aria-relevant="additions text"
            aria-atomic={false}
            aria-label={options.containerAriaLabel ?? options.customAriaLabel ?? locale?.Accessibility?.notifications}
            dir={options.dir}
        >
            {Array.from(groups, ([at, group]) => {
                const [vertical, horizontal] = at.split('-') as ['top' | 'bottom', 'left' | 'right' | 'center'];
                const interacting = hovered === at || focused === at;
                const style = { '--toast-gap': gap === undefined ? undefined : `${gap}px` } as CSSProperties;
                for (const edge of ['top', 'right', 'bottom', 'left'] as const) {
                    Object.assign(style, { [`--toast-${edge}`]: offsetFor(options.offset, edge), [`--toast-mobile-${edge}`]: offsetFor(options.mobileOffset, edge) });
                }
                return (
                    <ol
                        key={at}
                        data-u-comp="toaster"
                        data-sonner-toaster=""
                        data-y-position={vertical}
                        data-x-position={horizontal}
                        data-theme={(theme === 'system' ? systemDark : theme === 'dark') ? 'dark' : 'light'}
                        data-expanded={!!options.expand || interacting}
                        className={clsx(notificationClassName, options.className)}
                        style={{ ...style, ...options.style }}
                        onMouseEnter={() => setHovered(at)}
                        onMouseLeave={() => setHovered(undefined)}
                        onFocus={(event) => {
                            const previous = event.relatedTarget;
                            if (previous instanceof HTMLElement && !regionRef.current?.contains(previous)) previousFocusRef.current = previous;
                            setFocused(at);
                        }}
                        onBlur={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(undefined);
                        }}
                    >
                        {group.map((item, index) => (
                            <ToastItem
                                key={item.id}
                                item={item}
                                index={index}
                                options={options}
                                position={at}
                                paused={interacting || hidden}
                                restoreFocus={restoreFocus}
                                expanded={!!options.expand || interacting}
                            />
                        ))}
                    </ol>
                );
            })}
        </section>
    );
});
