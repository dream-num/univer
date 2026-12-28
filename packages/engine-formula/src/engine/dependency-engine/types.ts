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

/**
 * Dependency engine shared type declarations.
 *
 * The engine uses numeric node indexes internally and keeps the external
 * node identity in these public references. `row` and `col` are always
 * zero-based.
 */

export type CellId = number;
export type CalcNodeIndex = number;
export type ExternalNodeId = number | string;

/**
 * Supported calculation node categories.
 */
export enum CalcNodeType {
    CellFormula = 1,
    OtherFormula = 2,
    FeatureCalculation = 3,
}

/**
 * Public reference for a calculation node.
 */
export interface ICalcNodeRef {
    type: CalcNodeType;
    id: ExternalNodeId;
}

export type DynamicDependencyId = number | string;
export type DynamicResolveStatus = 'resolved' | 'unknown' | 'error';

/**
 * Decoded location for an encoded `CellId`.
 */
export interface IDecodedCell {
    unitId: string;
    sheetId: string;
    row: number;
    col: number;
}

/**
 * Decoded identity for a feature calculation id encoded by the engine.
 */
export interface IDecodedFeatureCalculationId {
    unitId: string;
    sheetId: string;
    formulaId: string;
}

/**
 * Decoded identity for an other formula id encoded by the engine.
 */
export interface IDecodedOtherFormulaId {
    unitId: string;
    sheetId: string;
    formulaId: string;
    refOffsetX: number;
    refOffsetY: number;
}

/**
 * Unit-aware rectangular range.
 */

/**
 * Dependency declaration for a calculation node.
 */
export interface ICalcNodeDeps {
    /**
     * Direct precedent cells.
     *
     * If a precedent cell is itself a `CellFormula`, it also becomes a
     * precedent node in calculation order.
     */
    cells?: CellId[];

    /**
     * Precedent ranges.
     *
     * Formula cells inside these ranges naturally become precedent nodes.
     */
    ranges?: IUnitRange[];

    /**
     * Explicit precedent calculation nodes.
     *
     * `FeatureCalculation` and `CellFormula` can be depended on explicitly.
     * `OtherFormula` cannot be used as a precedent.
     */
    nodes?: ICalcNodeRef[];

    /**
     * Dynamic dependencies such as OFFSET / INDIRECT.
     *
     * `paramDeps` are registered into the static graph so parameter changes
     * dirty the node. Runtime dependencies are patched later through a
     * `DynamicResolver`.
     */
    dynamics?: IDynamicDependency[];
}

export type ICompressedSharedFormulaPattern =
    | {
        kind: 'cell';
        unitId: string;
        sheetId: string;
        rowDelta: number;
        colDelta: number;
    }
    | {
        kind: 'range';
        unitId: string;
        sheetId: string;
        startRowDelta: number;
        startColDelta: number;
        endRowDelta: number;
        endColDelta: number;
    };

export interface ICompressedSharedFormulaGroup {
    groupId: string;
    fillRange: IUnitRange;
    patterns: ICompressedSharedFormulaPattern[];
    memberNodeIndices?: CalcNodeIndex[];
}

export interface IDynamicDependency {
    id: DynamicDependencyId;
    paramDeps: ICalcNodeDeps;
}

export interface IDynamicResolveResult {
    signature: string;
    cells?: CellId[];
    ranges?: IUnitRange[];
    nodes?: ICalcNodeRef[];
    traceCells?: CellId[];
    status?: DynamicResolveStatus;
}

export type IDynamicResolver = (
    node: ICalcNodeRef,
    dynamic: IDynamicDependency
) => IDynamicResolveResult;

/**
 * Construction options for the dependency engine.
 */
export interface IDependencyEngineOptions {
    maxRows: number;
    maxCols: number;

    /**
     * Ranges are indexed by their shorter side until this span is exceeded.
     * Very large ranges are kept in a fallback list.
     */
    maxIndexedSpan?: number;

    /**
     * Changed ranges below this cell count are scanned point-by-point against
     * direct cell dependencies.
     */
    pointScanCellLimit?: number;

    initialNodeCapacity?: number;
    initialRangeCapacity?: number;
}

/**
 * Result returned when adding or updating a node.
 */
export interface ISetNodeResult {
    nodeIndex: CalcNodeIndex;
    hasCycle: boolean;
}

/**
 * A single executable item in a dirty calculation plan.
 */
export interface ICalculationNodePlanItem {
    type: 'node';
    nodeIndex: CalcNodeIndex;
}

/**
 * A compact batch of acyclic dirty nodes.
 */
export interface ICalculationNodesPlanItem {
    type: 'nodes';
    nodeIndices: CalcNodeIndex[];
}

/**
 * A strongly-connected dirty node group that should be calculated iteratively.
 */
export interface ICalculationCyclePlanItem {
    type: 'cycle';
    nodeIndices: CalcNodeIndex[];
}

export type ICalculationPlanItem =
    | ICalculationNodePlanItem
    | ICalculationNodesPlanItem
    | ICalculationCyclePlanItem;

/**
 * One independent dirty dependency tree. Trees have no dependency edges between
 * them and can be scheduled independently by higher layers.
 */
export interface ICalculationOrderTree {
    hasCycle: boolean;
    plan: ICalculationPlanItem[];
}

/**
 * Dirty-node calculation order.
 */
export interface ICalculationOrderResult {
    hasCycle: boolean;
    calculationForest: ICalculationOrderTree[];
}

/**
 * Compact dependent list representation. A single dependent is stored as a
 * number and promoted to an array only when needed.
 */
export type DepList = CalcNodeIndex | CalcNodeIndex[];

/**
 * Internal range storage strategy.
 */
export enum RangeKind {
    RowIndexed = 1,
    ColIndexed = 2,
    Large = 3,
}

/**
 * Backward-compatible type aliases for older imports.
 */
