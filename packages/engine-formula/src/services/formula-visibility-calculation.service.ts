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

import type {
    ICellData,
    IObjectMatrixPrimitiveType,
    IWorkbookData,
    Nullable,
    Univer,
    Workbook,
} from '@univerjs/core';
import type { Observable } from 'rxjs';
import {
    createIdentifier,
    generateRandomId,
    IUniverInstanceService,
    ObjectMatrix,
    RxDisposable,
    Tools,
    UniverError,
    UniverErrorCode,
    UniverInstanceType,
} from '@univerjs/core';
import { map, takeUntil } from 'rxjs';
import type { IFormulaDatasetConfig, ISuperTable } from '../basics/common';
import type { IDefinedNameMapItem } from './defined-names.service';
import type { IFunctionService } from './function.service';
import type { IAllRuntimeData } from './runtime.service';
import type { IFormulaUnitReferenceResolveInput } from './unit-reference-resolver.service';
import { IFormulaDependencyGenerator } from '../engine/dependency/formula-dependency';
import { FormulaDataModel } from '../models/formula-data.model';
import { ICalculateFormulaService } from './calculate-formula.service';
import { IDefinedNamesService } from './defined-names.service';
import { ExternalFormulaUnitReferenceResolver } from './external-unit-reference-resolver.service';
import { ISuperTableService } from './super-table.service';
import { IFormulaUnitReferenceResolver } from './unit-reference-resolver.service';

interface IFormulaVisibilityVersion {
    readonly contextId: string;
    readonly generation: number;
    readonly dataVersion: number;
    readonly visibilityVersion: number;
}

export interface IFormulaVisibilityCalculationRequest extends IFormulaVisibilityVersion {
    readonly snapshot: IWorkbookData;
    readonly sheetId: string;
    readonly filteredOutRows: readonly number[];
    readonly publicFilteredOutRows: Readonly<Record<string, readonly number[]>>;
    readonly publicSpillCells?: IFormulaDatasetConfig['arrayFormulaCellData'][string];
    readonly publicSpillRanges?: IFormulaDatasetConfig['arrayFormulaRange'][string];
    readonly definedNames?: IDefinedNameMapItem;
    readonly tables?: ReadonlyArray<readonly [string, Omit<ISuperTable, 'titleMap'> & { titles: [string, number][] }]>;
}

type IFormulaVisibilityCells = Readonly<Record<string, IObjectMatrixPrimitiveType<Nullable<ICellData>>>>;

export interface IFormulaVisibilityCalculationResult extends IFormulaVisibilityVersion {
    readonly unitId: string;
    readonly sheetId: string;
    readonly externalUnitIds: readonly string[];
    readonly cells: IFormulaVisibilityCells;
    readonly spillCells: IFormulaVisibilityCells;
    readonly spillRanges: Readonly<IAllRuntimeData['arrayFormulaRange'][string]>;
    readonly clearedSpillCells: Readonly<Record<string, IObjectMatrixPrimitiveType<boolean>>>;
}

export interface IFormulaVisibilityCalculationService {
    /** Registration versions from the process that owns formula execution; no executable code crosses RPC. */
    functionRegistrationsChanged$(): Observable<number>;
    calculate(request: IFormulaVisibilityCalculationRequest): Promise<IFormulaVisibilityCalculationResult>;
}

export const IFormulaVisibilityCalculationService = createIdentifier<IFormulaVisibilityCalculationService>(
    'univer-pro.formula.visibility'
);

export const FORMULA_VISIBILITY_RPC_CHANNEL = 'univer-pro.formula.visibility';

export class FormulaVisibilityCalculationService extends RxDisposable implements IFormulaVisibilityCalculationService {
    private readonly _functionChanges$: Observable<number>;

    constructor(
        private readonly _createRuntime: (locale: IWorkbookData['locale']) => Univer,
        functions: IFunctionService,
        private readonly _instances: IUniverInstanceService
    ) {
        super();
        this._functionChanges$ = functions.functionsChanged$.pipe(
            map(() => functions.functionVersion),
            takeUntil(this.dispose$)
        );
    }

    functionRegistrationsChanged$(): Observable<number> {
        return this._functionChanges$;
    }

