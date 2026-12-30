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

// FIPS 180-4, sections 4.2 and 5.3. Round constants use the fractional bits of
// prime cube roots. The initial state uses the fractional bits of square roots.
// SHA-256 uses the high halves of the first 64 SHA-512 constants.
const ROUND_HIGH = [
    0x428A2F98,
    0x71374491,
    0xB5C0FBCF,
    0xE9B5DBA5,
    0x3956C25B,
    0x59F111F1,
    0x923F82A4,
    0xAB1C5ED5,
    0xD807AA98,
    0x12835B01,
    0x243185BE,
    0x550C7DC3,
    0x72BE5D74,
    0x80DEB1FE,
    0x9BDC06A7,
    0xC19BF174,
    0xE49B69C1,
    0xEFBE4786,
    0x0FC19DC6,
    0x240CA1CC,
    0x2DE92C6F,
    0x4A7484AA,
    0x5CB0A9DC,
    0x76F988DA,
    0x983E5152,
    0xA831C66D,
    0xB00327C8,
    0xBF597FC7,
    0xC6E00BF3,
    0xD5A79147,
    0x06CA6351,
    0x14292967,
    0x27B70A85,
    0x2E1B2138,
    0x4D2C6DFC,
    0x53380D13,
    0x650A7354,
    0x766A0ABB,
    0x81C2C92E,
    0x92722C85,
    0xA2BFE8A1,
    0xA81A664B,
    0xC24B8B70,
    0xC76C51A3,
    0xD192E819,
    0xD6990624,
    0xF40E3585,
    0x106AA070,
    0x19A4C116,
    0x1E376C08,
    0x2748774C,
    0x34B0BCB5,
    0x391C0CB3,
    0x4ED8AA4A,
    0x5B9CCA4F,
    0x682E6FF3,
    0x748F82EE,
    0x78A5636F,
    0x84C87814,
    0x8CC70208,
    0x90BEFFFA,
    0xA4506CEB,
    0xBEF9A3F7,
    0xC67178F2,
    0xCA273ECE,
    0xD186B8C7,
    0xEADA7DD6,
    0xF57D4F7F,
    0x06F067AA,
    0x0A637DC5,
    0x113F9804,
    0x1B710B35,
    0x28DB77F5,
    0x32CAAB7B,
    0x3C9EBE0A,
    0x431D67C4,
    0x4CC5D4BE,
    0x597F299C,
    0x5FCB6FAB,
    0x6C44198C,
];

const ROUND_LOW = [
    0xD728AE22,
    0x23EF65CD,
    0xEC4D3B2F,
    0x8189DBBC,
    0xF348B538,
    0xB605D019,
    0xAF194F9B,
    0xDA6D8118,
    0xA3030242,
    0x45706FBE,
    0x4EE4B28C,
    0xD5FFB4E2,
    0xF27B896F,
    0x3B1696B1,
    0x25C71235,
    0xCF692694,
    0x9EF14AD2,
    0x384F25E3,
    0x8B8CD5B5,
    0x77AC9C65,
    0x592B0275,
    0x6EA6E483,
    0xBD41FBD4,
    0x831153B5,
    0xEE66DFAB,
    0x2DB43210,
    0x98FB213F,
    0xBEEF0EE4,
    0x3DA88FC2,
    0x930AA725,
    0xE003826F,
    0x0A0E6E70,
    0x46D22FFC,
    0x5C26C926,
    0x5AC42AED,
    0x9D95B3DF,
    0x8BAF63DE,
    0x3C77B2A8,
    0x47EDAEE6,
    0x1482353B,
    0x4CF10364,
    0xBC423001,
    0xD0F89791,
    0x0654BE30,
    0xD6EF5218,
    0x5565A910,
    0x5771202A,
    0x32BBD1B8,
    0xB8D2D0C8,
    0x5141AB53,
    0xDF8EEB99,
    0xE19B48A8,
    0xC5C95A63,
    0xE3418ACB,
    0x7763E373,
    0xD6B2B8A3,
    0x5DEFB2FC,
    0x43172F60,
    0xA1F0AB72,
    0x1A6439EC,
    0x23631E28,
    0xDE82BDE9,
    0xB2C67915,
    0xE372532B,
    0xEA26619C,
    0x21C0C207,
    0xCDE0EB1E,
    0xEE6ED178,
    0x72176FBA,
    0xA2C898A6,
    0xBEF90DAE,
    0x131C471B,
    0x23047D84,
    0x40C72493,
    0x15C9BEBC,
    0x9C100D4C,
    0xCB3E42B6,
    0xFC657E2A,
    0x3AD6FAEC,
    0x4A475817,
];

