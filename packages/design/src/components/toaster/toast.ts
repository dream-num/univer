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

import type { CSSProperties, MouseEvent, ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

export type ToastPosition = `${'top' | 'bottom'}-${'left' | 'center' | 'right'}`;
export type ToastType = 'success' | 'info' | 'warning' | 'error' | 'loading' | 'default' | 'action' | 'normal';
export type ToastId = string | number;
type Content = ReactNode | (() => ReactNode);
type ToastAction = ReactNode | { label: ReactNode; onClick: (event: MouseEvent<HTMLButtonElement>) => void; actionButtonStyle?: CSSProperties };
export type ToastClassNames = Partial<Record<ToastType | 'toast' | 'title' | 'description' | 'loader' | 'closeButton' | 'cancelButton' | 'actionButton' | 'content' | 'icon', string>>;

export interface IToastOptions {
    id?: ToastId;
    toasterId?: string;
    duration?: number;
    description?: Content;
    icon?: ReactNode;
    richColors?: boolean;
    invert?: boolean;
    closeButton?: boolean;
    dismissible?: boolean;
    action?: ToastAction;
    cancel?: ToastAction;
    onDismiss?: (item: IToast) => void;
    onAutoClose?: (item: IToast) => void;
    cancelButtonStyle?: CSSProperties;
    actionButtonStyle?: CSSProperties;
    style?: CSSProperties;
    unstyled?: boolean;
    className?: string;
    classNames?: ToastClassNames;
    descriptionClassName?: string;
    position?: ToastPosition;
    testId?: string;
}

export interface IToast extends IToastOptions {
    id: ToastId;
    type?: ToastType;
    title?: Content;
    jsx?: ReactNode;
}

type PromiseResult = ReactNode | (IToastOptions & { message: ReactNode });
type PromiseMessage<T> = PromiseResult | ((value: T) => PromiseResult | Promise<PromiseResult>);
interface IPromiseOptions<T> extends Omit<IToastOptions, 'description'> {
    loading?: ReactNode;
    success?: PromiseMessage<T>;
    error?: PromiseMessage<any>;
    description?: ReactNode | ((value: any) => ReactNode | Promise<ReactNode>);
    finally?: () => void | Promise<void>;
}

const listeners = new Set<() => void>();
const active = new Map<ToastId, IToast>();
const history = new Map<ToastId, IToast>();
let nextId = 1;

function notify() {
    while (history.size > 100 && history.size > active.size) {
        const dismissed = Array.from(history.keys()).find((id) => !active.has(id));
        if (dismissed === undefined) break;
        history.delete(dismissed);
    }
    listeners.forEach((listener) => listener());
}

export function subscribeToasts(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function show(type: ToastType | undefined, title: Content, options: IToastOptions = {}, jsx?: ReactNode) {
    const id = options.id ?? nextId++;
    const item: IToast = { ...active.get(id), ...options, type, title, jsx, id };
    if (!active.has(id)) history.delete(id);
    active.set(id, item);
    history.set(id, item);
    notify();
    return id;
}

export function closeToast(id: ToastId, automatic = false) {
    const item = active.get(id);
    if (!item) return;
    active.delete(id);
    notify();
    if (automatic) item.onAutoClose?.(item);
    else item.onDismiss?.(item);
}

function dismiss(): undefined;
function dismiss(id: ToastId): ToastId;
function dismiss(id?: ToastId): ToastId | undefined;
function dismiss(id?: ToastId) {
    if (id === undefined) Array.from(active.keys()).forEach((key) => closeToast(key));
    else closeToast(id);
    return id;
}

function promise<T>(task: Promise<T> | (() => Promise<T>), options?: IPromiseOptions<T>) {
    const { loading, success, error, description, finally: onFinally, ...rest } = options ?? {};
    const id = loading === undefined ? rest.id : show('loading', loading, { ...rest, description: typeof description === 'function' ? undefined : description });
    const pending = typeof task === 'function' ? Promise.resolve().then(task) : task;

    async function settle<R>(type: 'success' | 'error', input: R, message: PromiseMessage<R> | undefined) {
        if (message === undefined) {
            if (id !== undefined) dismiss(id);
            return;
        }
        const result = typeof message === 'function' ? await message(input) : message;
        const detail = typeof description === 'function' ? await description(input) : description;
        const output = result && typeof result === 'object' && 'message' in result ? result : { message: result as ReactNode };
        const { message: title, ...overrides } = output;
        show(type, title, { ...rest, id, description: detail, ...overrides });
    }

    const notification = pending.then(async (result) => {
        if (isValidElement(result)) show('default', result, { ...rest, id });
        else if (result instanceof Error) await settle('error', result, error);
        else if (typeof Response !== 'undefined' && result instanceof Response && !result.ok) await settle('error', `HTTP error! status: ${result.status}`, error);
        else await settle('success', result, success);
    }, (reason: unknown) => settle('error', reason, error)).finally(onFinally);
    // Formatters may reject even when the caller only wants to display the notification.
    notification.catch(() => {
        if (id !== undefined) dismiss(id);
    });
    const unwrap = async () => {
        await notification;
        return pending;
    };
    return id === undefined ? { unwrap } : Object.assign(id, { unwrap });
}

function method(type?: ToastType) {
    return (title: Content, options?: IToastOptions) => show(type, title, options);
}

export const toast = Object.assign(method(), {
    success: method('success'),
    error: method('error'),
    info: method('info'),
    warning: method('warning'),
    loading: method('loading'),
    message: method(),
    custom(render: (id: ToastId) => ReactElement, options?: IToastOptions) {
        const id = options?.id ?? nextId++;
        return show(undefined, undefined, { ...options, id }, render(id));
    },
    promise,
    dismiss,
    getHistory: () => Array.from(history.values()),
    getToasts: () => Array.from(active.values()),
});
