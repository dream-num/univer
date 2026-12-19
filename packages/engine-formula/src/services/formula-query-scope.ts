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

import type { ICellData, Injector, IObjectMatrixPrimitiveType, IRange, IUnitRange, Nullable } from '@univerjs/core';
import { BooleanNumber, FormulaType, isFormulaId, isFormulaString, ObjectMatrix } from '@univerjs/core';
import type { IFormulaQueryOverrides, ISheetItem, IUnitData, IUnitStylesData } from '../basics/common';
import type { IDecodedCell } from '../engine/dependency-engine/types';
import type { ArrayValueObject } from '../engine/value-object/array-value-object';
import type { BaseValueObject } from '../engine/value-object/base-value-object';
import type { FormulaDataModel } from '../models/formula-data.model';
import type { IDependencyManagerService } from './dependency-manager.service';
import { FORMULA_QUERY_TIMEOUT } from '../basics/common';
import { ErrorType } from '../basics/error-type';
import { deserializeRangeWithSheet } from '../engine/utils/reference';
import { objectValueToCellValue } from '../engine/utils/value-object';
import { ErrorValueObject } from '../engine/value-object/base-value-object';
import { FormulaRuntimeService } from './runtime.service';

const MAX_SPILL_RESTARTS = 64;
// Each restart can need one batch to probe a missing owner and one to replay
// the changed spill. A final probe can find no new spill.
export const MAX_QUERY_BATCH_RETRIES = 2 * MAX_SPILL_RESTARTS + 1;

export function checkQueryDeadline(deadline: number | undefined) {
    if (deadline !== undefined && Date.now() >= deadline) throw new Error(FORMULA_QUERY_TIMEOUT);
}

export class FormulaQueryScope {
    constructor(readonly create: () => Injector) {}
}

export class QueryRuntimeService extends FormulaRuntimeService {
    protected override getSourceFormula() {
        // A query has no write-back target. Use setCurrent's live cell fallback.
        return undefined;
    }

    override clearReferenceAndNumberformatCache() {
        // Global format and reference caches belong to the regular calculation.
    }
}

// The imported array cache can contain copies of ordinary worksheet cells.
// Matching dynamic-array refs prove ownership, even before the cache is built.
function ownsFollower(anchor: Nullable<ICellData>, cell: Nullable<ICellData>, cached: Nullable<ICellData>) {
    if (isFormulaString(cell?.f) || isFormulaId(cell?.si) || cell?.p) return false;
    if (cell?.v == null && !cell?.ref) return cached != null;
    if (anchor?.ref && !isFormulaId(anchor.si)) {
        if (cell?.ref) {
            if (cell.ref === anchor.ref) return true;
            const a = deserializeRangeWithSheet(anchor.ref).range;
            const b = deserializeRangeWithSheet(cell.ref).range;
            return a.startRow === b.startRow && a.startColumn === b.startColumn && a.endRow === b.endRow && a.endColumn === b.endColumn;
        }
        // A fixed legacy array declares the entire rectangle. Dynamic arrays
        // can have independent unmarked inputs, even with the same value.
        return anchor.ft === FormulaType.ARRAY && anchor.fd !== BooleanNumber.TRUE;
    }
    return cached?.v !== undefined && cached.v === cell?.v;
}

interface IQueryCell extends IDecodedCell {
    formula: string;
    publish: (value: BaseValueObject | undefined) => void;
}

/**
 * The interpreter discovers references, including INDIRECT, in the actual selected
 * branch. Suspend a read of an affected producer, resolve it and retry the consumer.
 * The stack lives outside the interpreter so even deep chains do not recurse in JS.
 */
export class FormulaQueryOverlay {
    private _pending?: IQueryCell;
    private readonly _active = new Set<string>();
    private readonly _anchors: IDecodedCell[] = [];

    private readonly _checkBlanks: Array<() => void> = [];
    private readonly _sources: Array<(hints: IUnitRange[]) => void> = [];
    private _hints = new Map<string, IUnitRange>();
    private _outputs = new Map<string, IUnitRange>();
    private _started = false;
    private _prepared = false;
    private _deferred = false;
    private _discover = false;
    private _passes = 0;
    private _editCount = 0;
    private readonly _changes: Array<IDecodedCell | IUnitRange> = [];
    private _affected?: ReturnType<IDependencyManagerService['createQueryInvalidation']>;

