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

import { BehaviorSubject, Subject } from 'rxjs';
import type { ILanguagePack, ILocales, LanguageValue } from '../../shared/locale';
import { merge } from '../../common/lodash';
import { UniverError, UniverErrorCode } from '../../common/univer-error';
import { Disposable, toDisposable } from '../../shared/lifecycle';
import { LocaleType, normalizeLocaleTag } from '../../types/enum/locale-type';

/**
 * This service provides i18n and timezone / location features to other modules.
 */
export class LocaleService extends Disposable {
    private _currentLocale$ = new BehaviorSubject<string>(LocaleType.ZH_CN);
    readonly currentLocale$ = this._currentLocale$.asObservable();
    private get _currentLocale(): string { return this._currentLocale$.value; }

    private _direction$ = new BehaviorSubject<'ltr' | 'rtl'>('ltr');
    readonly direction$ = this._direction$.asObservable();

    private _locales: ILocales | null = null;

    localeChanged$ = new Subject<string>();

    constructor() {
        super();

        this.disposeWithMe(toDisposable(() => {
            this._locales = null;
            this._currentLocale$.complete();
            this._direction$.complete();
            this.localeChanged$.complete();
        }));
    }

    /**
     * Load more locales after init.
     *
     * @param locales - Locale object
     */
    load(locales: ILocales) {
        const entries = Object.entries(locales).map(([key, pack]) => {
            const tag = normalizeLocaleTag(key);
            return { key, tag, pack, preferred: key === tag };
        });
        // Merge the recommended spelling last. ASCII key order breaks ties between case variants.
        entries.sort((a, b) => {
            if (a.preferred !== b.preferred) return a.preferred ? 1 : -1;
            if (a.key === b.key) return 0;
            return a.key < b.key ? -1 : 1;
        });
        this._locales ??= {};
        for (const { tag, pack } of entries) {
            this._locales[tag] = merge(this._locales[tag] ?? {}, pack);
        }
    }

    /**
     * Translate a key to the current locale
     *
     * @param {string} key the key to translate
     * @param {string[]} args optional arguments to replace in the translated string
     * @returns {string} the translated string
     *
     * @example
     * const locales = {
     *   [LocaleType.EN_US]: {
     *     foo: {
     *       bar: 'Hello'
     *    }
     * }
     * t('foo.bar') => 'Hello'
     *
     * @example
     * const locales = {
     *   [LocaleType.EN_US]: {
     *     foo: {
     *       bar: 'Hello {0}'
     *    }
     * }
     * t('foo.bar', 'World') => 'Hello World'
     */
    t = <TKey extends string = string>(key: TKey, ...args: string[]): string => {
        if (!this._locales) throw new UniverError(UniverErrorCode.MISSING_LOCALE, '[LocaleService]: Locale not initialized');

        const keys = key.split('.');
        const resolvedValue = this.resolveKeyPath(this._locales[this._currentLocale], keys);
        if (typeof resolvedValue !== 'string') {
            return key;
        }
        if (!args.length) {
            return resolvedValue;
        }
        if (args.length === 1) {
            return resolvedValue.replace('{0}', () => args[0]);
        }

        // Consume each argument once and scan only the template, so inserted text stays literal.
        const remaining: Array<string | undefined> = args;
        const placeholders = /\{(0|[1-9]\d*)\}/g;
        let result = '';
        let offset = 0;
        for (let match = placeholders.exec(resolvedValue); match; match = placeholders.exec(resolvedValue)) {
            const index = Number(match[1]);
            const value = remaining[index];
            if (value !== undefined) {
                result += resolvedValue.slice(offset, match.index) + value;
                offset = placeholders.lastIndex;
                remaining[index] = undefined;
            }
        }
        return result + resolvedValue.slice(offset);
    };

    setLocale(locale: string) {
        const tag = normalizeLocaleTag(locale);
        this._currentLocale$.next(tag);
        this.localeChanged$.next(tag);
    }

    getLocales() {
        return this._locales?.[this._currentLocale];
    }

    getCurrentLocale() {
        return this._currentLocale;
    }

    setDirection(direction: 'ltr' | 'rtl') {
        this._direction$.next(direction);
    }

    getDirection() {
        return this._direction$.value;
    }

    public resolveKeyPath(obj: ILanguagePack, keys: string[]): LanguageValue | null {
        const currentKey = keys.shift();

        if (currentKey && obj && currentKey in obj) {
            const nextObj = (obj as ILanguagePack)[currentKey];

            if (keys.length > 0 && (typeof nextObj === 'object' || Array.isArray(nextObj))) {
                return this.resolveKeyPath(nextObj as ILanguagePack, keys);
            } else {
                return nextObj;
            }
        }

        return null;
    }
}