const INITIAL_HIGH = [0x6A09E667, 0xBB67AE85, 0x3C6EF372, 0xA54FF53A, 0x510E527F, 0x9B05688C, 0x1F83D9AB, 0x5BE0CD19];
const INITIAL_LOW = [0xF3BCC908, 0x84CAA73B, 0xFE94F82B, 0x5F1D36F1, 0xADE682D1, 0x2B3E6C1F, 0xFB41BD6B, 0x137E2179];
const UINT32_RANGE = 0x100000000;

// Only copy the tail. Padding and the big-endian bit length can span two blocks.
function forEachBlock(input: Uint8Array, blockSize: 64 | 128, compress: (view: DataView, offset: number) => void) {
    const data = new DataView(input.buffer, input.byteOffset, input.byteLength);
    const remainder = input.byteLength % blockSize;
    const end = input.byteLength - remainder;
    for (let offset = 0; offset < end; offset += blockSize) {
        compress(data, offset);
    }

    const lengthBytes = blockSize / 8;
    const tail = new Uint8Array(remainder + 1 + lengthBytes <= blockSize ? blockSize : 2 * blockSize);
    tail.set(input.subarray(end));
    tail[remainder] = 0x80;
    const padded = new DataView(tail.buffer);
    // The bit length of a JS typed array fits in the low 64 bits of either length field.
    const bits = input.byteLength * 8;
    padded.setUint32(tail.length - 8, Math.floor(bits / UINT32_RANGE));
    padded.setUint32(tail.length - 4, bits);
    for (let offset = 0; offset < tail.length; offset += blockSize) {
        compress(padded, offset);
    }
}

function choose(x: number, y: number, z: number): number {
    return (x & y) ^ (~x & z);
}

function majority(x: number, y: number, z: number): number {
    return (x & y) ^ (x & z) ^ (y & z);
}

function rotate32(word: number, count: number): number {
    return (word >>> count) | (word << (32 - count));
}

/** Computes SHA-256 over the supplied byte range, using Web Crypto where available. */
export async function sha256(input: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
    const subtle = globalThis.crypto?.subtle;
    // Web Crypto accepts ArrayBuffer-backed views, excluding shared memory.
    if (subtle && input.buffer instanceof ArrayBuffer) {
        return new Uint8Array(await subtle.digest('SHA-256', input as Uint8Array<ArrayBuffer>));
    }

    const state = new Int32Array(INITIAL_HIGH);
    const words = new Int32Array(64);
    forEachBlock(input, 64, (view, offset) => {
        for (let i = 0; i < 16; i++) {
            words[i] = view.getInt32(offset + i * 4);
        }
        for (let i = 16; i < 64; i++) {
            const x = words[i - 15];
            const y = words[i - 2];
            const s0 = rotate32(x, 7) ^ rotate32(x, 18) ^ (x >>> 3);
            const s1 = rotate32(y, 17) ^ rotate32(y, 19) ^ (y >>> 10);
            words[i] = words[i - 16] + s0 + words[i - 7] + s1;
        }

        let a = state[0];
        let b = state[1];
        let c = state[2];
        let d = state[3];
        let e = state[4];
        let f = state[5];
        let g = state[6];
        let h = state[7];
        for (let i = 0; i < 64; i++) {
            const sum1 = rotate32(e, 6) ^ rotate32(e, 11) ^ rotate32(e, 25);
            const sum0 = rotate32(a, 2) ^ rotate32(a, 13) ^ rotate32(a, 22);
            const t1 = h + sum1 + choose(e, f, g) + (ROUND_HIGH[i] | 0) + words[i];
            const t2 = sum0 + majority(a, b, c);
            h = g;
            g = f;
            f = e;
            e = (d + t1) | 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) | 0;
        }
        state[0] += a;
        state[1] += b;
        state[2] += c;
        state[3] += d;
        state[4] += e;
        state[5] += f;
        state[6] += g;
        state[7] += h;
    });

    const digest = new DataView(new ArrayBuffer(32));
    state.forEach((word, index) => digest.setUint32(index * 4, word));
    return new Uint8Array(digest.buffer);
}

// Operations on each half of a 64-bit word. Swapping halves adds 32 to the rotation.
function rotateHalf(hi: number, lo: number, count: number): number {
    return (hi >>> count) | (lo << (32 - count));
}

