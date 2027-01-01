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

import type { Nullable } from '../shared/types';
import type { IStyleData, StyleKey } from '../types/interfaces/i-style-data';
import { hashAlgorithm } from '../shared/hash-algorithm';
import { equalStyleValue, hashStyleValue, StyleComponentPool } from './style-component';

const GROUPS: Record<StyleKey, 'font' | 'fill' | 'border' | 'numFmt' | 'layout'> = {
    ff: 'font',
    eastAsiaFontFamily: 'font',
    fs: 'font',
    it: 'font',
    bl: 'font',
    ul: 'font',
    bbl: 'font',
    st: 'font',
    ol: 'font',
    cl: 'font',
    va: 'font',
    bg: 'fill',
    bd: 'border',
    n: 'numFmt',
    ht: 'layout',
    vt: 'layout',
    tb: 'layout',
    td: 'layout',
    tr: 'layout',
    pd: 'layout',
    stf: 'layout',
};

const FIELDS = Object.fromEntries(
    Object.entries(GROUPS).map(([key, group]) => [key, { group, hash: hashAlgorithm(key) }])
);
const FONT_FIELDS = Object.keys(GROUPS).filter((key) => GROUPS[key as StyleKey] === 'font');
const LAYOUT_FIELDS = Object.keys(GROUPS).filter((key) => GROUPS[key as StyleKey] === 'layout');

interface IStyleKey {
    font: number;
    fill: number;
    border: number;
    numFmt: number;
    layout: number;
    hasExtensions: boolean;
    hash: number;
}

// A fill-only combination is completely described by its fill ID. Avoid allocating
// a five-field object for every distinct color in a gradient or heat map.
type StyleKeyValue = IStyleKey | number;

function bucketKey(key: StyleKeyValue): number {
    return typeof key === 'number' ? key : key.hash;
}

interface IStyleBinding {
    id: string;
    order: number;
    key: StyleKeyValue;
    aliases?: StyleAliases;
    newer?: IStyleBinding;
    older?: IStyleBinding;
}

// Allocate links only for duplicate buckets. An alias list represents one declaration
// including its field order, so a lookup only needs to inspect the newest member.
class StyleAliases {
    private _first: IStyleBinding | undefined;
    private _ordered = true;

    constructor(public latest: IStyleBinding) {
        this._first = latest;
    }

    get first(): IStyleBinding {
        if (this._first) return this._first;
        // Replacing an existing ID can put registration and dictionary order out of sync.
        let first = this.latest;
        for (let item = first.older; item; item = item.older) {
            if (item.order < first.order) first = item;
        }
        this._first = first;
        return first;
    }

    add(binding: IStyleBinding): void {
        if (binding.order < this.latest.order) this._ordered = false;
        if (this._first && binding.order < this._first.order) this._first = binding;
        binding.older = this.latest;
        this.latest.newer = binding;
        this.latest = binding;
    }

    remove(binding: IStyleBinding): void {
        if (binding.newer) binding.newer.older = binding.older;
        if (binding.older) binding.older.newer = binding.newer;
        if (this.latest === binding && binding.older) this.latest = binding.older;
        if (this._first === binding) this._first = this._ordered ? binding.newer : undefined;
    }
}

type StyleBucket = IStyleBinding | StyleAliases[];

// Integer keys precede other keys in the original dictionary, even when added later.
function dictionaryOrder(id: string, position: number): number {
    const first = id.charCodeAt(0);
    if (first < 48 || first > 57) return position;
    const index = Number(id);
    if (index >>> 0 === index && index < 0xFFFFFFFF && String(index) === id) return index - 0xFFFFFFFF;
    return position;
}

/** Runtime reverse lookup. All IDs and component values are scoped to one Styles instance. */
export class StyleIndex {
    private readonly _font = new StyleComponentPool();
    private readonly _fill = new StyleComponentPool();
    private readonly _border = new StyleComponentPool();
    private readonly _numFmt = new StyleComponentPool();
    private readonly _layout = new StyleComponentPool();

    private readonly _buckets = new Map<number, StyleBucket>();
    // Empty slots reserve their dictionary position without participating in lookups.
    private readonly _bindings = new Map<string, IStyleBinding | number>();
    private _position = 0;

    constructor(private readonly _styles: Record<string, Nullable<IStyleData>>) {
        for (const id in _styles) {
            if (!Object.prototype.hasOwnProperty.call(_styles, id)) continue;
            const data = _styles[id];
            if (data == null) {
                this._bindings.set(id, dictionaryOrder(id, this._position++));
            } else {
                this._register(id, data, true);
            }
        }
    }

    find(data: IStyleData): string | undefined {
        const key = this._resolve(data, false);
        if (key === undefined) return;
        const bucket = this._buckets.get(bucketKey(key));
        if (!bucket) return;
        if (!Array.isArray(bucket)) return this._matches(bucket, key, data) ? bucket.id : undefined;

        let first: IStyleBinding | undefined;
        for (const aliases of bucket) {
            const item = aliases.latest;
            if (!this._matches(item, key, data)) continue;
            if (equalStyleValue(this._styles[item.id], data, true)) return item.id;
            if (!first || aliases.first.order < first.order) first = aliases.first;
        }
        return first?.id;
    }

    set(id: string, data: IStyleData): void {
        this._register(id, data, false);
    }