    async calculate(request: IFormulaVisibilityCalculationRequest): Promise<IFormulaVisibilityCalculationResult> {
        const { contextId, generation, dataVersion, visibilityVersion, sheetId } = request;
        const unitId = request.snapshot.id;
        const snapshot = Tools.deepClone(request.snapshot);
        // Reference and inverted-index caches use workbook IDs, even across separate injectors.
        const runtimeId = `formula-visibility-${generateRandomId(20)}`;
        const runtimeIds = new Map<string, string>([[unitId, runtimeId]]);
        const externalUnitIds = new Set<string>();
        // External workbooks provide public values; only the requested workbook is recalculated privately.
        const sources = this._instances.getAllUnitsForType<Workbook>(UniverInstanceType.UNIVER_SHEET)
            .filter((workbook) => workbook.getUnitId() !== unitId);
        const externalSnapshots = sources.map((workbook) => {
            const source = workbook.getSnapshot();
            const sheets = Object.fromEntries(workbook.getSheets().map((sheet) => [sheet.getSheetId(), {
                id: sheet.getSheetId(),
                name: sheet.getName(),
                rowCount: sheet.getRowCount(),
                columnCount: sheet.getColumnCount(),
                cellData: {},
            }]));
            const external = Tools.deepClone({
                id: source.id,
                name: source.name,
                appVersion: source.appVersion,
                locale: source.locale,
                sheetOrder: source.sheetOrder,
                styles: {},
                sheets,
                resources: [],
            });
            const externalId = `formula-visibility-${generateRandomId(20)}`;
            runtimeIds.set(external.id, externalId);
            external.id = externalId;
            return external;
        });
        const originalIds = new Map(Array.from(runtimeIds, ([original, runtime]) => [runtime, original]));
        const externalSources = new Map(sources.map((source) => [source.getUnitId(), source]));
        snapshot.id = runtimeId;
        const univer = this._createRuntime(snapshot.locale);
        try {
            const injector = univer.__getInjector();
            const createVisibilityResolver = () => {
                const resolver = injector.createInstance(ExternalFormulaUnitReferenceResolver);
                return {
                    resolve: (input: IFormulaUnitReferenceResolveInput) => {
                        const resolution = resolver.resolve({
                            ...input,
                            qualifier: runtimeIds.get(input.qualifier) ?? input.qualifier,
                        });
                        if (typeof resolution === 'string') {
                            return resolution;
                        }
                        const resolvedId = runtimeIds.get(resolution.unitId) ?? resolution.unitId;
                        const originalId = originalIds.get(resolvedId);
                        if (originalId && originalId !== unitId) {
                            if (!externalUnitIds.has(originalId)) {
                                const source = externalSources.get(originalId)!;
                                const target = injector.get(IUniverInstanceService).getUnit<Workbook>(resolvedId)!;
                                for (const sourceSheet of source.getSheets()) {
                                    const targetCells = target.getSheetBySheetId(sourceSheet.getSheetId())!.getCellMatrix();
                                    sourceSheet.getCellMatrix().forValue((row, column, cell) => {
                                        if (!cell) {
                                            return;
                                        }
                                        const value = Tools.deepClone(cell);
                                        delete value.f;
                                        delete value.si;
                                        targetCells.setValue(row, column, value);
                                    });
                                }
                            }
                            externalUnitIds.add(originalId);
                        }
                        return {
                            ...resolution,
                            unitId: resolvedId,
                        };
                    },
                };
            };
            injector.replace([IFormulaUnitReferenceResolver, { useFactory: createVisibilityResolver }]);
            for (const external of externalSnapshots) {
                univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, external);
            }
            const workbook = univer.createUnit<IWorkbookData, Workbook>(UniverInstanceType.UNIVER_SHEET, snapshot);
            const sheet = workbook.getSheetBySheetId(sheetId);
            if (!sheet) {
                throw new UniverError(
                    UniverErrorCode.WORKSHEET_NOT_FOUND,
                    `Formula visibility calculation requires an existing sheet: ${sheetId}`
                );
            }
            const model = injector.get(FormulaDataModel);
            if (request.definedNames) {
                injector.get(IDefinedNamesService).registerDefinedNames(runtimeId, Tools.deepClone(request.definedNames));
            }
            const tableService = injector.get(ISuperTableService);
            for (const [name, { titles, ...table }] of request.tables ?? []) {
                tableService.registerTable(runtimeId, name, { ...Tools.deepClone(table), titleMap: new Map(titles) });
            }
            const config: IFormulaDatasetConfig = {
                formulaData: model.getFormulaData(),
                arrayFormulaCellData: request.publicSpillCells
                    ? { [runtimeId]: Tools.deepClone(request.publicSpillCells) }
                    : model.getArrayFormulaCellData(),
                arrayFormulaRange: request.publicSpillRanges
                    ? { [runtimeId]: Tools.deepClone(request.publicSpillRanges) }
                    : model.getArrayFormulaRange(),
                forceCalculate: false,
                dirtyRanges: [],
                dirtyNameMap: {},
                dirtyDefinedNameMap: {},
                dirtyUnitFeatureMap: {},
                dirtyUnitOtherFormulaMap: {},
                calculationSettings: snapshot.calculationSettings ? { [runtimeId]: snapshot.calculationSettings } : {},
                filteredOutRows: {
                    [runtimeId]: { ...request.publicFilteredOutRows, [sheetId]: request.filteredOutRows },
                },
            };
            const dependencyGenerator = injector.get(IFormulaDependencyGenerator);
            dependencyGenerator.setVisibilityDirtyRanges(this._getVisibilityDirtyRanges(request, runtimeId, sheet.getColumnCount()));
            const calculator = injector.get(ICalculateFormulaService);
            let result: IAllRuntimeData | undefined;
            const subscription = calculator.executionCompleteListener$.subscribe((data) => {
                result = data;
            });
            try {
                await calculator.execute(config);
            } finally {
                subscription.unsubscribe();
            }
            if (!result) {
                throw new UniverError(UniverErrorCode.FORMULA_CALCULATION, 'Formula visibility calculation produced no result');
            }
            return {
                unitId,
                sheetId,
                externalUnitIds: Array.from(externalUnitIds),
                contextId,
                generation,
                dataVersion,
                visibilityVersion,
                cells: this._getCells(result.unitData, runtimeId),
                spillCells: this._getCells(result.arrayFormulaCellData, runtimeId),
                spillRanges: Tools.deepClone(result.arrayFormulaRange[runtimeId] ?? {}),
                clearedSpillCells: this._getClearedSpillCells(request, result, runtimeId),
            };
        } finally {
            univer.dispose();
        }
    }

    private _getVisibilityDirtyRanges(request: IFormulaVisibilityCalculationRequest, unitId: string, columnCount: number) {
        const { sheetId, publicFilteredOutRows, filteredOutRows } = request;
        const changedRows = new Set(publicFilteredOutRows[sheetId]);
        for (const row of new Set(filteredOutRows)) {
            if (!changedRows.delete(row)) {
                changedRows.add(row);
            }
        }
        return Array.from(changedRows, (row) => ({
            unitId,
            sheetId,
            range: { startRow: row, endRow: row, startColumn: 0, endColumn: columnCount - 1 },
        }));
    }

    private _getCells(data: IAllRuntimeData['unitData'], unitId: string): IFormulaVisibilityCells {
        const cells = Object.create(null);
        for (const [sheetId, matrix] of Object.entries(data[unitId] ?? {})) {
            cells[sheetId] = Tools.deepClone(matrix.getMatrix());
        }
        return cells;
    }

    private _getClearedSpillCells(
        request: IFormulaVisibilityCalculationRequest,
        result: IAllRuntimeData,
        runtimeId: string
    ): IFormulaVisibilityCalculationResult['clearedSpillCells'] {
        const cleared: Record<string, IObjectMatrixPrimitiveType<boolean>> = Object.create(null);
        for (const [sheetId, ranges] of Object.entries(request.publicSpillRanges ?? {})) {
            const current = result.arrayFormulaCellData[runtimeId]?.[sheetId];
            const scalar = result.unitData[runtimeId]?.[sheetId];
            const updatedRanges = result.arrayFormulaRange[runtimeId]?.[sheetId];
            const previous = request.publicSpillCells?.[sheetId];
            new ObjectMatrix(ranges).forValue((anchorRow, anchorColumn, range) => {
                if (!updatedRanges?.[anchorRow]?.[anchorColumn] && !scalar?.getValue(anchorRow, anchorColumn)) {
                    return;
                }
                for (let row = range.startRow; row <= range.endRow; row++) {
                    for (let column = range.startColumn; column <= range.endColumn; column++) {
                        if (previous?.[row]?.[column] !== undefined && current?.getValue(row, column) === undefined &&
                            scalar?.getValue(row, column) === undefined) {
                            const sheet = cleared[sheetId] ??= Object.create(null);
                            const columns = sheet[row] ??= Object.create(null);
                            columns[column] = true;
                        }
                    }
                }
            });
        }
        return cleared;
    }
}
