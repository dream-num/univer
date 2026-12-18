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

import type { CSSProperties, HTMLAttributes, PointerEvent, ReactNode, RefObject } from 'react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from '../../helper/clsx';
import { ConfigContext } from '../config-provider/ConfigProvider';

interface IDragPosition {
    y: number;
}

interface IDraggableListDragCallbacks {
    onDragStart?: (layout: unknown, from: IDragPosition) => void;
    onDragStop?: (layout: unknown, from: IDragPosition, to: IDragPosition) => void;
}

export interface IDraggableListProps<T> extends Omit<HTMLAttributes<HTMLDivElement>, 'onDragStart'>, IDraggableListDragCallbacks {
    list: T[];
    onListChange: (list: T[]) => void;
    idKey: keyof T;
    itemRender: (item: T, index: number) => ReactNode;
    draggableHandle?: string;
    /** Scroll this viewport when a dragged item approaches its top or bottom edge. */
    scrollContainerRef?: RefObject<HTMLElement | null>;
    rowHeight?: number;
    margin?: [number, number];
}

export function DraggableList<T = any>(props: IDraggableListProps<T>) {
    const {
        list,
        onListChange,
        idKey,
        itemRender,
        className,
        style,
        draggableHandle,
        scrollContainerRef,
        rowHeight,
        margin = [0, 0],
        onDragStart,
        onDragStop,
        ...restProps
    } = props;

    const [dragList, setDragList] = useState<T[] | null>(null);
    const displayList = dragList ?? list;
    const dragListRef = useRef<T[]>([]);
    const [draggingId, setDraggingId] = useState<string | null>(null);
    const [dragOverId, setDragOverId] = useState<string | null>(null);
    const [ghostElement, setGhostElement] = useState<HTMLElement | null>(null);
    const [ghostPosition, setGhostPosition] = useState<{ x: number; y: number } | null>(null);
    const [canUsePortal, setCanUsePortal] = useState(false);
    const pointerIdRef = useRef<number | null>(null);
    const pointerPositionRef = useRef<{ x: number; y: number } | null>(null);
    const dragPointerOffsetRef = useRef({ x: 0, y: 0 });
    const dragItemSizeRef = useRef({ width: 0, height: 0 });
    const ghostContainerRef = useRef<HTMLDivElement | null>(null);

    const pressedHandleIdRef = useRef<string | null>(null);
    const dragSourceIdRef = useRef<string | null>(null);
    const dragStartIndexRef = useRef(-1);

    const { direction } = useContext(ConfigContext);
    const getItemId = useCallback((item: T) => String(item[idKey]), [idKey]);

    useEffect(() => {
        setCanUsePortal(typeof document !== 'undefined');
    }, []);

    useEffect(() => {
        const container = ghostContainerRef.current;
        if (!container) {
            return;
        }

        container.replaceChildren();
        if (ghostElement) {
            container.appendChild(ghostElement);
        }
    }, [ghostElement]);

    useEffect(() => {
        if (!draggingId) {
            return;
        }

        let frame: number | null = null;
        let lastTime: number | null = null;

        function updateTarget(x: number, y: number) {
            const element = document.elementFromPoint(x, y);
            const itemElement = element?.closest('[data-draggable-list-item-id]') as HTMLElement | null;
            const targetId = itemElement?.dataset.draggableListItemId;
            if (!targetId || targetId === draggingId || (scrollContainerRef && !scrollContainerRef.current?.contains(itemElement))) {
                return;
            }
            const current = dragListRef.current;
            const fromIndex = current.findIndex((item) => getItemId(item) === draggingId);
            const toIndex = current.findIndex((item) => getItemId(item) === targetId);
            if (fromIndex < 0 || toIndex < 0) {
                return;
            }
            const next = [...current];
            const [item] = next.splice(fromIndex, 1);
            next.splice(toIndex, 0, item);
            dragListRef.current = next;
            setDragOverId(targetId);
            setDragList(next);
        }

        function scrollAtEdge(time: number) {
            frame = null;
            const viewport = scrollContainerRef?.current;
            const pointer = pointerPositionRef.current;
            if (!viewport || !pointer || !viewport.clientHeight || viewport.scrollHeight <= viewport.clientHeight) {
                return;
            }

            const rect = viewport.getBoundingClientRect();
            const top = rect.top + viewport.clientTop;
            const bottom = top + viewport.clientHeight;
            const edge = Math.min(32, viewport.clientHeight / 3);
            const distance = Math.min(pointer.y - top, bottom - pointer.y);
            if (pointer.x < rect.left || pointer.x >= rect.right || distance >= edge) {
                return;
            }

            // Ramp up to 480px/s at the edge, without jumping after a suspended frame.
            const elapsed = lastTime === null ? 16 : Math.min(time - lastTime, 32);
            const step = Math.max(1, 0.48 * elapsed * (1 - Math.max(0, distance) / edge));
            const max = viewport.scrollHeight - viewport.clientHeight;
            const direction = pointer.y < top + edge ? -1 : 1;
            const previousTop = viewport.scrollTop;
            viewport.scrollTop = Math.max(0, Math.min(max, previousTop + direction * step));

            // Rows move under a stationary pointer, even when the pointer has left the viewport.
            updateTarget(pointer.x, Math.max(top, Math.min(bottom - 1, pointer.y)));
            if (viewport.scrollTop !== previousTop && viewport.scrollTop > 0 && viewport.scrollTop < max) {
                lastTime = time;
                frame = requestAnimationFrame(scrollAtEdge);
            }
        }

        const handlePointerMove = (evt: globalThis.PointerEvent) => {
            if (pointerIdRef.current !== evt.pointerId) {
                return;
            }
            setGhostPosition({
                x: evt.clientX - dragPointerOffsetRef.current.x,
                y: evt.clientY - dragPointerOffsetRef.current.y,
            });
            updateTarget(evt.clientX, evt.clientY);
            if (scrollContainerRef) {
                pointerPositionRef.current = { x: evt.clientX, y: evt.clientY };
                if (frame === null) {
                    lastTime = null;
                    frame = requestAnimationFrame(scrollAtEdge);
                }
            }
        };

        const handlePointerUp = (evt: globalThis.PointerEvent) => {
            if (pointerIdRef.current !== evt.pointerId) {
                return;
            }
            pointerPositionRef.current = null;
            if (frame !== null) {
                cancelAnimationFrame(frame);
            }
            const sourceId = dragSourceIdRef.current;
            const startIndex = dragStartIndexRef.current;
            const currentList = dragListRef.current;
            if (sourceId) {
                const finalIndex = currentList.findIndex((it) => getItemId(it) === sourceId);
                onDragStop?.(undefined, { y: startIndex }, { y: finalIndex });
                if (startIndex >= 0) {
                    onListChange([...currentList]);
                }
            }

            pointerIdRef.current = null;
            pressedHandleIdRef.current = null;
            dragSourceIdRef.current = null;
            dragStartIndexRef.current = -1;
            dragListRef.current = [];
            setDragList(null);
            setDragOverId(null);
            setGhostElement(null);
            setGhostPosition(null);
            setDraggingId(null);
        };

        if (pointerPositionRef.current) {
            frame = requestAnimationFrame(scrollAtEdge);
        }
        window.addEventListener('pointermove', handlePointerMove);
        window.addEventListener('pointerup', handlePointerUp);
        window.addEventListener('pointercancel', handlePointerUp);

        return () => {
            if (frame !== null) {
                cancelAnimationFrame(frame);
            }
            window.removeEventListener('pointermove', handlePointerMove);
            window.removeEventListener('pointerup', handlePointerUp);
            window.removeEventListener('pointercancel', handlePointerUp);
        };
    }, [draggingId, getItemId, onDragStop, onListChange, scrollContainerRef]);

    const gapStyle: CSSProperties = useMemo(() => {
        const [horizontal, vertical] = margin;
        return {
            rowGap: `${vertical}px`,
            paddingLeft: horizontal ? `${horizontal}px` : undefined,
            paddingRight: horizontal ? `${horizontal}px` : undefined,
            // Prevent the browser from following a displaced row during an upward drag.
            overflowAnchor: draggingId && scrollContainerRef ? 'none' : undefined,
            ...style,
        };
    }, [draggingId, margin, scrollContainerRef, style]);

    const draggingItem = draggingId ? displayList.find((item) => getItemId(item) === draggingId) : null;

    return (
        <>
            <div
                {...restProps}
                className={clsx('univer-flex univer-flex-col', draggingId && 'univer-cursor-grabbing univer-select-none', className)}
                style={gapStyle}
            >
                {displayList.map((item, index) => {
                    const itemId = getItemId(item);
                    const isDraggingItem = draggingId === itemId;
                    const isDragOverItem = dragOverId === itemId && !isDraggingItem;

                    return (
                        <div
                            key={itemId}
                            data-draggable-list-item-id={itemId}
                            className={clsx(
                                'univer-relative univer-transition-all univer-duration-150',
                                isDraggingItem && 'univer-opacity-0',
                                isDragOverItem && `
                                  univer-rounded univer-border univer-border-primary-200 univer-bg-primary-50
                                  dark:!univer-border-primary-700 dark:!univer-bg-primary-900
                                `
                            )}
                            onPointerDownCapture={(e: PointerEvent<HTMLDivElement>) => {
                                if (pointerIdRef.current !== null) {
                                    return;
                                }
                                if (!draggableHandle) {
                                    pressedHandleIdRef.current = itemId;
                                } else {
                                    const target = e.target as HTMLElement;
                                    const isMatched = !!target.closest(draggableHandle);
                                    pressedHandleIdRef.current = isMatched ? itemId : null;
                                }
                                if (pressedHandleIdRef.current !== itemId) {
                                    return;
                                }

                                const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                                dragPointerOffsetRef.current = {
                                    x: e.clientX - rect.left,
                                    y: e.clientY - rect.top,
                                };
                                dragItemSizeRef.current = {
                                    width: rect.width,
                                    height: rect.height,
                                };
                                setGhostPosition({ x: rect.left, y: rect.top });
                                setGhostElement((e.currentTarget as HTMLDivElement).cloneNode(true) as HTMLElement);

                                pointerIdRef.current = e.pointerId;
                                dragSourceIdRef.current = itemId;
                                dragStartIndexRef.current = index;
                                setDragList(displayList);
                                setDraggingId(itemId);
                                dragListRef.current = displayList;
                                onDragStart?.(undefined, { y: index });
                                e.preventDefault();
                                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                            }}
                            style={{
                                ...(rowHeight ? { minHeight: `${rowHeight}px` } : undefined),
                                cursor: draggingId ? 'grabbing' : undefined,
                            }}
                        >
                            {isDraggingItem && (
                                <div
                                    className="
                                      univer-absolute univer-inset-0 univer-rounded univer-border univer-border-dashed
                                      univer-border-primary-300 univer-bg-primary-50
                                    "
                                />
                            )}
                            {itemRender(item, index)}
                        </div>
                    );
                })}
            </div>
            {canUsePortal && draggingItem && ghostPosition && createPortal((
                <div
                    dir={direction}
                    className={clsx(`
                      univer-pointer-events-none univer-fixed univer-rounded-md univer-border univer-border-gray-200
                      univer-bg-gray-0 univer-shadow-lg
                      dark:!univer-border-gray-700 dark:!univer-bg-gray-800
                    `)}
                    style={{
                        zIndex: 2147483647,
                        left: `${ghostPosition.x}px`,
                        top: `${ghostPosition.y}px`,
                        width: `${dragItemSizeRef.current.width}px`,
                        height: `${dragItemSizeRef.current.height}px`,
                        opacity: 0.95,
                    }}
                >
                    {ghostElement
                        ? <div ref={ghostContainerRef} />
                        : itemRender(draggingItem, displayList.findIndex((item) => getItemId(item) === getItemId(draggingItem)))}
                </div>
            ), document.body
            )}
        </>
    );
}
