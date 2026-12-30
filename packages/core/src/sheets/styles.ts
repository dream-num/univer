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
import type { IStyleData } from '../types/interfaces/i-style-data';
import type { ICellDataForSheetInterceptor } from './typedef';
import { generateRandomId } from '../shared/random-id';
import { Tools } from '../shared/tools';
import { StyleIndex } from './style-index';

/**
 * Workbook styles. Registered definitions and values returned by get() and toJSON()
 * are shared. Treat them as read-only, including nested colors and borders.
 * Copy changed fields and use setValue() for a variant or addCustomStyle() to replace an ID.
 */
export class Styles {
    private readonly _index: StyleIndex;

    constructor(private readonly _styles: Record<string, Nullable<IStyleData>> = {}) {
        this._index = new StyleIndex(_styles);
    }

    each(
        callback: (
            value: [string, Nullable<IStyleData>],
            index: number,
            array: Array<[string, Nullable<IStyleData>]>
        ) => void
    ) {
        Object.entries(this._styles).forEach(callback);
        return this;
    }

    /** Looks up a complete declaration without registering it. A miss returns undefined. */
    findStyleId(data: IStyleData): string | undefined {
        return this._index.find(data);
    }

    /** Retains the legacy miss sentinel. The serialized argument is ignored. */
    search(data: IStyleData, _styleObject: string): string {
        return this.findStyleId(data) ?? '-1';
    }

    get(id: string | Nullable<IStyleData>): Nullable<IStyleData> {
        if (typeof id !== 'string') return id;
        return this._styles[id];
    }

    /** Always registers a separate ID, even if an equivalent definition exists. */
    add(data: IStyleData, _styleObject?: string): string {
        let id = generateRandomId(6);
        while (Object.prototype.hasOwnProperty.call(this._styles, id)) {
            id = generateRandomId(6);
        }
        this.addCustomStyle(id, data);
        return id;
    }

    /** Reuses an equivalent definition or registers the supplied object as a new style. */
    setValue(data: Nullable<IStyleData>): Nullable<string> {
        if (data == null) return;
        return this.findStyleId(data) ?? this.add(data);
    }

    /** Registers or replaces the definition used by all references to this ID. */
    addCustomStyle(id: string, data: Nullable<IStyleData>): void {
        if (data == null) return;
        this._index.set(id, data);
    }

    remove(id: string): void {
        if (this._styles[id] != null) {
            delete this._styles[id];
            this._index.remove(id);
        }
    }

    toJSON(): Record<string, Nullable<IStyleData>> {
        return this._styles;
    }

    // TODO: this should be `deReuseStyle` to be more accurate.
    getStyleByCell(cell: Nullable<ICellDataForSheetInterceptor>): Nullable<IStyleData> {
        let style;
        if (cell && Tools.isObject(cell.s)) {
            style = cell.s as IStyleData;
        } else {
            style = cell?.s && this.get(cell.s);
        }

        const interceptStyle = cell?.interceptorStyle;

        if (interceptStyle) {
            return {
                ...style,
                ...interceptStyle,
            } as IStyleData;
        }

        return style as IStyleData;
    }
}
