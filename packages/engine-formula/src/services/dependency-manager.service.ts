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

import type { IUnitRange } from '@univerjs/core';
import { createIdentifier, Disposable, ObjectMatrix } from '@univerjs/core';
import type { IDirtyUnitFeatureMap, IDirtyUnitOtherFormulaMap, IDirtyUnitSheetNameMap } from '../basics/common';
import type {
    ICalcNodeDeps,
    ICalcNodeRef,
    ICompressedSharedFormulaGroup,
    IDynamicResolver,
} from '../engine/dependency-engine/types';
import type { FormulaDependencyTree, IFormulaDependencyTree } from '../engine/dependency/dependency-tree';
import { DependencyEngine } from '../engine/dependency-engine/dependency-engine';
import { CalcNodeType } from '../engine/dependency-engine/types';

const MAX_SHEET_ROW = 1_048_575;
const MAX_SHEET_COLUMN = 16_383;

export class DependencyManagerBaseService extends Disposable {
    private _nextTreeId = 0;

    getLastTreeId(): number {
        return this._nextTreeId++;
    }

    searchDependency(ranges: IUnitRange[], exceptTreeIds?: Set<number>): Set<number> {
        const found = new Set<number>();
        for (const range of ranges) {
            this.forEachRangeDependent(range, (id) => {
                if (!exceptTreeIds?.has(id)) {
                    found.add(id);
                }
            });
        }
        return found;
    }

    override dispose(): void {
        this.reset();
        super.dispose();
    }

    private _dependencyEngineCache: DependencyEngine = new DependencyEngine({
        maxRows: 1_048_576,
        maxCols: 16_384,
    });

    reset() {
        this._nextTreeId = 0;
        this._dependencyEngineCache.reset();
    }

    private _getCellIdsAndRanges(dependencyTree: IFormulaDependencyTree) {
        const cellIds: number[] = [];
        const ranges: IUnitRange[] = [];
        for (let i = 0; i < dependencyTree.rangeList.length; i++) {
            const unitRangeWithNum = dependencyTree.rangeList[i];
            const { unitId, sheetId, range } = unitRangeWithNum;

            if (range.startRow === range.endRow && range.startColumn === range.endColumn) {
                const cellId = this._dependencyEngineCache.encodeCell(unitId, sheetId, range.startRow, range.startColumn);
                cellIds.push(cellId);
            } else {
                ranges.push({
                    unitId,
                    sheetId,
                    range,
                });
            }
        }

        return {
            cellIds,
            ranges,
        };
    }

    private _getDynamicDeps(
        dependencyTree: IFormulaDependencyTree,
        cellIds: number[],
        ranges: IUnitRange[],
        featureNodes?: ICalcNodeRef[]
    ): ICalcNodeDeps['dynamics'] {
        if (!dependencyTree.addressFunctionNodes || dependencyTree.addressFunctionNodes.length === 0) {
            return undefined;
        }

        return [
            {
                id: 'address-functions',
                paramDeps: {
                    cells: cellIds,
                    ranges,
                    nodes: featureNodes,
                },
            },
        ];
    }

    addOtherFormulaDependency(
        unitId: string,
        sheetId: string,
        formulaId: string,
        dependencyTree: IFormulaDependencyTree,
        featureNodes?: ICalcNodeRef[],
        mode: 'replace' | 'merge' = 'replace'
    ) {
        const { cellIds, ranges } = this._getCellIdsAndRanges(dependencyTree);
        const dynamics = this._getDynamicDeps(dependencyTree, cellIds, ranges, featureNodes);
        const refOffsetX = dependencyTree.refOffsetX || 0;
        const refOffsetY = dependencyTree.refOffsetY || 0;

        const key = this._dependencyEngineCache.encodeOtherFormulaId(unitId, sheetId, formulaId, refOffsetX, refOffsetY);

        const result = this._dependencyEngineCache.setOtherFormulaDeps(
            key,
            {
                cells: cellIds,
                ranges,
                nodes: featureNodes,
                dynamics,
            },
            {
                checkCycle: false,
                markDirty: false,
                mode,
            }
        );

        return result.nodeIndex;
    }

    removeOtherFormulaDependency(unitId: string, sheetId: string, formulaIds: string[]) {
        this._dependencyEngineCache.clearOtherFormulas(unitId, sheetId, formulaIds, undefined, undefined, {
            markDependentsDirty: true,
        });
    }

