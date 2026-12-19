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

import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IDocLayoutProgressState } from '../../services/doc-layout-progress.service';
import enUS from '../../locale/en-US';
import { DocLayoutProgress } from '../DocLayoutProgress';

const mocks = vi.hoisted(() => ({
    progress: null as IDocLayoutProgressState | null,
}));

vi.mock('@univerjs/ui', () => ({
    useDependency: (token: { name?: string }) => token.name === 'LocaleService'
        ? { t: (key: string) => enUS['docs-ui'].layout[key.split('.').at(-1) as keyof typeof enUS['docs-ui']['layout']] }
        : { currentProgress$: {} },
    useObservable: () => mocks.progress,
}));

describe('DocLayoutProgress', () => {
    beforeEach(() => {
        mocks.progress = null;
    });

    it('stays hidden without active layout progress', () => {
        expect(renderToStaticMarkup(<DocLayoutProgress />)).toBe('');
    });

    it('renders localized, centered footer progress with accessible values', () => {
        mocks.progress = { progress: 19, phase: 'initial', unitId: 'doc-1' };

        const markup = renderToStaticMarkup(<DocLayoutProgress />);

        expect(markup).toContain('Laying out document…');
        expect(markup).not.toContain('aria-live');
        expect(markup).toContain('role="progressbar"');
        expect(markup).toContain('aria-valuenow="19"');
        expect(markup).toContain('width:19%');
        expect(markup).toContain('univer-absolute univer-left-1/2 univer-top-1/2');
        expect(markup).toContain('>19%</span>');
    });

    it('localizes both edit phases and exposes a percentage only for measured progress', () => {
        mocks.progress = { progress: null, phase: 'edit', unitId: 'doc-1' };
        const updating = renderToStaticMarkup(<DocLayoutProgress />);
        expect(updating).toContain('role="progressbar"');
        expect(updating).toContain('aria-label="Updating layout…"');
        expect(updating).not.toContain('aria-valuenow');
        expect(updating).not.toContain('%');

        mocks.progress = { ...mocks.progress, progress: 12 };
        const measured = renderToStaticMarkup(<DocLayoutProgress />);
        expect(measured).toContain('aria-label="Laying out edited document…"');
        expect(measured).toContain('aria-valuenow="12"');
    });

    it('labels provisional pagination and final page delivery with their own progress semantics', () => {
        mocks.progress = { progress: null, phase: 'resolving', unitId: 'doc-1' };
        const pending = renderToStaticMarkup(<DocLayoutProgress />);
        expect(pending).toContain('aria-label="Finalizing pagination…"');
        expect(pending).not.toContain('aria-valuenow');
        expect(pending).not.toContain('%');

        mocks.progress = { progress: 25, phase: 'publishing', unitId: 'doc-1' };
        const pages = renderToStaticMarkup(<DocLayoutProgress />);
        expect(pages).toContain('aria-label="Updating pages…"');
        expect(pages).toContain('aria-valuenow="25"');
    });
});
