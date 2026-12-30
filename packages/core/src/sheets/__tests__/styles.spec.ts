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
import type { IStyleData } from '../../types/interfaces/i-style-data';
import { Styles } from '../styles';

describe('Styles', () => {
    it('reads inline and registered styles without changing their references', () => {
        const styles = new Styles({
            1: { fs: 12 },
            2: { fs: 14 },
        });

        const inline = { fs: 16 };
        expect(styles.getStyleByCell({ s: '1', interceptorStyle: { bl: 1 } })).toEqual({ fs: 12, bl: 1 });
        expect(styles.get('1')).toEqual({ fs: 12 });
        expect(styles.getStyleByCell({ s: inline })).toBe(inline);
        expect(styles.setValue(null)).toBeUndefined();
        const id = styles.setValue(inline)!;
        expect(styles.setValue({ fs: 16 })).toBe(id);
        expect(styles.get(id)).toBe(inline);
        const entries: string[] = [];
        styles.each(([key]) => entries.push(key));
        expect(entries).toEqual(expect.arrayContaining(['1', '2', id]));
        expect(styles.toJSON()).toEqual({ 1: { fs: 12 }, 2: { fs: 14 }, [id]: inline });
    });

    it('detaches a replaced alias and never returns a deleted or repurposed ID', () => {
        const styles = new Styles({ title: { fs: 12 }, header: { fs: 12 } });
        expect(styles.setValue({ fs: 12 })).toBe('header');
        styles.addCustomStyle('header', { fs: 18 });
        expect(styles.setValue({ fs: 12 })).toBe('title');
        styles.remove('title');
        styles.remove('title');
        expect(styles.search({ fs: 12 }, '')).toBe('-1');
        expect(styles.setValue({ fs: 18 })).toBe('header');
        const id = styles.setValue({ fs: 12 })!;
        expect(styles.get(id)).toEqual({ fs: 12 });
    });

    it('resolves legacy queries by value even with stale keys and preserves forced additions', () => {
        const data = { fs: 12 };
        const styles = new Styles({ old: data });
        const staleKey = JSON.stringify(data);
        expect(styles.search({ fs: 18 }, staleKey)).toBe('-1');
        const added = { fs: 12 };
        const id = styles.add(added, 'stale');
        expect(id).not.toBe('old');
        expect(styles.get(id)).toBe(added);
        expect(styles.search(data, staleKey)).toBe(id);
        styles.remove(id);
        expect(styles.setValue(added)).toBe('old');
        expect(styles.get('old')).toBe(data);
    });

    it('distinguishes the legacy miss sentinel from a registered ID and skips empty slots', () => {
        const styles = new Styles({ '-1': { fs: 12 }, empty: null, missing: undefined });
        expect(styles.setValue({ fs: 12 })).toBe('-1');
        expect(styles.toJSON()).toEqual({ '-1': { fs: 12 }, empty: null, missing: undefined });
    });

    it('keeps a filled placeholder in dictionary order when resolving aliases before and after reload', () => {
        const styles = new Styles({ title: null, header: { bl: 1, fs: 12 } });
        styles.addCustomStyle('title', { bl: 1, fs: 12 });
        const reopened = new Styles(JSON.parse(JSON.stringify(styles.toJSON())));

        for (const current of [styles, reopened]) {
            const id = current.setValue({ fs: 12, bl: 1 });
            current.addCustomStyle('title', { fs: 18 });
            expect(current.get(id)?.fs).toBe(18);
        }
    });

    it('prefers the most recent matching key order, then the first equivalent dictionary entry', () => {
        const first = { fs: 12, bg: { rgb: '#112233', th: 1 } };
        const other = { bg: { th: 1, rgb: '#112233' }, fs: 12 };
        const styles = new Styles({ first, other, last: first });
        expect(styles.setValue(first)).toBe('last');
        expect(styles.setValue(other)).toBe('other');
        expect(styles.setValue({ fs: 12, bg: other.bg })).toBe('first');
        const withEmptyFields = { ff: undefined, fs: 12, bg: { rgb: '#112233', th: 1 }, ht: undefined };
        expect(styles.findStyleId(withEmptyFields)).toBe('last');
        styles.addCustomStyle('first', first);
        expect(styles.setValue(first)).toBe('first');
        styles.remove('first');
        expect(styles.setValue(first)).toBe('last');
    });

    it('resolves reordered declarations without reading every alias of the same field order', () => {
        let reads = 0;
        const styles = new Styles();
        const ids = Array.from({ length: 1000 }, (_, i) => `alias${i}`);
        for (const id of ids) {
            styles.addCustomStyle(id, {
                get fs() {
                    reads++;
                    return 12;
                },
                bl: 1,
            });
        }

        reads = 0;
        expect(styles.findStyleId({ bl: 1, fs: 12 })).toBe('alias0');
        expect(reads).toBeLessThan(ids.length);
        styles.remove('alias500');
        styles.remove('alias999');
        styles.remove('alias0');
        expect(styles.setValue({ fs: 12, bl: 1 })).toBe('alias998');
        expect(styles.setValue({ bl: 1, fs: 12 })).toBe('alias1');
        for (const id of ids) styles.remove(id);
        expect(styles.findStyleId({ fs: 12, bl: 1 })).toBeUndefined();
    });

    it('keeps dictionary order separate from registration order for numeric and replaced aliases', () => {
        const data = { fs: 12, bg: { th: 1, rgb: '#112233' } };
        const reordered = { bg: data.bg, fs: 12 };
        const fallback = { fs: 12, bg: { rgb: '#112233', th: 1 } };
        const styles = new Styles({ title: data, header: data });
        styles.addCustomStyle('7', reordered);
        styles.addCustomStyle('2', data);
        styles.addCustomStyle('title', data);
        expect(styles.findStyleId(data)).toBe('title');
        expect(styles.findStyleId(fallback)).toBe('2');
        styles.addCustomStyle('2', { fs: 18 });
        expect(styles.findStyleId(fallback)).toBe('7');
        styles.remove('7');
        expect(styles.findStyleId(fallback)).toBe('title');
        styles.remove('title');
        expect(styles.findStyleId(data)).toBe('header');
    });

    it('keeps distinct declarations separate and matches nested extensions by value', () => {
        const extra = { fs: 12, metadata: { categories: ['a', 'b'], number: 0 } };
        const styles = new Styles({ extra });
        const reordered = { metadata: { number: 0, categories: ['a', 'b'] }, fs: 12, bl: undefined };
        expect(styles.setValue(reordered)).toBe('extra');
        const reversed = { ...extra, metadata: { categories: ['b', 'a'], number: 0 } };
        const cases: IStyleData[] = [
            {},
            { bl: 0 },
            { bg: null },
            { bg: {} },
            { bg: { th: 0 } },
            { bg: { rgb: '#000000' } },
            { n: { pattern: 'General' } },
            { pd: { l: 0 } },
            { fs: 12 },
            reversed,
            { bd: { t: { s: 1, cl: { rgb: '#000000' } } } },
            { bd: { b: { s: 1, cl: { rgb: '#000000' } } } },
        ];
        for (const data of cases) {
            const id = styles.setValue(data)!;
            expect(styles.get(id)).toBe(data);
            expect(styles.setValue({ ...data })).toBe(id);
        }
    });

    it('keeps the old binding if preparing a replacement fails', () => {
        const styles = new Styles({ title: { fs: 12 } });
        const invalid = {
            get fs(): number {
                throw new Error('unreadable size');
            },
        };
        expect(() => styles.addCustomStyle('title', invalid)).toThrow('unreadable size');
        expect(styles.get('title')).toEqual({ fs: 12 });
        expect(styles.setValue({ fs: 12 })).toBe('title');
    });

    it('does not publish a binding if the caller-owned dictionary rejects a write', () => {
        const styles = new Styles(Object.freeze({ title: { fs: 12 } }));
        expect(() => styles.addCustomStyle('title', { fs: 14 })).toThrow();
        expect(styles.findStyleId({ fs: 14 })).toBeUndefined();
        expect(styles.findStyleId({ fs: 12 })).toBe('title');
    });

    it('compares actual declarations when different extensions or components hash alike', () => {
        const a = { fs: 12, custom: { flag: false } };
        const b = { fs: 12, custom: { flag: 0 } };
        const styles = new Styles({ a, b, cleared: { bd: null }, empty: { bd: {} } });
        expect(styles.setValue({ ...a })).toBe('a');
        expect(styles.setValue({ ...b })).toBe('b');
        expect(styles.setValue({ bd: null })).toBe('cleared');
        expect(styles.setValue({ bd: {} })).toBe('empty');
        styles.remove('a');
        expect(styles.findStyleId(a)).toBeUndefined();
        expect(styles.findStyleId(b)).toBe('b');

        // These fractional values differ below the precision of the numeric hash.
        const font = { fs: 12.000001, pd: { l: 1 } };
        const layout = { fs: 12, pd: { l: 1.000001 } };
        styles.addCustomStyle('base', { fs: 12, pd: { l: 1 } });
        styles.addCustomStyle('font', font);
        styles.addCustomStyle('layout', layout);
        expect(styles.findStyleId({ pd: { l: 1 }, fs: 12 })).toBe('base');
        expect(styles.findStyleId({ ...font, bl: undefined })).toBe('font');
        expect(styles.findStyleId({ ...layout, ht: undefined })).toBe('layout');
    });

    it('looks up early definitions and misses without reading unrelated entries after initialization', () => {
        const definitions: Record<string, IStyleData> = {};
        for (let i = 0; i <= 100_000; i++) {
            definitions[`s${i}`] = { fs: 12, bg: { rgb: `#${i.toString(16).padStart(6, '0')}` } };
        }
        const styles = new Styles(definitions);
        Object.defineProperty(definitions, 's1', {
            get() {
                throw new Error('unrelated definition');
            },
        });
        expect(styles.setValue({ bg: { rgb: '#000000' }, fs: 12 })).toBe('s0');
        expect(styles.setValue({ fs: 13 })).toBeDefined();
    });
});