    constructor(
        private readonly _units: IUnitData,
        private readonly _overrides: IFormulaQueryOverrides,
        private readonly _manager: IDependencyManagerService,
        private readonly _model: FormulaDataModel,
        private readonly _styles: IUnitStylesData,
        private readonly _deadline?: number
    ) {
        this._validate(_units, _overrides);
        this._editCount = this._changes.length;
        if (!this._editCount) return;
        for (const [unitId, sheets] of Object.entries(_units)) {
            for (const [sheetId, sheet] of Object.entries(sheets)) {
                this._sources.push((hints) => {
                    const ranges = hints.filter((h) => h.unitId === unitId && h.sheetId === sheetId).map((h) => h.range);
                    sheets[sheetId] = this._createSheet(unitId, sheetId, sheet, _overrides[unitId]?.[sheetId], ranges);
                });
            }
        }
    }

    private _prepare(force = true) {
        const hints = Array.from(this._hints.values());
        this._changes.length = this._editCount;
        for (const hint of hints) {
            this._changes.push(hint);
            // A producer discovered on demand may have neither an imported
            // range nor a dependency edge to the original edit.
            const { unitId, sheetId, range } = hint;
            this._anchors.push({ unitId, sheetId, row: range.startRow, col: range.startColumn });
        }
        this._affected = undefined;
        this._checkBlanks.length = 0;
        for (const init of this._sources) init(hints);
        // Do not walk a large fan-out for a point query on an affected path.
        // A blank, cached branch or # can require discovering additional arrays.
        this._deferred = !force && !this._anchors.length;
        if (this._deferred) return;
        this._affected = this._manager.createQueryInvalidation(this._changes, ({ unitId, sheetId, row, col }) => {
            if (this._overrides[unitId]?.[sheetId]?.[row]?.[col] !== undefined) return;
            this._anchors.push({ unitId, sheetId, row, col });
        });
        this._sortAnchors();
    }

    private _sortAnchors() {
        // Match the native stack's address order when two candidate arrays
        // compete for an otherwise empty child. Dependencies still run first.
        this._anchors.sort((a, b) => {
            if (a.unitId !== b.unitId) return a.unitId < b.unitId ? -1 : 1;
            if (a.sheetId !== b.sheetId) return a.sheetId < b.sheetId ? -1 : 1;
            return a.row - b.row || a.col - b.col;
        });
    }

    // Discovery records geometry only. On a changed footprint, resolve reads
    // through its owner before accepting values from any earlier consumer.
    private _settled() {
        if (this._prepared) return true;
        if (this._outputs.size === this._hints.size && Array.from(this._outputs).every(([key, { range }]) => {
            const previous = this._hints.get(key)?.range;
            return previous?.endRow === range.endRow && previous.endColumn === range.endColumn;
        })) {
            this._prepared = true;
            return true;
        }
        this._nextPass();
        return false;
    }

    finishBatch() {
        // Only a new footprint or a fresh set of probes can justify a replay.
        // Any work queued in the previous pass must have been drained by now.
        if (this._anchors.length) throw new Error('Formula query made no progress');
        // Publishing in a prepared view can only append new anchors. Replay
        // once for all new footprints, including roots at other query positions.
        if (this._outputs.size === this._hints.size) {
            for (const check of this._checkBlanks) check();
            // Probe possible owners only after the requested roots. Keep
            // cached values until a probe actually produces a new footprint.
            this._checkBlanks.length = 0;
            this._sortAnchors();
            return !this._anchors.length;
        }
        this._nextPass();
        return false;
    }

    private _nextPass() {
        if (++this._passes > MAX_SPILL_RESTARTS) throw new Error('Unstable spill ranges in formula query');
        this._restart();
    }

    private _restart() {
        this._prepared = false;
        this._discover = false;
        this._pending = undefined;
        this._active.clear();
        this._hints = this._outputs;
        this._outputs = new Map();
        this._prepare();
    }

