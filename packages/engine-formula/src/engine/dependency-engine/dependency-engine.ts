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
import { Tools } from '@univerjs/core';
import type {
    CalcNodeIndex,
    CellId,
    DepList,
    ExternalNodeId,
    ICalcNodeDeps,
    ICalcNodeRef,
    ICalculationOrderResult,
    ICalculationOrderTree,
    ICalculationPlanItem,
    ICompressedSharedFormulaGroup,
    ICompressedSharedFormulaPattern,
    IDecodedCell,
    IDecodedFeatureCalculationId,
    IDecodedOtherFormulaId,
    IDependencyEngineOptions,
    IDynamicDependency,
    IDynamicResolver,
    IDynamicResolveResult,
    ISetNodeResult,
} from './types';
import { CellCodec } from './cell-codec';
import { FormulaCellIndex } from './formula-cell-index';
import {
    addToDepMap,
    assertCellNodeId,
    coalesceAlignedRanges,
    depListAdd,
    depListRemove,
    forEachDepList,
    growUintEightArray,
    growUintThirtyTwoArray,
    normalizeRange,
    rangeContainsCell,
    removeFromDepMap,
    uniqueNodeRefs,
    uniqueSortedNumbers,
} from './helpers';
import { PointSubscriptionIndex } from './point-subscription-index';
import { RangeIndex } from './range-index';
import { CalcNodeType } from './types';

const EXTERNAL_NODE_ID_SEPARATOR = '\0';
const CALCULATION_NODE_PLAN_CHUNK_SIZE = 8192;

interface IDirtySccResult {
    componentNodes: CalcNodeIndex[];
    componentStarts: number[];
}

interface ITarjanFrame {
    nodeIndex: CalcNodeIndex;
    dependents: CalcNodeIndex[];
    nextDependentIndex: number;
    parentNodeIndex?: CalcNodeIndex;
}

interface INormalizedCalcNodeDeps {
    cells: CellId[];
    ranges: IUnitRange[];
    nodes: ICalcNodeRef[];
    dynamics: IDynamicDependency[];
}

interface IDynamicRuntimeDeps {
    cells: CellId[];
    ranges: IUnitRange[];
    nodes: CalcNodeIndex[];
}

interface IRegisteredCompressedSharedFormulaGroup {
    groupId: string;
    fillRange: IUnitRange;
    patterns: ICompressedSharedFormulaPattern[];
    sourceEntryIds: number[];
    memberNodeIndices?: CalcNodeIndex[];
}

interface ICompressedSharedFormulaSourceEntry {
    groupIndex: number;
    patternIndex: number;
    sourceCoverage: IUnitRange;
    active: boolean;
}

/**
 * Incremental dependency cache for formula calculation.
 *
 * The public API accepts direct cells, ranges, and explicit calc-node
 * dependencies. Internally the graph direction is always
 * `precedent -> dependent`, which makes dirty propagation and topological
 * sorting cheap after changes.
 */
export class DependencyEngine {
    readonly codec: CellCodec;

    private readonly _maxIndexedSpan: number;
    private readonly _pointScanCellLimit: number;
    private readonly _initialNodeCapacity: number;
    private readonly _initialRangeCapacity: number;

    /**
     * Direct cell precedent -> dependent calculation nodes.
     */
    directDeps!: Map<CellId, DepList>;

    /**
     * Explicit calc-node precedent -> dependent calculation nodes.
     */
    nodeDeps!: Map<CalcNodeIndex, DepList>;

    rangeIndex!: RangeIndex;

    /**
     * CellFormula id -> internal node index.
     */
    cellFormulaToIndex!: Map<CellId, CalcNodeIndex>;

    /**
     * OtherFormula id -> internal node index.
     */
    otherFormulaToIndex!: Map<ExternalNodeId, CalcNodeIndex>;

    /**
     * FeatureCalculation id -> internal node index.
     */
    featureCalculationToIndex!: Map<ExternalNodeId, CalcNodeIndex>;

    /**
     * Internal node index -> raw external id.
     */
    indexToNodeId!: ExternalNodeId[];

    dirty!: Uint8Array;
    inQueue!: Uint8Array;

    private _indexToNodeType!: Uint8Array;

    private _cellPrecedents!: Array<CellId[] | undefined>;
    private _rangePrecedents!: Array<IUnitRange[] | undefined>;
    private _nodePrecedents!: Array<CalcNodeIndex[] | undefined>;

    private _dynamicDeps!: Array<IDynamicDependency[] | undefined>;
    private _dynamicSignature!: Array<string | undefined>;

    private _runtimeDirectDeps!: Map<CellId, DepList>;
    private _runtimeNodeDeps!: Map<CalcNodeIndex, DepList>;
    private _runtimeRangeIndex!: RangeIndex;
    private _runtimeCellPrecedents!: Array<CellId[] | undefined>;
    private _runtimeRangePrecedents!: Array<IUnitRange[] | undefined>;
    private _runtimeNodePrecedents!: Array<CalcNodeIndex[] | undefined>;

    private _activeNode!: Uint8Array;
    // 0 is unobserved, 1 is independent and 2 read the calculation region.
    private _regionReads!: Uint8Array;

    recordCalculationRegionRead(index: CalcNodeIndex, read: boolean): void {
        this._regionReads[index] = read ? 2 : 1;
    }

    getCalculationRegionRead(index: CalcNodeIndex): boolean | undefined {
        const state = this._regionReads[index];
        return state === 0 ? undefined : state === 2;
    }

    private _seenNodeEpoch!: Uint32Array;
    private _visitNodeEpoch!: Uint32Array;

    private _edgeSeenEpoch!: Uint32Array;
    private _tarjanSeenEpoch!: Uint32Array;
    private _tarjanIndexArr!: Uint32Array;
    private _tarjanLowArr!: Uint32Array;
    private _tarjanOnStack!: Uint8Array;

    private _emitEpoch = 1;
    private _visitEpoch = 1;
    private _edgeEpoch = 1;
    private _tarjanEpoch = 1;

    private readonly _propQueue: CalcNodeIndex[] = [];
    private readonly _dirtyList: CalcNodeIndex[] = [];
    private _calculationGraphNodeMask!: Uint8Array;
    private _activeNodeCount = 0;
    private _dirtyNodeCount = 0;

    private _directPointIndex!: PointSubscriptionIndex;
    private _runtimeDirectPointIndex!: PointSubscriptionIndex;
    private _formulaCellIndex!: FormulaCellIndex;
    private _sharedFormulaGroups!: IRegisteredCompressedSharedFormulaGroup[];
    private _sharedFormulaGroupIndexById!: Map<string, number>;
    private _sharedFormulaMembershipByNode!: Int32Array;
    private _sharedFormulaSourceEntries!: ICompressedSharedFormulaSourceEntry[];
    private _sharedFormulaSourceRangeIndex!: RangeIndex;

    constructor(options: IDependencyEngineOptions) {
        this._maxIndexedSpan = options.maxIndexedSpan ?? 4096;
        this._pointScanCellLimit = options.pointScanCellLimit ?? 4096;
        this._initialNodeCapacity = Math.max(16, options.initialNodeCapacity ?? 1024);
        this._initialRangeCapacity = Math.max(16, options.initialRangeCapacity ?? 1024);

        this.codec = new CellCodec(options.maxRows, options.maxCols);

        this.reset();
    }

    /**
     * Clears all graph data and recreates large internal storage at the initial
     * capacity so old arrays, maps, and indexes can be reclaimed by GC.
     */
    reset(): void {
        this.codec.reset();

        this.directDeps = new Map<CellId, DepList>();
        this.nodeDeps = new Map<CalcNodeIndex, DepList>();
        this.rangeIndex = new RangeIndex(
            this.codec,
            this._initialRangeCapacity,
            this._maxIndexedSpan
        );
        this._runtimeDirectDeps = new Map<CellId, DepList>();
        this._runtimeNodeDeps = new Map<CalcNodeIndex, DepList>();
        this._runtimeRangeIndex = new RangeIndex(
            this.codec,
            this._initialRangeCapacity,
            this._maxIndexedSpan
        );

        this.cellFormulaToIndex = new Map<CellId, CalcNodeIndex>();
        this.otherFormulaToIndex = new Map<ExternalNodeId, CalcNodeIndex>();
        this.featureCalculationToIndex = new Map<ExternalNodeId, CalcNodeIndex>();
        this.indexToNodeId = [];

        this._indexToNodeType = new Uint8Array(this._initialNodeCapacity);

        this.dirty = new Uint8Array(this._initialNodeCapacity);
        this.inQueue = new Uint8Array(this._initialNodeCapacity);
        this._activeNode = new Uint8Array(this._initialNodeCapacity);
        this._regionReads = new Uint8Array(this._initialNodeCapacity);

        this._cellPrecedents = [];
        this._rangePrecedents = [];
        this._nodePrecedents = [];
        this._dynamicDeps = [];
        this._dynamicSignature = [];
        this._runtimeCellPrecedents = [];
        this._runtimeRangePrecedents = [];
        this._runtimeNodePrecedents = [];

        this._seenNodeEpoch = new Uint32Array(this._initialNodeCapacity);
        this._visitNodeEpoch = new Uint32Array(this._initialNodeCapacity);
        this._edgeSeenEpoch = new Uint32Array(this._initialNodeCapacity);
        this._tarjanSeenEpoch = new Uint32Array(this._initialNodeCapacity);
        this._tarjanIndexArr = new Uint32Array(this._initialNodeCapacity);
        this._tarjanLowArr = new Uint32Array(this._initialNodeCapacity);
        this._tarjanOnStack = new Uint8Array(this._initialNodeCapacity);

        this._emitEpoch = 1;
        this._visitEpoch = 1;
        this._edgeEpoch = 1;
        this._tarjanEpoch = 1;

        this._propQueue.length = 0;
        this._dirtyList.length = 0;
        this._activeNodeCount = 0;
        this._dirtyNodeCount = 0;

        this._directPointIndex = new PointSubscriptionIndex(
            this.codec,
            this._pointScanCellLimit
        );
        this._runtimeDirectPointIndex = new PointSubscriptionIndex(
            this.codec,
            this._pointScanCellLimit
        );
        this._formulaCellIndex = new FormulaCellIndex(
            this.codec,
            this.indexToNodeId
        );
        this._sharedFormulaGroups = [];
        this._sharedFormulaGroupIndexById = new Map();
        this._sharedFormulaMembershipByNode = new Int32Array(this._initialNodeCapacity);
        this._sharedFormulaMembershipByNode.fill(-1);
        this._sharedFormulaSourceEntries = [];
        this._sharedFormulaSourceRangeIndex = new RangeIndex(
            this.codec,
            this._initialRangeCapacity,
            this._maxIndexedSpan
        );
    }

    encodeCell(unitId: string, sheetId: string, row: number, col: number): CellId {
        return this.codec.encodeCell(unitId, sheetId, row, col);
    }

    reserveDependencyCapacity(minNodeCapacity: number, minRangeCapacity = minNodeCapacity): void {
        this._ensureNodeCapacity(minNodeCapacity);
        this.rangeIndex.reserveCapacity(minRangeCapacity);
        this._runtimeRangeIndex.reserveCapacity(minRangeCapacity);
        this._sharedFormulaSourceRangeIndex.reserveCapacity(minRangeCapacity);
    }

    decodeCell(cell: CellId): IDecodedCell {
        return this.codec.decodeCell(cell);
    }

    encodeFeatureCalculationId(unitId: string, sheetId: string, formulaId: string): string {
        return `${unitId}${EXTERNAL_NODE_ID_SEPARATOR}${sheetId}${EXTERNAL_NODE_ID_SEPARATOR}${formulaId}`;
    }

    decodeFeatureCalculationId(id: ExternalNodeId): IDecodedFeatureCalculationId {
        const decoded = this._tryDecodeFeatureCalculationId(id);

        if (decoded === undefined) {
            throw new Error(`Invalid feature calculation id: ${String(id)}`);
        }

        return decoded;
    }

    encodeOtherFormulaId(
        unitId: string,
        sheetId: string,
        formulaId: string,
        refOffsetX: number,
        refOffsetY: number
    ): string {
        return `${unitId}${EXTERNAL_NODE_ID_SEPARATOR}${sheetId}${EXTERNAL_NODE_ID_SEPARATOR}${formulaId}${EXTERNAL_NODE_ID_SEPARATOR}${refOffsetX}${EXTERNAL_NODE_ID_SEPARATOR}${refOffsetY}`;
    }

    decodeOtherFormulaId(id: ExternalNodeId): IDecodedOtherFormulaId {
        const decoded = this._tryDecodeOtherFormulaId(id);

        if (decoded === undefined) {
            throw new Error(`Invalid other formula id: ${String(id)}`);
        }

        return decoded;
    }

