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

import { hashAlgorithm } from '../shared/hash-algorithm';
import { Tools } from '../shared/tools';

type Fields = Record<string, unknown>;

/** Object field order only breaks ties between equivalent external IDs. */
export function equalStyleValue(a: unknown, b: unknown, ordered = false): boolean {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a)) {
        if (!Array.isArray(b) || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (!equalStyleValue(a[i], b[i], ordered)) return false;
        }
        return true;
    }
    if (Array.isArray(b)) return false;

    const left = a as Fields;
    const right = b as Fields;
    return ordered ? equalOrderedFields(left, right) : equalFields(left, right);
}

function equalOrderedFields(left: Fields, right: Fields): boolean {
    const keys = Object.keys(right);
    let index = 0;
    for (const key in left) {
        if (!Object.prototype.hasOwnProperty.call(left, key) || left[key] === undefined) continue;
        while (index < keys.length && right[keys[index]] === undefined) index++;
        if (keys[index] !== key || !equalStyleValue(left[key], right[key], true)) return false;
        index++;
    }
    while (index < keys.length && right[keys[index]] === undefined) index++;
    return index === keys.length;
}

function equalFields(left: Fields, right: Fields): boolean {
    // The usual lookup avoids allocating key arrays and treats undefined as absent.
    let count = 0;
    for (const key in left) {
        if (!Object.prototype.hasOwnProperty.call(left, key) || left[key] === undefined) continue;
        if (!Object.prototype.hasOwnProperty.call(right, key)) return false;
        if (left[key] !== right[key] && !equalStyleValue(left[key], right[key])) return false;
        count++;
    }
    for (const key in right) {
        if (Object.prototype.hasOwnProperty.call(right, key) && right[key] !== undefined) count--;
    }
    return count === 0;
}

export function hashStyleValue(value: unknown): number {
    if (typeof value === 'string') return hashAlgorithm(value);
    if (typeof value === 'number') return Math.imul(value, 31) ^ Math.imul(value * 65536, 17);
    if (value === null || typeof value !== 'object') return Number(value) | 0;

    let hash = 0;
    if (Array.isArray(value)) {
        for (const item of value) {
            hash = Math.imul(hash, 31) + hashStyleValue(item) | 0;
        }
        return hash;
    }

    // Mix each key with its value before adding, so object key order is irrelevant.
    const fields = value as Fields;
    for (const key in fields) {
        if (!Object.prototype.hasOwnProperty.call(fields, key) || fields[key] === undefined) continue;
        hash = (hash + Math.imul(hashAlgorithm(key) ^ hashStyleValue(fields[key]), 16777619)) | 0;
    }
    return hash;
}

// The stored component contains exactly its own declared fields. The count also
// rejects a strict subset that happens to share its hash with the incoming group.
function matchesGroup(stored: Fields, data: Fields, count: number): boolean {
    let matched = 0;
    for (const key in stored) {
        const value = stored[key];
        if (!Object.prototype.hasOwnProperty.call(data, key)) return false;
        if (value !== data[key] && !equalStyleValue(value, data[key])) return false;
        matched++;
    }
    return matched === count;
}

/** Per-instance, append-only. Zero represents an undeclared component. */
export class StyleComponentPool {
    private readonly _values: unknown[] = [undefined];
    private readonly _ids = new Map<number | string, number | number[]>();

    /** Common RGB fills and number patterns have an exact key and need no cloned object. */
    resolveField(value: unknown, field: string, register: boolean): number {
        if (value == null || typeof value !== 'object') return this.resolve(value, register);
        const fields = value as Fields;
        const key = fields[field];
        if (typeof key !== 'string') return this.resolve(value, register);
        for (const name in fields) {
            if (name !== field && fields[name] !== undefined) return this.resolve(value, register);
        }
        const id = this._ids.get(key);
        if (typeof id === 'number') return id;
        if (!register) return -1;
        const newId = this._values.push(key) - 1;
        this._ids.set(key, newId);
        return newId;
    }

    /** Match a font or layout in place. Only a new component needs a projected copy. */
    resolveGroup(data: object, fields: readonly string[], hash: number, count: number, register: boolean): number {
        if (!count) return 0;
        const ids = this._ids.get(hash);
        const style = data as Fields;
        if (typeof ids === 'number') {
            if (matchesGroup(this._values[ids] as Fields, style, count)) return ids;
        } else if (ids) {
            for (const id of ids) {
                if (matchesGroup(this._values[id] as Fields, style, count)) return id;
            }
        }
        if (!register) return -1;
        const group: Fields = {};
        for (const key of fields) {
            if (Object.prototype.propertyIsEnumerable.call(style, key) && style[key] !== undefined) {
                group[key] = Tools.deepClone(style[key]);
            }
        }
        return this._add(group, hash, ids);
    }

    resolve(value: unknown, register: boolean): number {
        if (value === undefined) return 0;
        const hash = hashStyleValue(value);
        const ids = this._ids.get(hash);
        if (typeof ids === 'number') {
            if (equalStyleValue(this._values[ids], value)) return ids;
        } else if (ids) {
            for (const id of ids) {
                if (equalStyleValue(this._values[id], value)) return id;
            }
        }
        if (!register) return -1;

        return this._add(Tools.deepClone(value), hash, ids);
    }

    private _add(value: unknown, hash: number, ids: number | number[] | undefined): number {
        const id = this._values.push(value) - 1;
        if (ids === undefined) {
            this._ids.set(hash, id);
        } else if (typeof ids === 'number') {
            this._ids.set(hash, [ids, id]);
        } else {
            ids.push(id);
        }
        return id;
    }
}
