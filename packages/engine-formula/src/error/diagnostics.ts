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
import type { IFunctionNames } from '../basics/function';

const groups = {
    EngineFormula: {
        ExternalReferenceIdentityMissing: {
            code: 'U11601',
            action: 'fail',
            summary: 'External reference has no document ID.',
            format: () => 'Formula reference authoring requires stable Host and Source Unit IDs.',
        },
        FactoryMissing: {
            code: 'U11602',
            action: 'fail',
            summary: 'Formula function factory is missing.',
            format: (name: IFunctionNames) => `No factory registered for function: ${name}`,
        },
        FactoryNameMismatch: {
            code: 'U11603',
            action: 'fail',
            summary: 'Formula factory name mismatch.',
            format: (name: IFunctionNames) => `Function factory name mismatch: ${name}`,
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