    clearOtherFormulaDependency(unitId: string, sheetId?: string) {
        if (sheetId) {
            this._dependencyEngineCache.clearOtherFormulas(unitId, sheetId, undefined, undefined, undefined, {
                markDependentsDirty: true,
            });
        } else {
            this._dependencyEngineCache.clearOtherFormulas(unitId, undefined, undefined, undefined, undefined, {
                markDependentsDirty: true,
            });
        }
    }

    getOtherFormulaDependency(unitId: string, sheetId: string, formulaId: string): ObjectMatrix<number> | undefined {
        let offsets: ObjectMatrix<number> | undefined;
        this._dependencyEngineCache.forEachOtherFormula(unitId, sheetId, new Set([formulaId]), (id, x, y) => {
            offsets ??= new ObjectMatrix<number>();
            offsets.setValue(x, y, id);
        });
        return offsets;
    }

    getOtherFormulaDependencyAtOffset(unitId: string, sheetId: string, formulaId: string, refOffsetX: number, refOffsetY: number) {
        const key = this._dependencyEngineCache.encodeOtherFormulaId(unitId, sheetId, formulaId, refOffsetX, refOffsetY);

        if (!this._dependencyEngineCache.hasOtherFormula(key)) {
            return undefined;
        }

        return this._dependencyEngineCache.getNodeIndex({
            type: CalcNodeType.OtherFormula,
            id: key,
        });
    }

    addFeatureFormulaDependency(unitId: string, sheetId: string, featureId: string, dependencyTree: FormulaDependencyTree) {
        const { cellIds, ranges } = this._getCellIdsAndRanges(dependencyTree);

        const key = this._dependencyEngineCache.encodeFeatureCalculationId(unitId, sheetId, featureId);

        const result = this._dependencyEngineCache.setFeatureCalculationDeps(
            key,
            {
                cells: cellIds,
                ranges,
            },
            {
                checkCycle: false,
                markDirty: false,
            }
        );

        return result.nodeIndex;
    }

    removeFeatureFormulaDependency(unitId: string, sheetId: string, featureIds: string[]) {
        const keys = featureIds.map((featureId) => this._dependencyEngineCache.encodeFeatureCalculationId(unitId, sheetId, featureId));
        this._dependencyEngineCache.removeFeatureCalculations(keys, {
            markDependentsDirty: true,
            detachDependents: true,
        });
    }

    clearFeatureFormulaDependency(unitId: string, sheetId?: string) {
        if (sheetId) {
            this._dependencyEngineCache.clearFeatureCalculations(unitId, sheetId, {
                markDependentsDirty: true,
                detachDependents: true,
            });
        } else {
            this._dependencyEngineCache.clearFeatureCalculations(unitId, undefined, {
                markDependentsDirty: true,
                detachDependents: true,
            });
        }
    }

    getFeatureFormulaDependency(unitId: string, sheetId: string, featureId: string) {
        const key = this._dependencyEngineCache.encodeFeatureCalculationId(unitId, sheetId, featureId);

        if (!this._dependencyEngineCache.hasFeatureCalculation(key)) {
            return undefined;
        }

        return this._dependencyEngineCache.getNodeIndex({
            type: CalcNodeType.FeatureCalculation,
            id: key,
        });
    }

    getFeatureFormulaDependencyNodePro(unitId: string, sheetId: string, featureId: string): ICalcNodeRef {
        return {
            type: CalcNodeType.FeatureCalculation,
            id: this._dependencyEngineCache.encodeFeatureCalculationId(unitId, sheetId, featureId),
        };
    }

    reserveFormulaDependencyCapacity(minNodeCapacity: number, minRangeCapacity = minNodeCapacity) {
        this._dependencyEngineCache.reserveDependencyCapacity(minNodeCapacity, minRangeCapacity);
    }

    addFormulaDependency(
        unitId: string,
        sheetId: string,
        row: number,
        column: number,
        dependencyTree: IFormulaDependencyTree,
        featureNodes?: ICalcNodeRef[],
        mode: 'replace' | 'merge' = 'replace'
    ) {
        const cellId = this._dependencyEngineCache.encodeCell(unitId, sheetId, row, column);
        const { cellIds, ranges } = this._getCellIdsAndRanges(dependencyTree);
        const dynamics = this._getDynamicDeps(dependencyTree, cellIds, ranges, featureNodes);
        const deps = {
            cells: cellIds,
            ranges,
            nodes: featureNodes,
            dynamics,
        };
        const result = mode === 'replace'
            ? this._dependencyEngineCache.setNewCellFormulaDeps(cellId, deps)
            : this._dependencyEngineCache.setCellFormulaDeps(
                cellId,
                deps,
                {
                    checkCycle: false,
                    markDirty: false,
                    mode,
                }
            );

        return result.nodeIndex;
    }

