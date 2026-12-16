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

import type { ICellData, IRange, IUnitRange } from '@univerjs/core';
import { CellValueType, Disposable, Inject, ObjectMatrix } from '@univerjs/core';
import type { IFormulaDatasetConfig, IUnitData } from '../basics/common';
import type {
    IFormulaReferenceDataRequest,
    IFormulaReferenceDataResponse,
    IFormulaReferenceDataSheet,
} from '../services/formula-reference-data.service';
import { ErrorType } from '../basics/error-type';
import { ISuperTableService } from '../services/super-table.service';
import { ExternalReferenceModel } from './external-reference.model';

interface IOverlaySheet {
    name: string;
    sheetId: string;
    rowCount: number;
    columnCount: number;
    coverage: IRange[];
    cellData: ObjectMatrix<ICellData>;
}

interface IOverlayUnit {
    hostUnitId: string;
    bindingSlot: number;
    targetName: string;
    targetLiveUnitId?: string;
    targetUnitType: IFormulaReferenceDataRequest['target']['unitType'];
    source: IFormulaReferenceDataResponse['source'];
    freshness: IFormulaReferenceDataResponse['freshness'];
    revision?: string;
    sheets: Map<string, IOverlaySheet>;
}

export interface IExternalOverlayCellState {
    covered: boolean;
    value: unknown;
}

export class ExternalReferenceOverlayModel extends Disposable {
    private readonly _units = new Map<string, IOverlayUnit>();
    private readonly _pendingDirtyRanges: IUnitRange[] = [];

    constructor(
        @Inject(ExternalReferenceModel) private readonly _externalReferenceModel: ExternalReferenceModel,
        @ISuperTableService private readonly _superTableService: ISuperTableService
    ) {
        super();
    }

    apply(request: IFormulaReferenceDataRequest, response: IFormulaReferenceDataResponse): Array<{ sheetId: string; range: IRange }> {
        if (request.bindingSlot == null) {
            return [];
        }
        const bindingSlot = request.bindingSlot;
        const unit = this._units.get(request.syntheticUnitId) ?? {
            hostUnitId: request.hostUnitId,
            bindingSlot,
            targetName: request.target.name,
            targetLiveUnitId: request.target.liveUnitId,
            targetUnitType: request.target.unitType,
            source: response.source,
            freshness: response.freshness,
            revision: response.revision,
            sheets: new Map(),
        };
        const revisionChanged = unit.revision != null
            && response.revision != null
            && unit.revision !== response.revision;
        if (revisionChanged) {
            this._queueDirty(this._unitRanges(request.syntheticUnitId, unit));
            unit.sheets.clear();
        }
        unit.targetName = request.target.name;
        unit.targetLiveUnitId = request.target.liveUnitId;
        unit.source = response.source;
        unit.freshness = response.freshness;
        unit.revision = response.revision;
        this._units.set(request.syntheticUnitId, unit);

        const responseSheets = response.sheets.length > 0
            ? response.sheets
            : this._createUnavailableSheets(request);
        const dirtyRanges: Array<{ sheetId: string; range: IRange }> = [];
        for (const responseSheet of responseSheets) {
            const sheet = this._mergeSheet(unit, responseSheet);
            this._writeCoverageMisses(request, response, sheet, responseSheet.coverage);
            dirtyRanges.push(...responseSheet.coverage.map((range) => ({ sheetId: responseSheet.sheetId, range })));
        }
        this._registerTables(request.syntheticUnitId, request.hostUnitId, bindingSlot, unit);
        this._queueDirty(dirtyRanges.map(({ sheetId, range }) => ({ unitId: request.syntheticUnitId, sheetId, range })));
        return dirtyRanges;
    }