function sigma0(hi: number, lo: number): number {
    return rotateHalf(hi, lo, 28) ^ rotateHalf(lo, hi, 2) ^ rotateHalf(lo, hi, 7);
}

function sigma1(hi: number, lo: number): number {
    return rotateHalf(hi, lo, 14) ^ rotateHalf(hi, lo, 18) ^ rotateHalf(lo, hi, 9);
}

/** Computes SHA-512 synchronously for consumers such as signature verification. */
export function sha512(input: Uint8Array): Uint8Array<ArrayBuffer> {
    // Each 64-bit word is a pair of unsigned 32-bit values. Add the low halves
    // as exact JS numbers and carry the overflow into the high halves.
    const high = new Uint32Array(INITIAL_HIGH);
    const low = new Uint32Array(INITIAL_LOW);
    const wordsHigh = new Uint32Array(80);
    const wordsLow = new Uint32Array(80);
    const highState = new Uint32Array(8);
    const lowState = new Uint32Array(8);
    forEachBlock(input, 128, (view, offset) => {
        for (let i = 0; i < 16; i++) {
            wordsHigh[i] = view.getUint32(offset + i * 8);
            wordsLow[i] = view.getUint32(offset + i * 8 + 4);
        }
        for (let i = 16; i < 80; i++) {
            const xh = wordsHigh[i - 15];
            const xl = wordsLow[i - 15];
            const yh = wordsHigh[i - 2];
            const yl = wordsLow[i - 2];
            const s0h = rotateHalf(xh, xl, 1) ^ rotateHalf(xh, xl, 8) ^ (xh >>> 7);
            const s0l = rotateHalf(xl, xh, 1) ^ rotateHalf(xl, xh, 8) ^ rotateHalf(xl, xh, 7);
            const s1h = rotateHalf(yh, yl, 19) ^ rotateHalf(yl, yh, 29) ^ (yh >>> 6);
            const s1l = rotateHalf(yl, yh, 19) ^ rotateHalf(yh, yl, 29) ^ rotateHalf(yl, yh, 6);
            const sum = wordsLow[i - 16] + (s0l >>> 0) + wordsLow[i - 7] + (s1l >>> 0);
            wordsLow[i] = sum;
            wordsHigh[i] = wordsHigh[i - 16] + s0h + wordsHigh[i - 7] + s1h + Math.floor(sum / UINT32_RANGE);
        }

        // The working variables a through h in FIPS 180-4 §6.4.2 occupy slots 0 through 7.
        highState.set(high);
        lowState.set(low);
        for (let i = 0; i < 80; i++) {
            const choiceH = choose(highState[4], highState[5], highState[6]);
            const choiceL = choose(lowState[4], lowState[5], lowState[6]);
            const majorityH = majority(highState[0], highState[1], highState[2]);
            const majorityL = majority(lowState[0], lowState[1], lowState[2]);
            // Keep the full low sum until both a and e have received their carries.
            const t1l = lowState[7] + (sigma1(lowState[4], highState[4]) >>> 0) + (choiceL >>> 0) + ROUND_LOW[i] + wordsLow[i];
            const t1h = highState[7] + sigma1(highState[4], lowState[4]) + choiceH + ROUND_HIGH[i] + wordsHigh[i];
            const al = t1l + (sigma0(lowState[0], highState[0]) >>> 0) + (majorityL >>> 0);
            const ah = t1h + sigma0(highState[0], lowState[0]) + majorityH + Math.floor(al / UINT32_RANGE);
            const el = t1l + lowState[3];
            const eh = t1h + highState[3] + Math.floor(el / UINT32_RANGE);
            for (let j = 7; j > 0; j--) {
                highState[j] = highState[j - 1];
                lowState[j] = lowState[j - 1];
            }
            highState[0] = ah;
            lowState[0] = al;
            highState[4] = eh;
            lowState[4] = el;
        }
        for (let i = 0; i < 8; i++) {
            const sum = low[i] + lowState[i];
            low[i] = sum;
            high[i] += highState[i] + Math.floor(sum / UINT32_RANGE);
        }
    });

    const digest = new DataView(new ArrayBuffer(64));
    for (let i = 0; i < 8; i++) {
        digest.setUint32(i * 8, high[i]);
        digest.setUint32(i * 8 + 4, low[i]);
    }
    return new Uint8Array(digest.buffer);
}
