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

import type { IBoundingBox } from '../shared/rbush';
import type { IRange } from './typedef';
import { RBush } from '../shared/rbush';
import { RANGE_TYPE } from './typedef';

/** An indexed span with its source ID and an identity derived from the source and coordinates. */
export interface IRuntimeSpanMatch {
    readonly sourceId: string;
    readonly identity: string;
    readonly range: Readonly<IRange>;
}

interface IRuntimeSpanEntry extends IRuntimeSpanMatch, IBoundingBox {}

/** A prepared, immutable worksheet projection; it is never part of a sheet snapshot. */
export interface IRuntimeSpanSource {
    /** Whether at least one source contributes a span. */
    readonly hasRanges: boolean;
    /** Look up the span covering a zero-based cell coordinate. */
    find(row: number, column: number): IRuntimeSpanMatch | undefined;
    /** Return all spans intersecting the inclusive rectangle. */
    intersect(startRow: number, startColumn: number, endRow: number, endColumn: number): readonly IRuntimeSpanMatch[];
    /** Return a copy of the source map with immutable range lists. */
    getSources(): ReadonlyMap<string, readonly IRange[]>;
    /** List all spans in source and coordinate order. */
    getRanges(): readonly IRange[];
    /** Create a projection with the selected owners retained but their ranges cleared. */
    withoutSources(sourceIds: ReadonlySet<string>): IRuntimeSpanSource;
}

class RuntimeSpanSource implements IRuntimeSpanSource {
    private readonly _sources = new Map<string, readonly IRange[]>();
    private readonly _ranges: readonly IRange[];
    private readonly _index: RBush<IRuntimeSpanEntry> | undefined;
    readonly hasRanges: boolean;

    constructor(sources: ReadonlyMap<string, readonly IRange[]>) {
        const ranges: IRange[] = [];
        let index: RBush<IRuntimeSpanEntry> | undefined;
        for (const [sourceId, input] of [...sources].sort(([a], [b]) => a < b ? -1 : Number(a > b))) {
            const copies: IRange[] = [];
            for (const range of input) {
                const { startRow, startColumn, endRow, endColumn } = range;
                if (![startRow, startColumn, endRow, endColumn].every((value) => Number.isSafeInteger(value) && value >= 0)
                    || startRow > endRow || startColumn > endColumn
                    || (startRow === endRow && startColumn === endColumn)
                    || (range.rangeType != null && range.rangeType !== RANGE_TYPE.NORMAL)) {
                    throw new RangeError('Invalid runtime span');
                }
                const copy = Object.freeze({ startRow, startColumn, endRow, endColumn });
                index ??= new RBush<IRuntimeSpanEntry>();
                const entry: IRuntimeSpanEntry = Object.freeze({
                    sourceId,
                    identity: `runtime:${sourceId.length}:${sourceId}:${startRow}:${startColumn}:${endRow}:${endColumn}`,
                    range: copy,
                    minX: startColumn,
                    minY: startRow,
                    maxX: endColumn,
                    maxY: endRow,
                });
                if (index.collides(entry)) {
                    throw new RangeError('Overlapping runtime spans');
                }
                index.insert(entry);
                copies.push(copy);
                ranges.push(copy);
            }
            copies.sort((a, b) => a.startRow - b.startRow || a.startColumn - b.startColumn || a.endRow - b.endRow || a.endColumn - b.endColumn);
            this._sources.set(sourceId, Object.freeze(copies));
        }
        this._index = index;
        this._ranges = Object.freeze([...this._sources.values()].flat());
        this.hasRanges = ranges.length > 0;
    }

    find(row: number, column: number): IRuntimeSpanMatch | undefined {
        return this._index?.search({ minX: column, minY: row, maxX: column, maxY: row })[0];
    }

    intersect(startRow: number, startColumn: number, endRow: number, endColumn: number): readonly IRuntimeSpanMatch[] {
        return this._index?.search({ minX: Number.isNaN(startColumn) ? 0 : startColumn, minY: Number.isNaN(startRow) ? 0 : startRow, maxX: Number.isNaN(endColumn) ? Number.MAX_SAFE_INTEGER : endColumn, maxY: Number.isNaN(endRow) ? Number.MAX_SAFE_INTEGER : endRow }) ?? [];
    }

    getSources(): ReadonlyMap<string, readonly IRange[]> {
        return new Map(this._sources);
    }

    getRanges(): readonly IRange[] {
        return this._ranges;
    }

    withoutSources(sourceIds: ReadonlySet<string>): IRuntimeSpanSource {
        return new RuntimeSpanSource(new Map([...this._sources].map(([id, ranges]) => [id, sourceIds.has(id) ? [] : ranges])));
    }
}

/** Index non-overlapping spans. Invalid or intersecting ranges throw a RangeError. */
export function createRuntimeSpanSource(sources: ReadonlyMap<string, readonly IRange[]>): IRuntimeSpanSource {
    return new RuntimeSpanSource(sources);
}
