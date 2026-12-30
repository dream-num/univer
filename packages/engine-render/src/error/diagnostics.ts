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

import type { TErrorModules } from '@univerjs/core';
import { UniverError } from '@univerjs/core';

const groups = {
    EngineRender: {
        ContainerMissing: {
            code: 'U11501',
            action: 'fail',
            summary: 'Render container is missing.',
            format: (operation: 'subscribe to rect changes' | 'unmount') =>
                `[Engine]: cannot ${operation} when container is not set!`,
        },
        HyphenationPatternMissing: {
            code: 'U11502',
            action: 'fail',
            summary: 'Hyphenation patterns are missing.',
            format: (lang: string) =>
                `Language pattern not found for ${lang}, please load pattern before hyphenating`,
        },
        InvalidAppliedPageCount: {
            code: 'U11503',
            action: 'fail',
            summary: 'Invalid applied page count.',
            format: () => 'Document layout option "appliedPageCount" must be a non-negative safe integer.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidLayoutPublicationLimit: {
            code: 'U11504',
            action: 'fail',
            summary: 'Invalid layout publication limit.',
            format: (field: string) =>
                `Document layout publication limit "${field}" must be a positive safe integer.`,
            createError: (message: string) => new RangeError(message),
        },
        InvalidRenderDependency: {
            code: 'U11505',
            action: 'fail',
            summary: 'Invalid render unit dependency.',
            format: () => '[RenderUnit]: render dependency could only be an class!',
        },
        PrimaryRendererMissing: {
            code: 'U11506',
            action: 'fail',
            summary: 'Cannot create a secondary renderer.',
            format: () => 'A secondary renderer requires an existing primary renderer and a unique render ID.',
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
