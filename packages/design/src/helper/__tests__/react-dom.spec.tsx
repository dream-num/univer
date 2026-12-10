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

import { act } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, unmount } from '../react-dom';

describe('render and unmount', () => {
    it('preserves state on update and releases only the requested root', () => {
        const first = document.createElement('div');
        const second = document.createElement('div');
        const mounted = new Set<string>();

        function Counter({ name, initial }: { name: string; initial: number }) {
            const [count] = useState(initial);
            useEffect(() => {
                mounted.add(name);
                return () => {
                    mounted.delete(name);
                };
            }, [name]);
            return <span>{count}</span>;
        }

        act(() => {
            render(<Counter name="first" initial={1} />, first);
            render(<Counter name="second" initial={2} />, second);
        });
        act(() => render(<Counter name="first" initial={3} />, first));
        expect(first.textContent).toBe('1');

        act(() => {
            unmount(first);
            unmount(first);
        });
        expect(first.textContent).toBe('');
        expect(mounted).toEqual(new Set(['second']));
        expect(second.textContent).toBe('2');

        act(() => render(<Counter name="first" initial={3} />, first));
        expect(first.textContent).toBe('3');
        act(() => {
            unmount(first);
            unmount(second);
        });
    });
});
