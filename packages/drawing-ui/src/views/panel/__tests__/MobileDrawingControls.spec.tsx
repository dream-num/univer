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

import type { Univer } from '@univerjs/core';
import type { Root } from 'react-dom/client';
import { FOCUSING_PANEL_EDITOR, IContextService } from '@univerjs/core';
import { RediContext } from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MobileDrawingTransform } from '../MobileDrawingControls';
import {
    createDrawing,
    createDrawingTransformTestBed,
    expectWidthFocusHandoff,
    getNumberInput,
} from './drawing-transform-test-bed';

describe('MobileDrawingTransform', () => {
    let univer: Univer;
    let root: Root;
    let container: HTMLDivElement;

    beforeEach(() => {
        univer = createDrawingTransformTestBed().univer;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        univer.dispose();
    });

    it('releases panel editor focus when the transform panel is hidden', () => {
        const drawing = createDrawing('mobile-image-focus');
        const injector = univer.__getInjector();
        const contextService = injector.get(IContextService);

        act(() => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <MobileDrawingTransform transformShow drawings={[drawing]} />
                </RediContext.Provider>
            );
        });

        act(() => {
            getNumberInput(container, 0).focus();
        });
        expect(contextService.getContextValue(FOCUSING_PANEL_EDITOR)).toBe(true);

        act(() => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <MobileDrawingTransform transformShow={false} drawings={[drawing]} />
                </RediContext.Provider>
            );
        });
        expect(contextService.getContextValue(FOCUSING_PANEL_EDITOR)).toBe(false);
    });

    it.each([false, true])('protects the drawing until the new width field blurs (StrictMode %s)', (strict) => {
        expectWidthFocusHandoff(MobileDrawingTransform, univer, root, container, strict);
    });
});