    addFormulaDependencyNodeOnlyPro(unitId: string, sheetId: string, row: number, column: number) {
        const cellId = this._dependencyEngineCache.encodeCell(unitId, sheetId, row, column);
        const result = this._dependencyEngineCache.setNewCellFormulaNodeOnly(cellId);

        return result.nodeIndex;
    }

    addFormulaDependencyNodeOnlyRangePro(
        unitId: string,
        sheetId: string,
        range: IUnitRange['range'],
        skip?: { row: number; col: number }
    ) {
        return this._dependencyEngineCache.setNewCellFormulaNodeOnlyRange(unitId, sheetId, range, skip);
    }

    registerCompressedSharedFormulaGroup(group: ICompressedSharedFormulaGroup) {
        this._dependencyEngineCache.registerCompressedSharedFormulaGroup(group);
    }

    clearCompressedSharedFormulaGroups(unitId?: string, sheetId?: string) {
        this._dependencyEngineCache.clearCompressedSharedFormulaGroups(unitId, sheetId);
    }

    removeFormulaDependency(unitId: string, sheetId: string, row: number, column: number) {
        const cellId = this._dependencyEngineCache.encodeCell(unitId, sheetId, row, column);
        this._dependencyEngineCache.removeCellFormula(cellId, {
            markDependentsDirty: true,
        });
    }

    clearFormulaDependency(unitId: string, sheetId?: string) {
        this._dependencyEngineCache.clearCompressedSharedFormulaGroups(unitId, sheetId);

        if (sheetId) {
            this._dependencyEngineCache.clearCellFormulas(unitId, sheetId, {
                markDependentsDirty: true,
            });
        } else {
            this._dependencyEngineCache.clearCellFormulas(unitId, undefined, {
                markDependentsDirty: true,
            });
        }
    }

    getFormulaDependency(unitId: string, sheetId: string, row: number, column: number) {
        const cellId = this._dependencyEngineCache.encodeCell(unitId, sheetId, row, column);

        if (!this._dependencyEngineCache.hasCellFormula(cellId)) {
            return undefined;
        }

        return this._dependencyEngineCache.getNodeIndex({
            type: CalcNodeType.CellFormula,
            id: cellId,
        });
    }

    markIndicesChanged(indices: number[], options?: { onlySelf?: boolean }) {
        this._dependencyEngineCache.markCalcNodeIndicesChanged(indices, options);
    }

    recordCalculationRegionRead(index: number, read: boolean): void {
        this._dependencyEngineCache.recordCalculationRegionRead(index, read);
    }

    getCalculationRegionRead(index: number): boolean | undefined {
        return this._dependencyEngineCache.getCalculationRegionRead(index);
    }

    markIterationSettingsChanged(unitIds: string[]): void {
        this._dependencyEngineCache.markIterationSettingsChanged(unitIds);
    }

    markRangesChanged(
        ranges: IUnitRange[],
        options?: {
            includeFormulaCells?: boolean;
            coalesce?: boolean;
        }
    ) {
        this._dependencyEngineCache.markRangesChanged(ranges, options);
    }

    markDirtyFeatureCalculations(dirtyFeatureMap: IDirtyUnitFeatureMap) {
        const nodes: ICalcNodeRef[] = [];

        Object.keys(dirtyFeatureMap).forEach((unitId) => {
            const sheetMap = dirtyFeatureMap[unitId];
            if (sheetMap == null) return;

            Object.keys(sheetMap).forEach((sheetId) => {
                const featureMap = sheetMap[sheetId];
                if (featureMap == null) return;

                Object.keys(featureMap).forEach((featureId) => {
                    nodes.push(this.getFeatureFormulaDependencyNodePro(unitId, sheetId, featureId));
                });
            });
        });

        this._dependencyEngineCache.markCalcNodesChanged(nodes);
    }

    markDirtyOtherFormulas(dirtyOtherFormulaMap: IDirtyUnitOtherFormulaMap) {
        Object.keys(dirtyOtherFormulaMap).forEach((unitId) => {
            const sheetMap = dirtyOtherFormulaMap[unitId];
            if (sheetMap == null) return;

            Object.keys(sheetMap).forEach((sheetId) => {
                const formulaMap = sheetMap[sheetId];
                if (formulaMap == null) return;

                this._dependencyEngineCache.markOtherFormulasChanged(unitId, sheetId, Object.keys(formulaMap));
            });
        });
    }

