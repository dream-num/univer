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

import type { IDrawingParam } from '@univerjs/core';
import type { Root } from 'react-dom/client';
import { DrawingTypeEnum, Injector } from '@univerjs/core';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import { ISidebarService, RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocDrawingPanel } from '../DocDrawingPanel';

describe('DocDrawingPanel', () => {
    let container: HTMLDivElement | undefined;
    let root: Root | undefined;
    let injector: Injector | undefined;

    afterEach(() => {
        act(() => {
            root?.unmount();
        });
        container?.remove();
        injector?.dispose();
        container = undefined;
        root = undefined;
        injector = undefined;
    });

    it('closes the sidebar and renders nothing when a focused image has allowTransform=false', () => {
        const close = vi.fn();
        const drawing: IDrawingParam = {
            unitId: 'doc-1',
            subUnitId: 'doc-1',
            drawingId: 'wm-img',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            allowTransform: false,
        };
        injector = new Injector([
            [IDrawingManagerService, { useClass: DrawingManagerService }],
            [ISidebarService, { useValue: { close } }],
        ]);
        const drawingManager = injector.get(IDrawingManagerService);
        drawingManager.registerDrawingData('doc-1', {
            'doc-1': { data: { 'wm-img': drawing }, order: ['wm-img'] },
        });
        drawingManager.focusDrawing([{ unitId: 'doc-1', subUnitId: 'doc-1', drawingId: 'wm-img' }]);

        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);

        act(() => {
            root!.render(
                <RediContext.Provider value={{ injector: injector! }}>
                    <DocDrawingPanel />
                </RediContext.Provider>
            );
        });

        expect(container.innerHTML).toBe('');
        expect(close).toHaveBeenCalledTimes(1);
    });
});
