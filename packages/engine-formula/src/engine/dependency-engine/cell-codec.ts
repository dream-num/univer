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

import type { CellId, IDecodedCell } from './types';

/**
 * Encodes unit / sheet / row / column coordinates into compact numeric keys.
 *
 * `CellId` is encoded as:
 * `sheetKey * maxRows * maxCols + row * maxCols + col`.
 */
export class CellCodec {
    readonly maxRows: number;
    readonly maxCols: number;
    readonly sheetSize: number;

    private readonly _sheetKeyById = new Map<string, number>();
    private readonly _sheetIdByKey: Array<{ unitId: string; sheetId: string }> = [];

    constructor(maxRows: number, maxCols: number) {
        this.maxRows = maxRows;
        this.maxCols = maxCols;
        this.sheetSize = maxRows * maxCols;
    }

    reset(): void {
        this._sheetKeyById.clear();
        this._sheetIdByKey.length = 0;
    }

    findCell(unitId: string, sheetId: string, row: number, col: number): CellId | undefined {
        const key = this._sheetKeyById.get(`${unitId}\0${sheetId}`);
        return key === undefined ? undefined : key * this.sheetSize + row * this.maxCols + col;
    }

    encodeCell(unitId: string, sheetId: string, row: number, col: number): CellId {
        return this.encodeSheet(unitId, sheetId) * this.sheetSize + row * this.maxCols + col;
    }

    decodeCell(cell: CellId): IDecodedCell {
        const sheetKey = Math.floor(cell / this.sheetSize);
        const rem = cell - sheetKey * this.sheetSize;
        const row = Math.floor(rem / this.maxCols);
        const col = rem - row * this.maxCols;
        const { unitId, sheetId } = this.decodeSheetKey(sheetKey);
        return { unitId, sheetId, row, col };
    }

    encodeSheet(unitId: string, sheetId: string): number {
        const id = `${unitId}\0${sheetId}`;
        const existing = this._sheetKeyById.get(id);

        if (existing !== undefined) {
            return existing;
        }

        const next = this._sheetIdByKey.length;
        this._sheetKeyById.set(id, next);
        this._sheetIdByKey.push({ unitId, sheetId });
        return next;
    }

    decodeSheetKey(sheetKey: number): { unitId: string; sheetId: string } {
        const identity = this._sheetIdByKey[sheetKey];

        if (!identity) {
            throw new Error(`Unknown sheet key: ${sheetKey}`);
        }

        return identity;
    }

    encodeRow(unitId: string, sheetId: string, row: number): number {
        return this.encodeSheet(unitId, sheetId) * this.maxRows + row;
    }

    encodeRowBySheetKey(sheetKey: number, row: number): number {
        return sheetKey * this.maxRows + row;
    }

    decodeRowKey(key: number): { sheetKey: number; unitId: string; sheetId: string; row: number } {
        const sheetKey = Math.floor(key / this.maxRows);
        const row = key - sheetKey * this.maxRows;
        return { sheetKey, ...this.decodeSheetKey(sheetKey), row };
    }

    encodeCol(unitId: string, sheetId: string, col: number): number {
        return this.encodeSheet(unitId, sheetId) * this.maxCols + col;
    }

    encodeColBySheetKey(sheetKey: number, col: number): number {
        return sheetKey * this.maxCols + col;
    }

    decodeColKey(key: number): { sheetKey: number; unitId: string; sheetId: string; col: number } {
        const sheetKey = Math.floor(key / this.maxCols);
        const col = key - sheetKey * this.maxCols;
        return { sheetKey, ...this.decodeSheetKey(sheetKey), col };
    }
}
