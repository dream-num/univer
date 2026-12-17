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
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DraggableList } from '../DraggableList';
import '@testing-library/jest-dom/vitest';

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

interface IItem {
    id: string;
    label: string;
}

const BASE_LIST: IItem[] = [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
];

function mockRect(element: HTMLElement) {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
        x: 10,
        y: 20,
        left: 10,
        top: 20,
        right: 110,
        bottom: 56,
        width: 100,
        height: 36,
        toJSON: () => ({}),
    } as DOMRect);
}

function renderScrollableList() {
    vi.useFakeTimers();
    const scrollContainerRef = createRef<HTMLDivElement>();
    const onListChange = vi.fn();
    const { unmount } = render(
        <div ref={scrollContainerRef}>
            <DraggableList
                list={BASE_LIST}
                idKey="id"
                scrollContainerRef={scrollContainerRef}
                onListChange={onListChange}
                itemRender={(item) => <div>{item.label}</div>}
            />
        </div>
    );

    // jsdom has no layout. Two of the three 40px rows fit in this viewport.
    const viewport = scrollContainerRef.current!;
    Object.defineProperties(viewport, { clientHeight: { value: 80 }, scrollHeight: { value: 120 } });
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 100, 80));
    const rows = viewport.querySelectorAll<HTMLElement>('[data-draggable-list-item-id]');
    const list = rows[0].parentElement!;
    vi.spyOn(document, 'elementFromPoint').mockImplementation((x, y) => {
        if (x < 10 || x >= 110 || y < 20 || y >= 100) {
            return null;
        }
        return list.children.item(Math.floor((viewport.scrollTop + y - 20) / 40));
    });

    function startDrag(index: number) {
        const item = rows[index];
        Object.defineProperty(item, 'setPointerCapture', { value: vi.fn() });
        fireEvent.pointerDown(item, { pointerId: 1, clientX: 30, clientY: 40 + index * 40 - viewport.scrollTop });
    }

    return { viewport, onListChange, startDrag, unmount };
}