    materialize(config: IFormulaDatasetConfig): void {
        const allUnitData: IUnitData = Object.assign(Object.create(null), config.allUnitData);
        const unitSheetNameMap: NonNullable<IFormulaDatasetConfig['unitSheetNameMap']> = Object.assign(Object.create(null), config.unitSheetNameMap);
        const unitNameMap: NonNullable<IFormulaDatasetConfig['unitNameMap']> = Object.assign(Object.create(null), config.unitNameMap);
        for (const [unitId, unit] of this._units) {
            const sheets: IUnitData[string] = Object.assign(Object.create(null), allUnitData[unitId]);
            const names: Record<string, string> = Object.assign(Object.create(null), unitSheetNameMap[unitId]);
            for (const sheet of unit.sheets.values()) {
                sheets[sheet.sheetId] = {
                    cellData: sheet.cellData,
                    rowCount: sheet.rowCount,
                    columnCount: sheet.columnCount,
                    rowData: {},
                    columnData: {},
                };
                names[sheet.name] = sheet.sheetId;
            }
            allUnitData[unitId] = sheets;
            unitSheetNameMap[unitId] = names;
            unitNameMap[unitId] = { name: unit.targetName, unitType: unit.targetUnitType };
        }
        config.allUnitData = allUnitData;
        config.unitSheetNameMap = unitSheetNameMap;
        config.unitNameMap = unitNameMap;
        config.unitStylesData = config.unitStylesData ?? {};
    }

    getCellState(unitId: string, sheetId: string, row: number, column: number): IExternalOverlayCellState {
        const sheet = this._units.get(unitId)?.sheets.get(sheetId);
        if (!sheet) return { covered: false, value: ErrorType.NA };
        const covered = sheet.coverage.some((range) => contains(range, row, column));
        if (!covered) return { covered: false, value: ErrorType.NA };
        return { covered: true, value: sheet.cellData.getValue(row, column)?.v ?? null };
    }

    isRangeCovered(unitId: string, sheetNameOrId: string | undefined, range: IRange): boolean {
        const unit = this._units.get(unitId);
        const sheet = Array.from(unit?.sheets.values() ?? []).find((item) =>
            !sheetNameOrId || item.sheetId === sheetNameOrId || item.name.toLowerCase() === sheetNameOrId.toLowerCase()
        );
        if (!sheet) return false;
        for (let row = range.startRow; row <= range.endRow; row++) {
            for (let column = range.startColumn; column <= range.endColumn; column++) {
                if (!sheet.coverage.some((covered) => contains(covered, row, column))) return false;
            }
        }
        return true;
    }

    enforceLimits(maxCells: number, maxBytes: number): number {
        let evicted = 0;
        while (this._coveredCellCount() > maxCells || this._estimatedBytes() > maxBytes) {
            const oldest = this._oldestCoverage();
            if (!oldest) break;
            oldest.sheet.coverage.shift();
            for (let row = oldest.range.startRow; row <= oldest.range.endRow; row++) {
                for (let column = oldest.range.startColumn; column <= oldest.range.endColumn; column++) {
                    if (!oldest.sheet.coverage.some((range) => contains(range, row, column))) {
                        oldest.sheet.cellData.realDeleteValue(row, column);
                    }
                }
            }
            if (oldest.sheet.coverage.length === 0) oldest.unit.sheets.delete(oldest.sheet.sheetId);
            if (oldest.unit.sheets.size === 0) this._units.delete(oldest.unitId);
            evicted++;
        }
        return evicted;
    }

    invalidateHost(hostUnitId: string): IUnitRange[] {
        const dirty: IUnitRange[] = [];
        for (const [unitId, unit] of this._units) {
            if (unit.hostUnitId === hostUnitId) {
                dirty.push(...this._unitRanges(unitId, unit));
                this._units.delete(unitId);
            }
        }
        this._queueDirty(dirty);
        return dirty;
    }

    invalidateSyntheticUnit(unitId: string): IUnitRange[] {
        const unit = this._units.get(unitId);
        const dirty = unit ? this._unitRanges(unitId, unit) : [];
        this._units.delete(unitId);
        this._queueDirty(dirty);
        return dirty;
    }

