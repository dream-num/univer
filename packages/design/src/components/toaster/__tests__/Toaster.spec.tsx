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

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../toast';
import { Toaster } from '../Toaster';

afterEach(() => {
    act(() => {
        toast.dismiss();
    });
    cleanup();
});

describe('Toaster', () => {
    it('shows notifications and limits the visible stack', async () => {
        render(<Toaster visibleToasts={2} />);

        act(() => {
            toast('First notification');
            toast('Second notification');
            toast('Third notification');
        });

        await waitFor(() => {
            const visibleToasts = screen.getAllByRole('listitem').filter((item) => item.dataset.visible === 'true');
            expect(visibleToasts).toHaveLength(2);
            expect(visibleToasts.map((item) => item.textContent)).toEqual(['Third notification', 'Second notification']);
        });
    });

    it('replaces a loading notification with its promise result and dismisses the updated action once', async () => {
        const onDismiss = vi.fn();
        const onClick = vi.fn();
        render(<Toaster />);
        let resolve!: (value: string) => void;
        const pending = new Promise<string>((done) => {
            resolve = done;
        });
        let result!: ReturnType<typeof toast.promise<string>>;
        act(() => {
            result = toast.promise(pending, {
                loading: 'Saving',
                success: (name) => ({ message: `Saved ${name}`, action: { label: 'Open', onClick } }),
                onDismiss,
            });
        });
        expect(screen.getByText('Saving')).toBeTruthy();
        await act(async () => {
            resolve('workbook');
            await result.unwrap();
        });
        expect(screen.getAllByRole('listitem')).toHaveLength(1);
        expect(screen.getByText('Saved workbook')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Open' }));
        expect(onClick).toHaveBeenCalledOnce();
        expect(onDismiss).toHaveBeenCalledOnce();
        expect(screen.queryByRole('listitem')).toBeNull();
    });

    it('pauses the expiry deadline while focused and resumes it after focus leaves', () => {
        vi.useFakeTimers();
        try {
            render(<Toaster />);
            const onAutoClose = vi.fn();
            act(() => {
                toast('Timed', { duration: 1000, onAutoClose });
            });
            const item = screen.getByRole('listitem');
            act(() => {
                vi.advanceTimersByTime(400);
            });
            fireEvent.focus(item);
            act(() => {
                vi.advanceTimersByTime(1500);
            });
            expect(screen.getByText('Timed')).toBeTruthy();
            fireEvent.blur(item);
            act(() => {
                vi.advanceTimersByTime(600);
            });
            expect(screen.queryByText('Timed')).toBeNull();
            expect(onAutoClose).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });
});