    private _validate(units: IUnitData, overrides: IFormulaQueryOverrides) {
        for (const [unitId, sheets] of Object.entries(overrides)) {
            for (const [sheetId, matrix] of Object.entries(sheets ?? {})) {
                const sheet = units[unitId]?.[sheetId];
                if (!sheet) {
                    throw new Error('Unknown formula override sheet');
                }
                for (const [r, cells] of Object.entries(matrix)) {
                    for (const c of Object.keys(cells)) {
                        const row = Number(r);
                        const col = Number(c);
                        if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0 ||
                            String(row) !== r || String(col) !== c || row >= sheet.rowCount || col >= sheet.columnCount) {
                            throw new RangeError('Invalid formula override address');
                        }
                        this._changes.push({ unitId, sheetId, row, col });
                    }
                }
            }
        }
    }

    private _needsCalculation(unitId: string, sheetId: string, row: number, col: number) {
        this._affected ??= this._manager.createQueryInvalidation(this._changes);
        return this._affected(unitId, sheetId, row, col);
    }

    private _createSheet(unitId: string, sheetId: string, sheet: ISheetItem, replacements: IObjectMatrixPrimitiveType<Nullable<ICellData>> | undefined, hints: IRange[]): ISheetItem {
        const base = sheet.cellData.getMatrix();
        const data = Object.create(base);
        for (const [r, cells] of Object.entries(replacements ?? {})) {
            const row = Number(r);
            const target = Object.create(base[row] ?? null);
            data[row] = target;
            for (const [key, cell] of Object.entries<Nullable<ICellData>>(cells)) {
                const col = Number(key);
                // Replacing a value or formula keeps the existing number format.
                // An explicit style (including null) takes precedence.
                const original = base[row]?.[col];
                target[col] = cell && cell.s === undefined && original?.s != null ? { ...cell, s: original.s } : cell;
            }
        }
        // Metadata reads (ISFORMULA, formatting, array anchors) must see the
        // new definition without accidentally requesting the anchor's value.
        const view = new ObjectMatrix<ICellData>(data);
        const results = new ObjectMatrix<ICellData>();
        const spills = new ObjectMatrix<ICellData>();
        const ranges = new ObjectMatrix<IRange | null>();
        const released: IRange[] = [];
        const cached = this._model.getArrayFormulaCellData()[unitId]?.[sheetId];
        const isReleased = (row: number, col: number) => {
            if (!released.length || replacements?.[row]?.[col] !== undefined) return false;
            const cell = base[row]?.[col];
            const result = cached?.[row]?.[col];
            if (!cell && !result) return false;
            return released.some(({ startRow, startColumn, endRow, endColumn }) =>
                (row !== startRow || col !== startColumn) && row >= startRow && row <= endRow && col >= startColumn && col <= endColumn &&
                ownsFollower(base[startRow]?.[startColumn], cell, result));
        };
        const markChanged = (range: IRange) => {
            this._changes.push({ unitId, sheetId, range });
            this._affected = undefined;
        };
        const publish = (row: number, col: number, value: BaseValueObject | undefined) => {
            const array = value?.isArray() ? value as ArrayValueObject : undefined;
            const height = array?.getRowCount() ?? 1;
            const width = array?.getColumnCount() ?? 1;
            if (!array || (height <= 1 && width <= 1)) {
                results.setValue(row, col, objectValueToCellValue(array ? array.get(0, 0) : value) ?? { v: null });
                return;
            }
            let blocked = row + height > sheet.rowCount || col + width > sheet.columnCount;
            for (let i = 0; i < height && !blocked; i++) {
                checkQueryDeadline(this._deadline);
                for (let j = 0; j < width && !blocked; j++) {
                    if (i === 0 && j === 0) continue;
                    const cell = view.getValue(row + i, col + j);
                    const imported = replacements?.[row + i]?.[col + j] === undefined && cached?.[row + i]?.[col + j] != null;
                    blocked = !!spills.getValue(row + i, col + j) || !!cell?.f || !!cell?.si || !!cell?.p ||
                        ((cell?.v != null || imported) && !isReleased(row + i, col + j));
                }
            }
            if (blocked) {
                results.setValue(row, col, objectValueToCellValue(ErrorValueObject.create(ErrorType.SPILL))!);
                return;
            }
            const range = { startRow: row, startColumn: col, endRow: row + height - 1, endColumn: col + width - 1 };
            ranges.setValue(row, col, range);
            if (this._prepared) this._deferred = false;
            this._outputs.set(JSON.stringify([unitId, sheetId, row, col]), { unitId, sheetId, range });
            for (let i = 0; i < height; i++) {
                checkQueryDeadline(this._deadline);
                for (let j = 0; j < width; j++) {
                    spills.setValue(row + i, col + j, objectValueToCellValue(array.get(i, j)) ?? { v: null });
                }
            }
        };
        // With no published footprint a blank may still be a pending child.
        // Only search the upper-left part of an unindexed sheet on demand.
        let firstRow = sheet.rowCount;
        let firstCol = sheet.columnCount;
        let endRow = -1;
        let endCol = -1;
        this._checkBlanks.push(() => {
            if (endRow < 0) return;
            const queue = (row: number, col: number) => {
                if (row > endRow || col > endCol || replacements?.[row]?.[col] !== undefined ||
                    results.getValue(row, col) || spills.getValue(row, col)) {
                    return;
                }
                const cell = base[row]?.[col];
                if (isFormulaString(cell?.f) || isFormulaId(cell?.si)) this._anchors.push({ unitId, sheetId, row, col });
            };
            if (this._manager.queryDirtyCells(unitId, sheetId, queue)) return;
            // Walk back from the blanks. An occupied cell above and to the
            // left of every blank blocks all producers further up and left.
            // Use direct lookups for narrow strips and sparse keys for wide rows.
            let left = 0;
            for (let r = endRow; r >= 0 && left <= endCol; r--) {
                if (r % 1024 === 0) checkQueryDeadline(this._deadline);
                const row = base[r];
                if (!row) continue;
                const keys = endCol - left > 64 ? Object.keys(row) : undefined;
                for (let i = keys ? keys.length - 1 : endCol; i >= 0; i--) {
                    const c = keys ? Number(keys[i]) : i;
                    if (c < left) break;
                    if (c > endCol) continue;
                    const cell = row[c];
                    if (!cell || replacements?.[r]?.[c] !== undefined) continue;
                    const formula = isFormulaString(cell.f) || isFormulaId(cell.si);
                    if (formula) queue(r, c);
                    if (r <= firstRow && c <= firstCol &&
                        (formula || (cell.v != null && !cell.ref && !cached?.[r]?.[c]))) {
                        left = c + 1;
                        break;
                    }
                }
            }
        });
        const queryCell = (row: number, col: number): Nullable<ICellData> => {
            const ready = spills.getValue(row, col) ?? results.getValue(row, col);
            const cell = view.getValue(row, col);
            if (ready) {
                // A target format takes precedence over an inferred format such as DATE's.
                const pattern = cell?.s != null && this._styles[unitId]?.getStyleByCell(cell)?.n?.pattern;
                return pattern ? { ...ready, s: { n: { pattern } } } : ready;
            }
            const formulaCell = isFormulaString(cell?.f) || isFormulaId(cell?.si);
            if (!this._prepared && !formulaCell) {
                const owner = hints.find(({ startRow, startColumn, endRow, endColumn }) =>
                    (row !== startRow || col !== startColumn) && row >= startRow && row <= endRow && col >= startColumn && col <= endColumn);
                if (owner) queryCell(owner.startRow, owner.startColumn);
            }
            const replacement = replacements?.[row]?.[col];
            if (isReleased(row, col)) return null;
            if (!cell || !formulaCell) {
                if (this._deferred && cell?.v == null) {
                    this._discover = true;
                } else if (replacement === undefined && cell?.v == null && cached?.[row]?.[col] == null &&
                    Number.isSafeInteger(row) && Number.isSafeInteger(col) && row >= 0 && col >= 0 && row < sheet.rowCount && col < sheet.columnCount) {
                    firstRow = Math.min(firstRow, row);
                    firstCol = Math.min(firstCol, col);
                    endRow = Math.max(endRow, row);
                    endCol = Math.max(endCol, col);
                }
                return replacement === undefined ? undefined : cell;
            }
            if (replacement === undefined && cell.v != null && ranges.getValue(row, col) === undefined) {
                if (!this._needsCalculation(unitId, sheetId, row, col)) {
                    if (this._deferred && this._manager.queryCellHasInputs(unitId, sheetId, row, col)) this._discover = true;
                    return;
                }
            }
            const formula = cell.f || this._model.getFormulaStringByCell(row, col, sheetId, unitId);
            if (!formula) {
                throw new Error('Unresolved shared formula');
            }
            this._pending ??= {
                unitId,
                sheetId,
                row,
                col,
                formula,
                publish: (value) => publish(row, col, value),
            };
            throw this._pending;
        };
        const querySpillRange = (row: number, col: number) => {
            if (this._deferred) this._discover = true;
            const range = ranges.getValue(row, col);
            // A shape-only reference such as ROWS(B1#) might never read B1.
            queryCell(row, col);
            if (range === undefined && replacements?.[row]?.[col] === undefined) return;
            return range ?? null;
        };
        this._prepareSpills(unitId, sheetId, replacements, ranges, released, markChanged);
        return { ...sheet, cellData: view, queryCell, querySpillRange };
    }

    private _prepareSpills(
        unitId: string,
        sheetId: string,
        replacements: IObjectMatrixPrimitiveType<Nullable<ICellData>> | undefined,
        ranges: ObjectMatrix<IRange | null>,
        released: IRange[],
        markChanged: (range: IRange) => void
    ) {
        const queue = (row: number, col: number) => this._anchors.push({ unitId, sheetId, row, col });
        const original = this._model.getArrayFormulaRange()[unitId]?.[sheetId];
        const edits = replacements ? Object.entries(replacements) : [];
        new ObjectMatrix<IRange>(original).forValue((r, c, range) => {
            const touched = edits.some(([row, values]) =>
                Number(row) >= range.startRow && Number(row) <= range.endRow &&
                Object.keys(values).some((col) => Number(col) >= range.startColumn && Number(col) <= range.endColumn));
            if (!touched && !this._needsCalculation(unitId, sheetId, r, c)) return;
            ranges.setValue(r, c, null);
            markChanged(range);
            // Avoid materializing every coordinate of large imported ranges.
            released.push(range);
            queue(r, c);
        });
        // Evaluate actual definitions. Names, custom functions and reference
        // expressions can all produce arrays without any syntactic marker.
        for (const [r, row] of edits) {
            for (const c of Object.keys(row)) {
                if (isFormulaString(replacements?.[Number(r)]?.[Number(c)]?.f) && !original?.[Number(r)]?.[Number(c)]) queue(Number(r), Number(c));
            }
        }
    }

    async evaluate(
        query: IDecodedCell & { formula: string },
        execute: (position: IDecodedCell, formula: string) => Promise<BaseValueObject | undefined>,
        reset: () => void
    ): Promise<BaseValueObject | undefined> {
        // Empty lists and skipped sheets cannot consume queued anchors.
        if (!this._started) {
            this._started = true;
            if (this._editCount) this._prepare(false);
        }
        const stack: IQueryCell[] = [];
        const keys: string[] = [];
        const retries: number[] = [];
        let probing = false;
        for (;;) {
            checkQueryDeadline(this._deadline);
            const task = stack[stack.length - 1];
            const current = task ?? query;
            let result: BaseValueObject | undefined;
            try {
                if (!task) {
                    do {
                        probing = this._prepared && this._anchors.length > 0;
                        while (this._anchors.length) {
                            if (this._anchors.length % 1024 === 0) checkQueryDeadline(this._deadline);
                            const { unitId, sheetId, row, col } = this._anchors.pop()!;
                            this._units[unitId]?.[sheetId]?.queryCell?.(row, col);
                        }
                    } while (!this._settled());
                    probing = false;
                }
                result = await execute(current, current.formula);
            } catch (error) {
                if (!this._pending && !this._discover) {
                    throw error;
                }
            }
            // Replaying a wide SUM once per unresolved producer is quadratic.
            // Switch to the affected graph after repeated reads at the same depth.
            if (this._deferred && this._pending) {
                const count = (retries[stack.length] ?? 0) + 1;
                retries[stack.length] = count;
                if (count > 8) this._discover = true;
            }
            if (this._discover) {
                // The forced pass disables deferred discovery for the rest of the batch.
                this._restart();
                stack.length = 0;
                keys.length = 0;
                reset();
                continue;
            }
            const pending = this._pending;
            if (pending) {
                this._pending = undefined;
                const key = JSON.stringify([pending.unitId, pending.sheetId, pending.row, pending.col]);
                if (this._active.has(key)) {
                    // A cycle in a speculative owner isn't a dependency of
                    // the queried blank. Requested cycles still fail below.
                    if (probing) {
                        stack.length = 0;
                        keys.length = 0;
                        retries.length = 0;
                        this._active.clear();
                        reset();
                        continue;
                    }
                    throw new Error('Circular reference in formula query');
                }
                this._active.add(key);
                keys.push(key);
                stack.push(pending);
                reset();
                continue;
            }
            if (!task) {
                return result;
            }
            task.publish(result);
            stack.pop();
            retries.length = stack.length + 1;
            this._active.delete(keys.pop()!);
            reset();
        }
    }
}
