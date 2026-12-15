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
import { createUniverError, UniverError, UniverErrorCode } from '../univer-error';

describe('SDK error navigation', () => {
    it('keeps dynamic arguments literal and out of the documentation link', () => {
        const id = 'private/$&?name={0}#selection';
        const error = new UniverError(UniverErrorCode.COMMAND_NOT_REGISTERED, id);
        expect(error.message).toBe(`[U2001] [CommandService]: command "${id}" is not registered.\nhttps://docs.univer.ai/errors/2001`);
        expect(error.docsUrl).toBe('https://docs.univer.ai/errors/2001');
    });

    it('preserves the native error class and separates plugin detail from the rendered diagnostic', () => {
        const error = createUniverError(RangeError, UniverErrorCode.INVALID_PLUGIN_OPTION, 'Invalid textLineGap');
        expect(error).toBeInstanceOf(RangeError);
        expect(error.detail).toBe('Invalid textLineGap');
        expect(error.message).toBe('[U1010] Invalid textLineGap\nhttps://docs.univer.ai/errors/1010');
    });
});