    invalidateSourceRange(targetUnitIdOrName: string, sheetNameOrId: string, range: IRange): IUnitRange[] {
        const dirty: IUnitRange[] = [];
        const normalizedTarget = targetUnitIdOrName.toLowerCase();
        const normalizedSheet = sheetNameOrId.toLowerCase();
        for (const [unitId, unit] of this._units) {
            if (unit.targetLiveUnitId !== targetUnitIdOrName && unit.targetName.toLowerCase() !== normalizedTarget) continue;
            for (const sheet of unit.sheets.values()) {
                if (sheet.sheetId !== sheetNameOrId && sheet.name.toLowerCase() !== normalizedSheet) continue;
                const intersections = sheet.coverage
                    .map((covered) => intersect(covered, range))
                    .filter((item): item is IRange => item != null);
                if (intersections.length === 0) continue;
                sheet.coverage = sheet.coverage.flatMap((covered) => subtractRange(covered, range));
                for (const intersection of intersections) {
                    for (let row = intersection.startRow; row <= intersection.endRow; row++) {
                        for (let column = intersection.startColumn; column <= intersection.endColumn; column++) {
                            sheet.cellData.realDeleteValue(row, column);
                        }
                    }
                    dirty.push({ unitId, sheetId: sheet.sheetId, range: intersection });
                }
            }
        }
        this._queueDirty(dirty);
        return dirty;
    }

    invalidateSourceMetadata(targetUnitIdOrName: string): IUnitRange[] {
        const normalized = targetUnitIdOrName.toLowerCase();
        const dirty: IUnitRange[] = [];
        for (const [unitId, unit] of this._units) {
            if (unit.targetLiveUnitId !== targetUnitIdOrName && unit.targetName.toLowerCase() !== normalized) continue;
            dirty.push(...this._unitRanges(unitId, unit));
            this._units.delete(unitId);
        }
        this._queueDirty(dirty);
        return dirty;
    }

    drainDirtyRanges(): IUnitRange[] {
        return this._pendingDirtyRanges.splice(0);
    }

    getUnitCount(): number {
        return this._units.size;
    }

    override dispose(): void {
        super.dispose();
        this._units.clear();
        this._pendingDirtyRanges.length = 0;
    }

    private _unitRanges(unitId: string, unit: IOverlayUnit): IUnitRange[] {
        return Array.from(unit.sheets.values()).flatMap((sheet) =>
            sheet.coverage.map((range) => ({ unitId, sheetId: sheet.sheetId, range }))
        );
    }

    private _queueDirty(ranges: IUnitRange[]): void {
        for (const item of ranges) {
            if (!this._pendingDirtyRanges.some((existing) =>
                existing.unitId === item.unitId
                && existing.sheetId === item.sheetId
                && sameRange(existing.range, item.range)
            )) {
                this._pendingDirtyRanges.push(item);
            }
        }
    }

    private _mergeSheet(unit: IOverlayUnit, responseSheet: IFormulaReferenceDataSheet): IOverlaySheet {
        const sheet = unit.sheets.get(responseSheet.sheetId) ?? {
            name: responseSheet.name,
            sheetId: responseSheet.sheetId,
            rowCount: responseSheet.rowCount,
            columnCount: responseSheet.columnCount,
            coverage: [],
            cellData: new ObjectMatrix<ICellData>(),
        };
        sheet.name = responseSheet.name;
        sheet.rowCount = Math.max(sheet.rowCount, responseSheet.rowCount);
        sheet.columnCount = Math.max(sheet.columnCount, responseSheet.columnCount);
        sheet.coverage.push(...responseSheet.coverage);
        for (const { row, column, cell } of responseSheet.cells) {
            sheet.cellData.setValue(row, column, cell);
        }
        unit.sheets.set(sheet.sheetId, sheet);
        return sheet;
    }

    private _oldestCoverage(): { unitId: string; unit: IOverlayUnit; sheet: IOverlaySheet; range: IRange } | undefined {
        for (const [unitId, unit] of this._units) {
            for (const sheet of unit.sheets.values()) {
                const range = sheet.coverage[0];
                if (range) return { unitId, unit, sheet, range };
            }
        }
    }

    private _coveredCellCount(): number {
        let count = 0;
        for (const unit of this._units.values()) {
            for (const sheet of unit.sheets.values()) {
                for (const range of sheet.coverage) {
                    count += (range.endRow - range.startRow + 1) * (range.endColumn - range.startColumn + 1);
                }
            }
        }
        return count;
    }

