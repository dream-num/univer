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

import { describe, expect, it } from 'vitest';
import { BuiltInUIPart } from '../../../services/parts/parts.service';
import { DesktopUIController } from '../ui-desktop.controller';
import { createWorkbenchControllerTestBed, workbenchContainers } from './create-workbench-controller-test-bed';

describe('DesktopUIController', () => {
    it.each(workbenchContainers)('mounts and unmounts the workbench in $name', ({ prepare }) => {
        const { options, expected } = prepare();
        const { injector, layout, parts } = createWorkbenchControllerTestBed();
        const createController = () => injector.createInstance(DesktopUIController, options);
        injector.add([DesktopUIController, { useFactory: createController }]);

        const controller = injector.get(DesktopUIController);
        const host = layout.rootContainerElement!;
        const content = layout.getContentElement();
        if (typeof expected === 'string') {
            expect(host.id).toBe(expected);
        } else {
            expect(host).toBe(expected);
        }
        expect(host.contains(content)).toBe(true);
        expect(parts.getComponents(BuiltInUIPart.TOOLBAR).size).toBeGreaterThan(0);

        controller.dispose();
        expect(host.contains(content)).toBe(false);
    });

    it('unmounts the workbench once when Univer starts disposing', () => {
        const { injector, layout, lifecycle, unmount } = createWorkbenchControllerTestBed();
        const createController = () => injector.createInstance(DesktopUIController, {});
        injector.add([DesktopUIController, { useFactory: createController }]);

        const controller = injector.get(DesktopUIController);
        const host = layout.rootContainerElement!;
        const content = layout.getContentElement();
        expect(host.contains(content)).toBe(true);

        lifecycle.dispose();
        expect(host.contains(content)).toBe(false);
        controller.dispose();
        expect(unmount).toHaveBeenCalledExactlyOnceWith(host);
    });
});
