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

// @vitest-environment node

import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sha256, sha512 } from '../sha2';

describe('SHA-2', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('matches the SHA-256 and SHA-512 digests of abc without Web Crypto', async () => {
        vi.stubGlobal('crypto', undefined);

        const input = new TextEncoder().encode('abc');
        expect(Buffer.from(await sha256(input)).toString('hex')).toBe(
            'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
        );
        expect(Buffer.from(sha512(input)).toString('hex')).toBe(
            'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a'
            + '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
        );
    });

    it('hashes only the requested byte range with Web Crypto', async () => {
        const input = new Uint8Array([1, 2, 3, 4]).subarray(1, 3);
        expect(await sha256(input)).toEqual(new Uint8Array(createHash('sha256').update(input).digest()));
    });

    it('propagates a Web Crypto failure during verification', async () => {
        const failure = new Error('Digest failed');
        vi.stubGlobal('crypto', { subtle: { digest: vi.fn().mockRejectedValue(failure) } });
        await expect(sha256(new Uint8Array(1))).rejects.toBe(failure);
    });

    it('matches Node on unaligned data at the padding and block boundaries', async () => {
        vi.stubGlobal('crypto', {});

        const data = Uint8Array.from({ length: 1027 }, (_, i) => i * 137);
        const original = data.slice();
        for (const length of [0, 1, 55, 56, 63, 64, 65, 111, 112, 127, 128, 129, 1023]) {
            const input = data.subarray(3, 3 + length);
            const expected256 = createHash('sha256').update(input).digest();
            const expected512 = createHash('sha512').update(input).digest();
            expect(await sha256(input)).toEqual(new Uint8Array(expected256));
            expect(sha512(input)).toEqual(new Uint8Array(expected512));
        }
        expect(data).toEqual(original);
    });
});
