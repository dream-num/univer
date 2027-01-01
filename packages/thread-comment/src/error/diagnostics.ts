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
    ThreadComment: {
        InvalidReaction: {
            code: 'U12601',
            action: 'fail',
            summary: 'Invalid comment reaction.',
            format: () => 'A comment reaction requires an emoji and a boolean active state.',
            createError: (message: string) => new TypeError(message),
        },
        ReactionTargetRequired: {
            code: 'U12602',
            action: 'fail',
            summary: 'Comment target is missing.',
            format: () => 'A comment reaction target is required.',
            createError: (message: string) => new TypeError(message),
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
