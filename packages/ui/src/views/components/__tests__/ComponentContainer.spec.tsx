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

import { act, cleanup, render } from '@testing-library/react';
import { Injector } from '@univerjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BuiltInUIPart, IUIPartsService, UIPartsService } from '../../../services/parts/parts.service';
import { connectInjector } from '../../../utils/di';
import { ComponentContainer, useComponentsOfPart } from '../ComponentContainer';

describe('startup UI part registrations', () => {
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    function createPartsView() {
        const injector = new Injector([[IUIPartsService, { useClass: UIPartsService }]]);
        const parts = injector.get(IUIPartsService);
        let renderCount = 0;
        const Connected = connectInjector(() => {
            const components = useComponentsOfPart(BuiltInUIPart.HEADER);
            renderCount++;
            return <ComponentContainer components={components} />;
        }, injector);
        const view = render(<Connected />);
        return { parts, view, renderCount: () => renderCount };
    }

    it('commits a registration burst without advancing a wall-clock delay', async () => {
        vi.useFakeTimers();
        const bed = createPartsView();
        const initialRenders = bed.renderCount();
        await act(async () => {
            bed.parts.registerComponent(BuiltInUIPart.HEADER, () => () => <span>Header</span>);
            bed.parts.registerComponent(BuiltInUIPart.HEADER, () => () => <span>Formula bar</span>);
            await Promise.resolve();
        });
        expect(bed.view.getByText('Header')).toBeTruthy();
        expect(bed.view.getByText('Formula bar')).toBeTruthy();
        expect(bed.renderCount() - initialRenders).toBe(1);
    });

    it('applies removal and visibility to the latest component set without waiting', async () => {
        vi.useFakeTimers();
        const bed = createPartsView();
        const header = bed.parts.registerComponent(BuiltInUIPart.HEADER, () => () => <span>Header</span>);
        await act(async () => {
            await Promise.resolve();
        });
        expect(bed.view.getByText('Header')).toBeTruthy();
        await act(async () => {
            bed.parts.setUIVisible(BuiltInUIPart.HEADER, false);
            await Promise.resolve();
        });
        expect(bed.view.queryByText('Header')).toBeNull();
        await act(async () => {
            bed.parts.setUIVisible(BuiltInUIPart.HEADER, true);
            await Promise.resolve();
        });
        expect(bed.view.getByText('Header')).toBeTruthy();
        await act(async () => {
            header.dispose();
            await Promise.resolve();
        });
        expect(bed.view.queryByText('Header')).toBeNull();
    });

    it('applies registrations from later asynchronous turns without waiting for earlier timers', async () => {
        vi.useFakeTimers();
        const bed = createPartsView();
        await act(async () => {
            bed.parts.registerComponent(BuiltInUIPart.HEADER, () => () => <span>First header</span>);
            await Promise.resolve();
        });
        expect(bed.view.getByText('First header')).toBeTruthy();
        await act(async () => {
            bed.parts.registerComponent(BuiltInUIPart.HEADER, () => () => <span>Later header</span>);
            await Promise.resolve();
        });
        expect(bed.view.getByText('First header')).toBeTruthy();
        expect(bed.view.getByText('Later header')).toBeTruthy();
    });

    it('ignores registrations for other UI parts', async () => {
        const bed = createPartsView();
        const count = bed.renderCount();
        await act(async () => {
            bed.parts.registerComponent(BuiltInUIPart.FOOTER, () => () => <span>Footer only</span>);
            await Promise.resolve();
        });
        expect(bed.view.queryByText('Footer only')).toBeNull();
        expect(bed.renderCount()).toBe(count);
    });

    it('does not render pending part registrations after unmount', async () => {
        const bed = createPartsView();
        const count = bed.renderCount();
        await act(async () => {
            bed.parts.registerComponent(BuiltInUIPart.HEADER, () => () => <span>Late header</span>);
            bed.view.unmount();
            await Promise.resolve();
        });
        expect(bed.renderCount()).toBe(count);
    });
});