    markDirtySheetNames(dirtyNameMap: IDirtyUnitSheetNameMap) {
        const ranges: IUnitRange[] = [];

        Object.keys(dirtyNameMap).forEach((unitId) => {
            const sheetMap = dirtyNameMap[unitId];
            if (sheetMap == null) return;

            Object.keys(sheetMap).forEach((sheetId) => {
                ranges.push({
                    unitId,
                    sheetId,
                    range: {
                        startRow: 0,
                        endRow: MAX_SHEET_ROW,
                        startColumn: 0,
                        endColumn: MAX_SHEET_COLUMN,
                    },
                });
            });
        });

        this._dependencyEngineCache.markRangesChanged(ranges, {
            includeFormulaCells: false,
        });
    }

    markAllDirty() {
        this._dependencyEngineCache.markAllDirty();
    }

    clearCalculatedDirty(indices: number[]) {
        this._dependencyEngineCache.clearCalculatedDirty(indices);
    }

    clearAllDirty(): void {
        this._dependencyEngineCache.clearAllDirty();
    }

    invalidateFormulaCell(unitId: string, sheetId: string, row: number, column: number): void {
        this._dependencyEngineCache.removeCellFormula(
            this._dependencyEngineCache.encodeCell(unitId, sheetId, row, column),
            { markDependentsDirty: true }
        );
    }

    hasDynamicDeps(node: ICalcNodeRef) {
        return this._dependencyEngineCache.hasDynamicDeps(node);
    }

    hasDynamicDepsByIndex(nodeIndex: number) {
        return this._dependencyEngineCache.hasDynamicDeps(this._dependencyEngineCache.getNodeRefByIndex(nodeIndex));
    }

    refreshDynamicDeps(node: ICalcNodeRef, resolver: IDynamicResolver) {
        return this._dependencyEngineCache.refreshDynamicDeps(node, resolver);
    }

    refreshDynamicDepsByIndex(nodeIndex: number, resolver: IDynamicResolver, markDirty = true) {
        return this._dependencyEngineCache.refreshDynamicDeps(
            this._dependencyEngineCache.getNodeRefByIndex(nodeIndex),
            resolver,
            markDirty
        );
    }

    hasUncalculatedDirtyPrecedentByIndex(
        nodeIndex: number,
        calculatedNodeIndices: ReadonlySet<number>
    ) {
        return this._dependencyEngineCache.hasUncalculatedDirtyPrecedentByIndex(
            nodeIndex,
            calculatedNodeIndices
        );
    }

    queryDirtyCells(...args: Parameters<DependencyEngine['queryDirtyCells']>) {
        return this._dependencyEngineCache.queryDirtyCells(...args);
    }

    queryCellHasInputs(...args: Parameters<DependencyEngine['queryCellHasInputs']>) {
        return this._dependencyEngineCache.queryCellHasInputs(...args);
    }

    createQueryInvalidation(...args: Parameters<DependencyEngine['createQueryInvalidation']>) {
        return this._dependencyEngineCache.createQueryInvalidation(...args);
    }

    forEachRangeDependent(range: IUnitRange, visit: (index: number) => void) {
        this._dependencyEngineCache.forEachDependentByRange(range, (_node, index) => visit(index));
    }

    forEachFormulaInRange(range: IUnitRange, visit: (index: number) => void) {
        this._dependencyEngineCache.forEachFormulaInRange(range, visit);
    }

    forEachPrecedentNodeByIndex(nodeIndex: number, cb: (precedentNodeIndex: number) => void) {
        this._dependencyEngineCache.forEachPrecedentNodeByIndex(nodeIndex, (_node, precedentNodeIndex) => {
            cb(precedentNodeIndex);
        });
    }

    forEachDependentNodeByIndex(nodeIndex: number, cb: (dependentNodeIndex: number) => void) {
        this._dependencyEngineCache.forEachDependentByIndex(nodeIndex, (_node, dependentNodeIndex) => {
            cb(dependentNodeIndex);
        });
    }

    prepareDynamicDependencies(resolver: IDynamicResolver) {
        return this._dependencyEngineCache.prepareDynamicDependencies(resolver);
    }

    getCalculationOrder(options?: {
        detectCycles?: boolean;
        circularOnly?: boolean;
    }) {
        return this._dependencyEngineCache.getCalculationOrder(options);
    }
}

export class DependencyManagerService extends DependencyManagerBaseService {}

export type IDependencyManagerService = Pick<DependencyManagerService, keyof DependencyManagerService>;
export const IDependencyManagerService = createIdentifier<IDependencyManagerService>(
    'univer.formula.dependency-manager.service'
);
