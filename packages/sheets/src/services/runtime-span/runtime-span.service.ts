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

import type { IAccessor, IDisposable, IRange, IRuntimeSpanSource, Workbook, Worksheet } from '@univerjs/core';
import {
    Disposable,
    Injector,
    IUniverInstanceService,
    Quantity,
    Range,
    RANGE_TYPE,
    Rectangle,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import { Subject } from 'rxjs';

interface IRuntimeSpanMove {
    fromUnitId: string;
    fromSubUnitId: string;
    fromRange: IRange;
    toUnitId: string;
    toSubUnitId: string;
    toRange: IRange;
}

/** Identifies an owner within one worksheet instance, even when sheet IDs are reused. */
export interface IRuntimeSpanSourceKey {
    worksheet: Worksheet;
    sourceId: string;
}

/** Add or replace all spans for a source, or remove that source from the worksheet. */
export type RuntimeSpanChange =
    | { type: 'add' | 'replace'; key: IRuntimeSpanSourceKey; ranges: readonly IRange[] }
    | { type: 'remove'; key: IRuntimeSpanSourceKey };

/** Reason a runtime span batch could not be prepared or published. */
export type RuntimeSpanFailureReason =
    | 'disposed' | 'reentrant-update' | 'target-missing' | 'duplicate-key'
    | 'source-exists' | 'source-missing' | 'invalid-range' | 'overlap'
    | 'stale-preparation' | 'publication-failed';

/** A rejected update and the affected source when it can be identified. */
export interface IRuntimeSpanFailure {
    success: false;
    reason: RuntimeSpanFailureReason;
    key?: IRuntimeSpanSourceKey;
}

/** Reports a rejection or whether a successful batch changed any worksheet geometry. */
export type RuntimeSpanUpdateResult = { success: true; changed: boolean } | IRuntimeSpanFailure;

/** Both callbacks must be synchronous and must not notify observers. */
export interface IRuntimeSpanPublication {
    /** Publish the owner’s companion state after the new spans have been attached. */
    publish(): void;
    /** Restore the owner’s previous state if publication throws. */
    rollback(): void;
}

/** A validation failure or a prepared batch bound to the worksheet projections it validated. */
export type RuntimeSpanPreparation = IRuntimeSpanFailure | {
    success: true;
    /** Publish the prepared batch once. A stale projection requires a new preparation. */
    commit(publication?: IRuntimeSpanPublication): RuntimeSpanUpdateResult;
};

/** Affected sources and the full worksheet span ranges before and after publication. */
export interface IRuntimeSpanSheetChange {
    worksheet: Worksheet;
    sourceIds: readonly string[];
    previous: readonly IRange[];
    current: readonly IRange[];
}

interface IPreparedSheet {
    worksheet: Worksheet;
    previous: IRuntimeSpanSource | undefined;
    current: IRuntimeSpanSource;
    sourceIds: string[];
    changed: boolean;
}

type RuntimeSpanEditOwner = (worksheet: Worksheet, ranges: IRange[], move?: IRuntimeSpanMove) => string[];

// Keep sheets without derived geometry independent of the optional owner registrations.
/** Allow unaffected edits or edits that registered owners confirm cover every intersected source. */
export function canEditRuntimeSpans(
    accessor: IAccessor,
    worksheet: Worksheet,
    ranges: IRange[],
    move?: IRuntimeSpanMove
): boolean {
    const source = worksheet.getSpanModel().getRuntimeSpanSource();
    if (!source?.hasRanges) return true;
    const owners = new Set<string>();
    for (const range of ranges) {
        const { startRow, startColumn, endRow, endColumn } = Range.transformRange(range, worksheet);
        for (const match of source.intersect(startRow, startColumn, endRow, endColumn)) {
            owners.add(match.sourceId);
        }
    }
    if (!owners.size) return true;
    const service = accessor.get(Injector).get(RuntimeSpanService, Quantity.OPTIONAL);
    return service?.canEditSources(worksheet, owners, ranges, move) === true;
}

/** Owns derived geometry only; snapshots and ordinary merge mutations stay independent. */
export class RuntimeSpanService extends Disposable {
    private readonly _editOwners = new Set<RuntimeSpanEditOwner>();
    private readonly _worksheets = new Set<Worksheet>();
    private readonly _workbooks = new Map<Workbook, IDisposable>();
    private readonly _changed$ = new Subject<readonly IRuntimeSpanSheetChange[]>();
    /** Emits the affected worksheets together after a change to runtime spans. */
    readonly changed$ = this._changed$.asObservable();
    private readonly _invalidated$ = new Subject<{ worksheet: Worksheet; sourceIds: readonly string[] }>();
    /** Emits the owners whose spans the worksheet withdrew after a conflicting edit. */
    readonly invalidated$ = this._invalidated$.asObservable();
    private _updating = false;
    private readonly _afterUpdates: Array<() => void> = [];

    constructor(@IUniverInstanceService private readonly _instances: IUniverInstanceService) {
        super();
        this.disposeWithMe(this._instances.getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET)
            .subscribe((workbook) => {
                this._clearWorksheets([...this._worksheets].filter((worksheet) => workbook.getSheetBySheetId(worksheet.getSheetId()) === worksheet));
                this._workbooks.get(workbook)?.dispose();
                this._workbooks.delete(workbook);
            }));
    }

    /** Return only source IDs whose complete business objects the command will move or remove. */
    registerEditOwner(owner: RuntimeSpanEditOwner): IDisposable {
        this._editOwners.add(owner);
        return toDisposable(() => this._editOwners.delete(owner));
    }

    /** Check that the edit covers every span and an owner confirms each affected source. */
    canEditSources(worksheet: Worksheet, ids: Set<string>, ranges: IRange[], move?: IRuntimeSpanMove): boolean {
        if (this._disposed || this._updating || !this._editOwners.size || !this._isCurrent(worksheet)) return false;
        const sources = worksheet.getSpanModel().getRuntimeSpanSources();
        for (const id of ids) {
            const spans = sources.get(id);
            if (!spans || !spans.every((span) => ranges.length === 1
                ? Rectangle.contains(ranges[0], span)
                : Rectangle.subtractMulti([span], ranges).length === 0)) {
                return false;
            }
        }
        const confirmed = new Set<string>();
        for (const owner of this._editOwners) {
            for (const id of owner(worksheet, ranges, move)) confirmed.add(id);
        }
        return [...ids].every((id) => confirmed.has(id));
    }

    /** Validate and immediately commit the complete set of changes across worksheets. */
    applyBatch(changes: readonly RuntimeSpanChange[]): RuntimeSpanUpdateResult {
        const prepared = this.prepareBatch(changes);
        return prepared.success ? prepared.commit() : prepared;
    }

    /** Synchronous owner teardown after notification unwinds; this never queues or replays batch writes. */
    afterCurrentUpdate(callback: () => void): void {
        if (this._updating) {
            this._afterUpdates.push(callback);
        } else {
            callback();
        }
    }

    private _finishUpdate(previous = false): void {
        this._updating = previous;
        if (previous) {
            return;
        }
        const callbacks = this._afterUpdates.splice(0);
        let failed = false;
        let error: unknown;
        for (const callback of callbacks) {
            try {
                callback();
            } catch (cause) {
                if (!failed) {
                    error = cause;
                }
                failed = true;
            }
        }
        if (failed) {
            throw error;
        }
    }

    /** Validate all changes without publishing them so an owner can commit companion state alongside the spans. */
    prepareBatch(changes: readonly RuntimeSpanChange[]): RuntimeSpanPreparation {
        if (this._disposed) {
            return { success: false, reason: 'disposed' };
        }
        if (this._updating) {
            return { success: false, reason: 'reentrant-update' };
        }
        const candidates = new Map<Worksheet, Map<string, readonly IRange[]>>();
        const keys = new Map<Worksheet, Set<string>>();
        for (const change of changes) {
            const { key } = change;
            const { worksheet, sourceId } = key;
            if (!this._isCurrent(worksheet)) {
                return { success: false, reason: 'target-missing', key };
            }
            const seen = keys.get(worksheet) ?? new Set<string>();
            if (seen.has(sourceId)) {
                return { success: false, reason: 'duplicate-key', key };
            }
            seen.add(sourceId);
            keys.set(worksheet, seen);
            const sources = candidates.get(worksheet) ?? new Map(worksheet.getSpanModel().getRuntimeSpanSources());
            candidates.set(worksheet, sources);
            if (change.type === 'add' && sources.has(sourceId)) {
                return { success: false, reason: 'source-exists', key };
            }
            if (change.type === 'replace' && !sources.has(sourceId)) {
                return { success: false, reason: 'source-missing', key };
            }
            if (change.type === 'remove') {
                sources.delete(sourceId);
            } else {
                if (!change.ranges.every((range) => this._validRange(worksheet, range))) {
                    return { success: false, reason: 'invalid-range', key };
                }
                sources.set(sourceId, change.ranges);
            }
        }
        const sheets: IPreparedSheet[] = [];
        for (const [worksheet, sources] of candidates) {
            const spans = worksheet.getSpanModel();
            let current: IRuntimeSpanSource;
            try {
                current = spans.prepareRuntimeSpans(sources);
            } catch (error) {
                if (!(error instanceof RangeError)) {
                    throw error;
                }
                return { success: false, reason: 'overlap', key: { worksheet, sourceId: [...keys.get(worksheet)!][0] } };
            }
            const previous = spans.getRuntimeSpanSource();
            sheets.push({ worksheet, previous, current, sourceIds: [...keys.get(worksheet)!], changed: !this._equalSources(previous?.getSources() ?? new Map(), current.getSources()) });
        }
        let consumed = false;
        return {
            success: true,
            commit: (publication) => {
                if (this._disposed) {
                    return { success: false, reason: 'disposed' };
                }
                if (this._updating) {
                    return { success: false, reason: 'reentrant-update' };
                }
                if (consumed) {
                    return { success: false, reason: 'stale-preparation' };
                }
                consumed = true;
                return this._commit(sheets, publication);
            },
        };
    }

    private _commit(sheets: IPreparedSheet[], publication?: IRuntimeSpanPublication): RuntimeSpanUpdateResult {
        for (const { worksheet, previous, current } of sheets) {
            if (!this._isCurrent(worksheet) || worksheet.getSpanModel().getRuntimeSpanSource() !== previous
                || !current.getRanges().every((range) => this._validRange(worksheet, range)
                    && !worksheet.getSpanModel().getNativeMergedCellRange(range.startRow, range.startColumn, range.endRow, range.endColumn).length)) {
                return { success: false, reason: 'stale-preparation' };
            }
        }
        this._updating = true;
        try {
            const changedSheets = sheets.filter((sheet) => sheet.changed);
            for (const sheet of changedSheets) {
                this._attach(sheet.worksheet, sheet.current);
            }
            try {
                publication?.publish();
            } catch {
                // Roll back geometry even when a failing owner rollback also throws.
                try {
                    publication?.rollback();
                } finally {
                    for (const sheet of changedSheets) {
                        this._attach(sheet.worksheet, sheet.previous);
                    }
                }
                return { success: false, reason: 'publication-failed' };
            }
            if (changedSheets.length) {
                for (const { worksheet } of changedSheets) {
                    worksheet.getSpanModel().notifyRuntimeSpansChanged();
                }
                this._changed$.next(changedSheets.map(({ worksheet, sourceIds, previous, current }) => ({
                    worksheet,
                    sourceIds,
                    previous: previous?.getRanges() ?? [],
                    current: current.getRanges(),
                })));
            }
            return { success: true, changed: changedSheets.length > 0 };
        } finally {
            this._finishUpdate();
        }
    }

    private _attach(worksheet: Worksheet, source: IRuntimeSpanSource | undefined): void {
        const spans = worksheet.getSpanModel();
        if (!source || source.getSources().size === 0) {
            spans.setRuntimeSpanSource(undefined);
            this._worksheets.delete(worksheet);
            this._releaseWorkbook(worksheet.getUnitId());
            return;
        }
        this._watchWorkbook(worksheet);
        this._worksheets.add(worksheet);
        spans.setRuntimeSpanSource(source, (sourceIds, previous) => {
            const wasUpdating = this._updating;
            this._updating = true;
            try {
                spans.notifyRuntimeSpansChanged();
                this._invalidated$.next({ worksheet, sourceIds });
                this._changed$.next([{
                    worksheet,
                    sourceIds,
                    previous,
                    current: spans.getRuntimeSpanSource()?.getRanges() ?? [],
                }]);
            } finally {
                this._finishUpdate(wasUpdating);
            }
        });
    }

    private _watchWorkbook(worksheet: Worksheet): void {
        const workbook = this._instances.getUnit<Workbook>(worksheet.getUnitId(), UniverInstanceType.UNIVER_SHEET)!;
        if (!this._workbooks.has(workbook)) {
            this._workbooks.set(workbook, toDisposable(workbook.sheetDisposed$.subscribe((sheet) => this._clearWorksheet(sheet))));
        }
    }

    private _releaseWorkbook(unitId: string): void {
        if ([...this._worksheets].some((sheet) => sheet.getUnitId() === unitId)) {
            return;
        }
        for (const [workbook, subscription] of this._workbooks) {
            if (workbook.getUnitId() === unitId) {
                subscription.dispose();
                this._workbooks.delete(workbook);
            }
        }
    }

    private _isCurrent(worksheet: Worksheet): boolean {
        return this._instances.getUnit<Workbook>(worksheet.getUnitId(), UniverInstanceType.UNIVER_SHEET)
            ?.getSheetBySheetId(worksheet.getSheetId()) === worksheet;
    }

    private _validRange(worksheet: Worksheet, range: IRange): boolean {
        return !!range && [range.startRow, range.endRow, range.startColumn, range.endColumn]
            .every((coordinate) => Number.isSafeInteger(coordinate) && coordinate >= 0)
            && range.startRow <= range.endRow && range.startColumn <= range.endColumn
            && (range.startRow !== range.endRow || range.startColumn !== range.endColumn)
            && range.endRow < worksheet.getRowCount() && range.endColumn < worksheet.getColumnCount()
            && (range.rangeType == null || range.rangeType === RANGE_TYPE.NORMAL);
    }

    private _equalSources(a: ReadonlyMap<string, readonly IRange[]>, b: ReadonlyMap<string, readonly IRange[]>): boolean {
        if (a.size !== b.size) {
            return false;
        }
        for (const [id, ranges] of a) {
            const other = b.get(id);
            if (!other || ranges.length !== other.length) {
                return false;
            }
            if (ranges.some((range, index) => range.startRow !== other[index].startRow || range.endRow !== other[index].endRow
                || range.startColumn !== other[index].startColumn || range.endColumn !== other[index].endColumn)) {
                return false;
            }
        }
        return true;
    }

    /** Remove all runtime span sources from the specified worksheet. */
    clearSheet(unitId: string, subUnitId: string): RuntimeSpanUpdateResult {
        return this._clearSources([...this._worksheets].filter((worksheet) => worksheet.getUnitId() === unitId && worksheet.getSheetId() === subUnitId));
    }

    /** Remove all runtime span sources from the specified workbook. */
    clearUnit(unitId: string): RuntimeSpanUpdateResult {
        return this._clearSources([...this._worksheets].filter((worksheet) => worksheet.getUnitId() === unitId));
    }

    private _clearSources(worksheets: Worksheet[]): RuntimeSpanUpdateResult {
        return this.applyBatch(worksheets.flatMap((worksheet) => [...worksheet.getSpanModel().getRuntimeSpanSources().keys()]
            .map((sourceId): RuntimeSpanChange => ({ type: 'remove', key: { worksheet, sourceId } }))));
    }

    private _clearWorksheet(worksheet: Worksheet): void {
        this._clearWorksheets([worksheet]);
    }

    private _clearWorksheets(worksheets: Worksheet[]): void {
        const changes: IRuntimeSpanSheetChange[] = [];
        for (const worksheet of worksheets) {
            if (!this._worksheets.has(worksheet)) {
                continue;
            }
            const spans = worksheet.getSpanModel();
            changes.push({ worksheet, sourceIds: [...spans.getRuntimeSpanSources().keys()], previous: spans.getRuntimeSpanSource()?.getRanges() ?? [], current: [] });
            spans.setRuntimeSpanSource(undefined);
            this._worksheets.delete(worksheet);
        }
        const wasUpdating = this._updating;
        this._updating = true;
        try {
            for (const { worksheet } of changes) {
                this._releaseWorkbook(worksheet.getUnitId());
                worksheet.getSpanModel().notifyRuntimeSpansChanged();
            }
            if (changes.length) {
                this._changed$.next(changes);
            }
        } finally {
            this._finishUpdate(wasUpdating);
        }
    }

    override dispose(): void {
        if (this._disposed) {
            return;
        }
        super.dispose();
        this._clearWorksheets([...this._worksheets]);
        for (const subscription of this._workbooks.values()) {
            subscription.dispose();
        }
        this._editOwners.clear();
        this._workbooks.clear();
        this._changed$.complete();
        this._invalidated$.complete();
    }
}