    private _register(id: string, data: IStyleData, initializing: boolean): void {
        const key = this._resolve(data, true)!;
        const hash = bucketKey(key);
        const bucket = this._buckets.get(hash);
        const old = initializing ? undefined : this._bindings.get(id);
        const previousOrder = typeof old === 'number' ? old : old?.order;
        const order = previousOrder ?? dictionaryOrder(id, this._position++);

        // When the ID owns its bucket outright, replacing it needs no alias list.
        let shared = key;
        let match: StyleAliases | undefined;
        let groups: StyleAliases[] | undefined;
        if (bucket && bucket !== old) {
            groups = Array.isArray(bucket) ? bucket : [new StyleAliases(bucket)];
            for (const aliases of groups) {
                const item = aliases.latest;
                if (!this._matches(item, key, data)) continue;
                shared = item.key;
                if (equalStyleValue(this._styles[item.id], data, true)) {
                    match = aliases;
                    break;
                }
            }
        }
        // Prepare the key first. A rejected dictionary write must leave the old lookup intact.
        if (!initializing) {
            if (id === '__proto__') {
                Object.defineProperty(this._styles, id, { value: data, writable: true, configurable: true, enumerable: true });
            } else {
                this._styles[id] = data;
            }
        }
        let binding: IStyleBinding;
        if (groups && bucket) {
            binding = { id, order, key: shared, aliases: match, older: undefined, newer: undefined };
            if (!Array.isArray(bucket)) {
                bucket.aliases = groups[0];
                this._buckets.set(hash, groups);
            }
            if (match) {
                match.add(binding);
            } else {
                binding.aliases = new StyleAliases(binding);
                groups.push(binding.aliases);
            }
        } else {
            binding = { id, order, key };
            this._buckets.set(hash, binding);
        }
        if (old && old !== bucket && typeof old !== 'number') this._unlink(old);
        this._bindings.set(id, binding);
    }

    remove(id: string): void {
        const binding = this._bindings.get(id);
        if (!binding || typeof binding === 'number') return;
        this._unlink(binding);
        this._bindings.delete(id);
    }

    private _unlink(binding: IStyleBinding): void {
        const hash = bucketKey(binding.key);
        const bucket = this._buckets.get(hash);
        if (!Array.isArray(bucket)) {
            this._buckets.delete(hash);
            return;
        }

        const aliases = binding.aliases!;
        if (binding.newer || binding.older) {
            aliases.remove(binding);
        } else {
            bucket.splice(bucket.indexOf(aliases), 1);
        }
        if (bucket.length === 1 && !bucket[0].latest.older) {
            const last = bucket[0].latest;
            last.aliases = undefined;
            this._buckets.set(hash, last);
        }
    }

    private _matches(item: IStyleBinding, key: StyleKeyValue, data: IStyleData): boolean {
        const other = item.key;
        if (typeof key === 'number' || typeof other === 'number') return key === other;
        return key.font === other.font && key.fill === other.fill && key.border === other.border &&
            key.numFmt === other.numFmt && key.layout === other.layout &&
            key.hasExtensions === other.hasExtensions &&
            (!key.hasExtensions || equalStyleValue(this._styles[item.id], data));
    }

    private _resolve(data: IStyleData, register: boolean): StyleKeyValue | undefined {
        let fontHash = 0;
        let fontCount = 0;
        let layoutHash = 0;
        let layoutCount = 0;
        let fill = 0;
        let border = 0;
        let numFmt = 0;
        let hash = 0;
        let hasExtensions = false;
        for (const field in data) {
            if (!Object.prototype.hasOwnProperty.call(data, field)) continue;
            const key = field as StyleKey;
            const value = data[key];
            if (value === undefined) continue;
            const info = FIELDS[key];
            switch (info?.group) {
                case 'font':
                    fontHash = (fontHash + Math.imul(info.hash ^ hashStyleValue(value), 16777619)) | 0;
                    fontCount++;
                    break;
                case 'layout':
                    layoutHash = (layoutHash + Math.imul(info.hash ^ hashStyleValue(value), 16777619)) | 0;
                    layoutCount++;
                    break;
                case 'fill':
                    fill = this._fill.resolveField(value, 'rgb', register);
                    break;
                case 'border':
                    border = this._border.resolve(value, register);
                    break;
                case 'numFmt':
                    numFmt = this._numFmt.resolveField(value, 'pattern', register);
                    break;
                default:
                    hasExtensions = true;
                    hash = (hash + (hashAlgorithm(field) ^ hashStyleValue(value))) | 0;
            }
        }

        if (fill < 0 || border < 0 || numFmt < 0) return;
        if (!fontCount && !layoutCount && !border && !numFmt && !hasExtensions) return fill;

        const font = this._font.resolveGroup(data, FONT_FIELDS, fontHash, fontCount, register);
        if (font < 0) return;
        const layout = this._layout.resolveGroup(data, LAYOUT_FIELDS, layoutHash, layoutCount, register);
        if (layout < 0) return;

        hash = Math.imul(hash ^ font, 16777619);
        hash = Math.imul(hash ^ fill, 16777619);
        hash = Math.imul(hash ^ border, 16777619);
        hash = Math.imul(hash ^ numFmt, 16777619);
        hash = Math.imul(hash ^ layout, 16777619);
        return { font, fill, border, numFmt, layout, hasExtensions, hash };
    }
}
