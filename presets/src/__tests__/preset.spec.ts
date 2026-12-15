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

import type { Injector } from '@univerjs/core';
import { Plugin, UniverErrorCode, UniverInstanceType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { createUniver } from '../preset';

class ExamplePlugin extends Plugin {
    static override pluginName = 'example-$&-{0}?private#value';
    static override type = UniverInstanceType.UNIVER_SHEET;
    protected override _injector: Injector;
}

describe('createUniver', () => {
    it('reports the same diagnostic for explicit duplicates before and after preset initialization', () => {
        const presets = [{ plugins: [ExamplePlugin] }];
        const failure = expect.objectContaining({
            code: UniverErrorCode.PLUGIN_ALREADY_REGISTERED,
            docsUrl: 'https://docs.univer.ai/errors/1001',
            message: expect.stringContaining(`"${ExamplePlugin.pluginName}"`),
        });

        expect(() => createUniver({ presets, plugins: [ExamplePlugin] })).toThrow(failure);
        const { univer } = createUniver({ presets });
        try {
            expect(() => univer.registerPlugin(ExamplePlugin)).toThrow(failure);
        } finally {
            univer.dispose();
        }
    });
});
