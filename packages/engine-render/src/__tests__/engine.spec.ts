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

import { Injector } from '@univerjs/core';
import { expect, it, vi } from 'vitest';
import { Engine } from '../engine';
import { DumbCanvasColorService, ICanvasColorService } from '../services/canvas-color.service';
import { setupRenderTestEnv } from './render-test-utils';

it('keeps the backing canvas at display resolution across successive scale changes without a layout resize', () => {
    const env = setupRenderTestEnv();
    const queries = new Map<string, EventTarget>();
    vi.stubGlobal('devicePixelRatio', 3);
    vi.stubGlobal('matchMedia', (query: string) => {
        const media = new EventTarget();
        queries.set(query, media);
        return media;
    });

    const injector = new Injector([[ICanvasColorService, { useClass: DumbCanvasColorService }]]);
    const engine = injector.createInstance(Engine, 'display', undefined);
    const container = document.createElement('div');
    container.style.cssText = 'width: 320px; height: 180px';
    document.body.appendChild(container);
    try {
        engine.mount(container);
        const canvas = engine.getCanvasElement();
        for (const ratio of [1, 2, 1.25]) {
            const previous = window.devicePixelRatio;
            vi.stubGlobal('devicePixelRatio', ratio);
            queries.get(`(resolution: ${previous}dppx)`)?.dispatchEvent(new Event('change'));

            expect(canvas.width).toBe(320 * ratio);
            expect(canvas.height).toBe(180 * ratio);
            expect(canvas.style.width).toBe('320px');
            expect(canvas.style.height).toBe('180px');
        }
    } finally {
        engine.dispose();
        injector.dispose();
        container.remove();
        env.restore();
        vi.unstubAllGlobals();
    }
});