    private _estimatedBytes(): number {
        let bytes = 0;
        for (const unit of this._units.values()) {
            for (const sheet of unit.sheets.values()) bytes += JSON.stringify(sheet.cellData.getMatrix()).length;
        }
        return bytes;
    }

    private _writeCoverageMisses(
        request: IFormulaReferenceDataRequest,
        response: IFormulaReferenceDataResponse,
        sheet: IOverlaySheet,
        coverage: IRange[]
    ): void {
        for (const requested of request.ranges) {
            if (!requested.range || (requested.sheetId && requested.sheetId !== sheet.sheetId)) continue;
            if (requested.sheetName && requested.sheetName.toLowerCase() !== sheet.name.toLowerCase()) continue;
            for (let row = requested.range.startRow; row <= requested.range.endRow; row++) {
                for (let column = requested.range.startColumn; column <= requested.range.endColumn; column++) {
                    if (response.error || !coverage.some((range) => contains(range, row, column))) {
                        sheet.cellData.setValue(row, column, { v: ErrorType.NA, t: CellValueType.STRING });
                    }
                }
            }
        }
    }

    private _createUnavailableSheets(request: IFormulaReferenceDataRequest): IFormulaReferenceDataSheet[] {
        return request.ranges
            .filter((item): item is typeof item & { range: IRange } => !!item.range)
            .map((item) => ({
                name: item.sheetName ?? item.sheetId ?? 'External',
                sheetId: item.sheetId ?? externalSheetId(request.bindingSlot ?? 0, item.sheetName ?? 'External'),
                rowCount: item.range.endRow + 1,
                columnCount: item.range.endColumn + 1,
                coverage: [item.range],
                cells: [],
            }));
    }

    private _registerTables(syntheticUnitId: string, hostUnitId: string, bindingSlot: number, unit: IOverlayUnit): void {
        const binding = this._externalReferenceModel.resolveBinding(hostUnitId, String(bindingSlot));
        if (binding.status !== 'resolved') return;
        for (const table of binding.link.tables) {
            if (!table.range || !table.sheetName) continue;
            const sheet = Array.from(unit.sheets.values()).find((item) => item.name.toLowerCase() === table.sheetName?.toLowerCase());
            if (!sheet) continue;
            this._superTableService.registerTable(syntheticUnitId, table.name, {
                sheetId: sheet.sheetId,
                titleMap: new Map(table.columns.map((column, index) => [column.name, index])),
                range: table.range,
                showHeader: table.showHeader,
            });
        }
    }
}

function contains(range: IRange, row: number, column: number): boolean {
    return row >= range.startRow && row <= range.endRow && column >= range.startColumn && column <= range.endColumn;
}

function sameRange(left: IRange, right: IRange): boolean {
    return left.startRow === right.startRow && left.endRow === right.endRow
        && left.startColumn === right.startColumn && left.endColumn === right.endColumn;
}

function intersect(left: IRange, right: IRange): IRange | undefined {
    const result = {
        startRow: Math.max(left.startRow, right.startRow),
        endRow: Math.min(left.endRow, right.endRow),
        startColumn: Math.max(left.startColumn, right.startColumn),
        endColumn: Math.min(left.endColumn, right.endColumn),
    };
    return result.startRow <= result.endRow && result.startColumn <= result.endColumn ? result : undefined;
}

function subtractRange(source: IRange, removed: IRange): IRange[] {
    const overlap = intersect(source, removed);
    if (!overlap) return [source];
    return [
        { ...source, endRow: overlap.startRow - 1 },
        { ...source, startRow: overlap.endRow + 1 },
        { startRow: overlap.startRow, endRow: overlap.endRow, startColumn: source.startColumn, endColumn: overlap.startColumn - 1 },
        { startRow: overlap.startRow, endRow: overlap.endRow, startColumn: overlap.endColumn + 1, endColumn: source.endColumn },
    ].filter((range) => range.startRow <= range.endRow && range.startColumn <= range.endColumn);
}

function externalSheetId(slot: number, name: string): string {
    return `external-sheet:${slot}:${encodeURIComponent(name)}`;
}