describe('DraggableList', () => {
    it.each([
        { edge: 'bottom', initial: 0, source: 0, y: 105, expected: ['b', 'c', 'a'] },
        { edge: 'top', initial: 40, source: 2, y: 22, expected: ['c', 'a', 'b'] },
    ])('moves past the $edge edge while the pointer stays still', ({ initial, source, y, expected }) => {
        const { viewport, startDrag, onListChange } = renderScrollableList();
        viewport.scrollTop = initial;
        startDrag(source);
        fireEvent.pointerMove(window, { pointerId: 1, clientX: 30, clientY: y });
        for (let i = 0; i < 20; i++) {
            act(() => vi.advanceTimersToNextFrame());
        }
        expect(viewport.scrollTop).toBe(40 - initial);
        expect(onListChange).not.toHaveBeenCalled();
        fireEvent.pointerUp(window, { pointerId: 1 });
        expect(onListChange.mock.calls[0][0].map((item: IItem) => item.id)).toEqual(expected);
    });

    it.each(['center', 'release', 'cancel', 'unmount'])('stops scrolling on %s', (action) => {
        const { viewport, startDrag, unmount } = renderScrollableList();
        startDrag(0);
        fireEvent.pointerMove(window, { pointerId: 1, clientX: 30, clientY: 99 });
        act(() => vi.advanceTimersToNextFrame());
        const position = viewport.scrollTop;
        expect(position).toBeGreaterThan(0);
        expect(position).toBeLessThan(40);
        if (action === 'center') {
            fireEvent.pointerMove(window, { pointerId: 1, clientX: 30, clientY: 60 });
        } else if (action === 'release') {
            fireEvent.pointerUp(window, { pointerId: 1 });
        } else if (action === 'cancel') {
            fireEvent.pointerCancel(window, { pointerId: 1 });
        } else {
            unmount();
        }
        act(() => vi.advanceTimersByTime(200));
        expect(viewport.scrollTop).toBe(position);
    });

    it('should reorder list and emit drag callbacks', async () => {
        const onListChange = vi.fn();
        const onDragStart = vi.fn();
        const onDragStop = vi.fn();

        const { container } = render(
            <DraggableList<IItem>
                list={BASE_LIST}
                idKey="id"
                rowHeight={36}
                margin={[4, 6]}
                onListChange={onListChange}
                onDragStart={onDragStart}
                onDragStop={onDragStop}
                itemRender={(item) => <div>{item.label}</div>}
            />
        );

        const itemA = container.querySelector('[data-draggable-list-item-id="a"]') as HTMLDivElement;
        const itemB = container.querySelector('[data-draggable-list-item-id="b"]') as HTMLDivElement;

        mockRect(itemA);
        Object.defineProperty(itemA, 'setPointerCapture', {
            configurable: true,
            value: vi.fn(),
        });

        const elementFromPointSpy = vi.spyOn(document, 'elementFromPoint').mockReturnValue(itemB);

        fireEvent.pointerDown(itemA, {
            pointerId: 1,
            clientX: 20,
            clientY: 24,
        });

        await waitFor(() => {
            expect(onDragStart).toHaveBeenCalledWith(undefined, { y: 0 });
        });

        fireEvent.pointerMove(window, {
            pointerId: 1,
            clientX: 48,
            clientY: 50,
        });

        fireEvent.pointerUp(window, {
            pointerId: 1,
            clientX: 48,
            clientY: 50,
        });

        await waitFor(() => {
            expect(onDragStop).toHaveBeenCalledWith(undefined, { y: 0 }, { y: 1 });
            expect(onListChange).toHaveBeenCalledTimes(1);
        });

        const updatedList = onListChange.mock.calls[0][0] as IItem[];
        expect(updatedList.map((item) => item.id)).toEqual(['b', 'a', 'c']);

        elementFromPointSpy.mockRestore();
    });

    it('should only start drag when pointer down on draggable handle', async () => {
        const onListChange = vi.fn();
        const onDragStart = vi.fn();

        const { container } = render(
            <DraggableList<IItem>
                list={BASE_LIST.slice(0, 2)}
                idKey="id"
                draggableHandle=".drag-handle"
                onListChange={onListChange}
                onDragStart={onDragStart}
                itemRender={(item) => (
                    <div>
                        <span>{item.label}</span>
                        <button type="button" className="drag-handle">drag</button>
                    </div>
                )}
            />
        );

        const itemA = container.querySelector('[data-draggable-list-item-id="a"]') as HTMLDivElement;
        mockRect(itemA);

        Object.defineProperty(itemA, 'setPointerCapture', {
            configurable: true,
            value: vi.fn(),
        });

        fireEvent.pointerDown(screen.getByText('A'), {
            pointerId: 2,
            clientX: 20,
            clientY: 24,
        });

        fireEvent.pointerMove(window, {
            pointerId: 2,
            clientX: 26,
            clientY: 30,
        });
        fireEvent.pointerUp(window, {
            pointerId: 2,
            clientX: 26,
            clientY: 30,
        });

        expect(onDragStart).not.toHaveBeenCalled();
        expect(onListChange).not.toHaveBeenCalled();

        const handleButton = itemA.querySelector('.drag-handle') as HTMLButtonElement;
        fireEvent.pointerDown(handleButton, {
            pointerId: 3,
            clientX: 20,
            clientY: 24,
        });

        await waitFor(() => {
            expect(onDragStart).toHaveBeenCalledTimes(1);
        });
    });

    it('should ignore unrelated pointer events while dragging', async () => {
        const onListChange = vi.fn();

        const { container } = render(
            <DraggableList<IItem>
                list={BASE_LIST.slice(0, 2)}
                idKey="id"
                onListChange={onListChange}
                itemRender={(item) => <div>{item.label}</div>}
            />
        );

        const itemA = container.querySelector('[data-draggable-list-item-id="a"]') as HTMLDivElement;
        const itemB = container.querySelector('[data-draggable-list-item-id="b"]') as HTMLDivElement;
        mockRect(itemA);
        Object.defineProperty(itemA, 'setPointerCapture', {
            configurable: true,
            value: vi.fn(),
        });

        fireEvent.pointerDown(itemA, {
            pointerId: 10,
            clientX: 20,
            clientY: 24,
        });

        // pointerId mismatch should be ignored
        fireEvent.pointerMove(window, {
            pointerId: 999,
            clientX: 30,
            clientY: 34,
        });

        // target equals source should be ignored
        vi.spyOn(document, 'elementFromPoint').mockReturnValue(itemA);
        fireEvent.pointerMove(window, {
            pointerId: 10,
            clientX: 32,
            clientY: 36,
        });

        // target not in current list should keep previous list
        const invalidTarget = document.createElement('div');
        invalidTarget.setAttribute('data-draggable-list-item-id', 'missing');
        vi.spyOn(document, 'elementFromPoint').mockReturnValue(invalidTarget);
        fireEvent.pointerMove(window, {
            pointerId: 10,
            clientX: 34,
            clientY: 38,
        });

        // A second pointer down during active drag should be ignored.
        fireEvent.pointerDown(itemB, {
            pointerId: 11,
            clientX: 20,
            clientY: 24,
        });

        // pointerup mismatch should not end current dragging
        fireEvent.pointerUp(window, {
            pointerId: 999,
            clientX: 34,
            clientY: 38,
        });
        expect(onListChange).not.toHaveBeenCalled();

        fireEvent.pointerUp(window, {
            pointerId: 10,
            clientX: 34,
            clientY: 38,
        });
        expect(onListChange).toHaveBeenCalledTimes(1);
    });

    it('should show a drag preview and remove it when dragging ends', async () => {
        const onListChange = vi.fn();

        const { container } = render(
            <DraggableList<IItem>
                list={BASE_LIST.slice(0, 1)}
                idKey="id"
                onListChange={onListChange}
                itemRender={(item) => <div className="drag-content">{item.label}</div>}
            />
        );

        const itemA = container.querySelector('[data-draggable-list-item-id="a"]') as HTMLDivElement;
        mockRect(itemA);
        Object.defineProperty(itemA, 'setPointerCapture', {
            configurable: true,
            value: vi.fn(),
        });

        fireEvent.pointerDown(itemA, {
            pointerId: 20,
            clientX: 20,
            clientY: 24,
        });

        await waitFor(() => {
            expect(screen.getAllByText('A')).toHaveLength(2);
        });

        fireEvent.pointerUp(window, {
            pointerId: 20,
            clientX: 20,
            clientY: 24,
        });
        expect(onListChange).toHaveBeenCalledTimes(1);
        expect(screen.getAllByText('A')).toHaveLength(1);
    });
});
