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

/**
 * @vitest-environment jsdom
 */

import type { IDisposable } from '@univerjs/core';
import { act, cleanup, render } from '@testing-library/react';
import { Injector } from '@univerjs/core';
import { createContext, useContext } from 'react';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { ComponentManager } from '../../../common/component-manager';
import { connectInjector, useDependency } from '../../../utils/di';
import { createReactHost, mountWorkbench } from '../react-host';

const WorkspaceContext = createContext('Standalone');

function Panel() {
    const workspace = useContext(WorkspaceContext);
    const manager = useDependency(ComponentManager);
    const Editor = manager.get('editor');
    return (
        <label>
            {workspace}
            <Editor />
        </label>
    );
}

function Editor() {
    return <input />;
}

describe('React workbench host', () => {
    afterEach(cleanup);

    it('preserves the application context, injected components and local state across independent mounts', () => {
        const injector = new Injector([[ComponentManager]]);
        onTestFinished(() => injector.dispose());
        injector.get(ComponentManager).register('editor', Editor);
        const ConnectedPanel = connectInjector(Panel, injector);
        const { ReactHost, reactHost } = createReactHost();
        const first = document.createElement('div');
        const second = document.createElement('div');
        const firstMount = mountWorkbench(<ConnectedPanel />, first, reactHost);
        const app = render(<WorkspaceContext.Provider value="North"><ReactHost /></WorkspaceContext.Provider>);
        expect(first.textContent).toBe('North');

        let secondMount: IDisposable;
        act(() => {
            secondMount = mountWorkbench(<ConnectedPanel />, second, reactHost);
        });
        const input = second.querySelector('input')!;
        input.value = 'Unsaved';
        act(() => firstMount.dispose());
        app.rerender(<WorkspaceContext.Provider value="South"><ReactHost /></WorkspaceContext.Provider>);

        expect(first.childNodes).toHaveLength(0);
        expect(second.textContent).toBe('South');
        expect(second.querySelector('input')?.value).toBe('Unsaved');
        act(() => secondMount.dispose());
        expect(second.childNodes).toHaveLength(0);
    });

    it('renders and releases a standalone workbench without a host', () => {
        const container = document.createElement('div');
        let mount: IDisposable;
        act(() => {
            mount = mountWorkbench(<WorkspaceContext.Consumer>{(value) => value}</WorkspaceContext.Consumer>, container);
        });
        expect(container.textContent).toBe('Standalone');
        act(() => mount.dispose());
        expect(container.childNodes).toHaveLength(0);
    });
});