    setCellFormulaDeps(
        cell: CellId,
        deps: ICalcNodeDeps,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult {
        return this._setCalcNodeDepsByType(
            CalcNodeType.CellFormula,
            cell,
            deps,
            options?.checkCycle ?? true,
            options?.markDirty ?? true,
            options?.mode === 'merge'
        );
    }

    setNewCellFormulaDeps(cell: CellId, deps: ICalcNodeDeps): ISetNodeResult {
        const existingNodeIndex = this.cellFormulaToIndex.get(cell);

        if (existingNodeIndex !== undefined && this._activeNode[existingNodeIndex] === 1) {
            // Value-only recalculation can register the same shared-formula edges again.
            // Keep existing subscriptions when the normalized static dependencies are unchanged.
            if (this._sharedFormulaMembershipByNode[existingNodeIndex] < 0 &&
                this._hasSameStaticDeps(existingNodeIndex, deps)) {
                return { nodeIndex: existingNodeIndex, hasCycle: false };
            }
            return this.setCellFormulaDeps(cell, deps, {
                checkCycle: false,
                markDirty: false,
            });
        }

        const nodeIndex = this._getOrCreateNodeIndexByType(CalcNodeType.CellFormula, cell);
        const normalized = this._normalizeCalcNodeDeps(deps);
        const nodeDeps = this._resolveExplicitNodeDeps(normalized.nodes);

        this._formulaCellIndex.addFormulaCell(cell, nodeIndex);
        this._activeNodeCount++;
        this._activeNode[nodeIndex] = 1;

        this._addNewNodeDepsOnly(
            nodeIndex,
            normalized.cells,
            normalized.ranges,
            nodeDeps
        );

        if (normalized.dynamics.length > 0) {
            this._setNodeDynamicDeps(nodeIndex, normalized.dynamics);
        }

        return {
            nodeIndex,
            hasCycle: false,
        };
    }

    setNewCellFormulaNodeOnly(cell: CellId): ISetNodeResult {
        const existingNodeIndex = this.cellFormulaToIndex.get(cell);

        if (existingNodeIndex !== undefined && this._activeNode[existingNodeIndex] === 1) {
            return this.setCellFormulaDeps(cell, {}, {
                checkCycle: false,
                markDirty: false,
            });
        }

        const nodeIndex = this._getOrCreateNodeIndexByType(CalcNodeType.CellFormula, cell);

        this._formulaCellIndex.addFormulaCell(cell, nodeIndex);
        this._activeNodeCount++;
        this._activeNode[nodeIndex] = 1;

        return {
            nodeIndex,
            hasCycle: false,
        };
    }

    setNewCellFormulaNodeOnlyRange(
        unitId: string,
        sheetId: string,
        range: IUnitRange['range'],
        skip?: { row: number; col: number }
    ): CalcNodeIndex[] {
        const sheetKey = this.codec.encodeSheet(unitId, sheetId);
        const sheetBase = sheetKey * this.codec.sheetSize;
        const nodeIndices: CalcNodeIndex[] = [];

        for (let row = range.startRow; row <= range.endRow; row++) {
            const rowBase = sheetBase + row * this.codec.maxCols;

            for (let col = range.startColumn; col <= range.endColumn; col++) {
                if (skip != null && skip.row === row && skip.col === col) {
                    continue;
                }

                const cell = rowBase + col;
                const existingNodeIndex = this.cellFormulaToIndex.get(cell);

                if (existingNodeIndex !== undefined && this._activeNode[existingNodeIndex] === 1) {
                    nodeIndices.push(this.setCellFormulaDeps(cell, {}, {
                        checkCycle: false,
                        markDirty: false,
                    }).nodeIndex);
                    continue;
                }

                const nodeIndex = this._getOrCreateNodeIndexByType(CalcNodeType.CellFormula, cell);

                this._formulaCellIndex.addFormulaCellByPosition(sheetKey, row, col, nodeIndex);
                this._activeNodeCount++;
                this._activeNode[nodeIndex] = 1;
                nodeIndices.push(nodeIndex);
            }
        }

        return nodeIndices;
    }

    setOtherFormulaDeps(
        id: ExternalNodeId,
        deps: ICalcNodeDeps,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult {
        return this._setCalcNodeDepsByType(
            CalcNodeType.OtherFormula,
            id,
            deps,
            options?.checkCycle ?? true,
            options?.markDirty ?? true,
            options?.mode === 'merge'
        );
    }

    setFeatureCalculationDeps(
        id: ExternalNodeId,
        deps: ICalcNodeDeps,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult {
        return this._setCalcNodeDepsByType(
            CalcNodeType.FeatureCalculation,
            id,
            deps,
            options?.checkCycle ?? true,
            options?.markDirty ?? true,
            options?.mode === 'merge'
        );
    }

    /**
     * Adds or replaces dependencies for any calculation node type.
     */
    setCalcNodeDeps(
        node: ICalcNodeRef,
        deps: ICalcNodeDeps,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult {
        return this._setCalcNodeDepsByType(
            node.type,
            node.id,
            deps,
            options?.checkCycle ?? true,
            options?.markDirty ?? true,
            options?.mode === 'merge'
        );
    }

    registerCompressedSharedFormulaGroup(groupInput: ICompressedSharedFormulaGroup): void {
        this.unregisterCompressedSharedFormulaGroup(groupInput.groupId);

        const groupIndex = this._sharedFormulaGroups.length;
        const normalizedFillRange = normalizeRange(groupInput.fillRange);
        const fillRange = {
            ...normalizedFillRange,
            range: { ...normalizedFillRange.range },
        };
        const group: IRegisteredCompressedSharedFormulaGroup = {
            groupId: groupInput.groupId,
            fillRange,
            patterns: groupInput.patterns.slice(),
            sourceEntryIds: [],
            memberNodeIndices: groupInput.memberNodeIndices?.slice(),
        };

        this._sharedFormulaGroups.push(group);
        this._sharedFormulaGroupIndexById.set(group.groupId, groupIndex);
        if (groupInput.memberNodeIndices != null) {
            this._markCompressedSharedFormulaMembershipByNodeIndices(groupIndex, groupInput.memberNodeIndices);
        } else {
            this._markCompressedSharedFormulaMembership(groupIndex, fillRange);
        }

        for (let patternIndex = 0; patternIndex < group.patterns.length; patternIndex++) {
            const sourceCoverage = this._getCompressedSharedSourceCoverage(
                fillRange,
                group.patterns[patternIndex]
            );
            const sourceEntryId = this._sharedFormulaSourceEntries.length;

            this._sharedFormulaSourceEntries.push({
                groupIndex,
                patternIndex,
                sourceCoverage,
                active: true,
            });
            group.sourceEntryIds.push(sourceEntryId);
            this._sharedFormulaSourceRangeIndex.addRange(sourceEntryId, sourceCoverage);
        }
    }

    unregisterCompressedSharedFormulaGroup(groupId: string): void {
        const groupIndex = this._sharedFormulaGroupIndexById.get(groupId);
        if (groupIndex === undefined) return;

        const group = this._sharedFormulaGroups[groupIndex];
        this._sharedFormulaGroupIndexById.delete(groupId);

        for (let i = 0; i < group.sourceEntryIds.length; i++) {
            const sourceEntryId = group.sourceEntryIds[i];
            const entry = this._sharedFormulaSourceEntries[sourceEntryId];

            if (entry) {
                entry.active = false;
            }

            this._sharedFormulaSourceRangeIndex.removeNode(sourceEntryId);
        }

        if (group.memberNodeIndices != null) {
            this._clearCompressedSharedFormulaMembershipByNodeIndices(groupIndex, group.memberNodeIndices);
        } else {
            this._clearCompressedSharedFormulaMembership(groupIndex, group.fillRange);
        }
    }

    clearCompressedSharedFormulaGroups(unitId?: string, sheetId?: string): void {
        const groupIds: string[] = [];

        for (let groupIndex = 0; groupIndex < this._sharedFormulaGroups.length; groupIndex++) {
            const group = this._sharedFormulaGroups[groupIndex];
            if (!this._sharedFormulaGroupIndexById.has(group.groupId)) continue;
            if (unitId !== undefined && group.fillRange.unitId !== unitId) continue;
            if (sheetId !== undefined && group.fillRange.sheetId !== sheetId) continue;

            groupIds.push(group.groupId);
        }

        for (let i = 0; i < groupIds.length; i++) {
            this.unregisterCompressedSharedFormulaGroup(groupIds[i]);
        }
    }

    // eslint-disable-next-line max-lines-per-function, complexity
    private _setCalcNodeDepsByType(
        type: CalcNodeType,
        id: ExternalNodeId,
        deps: ICalcNodeDeps,
        checkCycle: boolean,
        markDirty: boolean,
        mergeDeps: boolean
    ): ISetNodeResult {
        const nodeIndex = this._getOrCreateNodeIndexByType(type, id);
        const wasActive = this._activeNode[nodeIndex] === 1;
        const isReplacingCompressedSharedCellFormula =
            wasActive &&
            type === CalcNodeType.CellFormula &&
            !this._isEmptyCalcNodeDeps(deps) &&
            this._sharedFormulaMembershipByNode[nodeIndex] >= 0;

        const shouldKeepOldDeps = wasActive && (checkCycle || mergeDeps);
        const oldCellDeps = shouldKeepOldDeps
            ? this._cellPrecedents[nodeIndex]?.slice() ?? []
            : [];
        const oldRangeDeps = shouldKeepOldDeps
            ? this._rangePrecedents[nodeIndex]?.slice() ?? []
            : [];
        const oldNodeDeps = shouldKeepOldDeps
            ? this._nodePrecedents[nodeIndex]?.slice() ?? []
            : [];

        const normalized = this._normalizeCalcNodeDeps(deps);
        const cellDeps = normalized.cells;
        const rangeDeps = normalized.ranges;
        const nodeRefs = normalized.nodes;
        const nodeDeps = this._resolveExplicitNodeDeps(nodeRefs);
        const oldDynamicDeps = this._dynamicDeps[nodeIndex] ?? [];
        const nextDynamicDeps = mergeDeps
            ? this._mergeDynamicDeps(oldDynamicDeps, normalized.dynamics)
            : normalized.dynamics;
        const nextCellDeps = mergeDeps
            ? this._mergeSortedUniqueNumbers(oldCellDeps, cellDeps)
            : cellDeps;
        const nextRangeDeps = mergeDeps
            ? this._mergeRangeDeps(oldRangeDeps, rangeDeps)
            : rangeDeps;
        const nextNodeDeps = mergeDeps
            ? this._mergeSortedUniqueNumbers(oldNodeDeps, nodeDeps)
            : nodeDeps;

        const keepStaticDeps = wasActive && type === CalcNodeType.OtherFormula &&
            this._hasSameNormalizedStaticDeps(nodeIndex, nextCellDeps, nextRangeDeps, nextNodeDeps);

        if (wasActive && !keepStaticDeps) {
            this._removeNodeDepsOnly(nodeIndex);
        }

        if (checkCycle) {
            const hasCycle = this._wouldCreateCycleForNewDeps(
                nodeIndex,
                nextCellDeps,
                nextRangeDeps,
                nextNodeDeps
            );

            if (hasCycle) {
                if (wasActive && !keepStaticDeps) {
                    this._addNodeDepsOnly(
                        nodeIndex,
                        oldCellDeps,
                        oldRangeDeps,
                        oldNodeDeps
                    );
                }

                return {
                    nodeIndex,
                    hasCycle: true,
                };
            }
        }

        if (isReplacingCompressedSharedCellFormula) {
            this._unregisterCompressedSharedFormulaGroupByNode(nodeIndex);
        }

        if (!wasActive && type === CalcNodeType.CellFormula) {
            assertCellNodeId(id);
            this._formulaCellIndex.addFormulaCell(id, nodeIndex);
        }

        if (!wasActive) {
            this._activeNodeCount++;
        }

        this._activeNode[nodeIndex] = 1;

        if (!keepStaticDeps) {
            this._addNodeDepsOnly(
                nodeIndex,
                nextCellDeps,
                nextRangeDeps,
                nextNodeDeps
            );
        }
        // Reparsed OtherFormulas create fresh descriptors. Keep resolved runtime edges
        // until the descriptor changes, or source edits cannot reach INDIRECT/OFFSET users.
        if (type !== CalcNodeType.OtherFormula || !Tools.diffValue(oldDynamicDeps, nextDynamicDeps)) {
            this._setNodeDynamicDeps(nodeIndex, nextDynamicDeps);
        }

        if (markDirty) {
            this._markNodeIndexDirty(nodeIndex, true);
            this._propagateDirtyQueue();
        }

        return {
            nodeIndex,
            hasCycle: false,
        };
    }

    setManyCalcNodeDeps(
        changes: Array<{
            node: ICalcNodeRef;
            deps: ICalcNodeDeps;
        }>,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult[] {
        const markDirty = options?.markDirty ?? true;
        const checkCycle = options?.checkCycle ?? true;
        const mergeDeps = options?.mode === 'merge';
        const results = new Array<ISetNodeResult>(changes.length);
        const changedNodes: CalcNodeIndex[] = [];

        for (let i = 0; i < changes.length; i++) {
            const change = changes[i];

            const result = this._setCalcNodeDepsByType(
                change.node.type,
                change.node.id,
                change.deps,
                checkCycle,
                false,
                mergeDeps
            );

            results[i] = result;

            if (!result.hasCycle) {
                changedNodes.push(result.nodeIndex);
            }
        }

        if (markDirty && changedNodes.length > 0) {
            this._markCalcNodeIndicesChanged(changedNodes);
        }

        return results;
    }

    setManyCellFormulaDeps(
        changes: Array<{
            cell: CellId;
            deps: ICalcNodeDeps;
        }>,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult[] {
        const markDirty = options?.markDirty ?? true;
        const checkCycle = options?.checkCycle ?? true;
        const mergeDeps = options?.mode === 'merge';
        const results = new Array<ISetNodeResult>(changes.length);
        const changedNodes: CalcNodeIndex[] = [];

        for (let i = 0; i < changes.length; i++) {
            const change = changes[i];
            const result = this._setCalcNodeDepsByType(
                CalcNodeType.CellFormula,
                change.cell,
                change.deps,
                checkCycle,
                false,
                mergeDeps
            );

            results[i] = result;

            if (!result.hasCycle) {
                changedNodes.push(result.nodeIndex);
            }
        }

        if (markDirty && changedNodes.length > 0) {
            this._markCalcNodeIndicesChanged(changedNodes);
        }

        return results;
    }

    setManyOtherFormulaDeps(
        changes: Array<{
            id: ExternalNodeId;
            deps: ICalcNodeDeps;
        }>,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult[] {
        const markDirty = options?.markDirty ?? true;
        const checkCycle = options?.checkCycle ?? true;
        const mergeDeps = options?.mode === 'merge';
        const results = new Array<ISetNodeResult>(changes.length);
        const changedNodes: CalcNodeIndex[] = [];

        for (let i = 0; i < changes.length; i++) {
            const change = changes[i];
            const result = this._setCalcNodeDepsByType(
                CalcNodeType.OtherFormula,
                change.id,
                change.deps,
                checkCycle,
                false,
                mergeDeps
            );

            results[i] = result;

            if (!result.hasCycle) {
                changedNodes.push(result.nodeIndex);
            }
        }

        if (markDirty && changedNodes.length > 0) {
            this._markCalcNodeIndicesChanged(changedNodes);
        }

        return results;
    }

    setManyFeatureCalculationDeps(
        changes: Array<{
            id: ExternalNodeId;
            deps: ICalcNodeDeps;
        }>,
        options?: {
            checkCycle?: boolean;
            markDirty?: boolean;
            mode?: 'replace' | 'merge';
        }
    ): ISetNodeResult[] {
        const markDirty = options?.markDirty ?? true;
        const checkCycle = options?.checkCycle ?? true;
        const mergeDeps = options?.mode === 'merge';
        const results = new Array<ISetNodeResult>(changes.length);
        const changedNodes: CalcNodeIndex[] = [];

        for (let i = 0; i < changes.length; i++) {
            const change = changes[i];
            const result = this._setCalcNodeDepsByType(
                CalcNodeType.FeatureCalculation,
                change.id,
                change.deps,
                checkCycle,
                false,
                mergeDeps
            );

            results[i] = result;

            if (!result.hasCycle) {
                changedNodes.push(result.nodeIndex);
            }
        }

        if (markDirty && changedNodes.length > 0) {
            this._markCalcNodeIndicesChanged(changedNodes);
        }

        return results;
    }

    removeCellFormula(
        cell: CellId,
        options?: {
            markDependentsDirty?: boolean;
        }
    ): void {
        this._removeCalcNodeByType(CalcNodeType.CellFormula, cell, options);
    }

    removeOtherFormula(
        id: ExternalNodeId,
        options?: {
            markDependentsDirty?: boolean;
        }
    ): void {
        this._removeCalcNodeByType(CalcNodeType.OtherFormula, id, options);
    }

    removeFeatureCalculation(
        id: ExternalNodeId,
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        this._removeCalcNodeByType(CalcNodeType.FeatureCalculation, id, options);
    }

    removeCellFormulas(
        cells: CellId[],
        options?: {
            markDependentsDirty?: boolean;
        }
    ): void {
        this._removeCalcNodeIds(CalcNodeType.CellFormula, cells, options);
    }

    removeOtherFormulas(
        ids: ExternalNodeId[],
        options?: {
            markDependentsDirty?: boolean;
        }
    ): void {
        this._removeCalcNodeIds(CalcNodeType.OtherFormula, ids, options);
    }

    removeFeatureCalculations(
        ids: ExternalNodeId[],
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        this._removeCalcNodeIds(CalcNodeType.FeatureCalculation, ids, options);
    }

    removeCalcNodes(
        nodes: ICalcNodeRef[],
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        if (nodes.length === 0) return;

        const nodeIndices: CalcNodeIndex[] = [];

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const nodeIndex = this._getNodeIndexByType(node.type, node.id);

            if (
                nodeIndex !== undefined &&
                this._activeNode[nodeIndex]
            ) {
                nodeIndices.push(nodeIndex);
            }
        }

        this._removeCalcNodeIndices(nodeIndices, options);
    }

    clearCellFormulas(
        unitId: string,
        sheetId?: string,
        options?: {
            markDependentsDirty?: boolean;
        }
    ): void {
        const nodeIndices: CalcNodeIndex[] = [];

        for (const [cell, nodeIndex] of this.cellFormulaToIndex) {
            if (!this._activeNode[nodeIndex]) continue;

            const decoded = this.codec.decodeCell(cell);

            if (decoded.unitId !== unitId) continue;
            if (sheetId !== undefined && decoded.sheetId !== sheetId) continue;

            nodeIndices.push(nodeIndex);
        }

        this._removeCalcNodeIndices(nodeIndices, options);
    }

    clearOtherFormulas(
        unitId: string,
        sheetId?: string,
        formulaIds?: string[],
        refOffsetX?: number,
        refOffsetY?: number,
        options?: {
            markDependentsDirty?: boolean;
        }
    ): void {
        if (formulaIds !== undefined && formulaIds.length === 0) return;

        const nodeIndices: CalcNodeIndex[] = [];
        const formulaIdSet = formulaIds === undefined ? undefined : new Set(formulaIds);

        this.forEachOtherFormula(unitId, sheetId, formulaIdSet, (nodeIndex, x, y) => {
            if (refOffsetX !== undefined && (x !== refOffsetX || (refOffsetY !== undefined && y !== refOffsetY))) return;
            nodeIndices.push(nodeIndex);
        });
        this._removeCalcNodeIndices(nodeIndices, options);
    }

    forEachOtherFormula(
        unitId: string,
        sheetId: string | undefined,
        formulaIdSet: ReadonlySet<string> | undefined,
        visit: (nodeIndex: CalcNodeIndex, x: number, y: number) => void
    ): void {
        for (const [id, nodeIndex] of this.otherFormulaToIndex) {
            if (!this._activeNode[nodeIndex]) continue;

            const decoded = this._tryDecodeOtherFormulaId(id);

            if (decoded === undefined) continue;
            if (decoded.unitId !== unitId) continue;
            if (sheetId !== undefined && decoded.sheetId !== sheetId) continue;
            if (formulaIdSet !== undefined && !formulaIdSet.has(decoded.formulaId)) continue;

            visit(nodeIndex, decoded.refOffsetX, decoded.refOffsetY);
        }
    }

    clearFeatureCalculations(
        unitId: string,
        sheetId?: string,
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        const nodeIndices: CalcNodeIndex[] = [];

        for (const [id, nodeIndex] of this.featureCalculationToIndex) {
            if (!this._activeNode[nodeIndex]) continue;

            const decoded = this._tryDecodeFeatureCalculationId(id);

            if (decoded === undefined) continue;
            if (decoded.unitId !== unitId) continue;
            if (sheetId !== undefined && decoded.sheetId !== sheetId) continue;

            nodeIndices.push(nodeIndex);
        }

        this._removeCalcNodeIndices(nodeIndices, options);
    }

    private _tryDecodeFeatureCalculationId(id: ExternalNodeId): IDecodedFeatureCalculationId | undefined {
        if (typeof id !== 'string') return undefined;

        const firstSeparator = id.indexOf(EXTERNAL_NODE_ID_SEPARATOR);
        if (firstSeparator <= 0) return undefined;

        const secondSeparator = id.indexOf(
            EXTERNAL_NODE_ID_SEPARATOR,
            firstSeparator + 1
        );
        if (secondSeparator <= firstSeparator + 1) return undefined;
        if (secondSeparator === id.length - 1) return undefined;
        if (id.indexOf(EXTERNAL_NODE_ID_SEPARATOR, secondSeparator + 1) !== -1) {
            return undefined;
        }

        return {
            unitId: id.slice(0, firstSeparator),
            sheetId: id.slice(firstSeparator + 1, secondSeparator),
            formulaId: id.slice(secondSeparator + 1),
        };
    }

    private _tryDecodeOtherFormulaId(id: ExternalNodeId): IDecodedOtherFormulaId | undefined {
        if (typeof id !== 'string') return undefined;

        const firstSeparator = id.indexOf(EXTERNAL_NODE_ID_SEPARATOR);
        if (firstSeparator <= 0) return undefined;

        const secondSeparator = id.indexOf(
            EXTERNAL_NODE_ID_SEPARATOR,
            firstSeparator + 1
        );
        if (secondSeparator <= firstSeparator + 1) return undefined;

        const thirdSeparator = id.indexOf(
            EXTERNAL_NODE_ID_SEPARATOR,
            secondSeparator + 1
        );
        if (thirdSeparator <= secondSeparator + 1) return undefined;

        const fourthSeparator = id.indexOf(
            EXTERNAL_NODE_ID_SEPARATOR,
            thirdSeparator + 1
        );
        if (fourthSeparator <= thirdSeparator + 1) return undefined;
        if (fourthSeparator === id.length - 1) return undefined;
        if (id.indexOf(EXTERNAL_NODE_ID_SEPARATOR, fourthSeparator + 1) !== -1) {
            return undefined;
        }

        const refOffsetX = Number(id.slice(thirdSeparator + 1, fourthSeparator));
        const refOffsetY = Number(id.slice(fourthSeparator + 1));

        if (!Number.isFinite(refOffsetX) || !Number.isFinite(refOffsetY)) {
            return undefined;
        }

        return {
            unitId: id.slice(0, firstSeparator),
            sheetId: id.slice(firstSeparator + 1, secondSeparator),
            formulaId: id.slice(secondSeparator + 1, thirdSeparator),
            refOffsetX,
            refOffsetY,
        };
    }

    private _removeCalcNodeIds(
        type: CalcNodeType,
        ids: readonly ExternalNodeId[],
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        if (ids.length === 0) return;

        const nodeIndices: CalcNodeIndex[] = [];

        for (let i = 0; i < ids.length; i++) {
            const nodeIndex = this._getNodeIndexByType(type, ids[i]);

            if (
                nodeIndex !== undefined &&
                this._activeNode[nodeIndex]
            ) {
                nodeIndices.push(nodeIndex);
            }
        }

        this._removeCalcNodeIndices(nodeIndices, options);
    }

    private _removeCalcNodeIndices(
        nodeIndices: CalcNodeIndex[],
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        if (nodeIndices.length === 0) return;

        if (options?.markDependentsDirty) {
            this._markCalcNodeIndicesChanged(nodeIndices);
        }

        if (options?.detachDependents) {
            for (let i = 0; i < nodeIndices.length; i++) {
                this._detachDependentsFromNode(nodeIndices[i]);
            }
        }

        for (let i = 0; i < nodeIndices.length; i++) {
            this._removeCalcNodeByIndex(nodeIndices[i]);
        }
    }

    removeCalcNode(
        node: ICalcNodeRef,
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        this._removeCalcNodeByType(node.type, node.id, options);
    }

    private _removeCalcNodeByType(
        type: CalcNodeType,
        id: ExternalNodeId,
        options?: {
            markDependentsDirty?: boolean;
            detachDependents?: boolean;
        }
    ): void {
        const nodeIndex = this._getNodeIndexByType(type, id);
        if (nodeIndex === undefined) return;
        if (!this._activeNode[nodeIndex]) return;

        if (options?.markDependentsDirty) {
            this._markNodeIndexDirty(nodeIndex, true);
            this._propagateDirtyQueue();
        }

        if (options?.detachDependents) {
            this._detachDependentsFromNode(nodeIndex);
        }

        this._removeCalcNodeByIndex(nodeIndex);
    }

    private _removeCalcNodeByIndex(nodeIndex: CalcNodeIndex): void {
        if (!this._activeNode[nodeIndex]) return;

        this._unregisterCompressedSharedFormulaGroupByNode(nodeIndex);
        this._removeNodeDepsOnly(nodeIndex);
        this._removeRuntimeDepsOnly(nodeIndex);
        this._dynamicDeps[nodeIndex] = undefined;
        this._dynamicSignature[nodeIndex] = undefined;

        if (this._indexToNodeType[nodeIndex] === CalcNodeType.CellFormula) {
            const cell = this.indexToNodeId[nodeIndex] as number;
            this._formulaCellIndex.removeFormulaCell(cell, nodeIndex);
        }

        this._activeNode[nodeIndex] = 0;
        this._regionReads[nodeIndex] = 0;
        this._activeNodeCount--;
        if (this.dirty[nodeIndex]) {
            this.dirty[nodeIndex] = 0;
            this._dirtyNodeCount--;
            this._compactDirtyList();
        }
        this.inQueue[nodeIndex] = 0;
    }

    /**
     * Marks dependents of a changed value cell dirty. The changed cell itself
     * is not marked unless it is reached as a dependent.
     */
    markCellChanged(cell: CellId): void {
        this.markCellsChanged([cell]);
    }

    markCellsChanged(cells: Iterable<CellId>): void {
        this._nextEmitEpoch();

        for (const cell of cells) {
            this._forEachDependentIndexByCellRaw(cell, (nodeIndex) => {
                this._emitNodeOnceAndMarkDirty(nodeIndex);
            });
        }

        this._propagateDirtyQueue();
    }

    /**
     * Marks dependents of a changed range dirty without expanding all cells.
     */
    markRangeChanged(
        rangeInput: IUnitRange,
        options?: {
            includeFormulaCells?: boolean;
            coalesce?: boolean;
        }
    ): void {
        this.markRangesChanged([rangeInput], options);
    }

    /**
     * Batch range-change entry point for paste, fill, clear, and import.
     */
    markRangesChanged(
        rangeInputs: IUnitRange[],
        options?: {
            includeFormulaCells?: boolean;
            coalesce?: boolean;
        }
    ): void {
        if (rangeInputs.length === 0) return;

        const ranges =
            options?.coalesce === false
                ? this._normalizeRangeDeps(rangeInputs)
                : coalesceAlignedRanges(rangeInputs);

        this._nextEmitEpoch();

        for (let i = 0; i < ranges.length; i++) {
            const range = ranges[i];

            if (options?.includeFormulaCells) {
                this._formulaCellIndex.forEachFormulaInRange(range, (nodeIndex) => {
                    this._emitNodeOnceAndMarkDirty(nodeIndex, true);
                });
            }

            this._directPointIndex.forEachCellInRange(range, (cell) => {
                forEachDepList(this.directDeps.get(cell), (nodeIndex) => {
                    this._emitNodeOnceAndMarkDirty(nodeIndex);
                });
            });

            this._runtimeDirectPointIndex.forEachCellInRange(range, (cell) => {
                forEachDepList(this._runtimeDirectDeps.get(cell), (nodeIndex) => {
                    this._emitNodeOnceAndMarkDirty(nodeIndex);
                });
            });
        }

        if (!this._isEveryActiveNodeDirty()) {
            this.rangeIndex.forEachRangesIntersecting(ranges, (nodeIndex) => {
                this._emitNodeOnceAndMarkDirty(nodeIndex);
            });
        }

        if (!this._isEveryActiveNodeDirty()) {
            this._runtimeRangeIndex.forEachRangesIntersecting(ranges, (nodeIndex) => {
                this._emitNodeOnceAndMarkDirty(nodeIndex);
            });
        }

        for (let i = 0; i < ranges.length; i++) {
            if (this._isEveryActiveNodeDirty()) {
                break;
            }

            this._forEachCompressedSharedDependentByRange(ranges[i], (nodeIndex) => {
                this._emitNodeOnceAndMarkDirty(nodeIndex);
            });
        }

        this._propagateDirtyQueue();
    }

    markCellFormulaChanged(cell: CellId): void {
        this._markCalcNodeChangedByType(CalcNodeType.CellFormula, cell);
    }

    markOtherFormulaChanged(id: ExternalNodeId): void {
        this._markCalcNodeChangedByType(CalcNodeType.OtherFormula, id);
    }

    markOtherFormulasChanged(
        unitId: string,
        sheetId?: string,
        formulaIds?: string[]
    ): void {
        if (formulaIds !== undefined && formulaIds.length === 0) return;

        const formulaIdSet = formulaIds === undefined ? undefined : new Set(formulaIds);
        this._nextEmitEpoch();

        for (const [id, nodeIndex] of this.otherFormulaToIndex) {
            if (!this._activeNode[nodeIndex]) continue;

            const decoded = this._tryDecodeOtherFormulaId(id);

            if (decoded === undefined) continue;
            if (decoded.unitId !== unitId) continue;
            if (sheetId !== undefined && decoded.sheetId !== sheetId) continue;
            if (formulaIdSet !== undefined && !formulaIdSet.has(decoded.formulaId)) continue;

            this._emitNodeOnceAndMarkDirty(nodeIndex, true);
        }

        this._propagateDirtyQueue();
    }

    markFeatureCalculationChanged(id: ExternalNodeId): void {
        this._markCalcNodeChangedByType(CalcNodeType.FeatureCalculation, id);
    }

    markCalcNodeChanged(node: ICalcNodeRef): void {
        this._markCalcNodeChangedByType(node.type, node.id);
    }

    private _markCalcNodeChangedByType(type: CalcNodeType, id: ExternalNodeId): void {
        const nodeIndex = this._getNodeIndexByType(type, id);
        if (nodeIndex === undefined) return;
        if (!this._activeNode[nodeIndex]) return;

        this._markNodeIndexDirty(nodeIndex, true);
        this._propagateDirtyQueue();
    }

    markCalcNodesChanged(nodes: ICalcNodeRef[]): void {
        if (nodes.length === 0) return;

        this._nextEmitEpoch();

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const nodeIndex = this._getNodeIndexByType(node.type, node.id);

            if (
                nodeIndex !== undefined &&
                this._activeNode[nodeIndex]
            ) {
                this._emitNodeOnceAndMarkDirty(nodeIndex, true);
            }
        }

        this._propagateDirtyQueue();
    }

    markAllDirty(): void {
        this._nextEmitEpoch();

        for (let nodeIndex = 0; nodeIndex < this.indexToNodeId.length; nodeIndex++) {
            if (this._activeNode[nodeIndex]) {
                this._emitNodeOnceAndMarkDirty(nodeIndex, true);
            }
        }

        this._propagateDirtyQueue();
    }

    hasDynamicDeps(node: ICalcNodeRef): boolean {
        const nodeIndex = this.getNodeIndex(node);
        if (nodeIndex === undefined) return false;

        const dynamics = this._dynamicDeps[nodeIndex];
        return dynamics !== undefined && dynamics.length > 0;
    }

    refreshDynamicDeps(node: ICalcNodeRef, resolver: IDynamicResolver, markDirty = true): boolean {
        const nodeIndex = this.getNodeIndex(node);
        if (nodeIndex === undefined) return false;
        if (!this._activeNode[nodeIndex]) return false;

        const dynamics = this._dynamicDeps[nodeIndex];
        if (!dynamics || dynamics.length === 0) return false;

        const runtimeDeps: IDynamicRuntimeDeps = {
            cells: [],
            ranges: [],
            nodes: [],
        };
        const signatures: string[] = [];

        for (let i = 0; i < dynamics.length; i++) {
            const dynamic = dynamics[i];
            const result = resolver(node, dynamic);
            const status = result.status ?? 'resolved';

            signatures.push(`${String(dynamic.id)}:${status}:${result.signature}`);
            this._collectDynamicResolveResult(runtimeDeps, result);
        }

        runtimeDeps.cells = uniqueSortedNumbers(runtimeDeps.cells);
        runtimeDeps.ranges = this._normalizeRangeDeps(runtimeDeps.ranges);
        runtimeDeps.nodes = this._mergeSortedUniqueNumbers([], runtimeDeps.nodes);

        const nextSignature = signatures.join('|');
        const oldSignature = this._dynamicSignature[nodeIndex];

        this._removeRuntimeDepsOnly(nodeIndex);
        this._addRuntimeDepsOnly(
            nodeIndex,
            runtimeDeps.cells,
            runtimeDeps.ranges,
            runtimeDeps.nodes
        );
        this._dynamicSignature[nodeIndex] = nextSignature;

        if (nextSignature === oldSignature) {
            return false;
        }

        if (markDirty) {
            this._markNodeIndexDirty(nodeIndex, true);
            this._propagateDirtyQueue();
        }
        return true;
    }

    prepareDynamicDependencies(resolver: IDynamicResolver): boolean {
        const dirtyIndices = this._getDirtyNodeIndicesSnapshot();
        let changed = false;

        for (let i = 0; i < dirtyIndices.length; i++) {
            const nodeIndex = dirtyIndices[i];
            const dynamics = this._dynamicDeps[nodeIndex];

            if (!dynamics || dynamics.length === 0) continue;

            if (this.refreshDynamicDeps(this.getNodeRefByIndex(nodeIndex), resolver)) {
                changed = true;
            }
        }

        return changed;
    }

    /**
     * Returns the current dirty-node calculation order without clearing dirty.
     */
    getCalculationOrder(options?: {
        detectCycles?: boolean;
        circularOnly?: boolean;
    }): ICalculationOrderResult {
        void options;

        const dirtyIndices = this._getDirtyNodeIndicesSnapshot();

        if (dirtyIndices.length === 0) {
            return {
                hasCycle: false,
                calculationForest: [],
            };
        }

        const calculationGraph = this._buildDirtyCalculationGraph(dirtyIndices);

        if (options?.circularOnly) {
            const selected = new Set<CalcNodeIndex>();
            const pending: CalcNodeIndex[] = [];
            for (const forest of calculationGraph.calculationForest) {
                for (const item of forest.plan) {
                    if (item.type === 'cycle') {
                        pending.push(...item.nodeIndices);
                    }
                }
            }
            // Dynamic selectors can introduce a cycle after their precedents change, even when the current plan is acyclic.
            for (const index of dirtyIndices) {
                if (this.hasDynamicDeps(this.getNodeRefByIndex(index))) {
                    pending.push(index);
                }
            }
            // Include only necessary dirty precedents. Ordinary downstream nodes remain dirty for the final batch.
            while (pending.length) {
                const index = pending.pop()!;
                if (selected.has(index) || !this.dirty[index]) {
                    continue;
                }
                selected.add(index);
                this._forEachPrecedentNodeIndex(index, (precedent) => {
                    pending.push(precedent);
                });
            }
            for (const forest of calculationGraph.calculationForest) {
                forest.plan = forest.plan.filter((item) => {
                    if (item.type === 'node') {
                        return selected.has(item.nodeIndex);
                    }
                    item.nodeIndices = item.nodeIndices.filter((index) => selected.has(index));
                    return item.nodeIndices.length > 0;
                });
            }
        }

        return {
            hasCycle: calculationGraph.hasCycle,
            calculationForest: calculationGraph.calculationForest,
        };
    }

    markIterationSettingsChanged(unitIds: string[]): void {
        if (unitIds.length === 0) {
            return;
        }
        const units = new Set(unitIds);
        const activeIndices: CalcNodeIndex[] = [];
        const selected: CalcNodeIndex[] = [];
        for (let index = 0; index < this.indexToNodeId.length; index++) {
            if (!this._activeNode[index]) {
                continue;
            }
            activeIndices.push(index);
            // Runtime address expressions can reveal a cycle absent from the cached graph.
            if (this.hasDynamicDeps(this.getNodeRefByIndex(index)) && units.has(this._getNodeUnitId(index))) {
                selected.push(index);
            }
        }
        const graph = this._buildDirtyCalculationGraph(activeIndices, this._activeNode);
        for (const forest of graph.calculationForest) {
            for (const item of forest.plan) {
                if (item.type === 'cycle' && item.nodeIndices.some((index) => units.has(this._getNodeUnitId(index)))) {
                    selected.push(...item.nodeIndices);
                }
            }
        }
        this._markCalcNodeIndicesChanged(selected);
    }

    private _getNodeUnitId(index: CalcNodeIndex): string {
        const node = this.getNodeRefByIndex(index);
        switch (node.type) {
            case CalcNodeType.CellFormula:
                return this.decodeCell(node.id as CellId).unitId;
            case CalcNodeType.OtherFormula:
                return this.decodeOtherFormulaId(node.id).unitId;
            case CalcNodeType.FeatureCalculation:
                return this.decodeFeatureCalculationId(node.id).unitId;
        }
    }

    clearCalculatedDirty(indices: CalcNodeIndex[]): void {
        let hasClearedDirty = false;

        for (let i = 0; i < indices.length; i++) {
            const idx = indices[i];
            if (this.dirty[idx]) {
                this.dirty[idx] = 0;
                this._dirtyNodeCount--;
                hasClearedDirty = true;
            }
        }

        if (hasClearedDirty) {
            this._compactDirtyList();
        }
    }

    private _compactDirtyList(): void {
        let write = 0;

        for (let read = 0; read < this._dirtyList.length; read++) {
            const idx = this._dirtyList[read];

            if (this.dirty[idx] && this._activeNode[idx]) {
                this._dirtyList[write++] = idx;
            }
        }

        this._dirtyList.length = write;
    }

    clearAllDirty(): void {
        for (let i = 0; i < this._dirtyList.length; i++) {
            this.dirty[this._dirtyList[i]] = 0;
        }

        this._dirtyList.length = 0;
        this._dirtyNodeCount = 0;
    }

    getDirtyNodeIndices(): CalcNodeIndex[] {
        return this._getDirtyNodeIndicesSnapshot();
    }

    getDirtyNodes(): ICalcNodeRef[] {
        const indices = this._getDirtyNodeIndicesSnapshot();
        const nodes = new Array<ICalcNodeRef>(indices.length);

        for (let i = 0; i < indices.length; i++) {
            nodes[i] = this.getNodeRefByIndex(indices[i]);
        }

        return nodes;
    }

    // An absent index is distinct from an indexed sheet with no dirty cells.
    queryDirtyCells(unitId: string, sheetId: string, visit: (row: number, col: number) => void) {
        if (!this.cellFormulaToIndex.size || this.codec.findCell(unitId, sheetId, 0, 0) === undefined) return false;
        for (const index of this._dirtyList) {
            if (!this.dirty[index] || !this._activeNode[index] || this._indexToNodeType[index] !== CalcNodeType.CellFormula) continue;
            const cell = this.codec.decodeCell(this.indexToNodeId[index] as CellId);
            if (cell.unitId === unitId && cell.sheetId === sheetId) visit(cell.row, cell.col);
        }
        return true;
    }

    queryCellHasInputs(unitId: string, sheetId: string, row: number, col: number) {
        const cell = this.codec.findCell(unitId, sheetId, row, col);
        const index = cell === undefined ? undefined : this.cellFormulaToIndex.get(cell);
        return index === undefined || !!(
            this._cellPrecedents[index]?.length || this._rangePrecedents[index]?.length || this._nodePrecedents[index]?.length ||
            this._runtimeCellPrecedents[index]?.length || this._runtimeRangePrecedents[index]?.length || this._runtimeNodePrecedents[index]?.length ||
            this._dynamicDeps[index]?.length || this._dynamicSignature[index] !== undefined
        );
    }

    /**
     * Incremental queries own their visitation set. The point visitor includes ordinary,
     * range, runtime and compressed shared subscriptions without using the live dirty queue.
     */
    createQueryInvalidation(changes: readonly (IDecodedCell | IUnitRange)[], onAffected?: (cell: IDecodedCell) => void) {
        const affected = new Set<CalcNodeIndex>();
        const visit = (index: CalcNodeIndex) => {
            if (this._activeNode[index]) {
                affected.add(index);
            }
        };
        for (const change of changes) {
            if ('range' in change) {
                this._directPointIndex.forEachCellInRange(change, (cell) => forEachDepList(this.directDeps.get(cell), visit));
                this._runtimeDirectPointIndex.forEachCellInRange(change, (cell) => forEachDepList(this._runtimeDirectDeps.get(cell), visit));
                this.rangeIndex.forEachRangeIntersecting(change, visit);
                this._runtimeRangeIndex.forEachRangeIntersecting(change, visit);
                this._forEachCompressedSharedDependentByRange(change, visit);
                continue;
            }
            const { unitId, sheetId, row, col } = change;
            const cell = this.codec.findCell(unitId, sheetId, row, col);
            if (cell !== undefined) {
                this._forEachDependentIndexByCellRaw(cell, visit);
            }
        }

        // A previously scalar result can expand without an existing spill entry.
        // Visit just the changed subgraph, never the workbook's formula table.
        if (onAffected) {
            for (const index of affected) {
                if (this._indexToNodeType[index] === CalcNodeType.CellFormula) {
                    onAffected(this.codec.decodeCell(this.indexToNodeId[index] as CellId));
                }
                this._forEachDependentOfNodeRaw(index, visit);
            }
        }

        // Walk only the requested producer's ancestors. A missing producer means the
        // graph hasn't seen this formula yet, so evaluate its live definition on demand.
        const clean = new Set<CalcNodeIndex>();
        return (unitId: string, sheetId: string, row: number, col: number) => {
            const cell = this.codec.findCell(unitId, sheetId, row, col);
            const root = cell === undefined ? undefined : this.cellFormulaToIndex.get(cell);
            if (root === undefined) {
                return true;
            }
            if (affected.has(root)) return true;
            if (clean.has(root)) return false;
            // Remember the path, not every visited sibling. Walking the same chain
            // again for each producer makes a single deep query quadratic.
            const parent = new Map<CalcNodeIndex, CalcNodeIndex>([[root, root]]);
            const stack = [root];
            while (stack.length) {
                const index = stack.pop()!;
                if (affected.has(index) || this.dirty[index]) {
                    let current = index;
                    affected.add(current);
                    while (current !== root) {
                        current = parent.get(current)!;
                        affected.add(current);
                    }
                    return true;
                }
                this._forEachPrecedentNodeIndex(index, (precedent) => {
                    if (parent.has(precedent) || clean.has(precedent)) return;
                    parent.set(precedent, index);
                    stack.push(precedent);
                });
            }
            parent.forEach((_, index) => clean.add(index));
            return false;
        };
    }

    forEachDependentByCell(
        cell: CellId,
        cb: (node: ICalcNodeRef, nodeIndex: CalcNodeIndex) => void
    ): void {
        this._nextEmitEpoch();

        this._forEachDependentIndexByCellRaw(cell, (nodeIndex) => {
            if (this._emitNodeOnce(nodeIndex)) {
                cb(this.getNodeRefByIndex(nodeIndex), nodeIndex);
            }
        });
    }

    forEachFormulaInRange(range: IUnitRange, visit: (index: CalcNodeIndex) => void): void {
        this._formulaCellIndex.forEachFormulaInRange(range, visit);
    }

    forEachDependentByRange(
        range: IUnitRange,
        cb: (node: ICalcNodeRef, nodeIndex: CalcNodeIndex) => void
    ): void {
        this._nextEmitEpoch();

        this._directPointIndex.forEachCellInRange(range, (cell) => {
            forEachDepList(this.directDeps.get(cell), (nodeIndex) => {
                if (this._emitNodeOnce(nodeIndex)) {
                    cb(this.getNodeRefByIndex(nodeIndex), nodeIndex);
                }
            });
        });

        this._runtimeDirectPointIndex.forEachCellInRange(range, (cell) => {
            forEachDepList(this._runtimeDirectDeps.get(cell), (nodeIndex) => {
                if (this._emitNodeOnce(nodeIndex)) {
                    cb(this.getNodeRefByIndex(nodeIndex), nodeIndex);
                }
            });
        });

        this.rangeIndex.forEachRangeIntersecting(range, (nodeIndex) => {
            if (this._emitNodeOnce(nodeIndex)) {
                cb(this.getNodeRefByIndex(nodeIndex), nodeIndex);
            }
        });
        this._runtimeRangeIndex.forEachRangeIntersecting(range, (nodeIndex) => {
            if (this._emitNodeOnce(nodeIndex)) {
                cb(this.getNodeRefByIndex(nodeIndex), nodeIndex);
            }
        });

        this._forEachCompressedSharedDependentByRange(range, (nodeIndex) => {
            if (this._emitNodeOnce(nodeIndex)) {
                cb(this.getNodeRefByIndex(nodeIndex), nodeIndex);
            }
        });
    }

    forEachDependentByNode(
        node: ICalcNodeRef,
        cb: (dependentNode: ICalcNodeRef, dependentIndex: CalcNodeIndex) => void
    ): void {
        const nodeIndex = this.getNodeIndex(node);
        if (nodeIndex === undefined) return;

        this._nextEmitEpoch();

        this._forEachDependentOfNodeRaw(nodeIndex, (dep) => {
            if (this._emitNodeOnce(dep)) {
                cb(this.getNodeRefByIndex(dep), dep);
            }
        });
    }

    forEachDependentByIndex(
        nodeIndex: CalcNodeIndex,
        cb: (dependentNode: ICalcNodeRef, dependentIndex: CalcNodeIndex) => void
    ): void {
        if (!this._activeNode[nodeIndex]) return;

        this._nextEmitEpoch();

        this._forEachDependentOfNodeRaw(nodeIndex, (dependentIndex) => {
            if (this._activeNode[dependentIndex] && this._emitNodeOnce(dependentIndex)) {
                cb(this.getNodeRefByIndex(dependentIndex), dependentIndex);
            }
        });
    }

    /**
     * Diagnostic query for precedent calculation nodes of one node.
     */
    forEachPrecedentNode(
        node: ICalcNodeRef,
        cb: (precedentNode: ICalcNodeRef, precedentIndex: CalcNodeIndex) => void
    ): void {
        const nodeIndex = this.getNodeIndex(node);
        if (nodeIndex === undefined) return;
        if (!this._activeNode[nodeIndex]) return;

        this._nextEmitEpoch();

        this._forEachPrecedentNodeIndex(nodeIndex, (precedentIndex) => {
            if (this._emitNodeOnce(precedentIndex)) {
                cb(this.getNodeRefByIndex(precedentIndex), precedentIndex);
            }
        });
    }

    forEachPrecedentNodeByIndex(
        nodeIndex: CalcNodeIndex,
        cb: (precedentNode: ICalcNodeRef, precedentIndex: CalcNodeIndex) => void
    ): void {
        if (!this._activeNode[nodeIndex]) return;

        this._nextEmitEpoch();

        this._forEachPrecedentNodeIndex(nodeIndex, (precedentIndex) => {
            if (this._emitNodeOnce(precedentIndex)) {
                cb(this.getNodeRefByIndex(precedentIndex), precedentIndex);
            }
        });
    }

    hasUncalculatedDirtyPrecedentByIndex(
        nodeIndex: CalcNodeIndex,
        calculatedNodeIndices: ReadonlySet<CalcNodeIndex>
    ): boolean {
        if (!this._activeNode[nodeIndex]) return false;

        let found = false;

        this._nextEmitEpoch();

        this._forEachPrecedentNodeIndex(nodeIndex, (precedentIndex) => {
            if (found) return;
            if (!this.dirty[precedentIndex]) return;
            if (calculatedNodeIndices.has(precedentIndex)) return;

            found = true;
            return false;
        });

        return found;
    }

    wouldCreateCycle(node: ICalcNodeRef, deps: ICalcNodeDeps): boolean {
        const nodeIndex = this._getOrCreateNodeIndex(node);
        const normalized = this._normalizeCalcNodeDeps(deps);
        const cellDeps = normalized.cells;
        const rangeDeps = normalized.ranges;
        const nodeRefs = normalized.nodes;
        const nodeDeps = this._resolveExplicitNodeDeps(nodeRefs);

        return this._wouldCreateCycleForNewDeps(
            nodeIndex,
            cellDeps,
            rangeDeps,
            nodeDeps
        );
    }

    private _hasSameNormalizedStaticDeps(
        nodeIndex: CalcNodeIndex,
        cells: CellId[],
        ranges: IUnitRange[],
        nodes: CalcNodeIndex[]
    ): boolean {
        const oldCells = this._cellPrecedents[nodeIndex];
        const oldRanges = this._rangePrecedents[nodeIndex];
        const oldNodes = this._nodePrecedents[nodeIndex];
        return (oldCells?.length ?? 0) === cells.length &&
            (oldRanges?.length ?? 0) === ranges.length &&
            (oldNodes?.length ?? 0) === nodes.length &&
            cells.every((cell, index) => cell === oldCells![index]) &&
            ranges.every((range, index) => this._isSameRange(range, oldRanges![index])) &&
            nodes.every((node, index) => node === oldNodes![index]);
    }

    private _normalizeCalcNodeDeps(deps: ICalcNodeDeps): INormalizedCalcNodeDeps {
        const cells: CellId[] = [];
        const ranges: IUnitRange[] = [];
        const nodes: ICalcNodeRef[] = [];

        this._collectStaticDeps(deps, cells, ranges, nodes);

        return {
            cells: uniqueSortedNumbers(cells),
            ranges: this._normalizeRangeDeps(ranges),
            nodes: uniqueNodeRefs(nodes),
            dynamics: deps.dynamics ? deps.dynamics.slice() : [],
        };
    }

    private _hasSameStaticDeps(nodeIndex: CalcNodeIndex, deps: ICalcNodeDeps): boolean {
        if ((deps.dynamics?.length ?? 0) > 0 || (this._dynamicDeps[nodeIndex]?.length ?? 0) > 0) {
            return false;
        }
        const normalized = this._normalizeCalcNodeDeps(deps);
        const nextNodes = this._resolveExplicitNodeDeps(normalized.nodes);
        return this._hasSameNormalizedStaticDeps(nodeIndex, normalized.cells, normalized.ranges, nextNodes);
    }

    private _collectStaticDeps(
        deps: ICalcNodeDeps | undefined,
        cells: CellId[],
        ranges: IUnitRange[],
        nodes: ICalcNodeRef[]
    ): void {
        if (!deps) return;

        if (deps.cells) cells.push(...deps.cells);
        if (deps.ranges) ranges.push(...deps.ranges);
        if (deps.nodes) nodes.push(...deps.nodes);

        if (!deps.dynamics) return;

        for (let i = 0; i < deps.dynamics.length; i++) {
            this._collectStaticDeps(
                deps.dynamics[i].paramDeps,
                cells,
                ranges,
                nodes
            );
        }
    }

    private _mergeDynamicDeps(
        oldDeps: IDynamicDependency[],
        newDeps: IDynamicDependency[]
    ): IDynamicDependency[] {
        if (oldDeps.length === 0) return newDeps;
        if (newDeps.length === 0) return oldDeps;

        const out = oldDeps.slice();

        for (let i = 0; i < newDeps.length; i++) {
            const dynamic = newDeps[i];
            let exists = false;

            for (let j = 0; j < out.length; j++) {
                if (out[j].id === dynamic.id) {
                    exists = true;
                    break;
                }
            }

            if (!exists) {
                out.push(dynamic);
            }
        }

        return out;
    }

    private _setNodeDynamicDeps(
        nodeIndex: CalcNodeIndex,
        dynamics: IDynamicDependency[]
    ): void {
        const oldDynamics = this._dynamicDeps[nodeIndex];

        if (oldDynamics === undefined && dynamics.length === 0) {
            return;
        }

        if (this._isSameDynamicDeps(oldDynamics, dynamics)) {
            return;
        }

        this._removeRuntimeDepsOnly(nodeIndex);
        this._dynamicSignature[nodeIndex] = undefined;
        this._dynamicDeps[nodeIndex] = dynamics.length > 0 ? dynamics : undefined;
    }

    private _isSameDynamicDeps(
        left: IDynamicDependency[] | undefined,
        right: IDynamicDependency[]
    ): boolean {
        if ((left?.length ?? 0) !== right.length) return false;
        if (!left) return right.length === 0;

        for (let i = 0; i < left.length; i++) {
            if (left[i] !== right[i]) return false;
        }

        return true;
    }

    private _normalizeRangeDeps(ranges: IUnitRange[] | undefined): IUnitRange[] {
        if (!ranges || ranges.length === 0) return [];

        const out = new Array<IUnitRange>(ranges.length);

        for (let i = 0; i < ranges.length; i++) {
            out[i] = normalizeRange(ranges[i]);
        }

        return out;
    }

    private _mergeSortedUniqueNumbers(
        oldDeps: CalcNodeIndex[],
        newDeps: CalcNodeIndex[]
    ): CalcNodeIndex[] {
        if (oldDeps.length === 0) return newDeps;
        if (newDeps.length === 0) return oldDeps;

        const out: CalcNodeIndex[] = [];
        let oldIndex = 0;
        let newIndex = 0;

        while (oldIndex < oldDeps.length && newIndex < newDeps.length) {
            const oldValue = oldDeps[oldIndex];
            const newValue = newDeps[newIndex];

            if (oldValue === newValue) {
                out.push(oldValue);
                oldIndex++;
                newIndex++;
            } else if (oldValue < newValue) {
                out.push(oldValue);
                oldIndex++;
            } else {
                out.push(newValue);
                newIndex++;
            }
        }

        while (oldIndex < oldDeps.length) {
            out.push(oldDeps[oldIndex++]);
        }

        while (newIndex < newDeps.length) {
            out.push(newDeps[newIndex++]);
        }

        return out;
    }

    private _mergeRangeDeps(
        oldDeps: IUnitRange[],
        newDeps: IUnitRange[]
    ): IUnitRange[] {
        if (oldDeps.length === 0) return newDeps;
        if (newDeps.length === 0) return oldDeps;

        const out = oldDeps.slice();

        for (let i = 0; i < newDeps.length; i++) {
            const range = newDeps[i];

            if (!this._containsRange(out, range)) {
                out.push(range);
            }
        }

        return out;
    }

    private _containsRange(ranges: IUnitRange[], range: IUnitRange): boolean {
        for (let i = 0; i < ranges.length; i++) {
            if (this._isSameRange(ranges[i], range)) {
                return true;
            }
        }

        return false;
    }

    private _isSameRange(left: IUnitRange, right: IUnitRange): boolean {
        return left.unitId === right.unitId &&
            left.sheetId === right.sheetId &&
            left.range.startRow === right.range.startRow &&
            left.range.endRow === right.range.endRow &&
            left.range.startColumn === right.range.startColumn &&
            left.range.endColumn === right.range.endColumn;
    }

    /**
     * Checks reachability through the dependent graph.
     */
    canReachNode(startNode: ICalcNodeRef, targetNode: ICalcNodeRef): boolean {
        const start = this.getNodeIndex(startNode);
        const target = this.getNodeIndex(targetNode);

        if (start === undefined || target === undefined) return false;

        return this._canReachNodeIndex(start, target);
    }

    hasCellFormula(cell: CellId): boolean {
        const idx = this.cellFormulaToIndex.get(cell);
        return idx !== undefined && this._activeNode[idx] === 1;
    }

    hasOtherFormula(id: ExternalNodeId): boolean {
        const idx = this.otherFormulaToIndex.get(id);
        return idx !== undefined && this._activeNode[idx] === 1;
    }

    hasFeatureCalculation(id: ExternalNodeId): boolean {
        const idx = this.featureCalculationToIndex.get(id);
        return idx !== undefined && this._activeNode[idx] === 1;
    }

    getNodeIndex(node: ICalcNodeRef): CalcNodeIndex | undefined {
        return this._getNodeIndexByType(node.type, node.id);
    }

    private _getNodeIndexByType(
        type: CalcNodeType,
        id: ExternalNodeId
    ): CalcNodeIndex | undefined {
        switch (type) {
            case CalcNodeType.CellFormula: {
                assertCellNodeId(id);
                return this.cellFormulaToIndex.get(id);
            }

            case CalcNodeType.OtherFormula:
                return this.otherFormulaToIndex.get(id);

            case CalcNodeType.FeatureCalculation:
                return this.featureCalculationToIndex.get(id);

            default:
                return undefined;
        }
    }

    getNodeRefByIndex(nodeIndex: CalcNodeIndex): ICalcNodeRef {
        return {
            type: this._indexToNodeType[nodeIndex] as CalcNodeType,
            id: this.indexToNodeId[nodeIndex],
        };
    }

    markCalcNodeIndicesChanged(
        indices: CalcNodeIndex[],
        options?: {
            onlySelf?: boolean;
        }
    ) {
        this._markCalcNodeIndicesChanged(indices, options);
    }

    private _markCalcNodeIndicesChanged(
        indices: CalcNodeIndex[],
        options?: {
            onlySelf?: boolean;
        }
    ): void {
        if (indices.length === 0) return;

        this._nextEmitEpoch();
        const enqueueDependents = options?.onlySelf !== true;

        for (let i = 0; i < indices.length; i++) {
            const nodeIndex = indices[i];

            if (this._activeNode[nodeIndex]) {
                this._emitNodeOnceAndMarkDirty(nodeIndex, enqueueDependents, enqueueDependents);
            }
        }

        if (enqueueDependents) {
            this._propagateDirtyQueue();
        }
    }

    private _getOrCreateNodeIndex(node: ICalcNodeRef): CalcNodeIndex {
        return this._getOrCreateNodeIndexByType(node.type, node.id);
    }

    private _getOrCreateNodeIndexByType(
        type: CalcNodeType,
        id: ExternalNodeId
    ): CalcNodeIndex {
        const old = this._getNodeIndexByType(type, id);
        if (old !== undefined) return old;

        const nodeIndex = this.indexToNodeId.length;

        this.indexToNodeId.push(id);
        this._ensureNodeCapacity(nodeIndex + 1);

        this._indexToNodeType[nodeIndex] = type;

        switch (type) {
            case CalcNodeType.CellFormula: {
                assertCellNodeId(id);
                this.cellFormulaToIndex.set(id, nodeIndex);
                break;
            }

            case CalcNodeType.OtherFormula: {
                this.otherFormulaToIndex.set(id, nodeIndex);
                break;
            }

            case CalcNodeType.FeatureCalculation: {
                this.featureCalculationToIndex.set(id, nodeIndex);
                break;
            }

            default:
                throw new Error(`Unknown CalcNodeType: ${type}`);
        }

        return nodeIndex;
    }

    private _ensureNodeCapacity(minCapacity: number): void {
        const oldMembershipLength = this._sharedFormulaMembershipByNode.length;

        this._indexToNodeType = growUintEightArray(this._indexToNodeType, minCapacity);

        this.dirty = growUintEightArray(this.dirty, minCapacity);
        this.inQueue = growUintEightArray(this.inQueue, minCapacity);
        this._activeNode = growUintEightArray(this._activeNode, minCapacity);
        this._regionReads = growUintEightArray(this._regionReads, minCapacity);

        this._seenNodeEpoch = growUintThirtyTwoArray(this._seenNodeEpoch, minCapacity);
        this._visitNodeEpoch = growUintThirtyTwoArray(this._visitNodeEpoch, minCapacity);

        this._edgeSeenEpoch = growUintThirtyTwoArray(this._edgeSeenEpoch, minCapacity);
        this._tarjanSeenEpoch = growUintThirtyTwoArray(this._tarjanSeenEpoch, minCapacity);
        this._tarjanIndexArr = growUintThirtyTwoArray(this._tarjanIndexArr, minCapacity);
        this._tarjanLowArr = growUintThirtyTwoArray(this._tarjanLowArr, minCapacity);
        this._tarjanOnStack = growUintEightArray(this._tarjanOnStack, minCapacity);
        this._sharedFormulaMembershipByNode = this._growIntThirtyTwoArray(
            this._sharedFormulaMembershipByNode,
            minCapacity,
            -1
        );

        if (this._sharedFormulaMembershipByNode.length > oldMembershipLength) {
            this._sharedFormulaMembershipByNode.fill(-1, oldMembershipLength);
        }
    }

    private _growIntThirtyTwoArray(
        oldArr: Int32Array,
        minCapacity: number,
        fillValue: number
    ): Int32Array {
        if (oldArr.length >= minCapacity) return oldArr;

        let nextCapacity = Math.max(16, oldArr.length);
        while (nextCapacity < minCapacity) nextCapacity *= 2;

        const next = new Int32Array(nextCapacity);
        next.fill(fillValue);
        next.set(oldArr);
        return next;
    }

    private _resolveExplicitNodeDeps(nodeRefs: ICalcNodeRef[]): CalcNodeIndex[] {
        if (nodeRefs.length === 0) return [];

        const out: CalcNodeIndex[] = [];

        for (let i = 0; i < nodeRefs.length; i++) {
            const ref = nodeRefs[i];

            if (ref.type === CalcNodeType.OtherFormula) {
                throw new Error('OtherFormula cannot be used as a dependency');
            }

            const idx = this._getOrCreateNodeIndex(ref);
            out.push(idx);
        }

        if (out.length <= 1) return out;

        out.sort((a, b) => a - b);

        let write = 1;

        for (let read = 1; read < out.length; read++) {
            if (out[read] !== out[write - 1]) {
                out[write++] = out[read];
            }
        }

        out.length = write;

        return out;
    }

    private _isEmptyCalcNodeDeps(deps: ICalcNodeDeps): boolean {
        return (
            (deps.cells == null || deps.cells.length === 0) &&
            (deps.ranges == null || deps.ranges.length === 0) &&
            (deps.nodes == null || deps.nodes.length === 0) &&
            (deps.dynamics == null || deps.dynamics.length === 0)
        );
    }

    private _unregisterCompressedSharedFormulaGroupByNode(nodeIndex: CalcNodeIndex): void {
        const groupIndex = this._sharedFormulaMembershipByNode[nodeIndex];
        if (groupIndex < 0) return;

        const group = this._sharedFormulaGroups[groupIndex];
        if (group == null || !this._sharedFormulaGroupIndexById.has(group.groupId)) {
            this._sharedFormulaMembershipByNode[nodeIndex] = -1;
            return;
        }

        this.unregisterCompressedSharedFormulaGroup(group.groupId);
    }

    private _markCompressedSharedFormulaMembership(
        groupIndex: number,
        fillRange: IUnitRange
    ): void {
        for (let row = fillRange.range.startRow; row <= fillRange.range.endRow; row++) {
            for (let col = fillRange.range.startColumn; col <= fillRange.range.endColumn; col++) {
                const cell = this.codec.encodeCell(fillRange.unitId, fillRange.sheetId, row, col);
                const nodeIndex = this.cellFormulaToIndex.get(cell);

                if (nodeIndex !== undefined && this._activeNode[nodeIndex]) {
                    this._sharedFormulaMembershipByNode[nodeIndex] = groupIndex;
                }
            }
        }
    }

    private _markCompressedSharedFormulaMembershipByNodeIndices(
        groupIndex: number,
        nodeIndices: CalcNodeIndex[]
    ): void {
        for (let i = 0; i < nodeIndices.length; i++) {
            const nodeIndex = nodeIndices[i];
            if (this._activeNode[nodeIndex]) {
                this._sharedFormulaMembershipByNode[nodeIndex] = groupIndex;
            }
        }
    }

    private _clearCompressedSharedFormulaMembership(
        groupIndex: number,
        fillRange: IUnitRange
    ): void {
        for (let row = fillRange.range.startRow; row <= fillRange.range.endRow; row++) {
            for (let col = fillRange.range.startColumn; col <= fillRange.range.endColumn; col++) {
                const cell = this.codec.encodeCell(fillRange.unitId, fillRange.sheetId, row, col);
                const nodeIndex = this.cellFormulaToIndex.get(cell);

                if (
                    nodeIndex !== undefined &&
                    this._sharedFormulaMembershipByNode[nodeIndex] === groupIndex
                ) {
                    this._sharedFormulaMembershipByNode[nodeIndex] = -1;
                }
            }
        }
    }

    private _clearCompressedSharedFormulaMembershipByNodeIndices(
        groupIndex: number,
        nodeIndices: CalcNodeIndex[]
    ): void {
        for (let i = 0; i < nodeIndices.length; i++) {
            const nodeIndex = nodeIndices[i];
            if (this._sharedFormulaMembershipByNode[nodeIndex] === groupIndex) {
                this._sharedFormulaMembershipByNode[nodeIndex] = -1;
            }
        }
    }

    private _getCompressedSharedSourceCoverage(
        fillRange: IUnitRange,
        pattern: ICompressedSharedFormulaPattern
    ): IUnitRange {
        if (pattern.kind === 'cell') {
            return normalizeRange({
                unitId: pattern.unitId,
                sheetId: pattern.sheetId,
                range: {
                    startRow: fillRange.range.startRow + pattern.rowDelta,
                    endRow: fillRange.range.endRow + pattern.rowDelta,
                    startColumn: fillRange.range.startColumn + pattern.colDelta,
                    endColumn: fillRange.range.endColumn + pattern.colDelta,
                },
            });
        }

        const minRowDelta = Math.min(pattern.startRowDelta, pattern.endRowDelta);
        const maxRowDelta = Math.max(pattern.startRowDelta, pattern.endRowDelta);
        const minColDelta = Math.min(pattern.startColDelta, pattern.endColDelta);
        const maxColDelta = Math.max(pattern.startColDelta, pattern.endColDelta);

        return normalizeRange({
            unitId: pattern.unitId,
            sheetId: pattern.sheetId,
            range: {
                startRow: fillRange.range.startRow + minRowDelta,
                endRow: fillRange.range.endRow + maxRowDelta,
                startColumn: fillRange.range.startColumn + minColDelta,
                endColumn: fillRange.range.endColumn + maxColDelta,
            },
        });
    }

    private _forEachCompressedSharedDependentByRange(
        changedInput: IUnitRange,
        cb: (dependentNodeIndex: CalcNodeIndex) => void
    ): void {
        const changed = normalizeRange(changedInput);

        this._sharedFormulaSourceRangeIndex.forEachRangeIntersecting(changed, (sourceEntryId) => {
            const entry = this._sharedFormulaSourceEntries[sourceEntryId];
            if (!entry?.active) return;

            const group = this._sharedFormulaGroups[entry.groupIndex];
            const targetRange = this._reverseMapCompressedSharedPattern(
                changed,
                group.fillRange,
                group.patterns[entry.patternIndex]
            );

            if (targetRange == null) return;

            this._forEachActiveCellFormulaInRange(targetRange, cb);
        });
    }

    private _forEachActiveCellFormulaInRange(
        range: IUnitRange,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        for (let row = range.range.startRow; row <= range.range.endRow; row++) {
            for (let col = range.range.startColumn; col <= range.range.endColumn; col++) {
                const cell = this.codec.encodeCell(range.unitId, range.sheetId, row, col);
                const nodeIndex = this.cellFormulaToIndex.get(cell);

                if (nodeIndex !== undefined && this._activeNode[nodeIndex]) {
                    cb(nodeIndex);
                }
            }
        }
    }

    private _reverseMapCompressedSharedPattern(
        changed: IUnitRange,
        fillRange: IUnitRange,
        pattern: ICompressedSharedFormulaPattern
    ): IUnitRange | undefined {
        const rows = pattern.kind === 'cell'
            ? [
                changed.range.startRow - pattern.rowDelta,
                changed.range.endRow - pattern.rowDelta,
            ]
            : [
                changed.range.startRow - Math.max(pattern.startRowDelta, pattern.endRowDelta),
                changed.range.endRow - Math.min(pattern.startRowDelta, pattern.endRowDelta),
            ];
        const cols = pattern.kind === 'cell'
            ? [
                changed.range.startColumn - pattern.colDelta,
                changed.range.endColumn - pattern.colDelta,
            ]
            : [
                changed.range.startColumn - Math.max(pattern.startColDelta, pattern.endColDelta),
                changed.range.endColumn - Math.min(pattern.startColDelta, pattern.endColDelta),
            ];

        return this._intersectRanges(fillRange, {
            unitId: fillRange.unitId,
            sheetId: fillRange.sheetId,
            range: {
                startRow: rows[0],
                endRow: rows[1],
                startColumn: cols[0],
                endColumn: cols[1],
            },
        });
    }

    private _intersectRanges(left: IUnitRange, right: IUnitRange): IUnitRange | undefined {
        if (left.unitId !== right.unitId || left.sheetId !== right.sheetId) {
            return undefined;
        }

        const startRow = Math.max(left.range.startRow, right.range.startRow);
        const endRow = Math.min(left.range.endRow, right.range.endRow);
        const startColumn = Math.max(left.range.startColumn, right.range.startColumn);
        const endColumn = Math.min(left.range.endColumn, right.range.endColumn);

        if (startRow > endRow || startColumn > endColumn) {
            return undefined;
        }

        return {
            unitId: left.unitId,
            sheetId: left.sheetId,
            range: {
                startRow,
                endRow,
                startColumn,
                endColumn,
            },
        };
    }

    private _forEachCompressedSharedPrecedent(
        nodeIndex: CalcNodeIndex,
        cb: (pattern: ICompressedSharedFormulaPattern) => boolean | void
    ): boolean {
        const groupIndex = this._sharedFormulaMembershipByNode[nodeIndex];
        if (groupIndex < 0) return true;

        const group = this._sharedFormulaGroups[groupIndex];

        for (let i = 0; i < group.patterns.length; i++) {
            if (cb(group.patterns[i]) === false) {
                return false;
            }
        }

        return true;
    }

    private _getCompressedSharedPrecedentCell(
        dependentNodeIndex: CalcNodeIndex,
        pattern: Extract<ICompressedSharedFormulaPattern, { kind: 'cell' }>
    ): CellId {
        const dependentCell = this.indexToNodeId[dependentNodeIndex] as CellId;
        const decoded = this.codec.decodeCell(dependentCell);

        return this.codec.encodeCell(
            pattern.unitId,
            pattern.sheetId,
            decoded.row + pattern.rowDelta,
            decoded.col + pattern.colDelta
        );
    }

    private _getCompressedSharedPrecedentRange(
        dependentNodeIndex: CalcNodeIndex,
        pattern: Extract<ICompressedSharedFormulaPattern, { kind: 'range' }>
    ): IUnitRange {
        const dependentCell = this.indexToNodeId[dependentNodeIndex] as CellId;
        const decoded = this.codec.decodeCell(dependentCell);

        return normalizeRange({
            unitId: pattern.unitId,
            sheetId: pattern.sheetId,
            range: {
                startRow: decoded.row + pattern.startRowDelta,
                startColumn: decoded.col + pattern.startColDelta,
                endRow: decoded.row + pattern.endRowDelta,
                endColumn: decoded.col + pattern.endColDelta,
            },
        });
    }

    private _addNodeDepsOnly(
        nodeIndex: CalcNodeIndex,
        cellDeps: CellId[],
        rangeDeps: IUnitRange[],
        explicitNodeDeps: CalcNodeIndex[]
    ): void {
        for (let i = 0; i < cellDeps.length; i++) {
            this._addDirectEdge(cellDeps[i], nodeIndex);
        }

        this._cellPrecedents[nodeIndex] =
            cellDeps.length > 0 ? cellDeps : undefined;

        this._rangePrecedents[nodeIndex] =
            rangeDeps.length > 0 ? rangeDeps : undefined;

        for (let i = 0; i < rangeDeps.length; i++) {
            this.rangeIndex.addRange(nodeIndex, rangeDeps[i]);
        }

        this._nodePrecedents[nodeIndex] =
            explicitNodeDeps.length > 0 ? explicitNodeDeps : undefined;

        for (let i = 0; i < explicitNodeDeps.length; i++) {
            this._addExplicitNodeEdge(explicitNodeDeps[i], nodeIndex);
        }
    }

    private _addNewNodeDepsOnly(
        nodeIndex: CalcNodeIndex,
        cellDeps: CellId[],
        rangeDeps: IUnitRange[],
        explicitNodeDeps: CalcNodeIndex[]
    ): void {
        for (let i = 0; i < cellDeps.length; i++) {
            this._addDirectEdgeForNewNode(cellDeps[i], nodeIndex);
        }

        this._cellPrecedents[nodeIndex] =
            cellDeps.length > 0 ? cellDeps : undefined;

        this._rangePrecedents[nodeIndex] =
            rangeDeps.length > 0 ? rangeDeps : undefined;

        for (let i = 0; i < rangeDeps.length; i++) {
            this.rangeIndex.addRange(nodeIndex, rangeDeps[i]);
        }

        this._nodePrecedents[nodeIndex] =
            explicitNodeDeps.length > 0 ? explicitNodeDeps : undefined;

        for (let i = 0; i < explicitNodeDeps.length; i++) {
            this._addExplicitNodeEdge(explicitNodeDeps[i], nodeIndex);
        }
    }

    private _removeNodeDepsOnly(nodeIndex: CalcNodeIndex): void {
        const cellDeps = this._cellPrecedents[nodeIndex];

        if (cellDeps) {
            for (let i = 0; i < cellDeps.length; i++) {
                this._removeDirectEdge(cellDeps[i], nodeIndex);
            }

            this._cellPrecedents[nodeIndex] = undefined;
        }

        this.rangeIndex.removeNode(nodeIndex);
        this._rangePrecedents[nodeIndex] = undefined;

        const explicitNodeDeps = this._nodePrecedents[nodeIndex];

        if (explicitNodeDeps) {
            for (let i = 0; i < explicitNodeDeps.length; i++) {
                this._removeExplicitNodeEdge(explicitNodeDeps[i], nodeIndex);
            }

            this._nodePrecedents[nodeIndex] = undefined;
        }
    }

    private _collectDynamicResolveResult(
        runtimeDeps: IDynamicRuntimeDeps,
        result: IDynamicResolveResult
    ): void {
        if (result.traceCells) runtimeDeps.cells.push(...result.traceCells);
        if (result.cells) runtimeDeps.cells.push(...result.cells);
        if (result.ranges) runtimeDeps.ranges.push(...result.ranges);
        if (result.nodes) {
            runtimeDeps.nodes.push(...this._resolveExplicitNodeDeps(uniqueNodeRefs(result.nodes)));
        }
    }

    private _addRuntimeDepsOnly(
        nodeIndex: CalcNodeIndex,
        cellDeps: CellId[],
        rangeDeps: IUnitRange[],
        explicitNodeDeps: CalcNodeIndex[]
    ): void {
        for (let i = 0; i < cellDeps.length; i++) {
            this._addRuntimeDirectEdge(cellDeps[i], nodeIndex);
        }

        this._runtimeCellPrecedents[nodeIndex] =
            cellDeps.length > 0 ? cellDeps : undefined;

        this._runtimeRangePrecedents[nodeIndex] =
            rangeDeps.length > 0 ? rangeDeps : undefined;

        for (let i = 0; i < rangeDeps.length; i++) {
            this._runtimeRangeIndex.addRange(nodeIndex, rangeDeps[i]);
        }

        this._runtimeNodePrecedents[nodeIndex] =
            explicitNodeDeps.length > 0 ? explicitNodeDeps : undefined;

        for (let i = 0; i < explicitNodeDeps.length; i++) {
            this._addRuntimeExplicitNodeEdge(explicitNodeDeps[i], nodeIndex);
        }
    }

    private _removeRuntimeDepsOnly(nodeIndex: CalcNodeIndex): void {
        const cellDeps = this._runtimeCellPrecedents[nodeIndex];

        if (cellDeps) {
            for (let i = 0; i < cellDeps.length; i++) {
                this._removeRuntimeDirectEdge(cellDeps[i], nodeIndex);
            }

            this._runtimeCellPrecedents[nodeIndex] = undefined;
        }

        this._runtimeRangeIndex.removeNode(nodeIndex);
        this._runtimeRangePrecedents[nodeIndex] = undefined;

        const explicitNodeDeps = this._runtimeNodePrecedents[nodeIndex];

        if (explicitNodeDeps) {
            for (let i = 0; i < explicitNodeDeps.length; i++) {
                this._removeRuntimeExplicitNodeEdge(explicitNodeDeps[i], nodeIndex);
            }

            this._runtimeNodePrecedents[nodeIndex] = undefined;
        }
    }

    private _detachDependentsFromNode(nodeIndex: CalcNodeIndex): void {
        const dependents = this.nodeDeps.get(nodeIndex);

        const dependentNodeIndices: CalcNodeIndex[] = [];

        forEachDepList(dependents, (dependentNodeIndex) => {
            dependentNodeIndices.push(dependentNodeIndex);
        });

        this.nodeDeps.delete(nodeIndex);

        for (let i = 0; i < dependentNodeIndices.length; i++) {
            this._detachPrecedentFromDependent(
                dependentNodeIndices[i],
                nodeIndex
            );
        }

        const runtimeDependents = this._runtimeNodeDeps.get(nodeIndex);
        if (runtimeDependents === undefined) return;

        const runtimeDependentNodeIndices: CalcNodeIndex[] = [];

        forEachDepList(runtimeDependents, (dependentNodeIndex) => {
            runtimeDependentNodeIndices.push(dependentNodeIndex);
        });

        this._runtimeNodeDeps.delete(nodeIndex);

        for (let i = 0; i < runtimeDependentNodeIndices.length; i++) {
            this._detachRuntimePrecedentFromDependent(
                runtimeDependentNodeIndices[i],
                nodeIndex
            );
        }
    }

    private _detachPrecedentFromDependent(
        dependentNodeIndex: CalcNodeIndex,
        precedentNodeIndex: CalcNodeIndex
    ): void {
        const precedents = this._nodePrecedents[dependentNodeIndex];
        if (precedents === undefined) return;

        let write = 0;
        let changed = false;

        for (let read = 0; read < precedents.length; read++) {
            const precedent = precedents[read];

            if (precedent === precedentNodeIndex) {
                changed = true;
                continue;
            }

            precedents[write++] = precedent;
        }

        if (!changed) return;

        if (write === 0) {
            this._nodePrecedents[dependentNodeIndex] = undefined;
        } else {
            precedents.length = write;
        }
    }

    private _detachRuntimePrecedentFromDependent(
        dependentNodeIndex: CalcNodeIndex,
        precedentNodeIndex: CalcNodeIndex
    ): void {
        const precedents = this._runtimeNodePrecedents[dependentNodeIndex];
        if (precedents === undefined) return;

        let write = 0;
        let changed = false;

        for (let read = 0; read < precedents.length; read++) {
            const precedent = precedents[read];

            if (precedent === precedentNodeIndex) {
                changed = true;
                continue;
            }

            precedents[write++] = precedent;
        }

        if (!changed) return;

        if (write === 0) {
            this._runtimeNodePrecedents[dependentNodeIndex] = undefined;
        } else {
            precedents.length = write;
        }
    }

    private _addDirectEdge(
        precedentCell: CellId,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        const old = this.directDeps.get(precedentCell);

        if (old === undefined) {
            this._directPointIndex.add(precedentCell);
        }

        this.directDeps.set(precedentCell, depListAdd(old, dependentNodeIndex));
    }

    private _addDirectEdgeForNewNode(
        precedentCell: CellId,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        const old = this.directDeps.get(precedentCell);

        if (old === undefined) {
            this._directPointIndex.add(precedentCell);
            this.directDeps.set(precedentCell, dependentNodeIndex);
            return;
        }

        if (typeof old === 'number') {
            if (old !== dependentNodeIndex) {
                this.directDeps.set(precedentCell, [old, dependentNodeIndex]);
            }
            return;
        }

        if (old[old.length - 1] !== dependentNodeIndex) {
            old.push(dependentNodeIndex);
        }
    }

    private _removeDirectEdge(
        precedentCell: CellId,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        const old = this.directDeps.get(precedentCell);
        if (old === undefined) return;

        const next = depListRemove(old, dependentNodeIndex);

        if (next === undefined) {
            this.directDeps.delete(precedentCell);
            this._directPointIndex.remove(precedentCell);
        } else {
            this.directDeps.set(precedentCell, next);
        }
    }

    private _addRuntimeDirectEdge(
        precedentCell: CellId,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        const old = this._runtimeDirectDeps.get(precedentCell);

        if (old === undefined) {
            this._runtimeDirectPointIndex.add(precedentCell);
        }

        this._runtimeDirectDeps.set(precedentCell, depListAdd(old, dependentNodeIndex));
    }

    private _removeRuntimeDirectEdge(
        precedentCell: CellId,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        const old = this._runtimeDirectDeps.get(precedentCell);
        if (old === undefined) return;

        const next = depListRemove(old, dependentNodeIndex);

        if (next === undefined) {
            this._runtimeDirectDeps.delete(precedentCell);
            this._runtimeDirectPointIndex.remove(precedentCell);
        } else {
            this._runtimeDirectDeps.set(precedentCell, next);
        }
    }

    private _addExplicitNodeEdge(
        precedentNodeIndex: CalcNodeIndex,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        addToDepMap(this.nodeDeps, precedentNodeIndex, dependentNodeIndex);
    }

    private _removeExplicitNodeEdge(
        precedentNodeIndex: CalcNodeIndex,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        removeFromDepMap(this.nodeDeps, precedentNodeIndex, dependentNodeIndex);
    }

    private _addRuntimeExplicitNodeEdge(
        precedentNodeIndex: CalcNodeIndex,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        addToDepMap(this._runtimeNodeDeps, precedentNodeIndex, dependentNodeIndex);
    }

    private _removeRuntimeExplicitNodeEdge(
        precedentNodeIndex: CalcNodeIndex,
        dependentNodeIndex: CalcNodeIndex
    ): void {
        removeFromDepMap(this._runtimeNodeDeps, precedentNodeIndex, dependentNodeIndex);
    }

    private _forEachDependentIndexByCellRaw(
        cell: CellId,
        cb: (nodeIndex: CalcNodeIndex) => void
    ): void {
        forEachDepList(this.directDeps.get(cell), cb);
        forEachDepList(this._runtimeDirectDeps.get(cell), cb);

        const d = this.codec.decodeCell(cell);

        this.rangeIndex.forEachPoint(
            d.unitId,
            d.sheetId,
            d.row,
            d.col,
            cb
        );
        this._runtimeRangeIndex.forEachPoint(
            d.unitId,
            d.sheetId,
            d.row,
            d.col,
            cb
        );
        this._forEachCompressedSharedDependentByRange(
            {
                unitId: d.unitId,
                sheetId: d.sheetId,
                range: {
                    startRow: d.row,
                    endRow: d.row,
                    startColumn: d.col,
                    endColumn: d.col,
                },
            },
            cb
        );
    }

    private _forEachDependentOfNodeRaw(
        nodeIndex: CalcNodeIndex,
        cb: (dependentNodeIndex: CalcNodeIndex) => void
    ): void {
        const type = this._indexToNodeType[nodeIndex];

        if (type === CalcNodeType.CellFormula) {
            const cell = this.indexToNodeId[nodeIndex] as CellId;
            this._forEachDependentIndexByCellRaw(cell, cb);
        }

        forEachDepList(this.nodeDeps.get(nodeIndex), cb);
        forEachDepList(this._runtimeNodeDeps.get(nodeIndex), cb);
    }

    private _markNodeIndexDirty(
        nodeIndex: CalcNodeIndex,
        forceQueue = false,
        enqueue = true
    ): void {
        if (!this._activeNode[nodeIndex]) return;

        const wasDirty = this.dirty[nodeIndex] === 1;

        if (!wasDirty) {
            this.dirty[nodeIndex] = 1;
            this._dirtyList.push(nodeIndex);
            this._dirtyNodeCount++;
        }

        if (enqueue && (!wasDirty || forceQueue) && !this.inQueue[nodeIndex]) {
            this.inQueue[nodeIndex] = 1;
            this._propQueue.push(nodeIndex);
        }
    }

    private _isEveryActiveNodeDirty(): boolean {
        return this._activeNodeCount > 0 && this._dirtyNodeCount >= this._activeNodeCount;
    }

    private _propagateDirtyQueue(): void {
        if (this._isEveryActiveNodeDirty()) {
            for (let i = 0; i < this._propQueue.length; i++) {
                this.inQueue[this._propQueue[i]] = 0;
            }

            this._propQueue.length = 0;
            return;
        }

        let head = 0;

        while (head < this._propQueue.length) {
            const nodeIndex = this._propQueue[head++];
            this.inQueue[nodeIndex] = 0;

            if (!this._activeNode[nodeIndex]) {
                continue;
            }

            this._forEachDependentOfNodeRaw(nodeIndex, (depNodeIndex) => {
                this._markNodeIndexDirty(depNodeIndex, false);
            });
        }

        this._propQueue.length = 0;
    }

    private _getDirtyNodeIndicesSnapshot(): CalcNodeIndex[] {
        const result: CalcNodeIndex[] = [];

        for (let i = 0; i < this._dirtyList.length; i++) {
            const idx = this._dirtyList[i];

            if (this.dirty[idx] && this._activeNode[idx]) {
                result.push(idx);
            }
        }

        return result;
    }

    private _forEachDependentOfNodeDeduped(
        nodeIndex: CalcNodeIndex,
        cb: (dependentNodeIndex: CalcNodeIndex) => void
    ): void {
        this._nextEdgeEpoch();

        this._forEachDependentOfNodeRaw(nodeIndex, (dep) => {
            if (this._edgeSeenEpoch[dep] === this._edgeEpoch) {
                return;
            }

            this._edgeSeenEpoch[dep] = this._edgeEpoch;
            cb(dep);
        });
    }

    // eslint-disable-next-line max-lines-per-function, complexity
    private _forEachPrecedentNodeIndex(
        nodeIndex: CalcNodeIndex,
        cb: (precedentNodeIndex: CalcNodeIndex) => boolean | void
    ): boolean {
        const cellDeps = this._cellPrecedents[nodeIndex];

        if (cellDeps) {
            for (let i = 0; i < cellDeps.length; i++) {
                const precedentCell = cellDeps[i];
                const precedentNodeIndex = this.cellFormulaToIndex.get(precedentCell);

                if (
                    precedentNodeIndex !== undefined &&
                    this._activeNode[precedentNodeIndex]
                ) {
                    if (cb(precedentNodeIndex) === false) {
                        return false;
                    }
                }
            }
        }

        const rangeDeps = this._rangePrecedents[nodeIndex];

        if (rangeDeps) {
            for (let i = 0; i < rangeDeps.length; i++) {
                let shouldContinue = true;

                this._formulaCellIndex.forEachFormulaInRange(
                    rangeDeps[i],
                    (precedentNodeIndex) => {
                        if (
                            shouldContinue &&
                            this._activeNode[precedentNodeIndex] &&
                            cb(precedentNodeIndex) === false
                        ) {
                            shouldContinue = false;
                            return false;
                        }
                    }
                );

                if (!shouldContinue) {
                    return false;
                }
            }
        }

        if (!this._forEachCompressedSharedPrecedent(nodeIndex, (pattern) => {
            if (pattern.kind === 'cell') {
                const precedentCell = this._getCompressedSharedPrecedentCell(nodeIndex, pattern);
                const precedentNodeIndex = this.cellFormulaToIndex.get(precedentCell);

                if (
                    precedentNodeIndex !== undefined &&
                    this._activeNode[precedentNodeIndex] &&
                    cb(precedentNodeIndex) === false
                ) {
                    return false;
                }

                return;
            }

            let shouldContinue = true;
            this._formulaCellIndex.forEachFormulaInRange(
                this._getCompressedSharedPrecedentRange(nodeIndex, pattern),
                (precedentNodeIndex) => {
                    if (
                        shouldContinue &&
                        this._activeNode[precedentNodeIndex] &&
                        cb(precedentNodeIndex) === false
                    ) {
                        shouldContinue = false;
                        return false;
                    }
                }
            );

            return shouldContinue;
        })) {
            return false;
        }

        const explicitNodeDeps = this._nodePrecedents[nodeIndex];

        if (explicitNodeDeps) {
            for (let i = 0; i < explicitNodeDeps.length; i++) {
                const precedentNodeIndex = explicitNodeDeps[i];

                if (this._activeNode[precedentNodeIndex]) {
                    if (cb(precedentNodeIndex) === false) {
                        return false;
                    }
                }
            }
        }

        const runtimeCellDeps = this._runtimeCellPrecedents[nodeIndex];

        if (runtimeCellDeps) {
            for (let i = 0; i < runtimeCellDeps.length; i++) {
                const precedentCell = runtimeCellDeps[i];
                const precedentNodeIndex = this.cellFormulaToIndex.get(precedentCell);

                if (
                    precedentNodeIndex !== undefined &&
                    this._activeNode[precedentNodeIndex]
                ) {
                    if (cb(precedentNodeIndex) === false) {
                        return false;
                    }
                }
            }
        }

        const runtimeRangeDeps = this._runtimeRangePrecedents[nodeIndex];

        if (runtimeRangeDeps) {
            for (let i = 0; i < runtimeRangeDeps.length; i++) {
                let shouldContinue = true;

                this._formulaCellIndex.forEachFormulaInRange(
                    runtimeRangeDeps[i],
                    (precedentNodeIndex) => {
                        if (
                            shouldContinue &&
                            this._activeNode[precedentNodeIndex] &&
                            cb(precedentNodeIndex) === false
                        ) {
                            shouldContinue = false;
                            return false;
                        }
                    }
                );

                if (!shouldContinue) {
                    return false;
                }
            }
        }

        const runtimeExplicitNodeDeps = this._runtimeNodePrecedents[nodeIndex];

        if (runtimeExplicitNodeDeps) {
            for (let i = 0; i < runtimeExplicitNodeDeps.length; i++) {
                const precedentNodeIndex = runtimeExplicitNodeDeps[i];

                if (this._activeNode[precedentNodeIndex]) {
                    if (cb(precedentNodeIndex) === false) {
                        return false;
                    }
                }
            }
        }

        return true;
    }

    private _wouldCreateCycleForNewDeps(
        nodeIndex: CalcNodeIndex,
        cellDeps: CellId[],
        rangeDeps: IUnitRange[],
        explicitNodeDeps: CalcNodeIndex[]
    ): boolean {
        for (let i = 0; i < cellDeps.length; i++) {
            const precedentCell = cellDeps[i];
            const precedentNodeIndex = this.cellFormulaToIndex.get(precedentCell);

            if (precedentNodeIndex === undefined) continue;
            if (!this._activeNode[precedentNodeIndex]) continue;

            if (precedentNodeIndex === nodeIndex) {
                return true;
            }

            if (this._canReachNodeIndex(nodeIndex, precedentNodeIndex)) {
                return true;
            }
        }

        const nodeType = this._indexToNodeType[nodeIndex];

        if (nodeType === CalcNodeType.CellFormula) {
            const cell = this.indexToNodeId[nodeIndex] as CellId;
            const coord = this.codec.decodeCell(cell);

            for (let i = 0; i < rangeDeps.length; i++) {
                if (rangeContainsCell(rangeDeps[i], coord)) {
                    return true;
                }
            }
        }

        for (let i = 0; i < rangeDeps.length; i++) {
            const range = rangeDeps[i];
            let hasCycle = false;

            this._formulaCellIndex.forEachFormulaInRange(
                range,
                (precedentNodeIndex) => {
                    if (hasCycle) return;

                    if (!this._activeNode[precedentNodeIndex]) return;

                    if (precedentNodeIndex === nodeIndex) {
                        hasCycle = true;
                        return;
                    }

                    if (this._canReachNodeIndex(nodeIndex, precedentNodeIndex)) {
                        hasCycle = true;
                    }
                }
            );

            if (hasCycle) return true;
        }

        for (let i = 0; i < explicitNodeDeps.length; i++) {
            const precedentNodeIndex = explicitNodeDeps[i];

            if (precedentNodeIndex === nodeIndex) {
                return true;
            }

            if (this._canReachNodeIndex(nodeIndex, precedentNodeIndex)) {
                return true;
            }
        }

        return false;
    }

    private _canReachNodeIndex(
        startNodeIndex: CalcNodeIndex,
        targetNodeIndex: CalcNodeIndex
    ): boolean {
        if (startNodeIndex === targetNodeIndex) return true;

        this._nextVisitEpoch();

        const stack: CalcNodeIndex[] = [startNodeIndex];

        while (stack.length > 0) {
            const current = stack.pop()!;

            let found = false;

            this._forEachDependentOfNodeRaw(current, (depNodeIndex) => {
                if (found) return;

                if (this._visitNodeEpoch[depNodeIndex] === this._visitEpoch) {
                    return;
                }

                this._visitNodeEpoch[depNodeIndex] = this._visitEpoch;

                if (depNodeIndex === targetNodeIndex) {
                    found = true;
                    return;
                }

                stack.push(depNodeIndex);
            });

            if (found) return true;
        }

        return false;
    }

    private _buildDirtyCalculationGraph(dirtyIndices: CalcNodeIndex[], nodeMask = this.dirty): {
        calculationForest: ICalculationOrderTree[];
        hasCycle: boolean;
    } {
        this._calculationGraphNodeMask = nodeMask;
        const acyclicGraph = this._tryBuildAcyclicDirtyCalculationGraph(dirtyIndices);
        if (acyclicGraph !== undefined) {
            return acyclicGraph;
        }

        return this._buildDirtyCalculationGraphWithScc(dirtyIndices);
    }

    // eslint-disable-next-line max-lines-per-function
    private _tryBuildAcyclicDirtyCalculationGraph(dirtyIndices: CalcNodeIndex[]): {
        calculationForest: ICalculationOrderTree[];
        hasCycle: boolean;
    } | undefined {
        const dirtyCount = dirtyIndices.length;

        this._nextTarjanEpoch();

        for (let i = 0; i < dirtyCount; i++) {
            const nodeIndex = dirtyIndices[i];
            this._tarjanSeenEpoch[nodeIndex] = this._tarjanEpoch;
            this._tarjanIndexArr[nodeIndex] = i + 1;
        }

        const indegree = new Uint32Array(dirtyCount);
        const outgoingHead = new Int32Array(dirtyCount);
        const forestParent = new Int32Array(dirtyCount);
        const forestRank = new Uint8Array(dirtyCount);
        const nodeHasEdge = new Uint8Array(dirtyCount);
        const nodeHasSelfLoop = new Uint8Array(dirtyCount);
        const outgoingTo: number[] = [];
        const outgoingNext: number[] = [];
        const rangeGroupByKey = new Map<string, number>();
        const rangeGroupRanges: IUnitRange[] = [];
        const rangeGroupRemaining: number[] = [];
        const rangeGroupDependents: number[][] = [];
        const rangeGroupFirstOrdinal: number[] = [];
        const rangeGroupIndex = new RangeIndex(this.codec, this._initialRangeCapacity, this._maxIndexedSpan);

        for (let i = 0; i < dirtyCount; i++) {
            forestParent[i] = i;
            outgoingHead[i] = -1;
        }

        for (let i = 0; i < dirtyCount; i++) {
            const dependentNodeIndex = dirtyIndices[i];

            this._nextEdgeEpoch();
            this._addAcyclicExactPrecedentEdges(
                dependentNodeIndex,
                i,
                indegree,
                outgoingHead,
                outgoingTo,
                outgoingNext,
                forestParent,
                forestRank,
                nodeHasEdge,
                nodeHasSelfLoop
            );

            this._addAcyclicRangePrecedentGroups(
                dependentNodeIndex,
                i,
                indegree,
                rangeGroupByKey,
                rangeGroupRanges,
                rangeGroupRemaining,
                rangeGroupDependents,
                rangeGroupFirstOrdinal,
                rangeGroupIndex,
                forestParent,
                forestRank,
                nodeHasEdge,
                nodeHasSelfLoop
            );
        }

        const queue = new Int32Array(dirtyCount);
        let queueRead = 0;
        let queueWrite = 0;

        for (let i = 0; i < dirtyCount; i++) {
            if (indegree[i] === 0) {
                queue[queueWrite++] = i;
            }
        }

        const forestRootToIndex = new Int32Array(dirtyCount);
        const forest: ICalculationOrderTree[] = [];
        let isolatedTreeIndex = -1;
        let processedCount = 0;
        let hasCycle = false;

        while (queueRead < queueWrite) {
            const ordinal = queue[queueRead++];
            const nodeIndex = dirtyIndices[ordinal];

            processedCount++;
            this._appendAcyclicCalculationNode(
                forest,
                forestRootToIndex,
                forestParent,
                nodeHasEdge,
                nodeHasSelfLoop,
                ordinal,
                nodeIndex,
                isolatedTreeIndex
            );
            hasCycle = hasCycle || nodeHasSelfLoop[ordinal] === 1;

            if (nodeHasEdge[ordinal] === 0 && isolatedTreeIndex === -1) {
                isolatedTreeIndex = forest.length - 1;
            }

            for (let edge = outgoingHead[ordinal]; edge !== -1; edge = outgoingNext[edge]) {
                const toOrdinal = outgoingTo[edge];
                indegree[toOrdinal]--;
                if (indegree[toOrdinal] === 0) {
                    queue[queueWrite++] = toOrdinal;
                }
            }

            if (this._indexToNodeType[nodeIndex] === CalcNodeType.CellFormula) {
                const cell = this.indexToNodeId[nodeIndex] as CellId;
                const decoded = this.codec.decodeCell(cell);

                rangeGroupIndex.forEachPoint(
                    decoded.unitId,
                    decoded.sheetId,
                    decoded.row,
                    decoded.col,
                    (rangeGroupIndex) => {
                        if (rangeGroupRemaining[rangeGroupIndex] <= 0) {
                            return;
                        }

                        rangeGroupRemaining[rangeGroupIndex]--;

                        if (rangeGroupRemaining[rangeGroupIndex] !== 0) {
                            return;
                        }

                        const dependents = rangeGroupDependents[rangeGroupIndex];
                        for (let i = 0; i < dependents.length; i++) {
                            const dependentOrdinal = dependents[i];
                            indegree[dependentOrdinal]--;
                            if (indegree[dependentOrdinal] === 0) {
                                queue[queueWrite++] = dependentOrdinal;
                            }
                        }
                    }
                );
            }
        }

        if (processedCount !== dirtyCount) return undefined;

        return {
            calculationForest: forest,
            hasCycle,
        };
    }

    private _addAcyclicExactPrecedentEdges(
        dependentNodeIndex: CalcNodeIndex,
        dependentOrdinal: number,
        indegree: Uint32Array,
        outgoingHead: Int32Array,
        outgoingTo: number[],
        outgoingNext: number[],
        forestParent: Int32Array,
        forestRank: Uint8Array,
        nodeHasEdge: Uint8Array,
        nodeHasSelfLoop: Uint8Array
    ): void {
        const addPrecedent = (precedentNodeIndex: CalcNodeIndex | undefined): void => {
            if (
                precedentNodeIndex === undefined ||
                !this._activeNode[precedentNodeIndex] ||
                !this._calculationGraphNodeMask[precedentNodeIndex]
            ) {
                return;
            }

            if (this._edgeSeenEpoch[precedentNodeIndex] === this._edgeEpoch) {
                return;
            }

            this._edgeSeenEpoch[precedentNodeIndex] = this._edgeEpoch;
            const precedentOrdinal = this._getCurrentDirtyOrdinal(precedentNodeIndex);
            if (precedentOrdinal < 0) return;

            nodeHasEdge[precedentOrdinal] = 1;
            nodeHasEdge[dependentOrdinal] = 1;

            if (precedentOrdinal === dependentOrdinal) {
                nodeHasSelfLoop[dependentOrdinal] = 1;
                return;
            }

            outgoingNext.push(outgoingHead[precedentOrdinal]);
            outgoingTo.push(dependentOrdinal);
            outgoingHead[precedentOrdinal] = outgoingTo.length - 1;
            indegree[dependentOrdinal]++;
            this._unionCalculationForestComponents(
                forestParent,
                forestRank,
                precedentOrdinal,
                dependentOrdinal
            );
        };

        const cellDeps = this._cellPrecedents[dependentNodeIndex];
        if (cellDeps) {
            for (let i = 0; i < cellDeps.length; i++) {
                addPrecedent(this.cellFormulaToIndex.get(cellDeps[i]));
            }
        }

        const explicitNodeDeps = this._nodePrecedents[dependentNodeIndex];
        if (explicitNodeDeps) {
            for (let i = 0; i < explicitNodeDeps.length; i++) {
                addPrecedent(explicitNodeDeps[i]);
            }
        }

        const runtimeCellDeps = this._runtimeCellPrecedents[dependentNodeIndex];
        if (runtimeCellDeps) {
            for (let i = 0; i < runtimeCellDeps.length; i++) {
                addPrecedent(this.cellFormulaToIndex.get(runtimeCellDeps[i]));
            }
        }

        const runtimeExplicitNodeDeps = this._runtimeNodePrecedents[dependentNodeIndex];
        if (runtimeExplicitNodeDeps) {
            for (let i = 0; i < runtimeExplicitNodeDeps.length; i++) {
                addPrecedent(runtimeExplicitNodeDeps[i]);
            }
        }

        this._forEachCompressedSharedPrecedent(dependentNodeIndex, (pattern) => {
            if (pattern.kind === 'cell') {
                addPrecedent(this.cellFormulaToIndex.get(
                    this._getCompressedSharedPrecedentCell(dependentNodeIndex, pattern)
                ));
            }
        });
    }

    private _addAcyclicRangePrecedentGroups(
        dependentNodeIndex: CalcNodeIndex,
        dependentOrdinal: number,
        indegree: Uint32Array,
        rangeGroupByKey: Map<string, number>,
        rangeGroupRanges: IUnitRange[],
        rangeGroupRemaining: number[],
        rangeGroupDependents: number[][],
        rangeGroupFirstOrdinal: number[],
        rangeGroupIndex: RangeIndex,
        forestParent: Int32Array,
        forestRank: Uint8Array,
        nodeHasEdge: Uint8Array,
        nodeHasSelfLoop: Uint8Array
    ): void {
        const dependentRangeGroups: number[] = [];
        const addRange = (range: IUnitRange): void => {
            const rangeGroup = this._getOrCreateAcyclicRangeGroup(
                range,
                rangeGroupByKey,
                rangeGroupRanges,
                rangeGroupRemaining,
                rangeGroupDependents,
                rangeGroupFirstOrdinal,
                rangeGroupIndex,
                forestParent,
                forestRank,
                nodeHasEdge
            );

            if (rangeGroupRemaining[rangeGroup] === 0) {
                return;
            }

            for (let i = 0; i < dependentRangeGroups.length; i++) {
                if (dependentRangeGroups[i] === rangeGroup) {
                    return;
                }
            }

            dependentRangeGroups.push(rangeGroup);
            rangeGroupDependents[rangeGroup].push(dependentOrdinal);
            indegree[dependentOrdinal]++;
            nodeHasEdge[dependentOrdinal] = 1;

            const firstOrdinal = rangeGroupFirstOrdinal[rangeGroup];
            if (firstOrdinal >= 0) {
                this._unionCalculationForestComponents(
                    forestParent,
                    forestRank,
                    firstOrdinal,
                    dependentOrdinal
                );
            }

            if (
                this._indexToNodeType[dependentNodeIndex] === CalcNodeType.CellFormula &&
                rangeContainsCell(range, this.codec.decodeCell(this.indexToNodeId[dependentNodeIndex] as CellId))
            ) {
                nodeHasSelfLoop[dependentOrdinal] = 1;
            }
        };

        const rangeDeps = this._rangePrecedents[dependentNodeIndex];
        if (rangeDeps) {
            for (let i = 0; i < rangeDeps.length; i++) {
                addRange(rangeDeps[i]);
            }
        }

        const runtimeRangeDeps = this._runtimeRangePrecedents[dependentNodeIndex];
        if (runtimeRangeDeps) {
            for (let i = 0; i < runtimeRangeDeps.length; i++) {
                addRange(runtimeRangeDeps[i]);
            }
        }

        this._forEachCompressedSharedPrecedent(dependentNodeIndex, (pattern) => {
            if (pattern.kind === 'range') {
                addRange(this._getCompressedSharedPrecedentRange(dependentNodeIndex, pattern));
            }
        });
    }

    private _getOrCreateAcyclicRangeGroup(
        range: IUnitRange,
        rangeGroupByKey: Map<string, number>,
        rangeGroupRanges: IUnitRange[],
        rangeGroupRemaining: number[],
        rangeGroupDependents: number[][],
        rangeGroupFirstOrdinal: number[],
        rangeGroupIndex: RangeIndex,
        forestParent: Int32Array,
        forestRank: Uint8Array,
        nodeHasEdge: Uint8Array
    ): number {
        const normalized = normalizeRange(range);
        const key = [
            normalized.unitId,
            normalized.sheetId,
            normalized.range.startRow,
            normalized.range.endRow,
            normalized.range.startColumn,
            normalized.range.endColumn,
        ].join(':');
        const existing = rangeGroupByKey.get(key);

        if (existing !== undefined) {
            return existing;
        }

        const rangeGroup = rangeGroupRanges.length;
        let remaining = 0;
        let firstOrdinal = -1;

        rangeGroupByKey.set(key, rangeGroup);
        rangeGroupRanges.push(normalized);
        rangeGroupDependents.push([]);
        rangeGroupIndex.addRange(rangeGroup, normalized);

        this._formulaCellIndex.forEachFormulaInRange(normalized, (nodeIndex) => {
            if (!this._activeNode[nodeIndex] || !this._calculationGraphNodeMask[nodeIndex]) {
                return;
            }

            const ordinal = this._getCurrentDirtyOrdinal(nodeIndex);
            if (ordinal < 0) {
                return;
            }

            remaining++;
            nodeHasEdge[ordinal] = 1;

            if (firstOrdinal === -1) {
                firstOrdinal = ordinal;
                return;
            }

            this._unionCalculationForestComponents(
                forestParent,
                forestRank,
                firstOrdinal,
                ordinal
            );
        });

        rangeGroupRemaining.push(remaining);
        rangeGroupFirstOrdinal.push(firstOrdinal);

        return rangeGroup;
    }

    private _appendAcyclicCalculationNode(
        forest: ICalculationOrderTree[],
        forestRootToIndex: Int32Array,
        forestParent: Int32Array,
        nodeHasEdge: Uint8Array,
        nodeHasSelfLoop: Uint8Array,
        ordinal: number,
        nodeIndex: CalcNodeIndex,
        isolatedTreeIndex: number
    ): void {
        const isIsolated = nodeHasEdge[ordinal] === 0;
        const root = this._findCalculationForestRoot(forestParent, ordinal);
        const storedTreeIndex = isIsolated ? isolatedTreeIndex + 1 : forestRootToIndex[root];
        let treeIndex = storedTreeIndex - 1;

        if (treeIndex === -1) {
            treeIndex = forest.length;
            if (!isIsolated) {
                forestRootToIndex[root] = treeIndex + 1;
            }

            forest.push({
                hasCycle: false,
                plan: [],
            });
        }

        if (nodeHasSelfLoop[ordinal] === 1) {
            forest[treeIndex].plan.push({
                type: 'cycle',
                nodeIndices: [nodeIndex],
            });
            forest[treeIndex].hasCycle = true;
            return;
        }

        this._appendCalculationNodePlanItem(forest[treeIndex].plan, nodeIndex);
    }

    private _getCurrentDirtyOrdinal(nodeIndex: CalcNodeIndex): number {
        if (this._tarjanSeenEpoch[nodeIndex] !== this._tarjanEpoch) {
            return -1;
        }

        return this._tarjanIndexArr[nodeIndex] - 1;
    }

    // eslint-disable-next-line max-lines-per-function
    private _buildDirtyCalculationGraphWithScc(dirtyIndices: CalcNodeIndex[]): {
        calculationForest: ICalculationOrderTree[];
        hasCycle: boolean;
    } {
        const sccs = this._findDirtySccs(dirtyIndices);
        const componentCount = sccs.componentStarts.length;

        const componentByNode = new Int32Array(this.indexToNodeId.length);
        const dirtyOrderByNode = new Int32Array(this.indexToNodeId.length);

        componentByNode.fill(-1);
        dirtyOrderByNode.fill(-1);

        for (let i = 0; i < dirtyIndices.length; i++) {
            dirtyOrderByNode[dirtyIndices[i]] = i;
        }

        const componentRank = new Int32Array(componentCount);
        componentRank.fill(Number.MAX_SAFE_INTEGER);

        for (let i = 0; i < componentCount; i++) {
            let rank = Number.MAX_SAFE_INTEGER;
            const start = sccs.componentStarts[i];
            const end = this._getDirtySccEnd(sccs, i);

            for (let j = start; j < end; j++) {
                const nodeIndex = sccs.componentNodes[j];
                componentByNode[nodeIndex] = i;

                const dirtyOrder = dirtyOrderByNode[nodeIndex];
                if (dirtyOrder >= 0 && dirtyOrder < rank) {
                    rank = dirtyOrder;
                }
            }

            componentRank[i] = rank;
        }

        const outgoingHead = new Int32Array(componentCount);
        outgoingHead.fill(-1);

        const outgoingTo: number[] = [];
        const outgoingNext: number[] = [];
        const forestParent = new Int32Array(componentCount);
        const forestRank = new Uint8Array(componentCount);
        const componentHasEdge = new Uint8Array(componentCount);
        const seenToComponent = new Uint32Array(componentCount);
        let seenEpoch = 1;

        const indegree = new Uint32Array(componentCount);

        for (let i = 0; i < componentCount; i++) {
            forestParent[i] = i;
        }

        for (let fromComponent = 0; fromComponent < componentCount; fromComponent++) {
            if (seenEpoch === 0xFFFFFFFF) {
                seenToComponent.fill(0);
                seenEpoch = 1;
            }

            const start = sccs.componentStarts[fromComponent];
            const end = this._getDirtySccEnd(sccs, fromComponent);

            for (let i = start; i < end; i++) {
                const src = sccs.componentNodes[i];

                this._forEachDependentOfNodeDeduped(src, (dep) => {
                    if (!this._activeNode[dep]) return;
                    if (!this._calculationGraphNodeMask[dep]) return;

                    const toComponent = componentByNode[dep];

                    if (toComponent < 0 || toComponent === fromComponent) {
                        return;
                    }

                    if (seenToComponent[toComponent] === seenEpoch) {
                        return;
                    }

                    seenToComponent[toComponent] = seenEpoch;
                    outgoingNext.push(outgoingHead[fromComponent]);
                    outgoingTo.push(toComponent);
                    outgoingHead[fromComponent] = outgoingTo.length - 1;
                    indegree[toComponent]++;
                    componentHasEdge[fromComponent] = 1;
                    componentHasEdge[toComponent] = 1;
                    this._unionCalculationForestComponents(forestParent, forestRank, fromComponent, toComponent);
                });
            }

            seenEpoch++;
        }

        const componentOrder = this._toposortComponents(
            outgoingHead,
            outgoingTo,
            outgoingNext,
            indegree,
            componentRank
        );
        const calculationForest = this._buildCalculationForest(
            sccs,
            componentOrder,
            forestParent,
            componentHasEdge
        );
        sccs.componentNodes.length = 0;
        sccs.componentStarts.length = 0;
        outgoingTo.length = 0;
        outgoingNext.length = 0;
        componentOrder.length = 0;

        let hasCycle = false;

        for (let i = 0; i < calculationForest.length; i++) {
            if (calculationForest[i].hasCycle) {
                hasCycle = true;
                break;
            }
        }

        return {
            calculationForest,
            hasCycle,
        };
    }

    private _toposortComponents(
        outgoingHead: Int32Array,
        outgoingTo: number[],
        outgoingNext: number[],
        indegreeInput: Uint32Array,
        componentRank: ArrayLike<number>
    ): number[] {
        const indegree = new Uint32Array(indegreeInput);
        const queue: number[] = [];

        for (let i = 0; i < indegree.length; i++) {
            if (indegree[i] === 0) {
                this._insertComponentByRank(queue, 0, i, componentRank);
            }
        }

        const order: number[] = [];
        let head = 0;

        while (head < queue.length) {
            const component = queue[head++];
            order.push(component);

            for (let edge = outgoingHead[component]; edge !== -1; edge = outgoingNext[edge]) {
                const next = outgoingTo[edge];

                indegree[next]--;

                if (indegree[next] === 0) {
                    this._insertComponentByRank(queue, head, next, componentRank);
                }
            }
        }

        return order;
    }

    private _insertComponentByRank(
        queue: number[],
        start: number,
        component: number,
        componentRank: ArrayLike<number>
    ): void {
        let insertAt = queue.length;
        const rank = componentRank[component];

        while (
            insertAt > start &&
            componentRank[queue[insertAt - 1]] > rank
        ) {
            insertAt--;
        }

        queue.splice(insertAt, 0, component);
    }

    private _buildCalculationForest(
        sccs: IDirtySccResult,
        componentOrder: number[],
        forestParent: Int32Array,
        componentHasEdge: Uint8Array
    ): ICalculationOrderTree[] {
        const forestRootToIndex = new Int32Array(sccs.componentStarts.length);
        forestRootToIndex.fill(-1);
        const forest: ICalculationOrderTree[] = [];
        let isolatedTreeIndex = -1;

        for (let i = 0; i < componentOrder.length; i++) {
            const component = componentOrder[i];
            const root = this._findCalculationForestRoot(forestParent, component);
            const isIsolated = componentHasEdge[component] === 0;
            let treeIndex = isIsolated ? isolatedTreeIndex : forestRootToIndex[root];

            if (treeIndex === -1) {
                treeIndex = forest.length;
                if (isIsolated) {
                    isolatedTreeIndex = treeIndex;
                } else {
                    forestRootToIndex[root] = treeIndex;
                }
                forest.push({
                    hasCycle: false,
                    plan: [],
                });
            }

            const tree = forest[treeIndex];
            const item = this._createCalculationPlanItem(sccs, component);

            if (item.type === 'node') {
                this._appendCalculationNodePlanItem(tree.plan, item.nodeIndex);
                continue;
            }

            tree.plan.push(item);

            if (item.type === 'cycle') {
                tree.hasCycle = true;
            }
        }

        return forest;
    }

    private _appendCalculationNodePlanItem(
        plan: ICalculationPlanItem[],
        nodeIndex: CalcNodeIndex
    ): void {
        const lastItem = plan[plan.length - 1];

        if (
            lastItem?.type === 'nodes' &&
            lastItem.nodeIndices.length < CALCULATION_NODE_PLAN_CHUNK_SIZE
        ) {
            lastItem.nodeIndices.push(nodeIndex);
            return;
        }

        plan.push({
            type: 'nodes',
            nodeIndices: [nodeIndex],
        });
    }

    private _findCalculationForestRoot(parent: Int32Array, component: number): number {
        let root = component;

        while (parent[root] !== root) {
            root = parent[root];
        }

        while (parent[component] !== component) {
            const next = parent[component];
            parent[component] = root;
            component = next;
        }

        return root;
    }

    private _unionCalculationForestComponents(
        parent: Int32Array,
        rank: Uint8Array,
        left: number,
        right: number
    ): void {
        let leftRoot = this._findCalculationForestRoot(parent, left);
        let rightRoot = this._findCalculationForestRoot(parent, right);

        if (leftRoot === rightRoot) {
            return;
        }

        if (rank[leftRoot] < rank[rightRoot]) {
            const tmp = leftRoot;
            leftRoot = rightRoot;
            rightRoot = tmp;
        }

        parent[rightRoot] = leftRoot;

        if (rank[leftRoot] === rank[rightRoot]) {
            rank[leftRoot]++;
        }
    }

    private _createCalculationPlanItem(
        sccs: IDirtySccResult,
        component: number
    ): ICalculationPlanItem {
        const start = sccs.componentStarts[component];
        const end = this._getDirtySccEnd(sccs, component);
        const length = end - start;

        if (length === 1 && !this._hasSelfLoop(sccs.componentNodes[start])) {
            return {
                type: 'node',
                nodeIndex: sccs.componentNodes[start],
            };
        }

        const nodeIndices = sccs.componentNodes.slice(start, end);
        nodeIndices.sort((a, b) => a - b);

        return {
            type: 'cycle',
            nodeIndices,
        };
    }

    private _getDirtySccEnd(sccs: IDirtySccResult, component: number): number {
        return component + 1 < sccs.componentStarts.length
            ? sccs.componentStarts[component + 1]
            : sccs.componentNodes.length;
    }

    private _findDirtySccs(dirtyIndices: CalcNodeIndex[]): IDirtySccResult {
        this._nextTarjanEpoch();

        let seq = 1;

        const stack: CalcNodeIndex[] = [];
        const componentNodes: CalcNodeIndex[] = [];
        const componentStarts: number[] = [];

        const getDirtyDependents = (nodeIndex: CalcNodeIndex): CalcNodeIndex[] => {
            const dependents: CalcNodeIndex[] = [];
            this._forEachDependentOfNodeDeduped(nodeIndex, (dependentNodeIndex) => {
                if (!this._activeNode[dependentNodeIndex]) return;
                if (!this._calculationGraphNodeMask[dependentNodeIndex]) return;

                dependents.push(dependentNodeIndex);
            });
            return dependents;
        };

        const pushFrame = (nodeIndex: CalcNodeIndex, parentNodeIndex?: CalcNodeIndex): ITarjanFrame => {
            this._tarjanSeenEpoch[nodeIndex] = this._tarjanEpoch;
            this._tarjanIndexArr[nodeIndex] = seq;
            this._tarjanLowArr[nodeIndex] = seq;
            seq++;

            stack.push(nodeIndex);
            this._tarjanOnStack[nodeIndex] = 1;

            return {
                nodeIndex,
                dependents: getDirtyDependents(nodeIndex),
                nextDependentIndex: 0,
                parentNodeIndex,
            };
        };

        const completeNode = (nodeIndex: CalcNodeIndex): void => {
            if (this._tarjanLowArr[nodeIndex] !== this._tarjanIndexArr[nodeIndex]) {
                return;
            }

            componentStarts.push(componentNodes.length);

            while (true) {
                const w = stack.pop()!;
                this._tarjanOnStack[w] = 0;
                componentNodes.push(w);

                if (w === nodeIndex) break;
            }
        };

        const strongConnect = (rootNodeIndex: CalcNodeIndex): void => {
            const frames: ITarjanFrame[] = [pushFrame(rootNodeIndex)];

            while (frames.length > 0) {
                const frame = frames[frames.length - 1];
                const v = frame.nodeIndex;

                if (frame.nextDependentIndex < frame.dependents.length) {
                    const w = frame.dependents[frame.nextDependentIndex++];

                    if (this._tarjanSeenEpoch[w] !== this._tarjanEpoch) {
                        frames.push(pushFrame(w, v));
                    } else if (this._tarjanOnStack[w]) {
                        this._tarjanLowArr[v] = Math.min(
                            this._tarjanLowArr[v],
                            this._tarjanIndexArr[w]
                        );
                    }

                    continue;
                }

                frames.pop();

                if (frame.parentNodeIndex !== undefined) {
                    this._tarjanLowArr[frame.parentNodeIndex] = Math.min(
                        this._tarjanLowArr[frame.parentNodeIndex],
                        this._tarjanLowArr[v]
                    );
                }

                completeNode(v);
            }
        };

        for (let i = 0; i < dirtyIndices.length; i++) {
            const idx = dirtyIndices[i];

            if (!this._activeNode[idx]) continue;
            if (!this._calculationGraphNodeMask[idx]) continue;

            if (this._tarjanSeenEpoch[idx] !== this._tarjanEpoch) {
                strongConnect(idx);
            }
        }

        return {
            componentNodes,
            componentStarts,
        };
    }

    private _hasSelfLoop(nodeIndex: CalcNodeIndex): boolean {
        let selfLoop = false;

        this._forEachDependentOfNodeDeduped(nodeIndex, (dep) => {
            if (dep === nodeIndex) {
                selfLoop = true;
            }
        });

        return selfLoop;
    }

    private _nextEmitEpoch(): void {
        this._emitEpoch++;

        if (this._emitEpoch >= 0xFFFFFFFF) {
            this._seenNodeEpoch.fill(0);
            this._emitEpoch = 1;
        }
    }

    private _emitNodeOnce(nodeIndex: CalcNodeIndex): boolean {
        if (this._seenNodeEpoch[nodeIndex] === this._emitEpoch) {
            return false;
        }

        this._seenNodeEpoch[nodeIndex] = this._emitEpoch;
        return true;
    }

    private _emitNodeOnceAndMarkDirty(
        nodeIndex: CalcNodeIndex,
        forceQueue = false,
        enqueue = true
    ): void {
        if (!this._emitNodeOnce(nodeIndex)) {
            return;
        }

        this._markNodeIndexDirty(nodeIndex, forceQueue, enqueue);
    }

    private _nextVisitEpoch(): void {
        this._visitEpoch++;

        if (this._visitEpoch >= 0xFFFFFFFF) {
            this._visitNodeEpoch.fill(0);
            this._visitEpoch = 1;
        }
    }

    private _nextEdgeEpoch(): void {
        this._edgeEpoch++;

        if (this._edgeEpoch >= 0xFFFFFFFF) {
            this._edgeSeenEpoch.fill(0);
            this._edgeEpoch = 1;
        }
    }

    private _nextTarjanEpoch(): void {
        this._tarjanEpoch++;

        if (this._tarjanEpoch >= 0xFFFFFFFF) {
            this._tarjanSeenEpoch.fill(0);
            this._tarjanEpoch = 1;
        }
    }
}
