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

import type { ICellData, IRange, IUnitRange, IWorkbookCalculationSettings, Nullable } from '@univerjs/core';
import type { Observable } from 'rxjs';
import {
    CellValueType,
    createIdentifier,
    Disposable,
    IConfigService,
    Inject,
    isFormulaId,
    isFormulaString,
    normalizeWorkbookCalculationSettings,
    ObjectMatrix,
    Optional,
    Rectangle,
    requestImmediateMacroTask,
    SerialTaskQueue,
} from '@univerjs/core';
import { Subject } from 'rxjs';
import type {
    IArrayFormulaRangeType,
    IFeatureDirtyRangeType,
    IFormulaDatasetConfig,
    IFormulaExecuteResultItem,
    IFormulaExecuteResultMap,
    IFormulaStringMap,
    IRuntimeUnitDataType,
    IUnitExcludedCell,
    IUnitRowData,
} from '../basics/common';
import type { IUniverEngineFormulaConfig } from '../config/config';
import type { LexerNode } from '../engine/analysis/lexer-node';
import type { BaseAstNode } from '../engine/ast-node/base-ast-node';
import type { LambdaNode } from '../engine/ast-node/lambda-node';
import type { CalcNodeIndex, ICalculationOrderResult, IDynamicResolver } from '../engine/dependency-engine/types';
import type {
    IFormulaDependencyTreeFullJson,
    IFormulaDependencyTreeJson,
    IFormulaDependentsAndInRangeResults,
} from '../engine/dependency/dependency-tree';
import type {
    FormulaDependencyGenerator,
    IFormulaCalculationNodeData,
    IFormulaCalculationTree,
} from '../engine/dependency/formula-dependency';
import type { FunctionVariantType } from '../engine/reference-object/base-reference-object';
import type { ArrayValueObject } from '../engine/value-object/array-value-object';
import type { BaseValueObject } from '../engine/value-object/base-value-object';
import type { IFormulaDataSnapshot } from '../models/formula-data-snapshot';
import type { FormulaCalculationCache } from './formula-cache.service';
import type { IAllRuntimeData, IExecutionInProgressParams } from './runtime.service';
import { ErrorType } from '../basics/error-type';
import { ENGINE_FORMULA_PLUGIN_CONFIG_KEY } from '../config/config';
import { Lexer } from '../engine/analysis/lexer';
import { AstTreeBuilder } from '../engine/analysis/parser';
import { FunctionNode } from '../engine/ast-node/function-node';
import { NodeType } from '../engine/ast-node/node-type';
import { OperatorNode } from '../engine/ast-node/operator-node';
import { createAddressDependencyResolver } from '../engine/dependency-engine/helpers';
import { DIGIT_LEADING_SHEET_REFERENCE, IFormulaDependencyGenerator } from '../engine/dependency/formula-dependency';
import { Interpreter, isLazyCycleSelector } from '../engine/interpreter/interpreter';
import { BaseReferenceObject } from '../engine/reference-object/base-reference-object';
import { generateAstNode } from '../engine/utils/generate-ast-node';
import { isSingleValueObject, objectValueToCellValue } from '../engine/utils/value-object';
import { NumberValueObject } from '../engine/value-object/primitive-object';
import { ALL_IMPLEMENTED_FUNCTIONS } from '../functions';
import { Isformula } from '../functions/information/isformula';
import { If } from '../functions/logical/if';
import { FUNCTION_NAMES_LOOKUP } from '../functions/lookup/function-names';
import { Offset } from '../functions/lookup/offset';
import { FUNCTION_NAMES_MATH } from '../functions/math/function-names';
import { Power } from '../functions/math/power';
import { functionMeta } from '../functions/meta/function-map';
import { ExcelConcatenate } from '../functions/text/concatenate';
import { IFormulaCurrentConfigService } from './current-data.service';
import { IFormulaExternalReferenceDataLoader } from './external-reference-data-loader.service';
import { IFeatureCalculationManagerService } from './feature-calculation-manager.service';
import { FormulaResultService } from './formula-result.service';
import { FormulaExecutedStateType, FormulaExecuteStageType, IFormulaRuntimeService } from './runtime.service';

export const DEFAULT_INTERVAL_COUNT = 500;

export const EVERY_N_FUNCTION_EXECUTION_PAUSE = 100;

export interface ICalculateFormulaService {
    /** Internal engine opt-in; engines without this capability and RPC proxies keep the complete formula DTO input. */
    readonly supportsFormulaDataSnapshot?: boolean;
    /** Internal engine capability to capture formula values in the same runtime. */
    prepareFormulaDataSnapshot?(): IFormulaDataSnapshot | undefined;
    /** Internal engine capability to execute the captured formula input. */
    executeWithFormulaDataSnapshot?(config: Omit<IFormulaDatasetConfig, 'formulaData'>, snapshot: IFormulaDataSnapshot): Promise<void>;
    readonly executionInProgressListener$: Observable<IExecutionInProgressParams>;
    readonly executionCompleteListener$: Observable<IAllRuntimeData>;
    setRuntimeFeatureCellData(featureId: string, featureData: IRuntimeUnitDataType): void;
    setRuntimeFeatureRange(featureId: string, featureRange: IFeatureDirtyRangeType): void;
    execute(formulaDatasetConfig: IFormulaDatasetConfig): Promise<void>;
    stopFormulaExecution(): void;
    calculate(formulaString: string, transformSuffix?: boolean, unitId?: string): void;
    executeFormulas(formulas: IFormulaStringMap, rowData?: IUnitRowData, region?: string): Promise<IFormulaExecuteResultMap>;
    getAllDependencyJson(rowData?: IUnitRowData): Promise<IFormulaDependencyTreeJson[]>;
    getCellDependencyJson(unitId: string, sheetId: string, row: number, column: number, rowData?: IUnitRowData): Promise<IFormulaDependencyTreeFullJson | undefined>;
    getRangeDependents(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]>;
    getInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]>;
    getDependentsAndInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependentsAndInRangeResults>;
}

export const ICalculateFormulaService = createIdentifier<ICalculateFormulaService>('engine-formula.calculate-formula.service');

interface ICycleFormula {
    unitId: string;
    subUnitId: string;
    row: number;
    column: number;
    rowCount: number;
    columnCount: number;
    formula: string;
    refOffsetX: number;
    refOffsetY: number;
    formulaId?: Nullable<string>;
    featureId?: Nullable<string>;
    hasDynamicDeps?: boolean;
}

interface ICycleScalarResult {
    value: FunctionVariantType;
    regionRead: boolean;
    references: Array<IUnitRange & { sheetName?: string }>;
}

function indexCycleMembers<T extends ICycleFormula>(group: T[]) {
    const members = new Map<string, Map<string, ObjectMatrix<T>>>();
    for (const tree of group) {
        let sheets = members.get(tree.unitId);
        if (sheets == null) members.set(tree.unitId, sheets = new Map());
        let cells = sheets.get(tree.subUnitId);
        if (cells == null) sheets.set(tree.subUnitId, cells = new ObjectMatrix());
        cells.setValue(tree.row, tree.column, tree);
    }
    return members;
}

function trackCycleReads<T extends ICycleFormula>(
    cache: FormulaCalculationCache,
    members: ReadonlyMap<string, ReadonlyMap<string, ObjectMatrix<T>>>,
    resolved: ReadonlyMap<T, ICellData>
) {
    const read: { pending?: T } = {};
    cache.readCycleCell = (unitId, sheetId, row, column) => {
        const tree = members.get(unitId)?.get(sheetId)?.getValue(row, column);
        if (tree == null) return;
        const cell = resolved.get(tree);
        if (cell == null) {
            if (cache.deferCycleRead) {
                cache.deferCycleRead(row, column, () => {
                    read.pending ??= tree;
                });
            } else {
                read.pending ??= tree;
            }
        }
        return cell;
    };
    return read;
}

const BUILTIN_EXECUTORS = new Map(ALL_IMPLEMENTED_FUNCTIONS.map(([executor, name]) => [name, executor] as const));
const BUILTIN_OPERATORS = [...functionMeta.map(([executor]) => executor), Power, ExcelConcatenate];

// The range and the branch selecting its values can be in different cells.
// Determine the group's read semantics independently of which members can run.
function needsRangeReadTracking(node: BaseAstNode): boolean {
    if (node.nodeType === NodeType.REFERENCE) {
        return DIGIT_LEADING_SHEET_REFERENCE.test(node.getToken());
    }
    if (node instanceof FunctionNode && node.usesExecutor(Offset)) {
        return true;
    }
    return node.getChildren().some(needsRangeReadTracking);
}

// A factory replacement can inherit BaseFunction.isCustom() === false. Check
// executor identity, including the native counterparts of ExcelIf and ExcelIsformula.
function usesBuiltinFunction(node: FunctionNode): boolean {
    const token = node.getToken();
    const executor = BUILTIN_EXECUTORS.get(token);
    return (executor != null && node.usesExecutor(executor)) ||
        (token === 'IF' && node.usesExecutor(If)) ||
        (token === 'ISFORMULA' && node.usesExecutor(Isformula));
}

function canProbeRangeReads(node: BaseAstNode, singlePass = false): boolean {
    if (node.isAsync() || (node.isForcedCalculateFunction() && !singlePass)) {
        return false;
    }
    // Inline bindings may be evaluated once in a scalar context. Never
    // speculate on a deferred lambda or retry its bindings.
    if (node.nodeType === NodeType.LAMBDA && (!singlePass || (node as LambdaNode).isEmptyParamFunction())) {
        return false;
    }
    if (node instanceof OperatorNode && !BUILTIN_OPERATORS.some((executor) => node.usesExecutor(executor))) {
        return false;
    }
    if (node instanceof FunctionNode) {
        if (!usesBuiltinFunction(node)) {
            return false;
        }
        // A volatile array is eligible for single evaluation only when both
        // dimensions are known to be scalar before the executor is called.
        if (node.getToken() === FUNCTION_NAMES_MATH.RANDARRAY) {
            const dimensions = node.getChildren().slice(0, 2);
            if (!singlePass || !dimensions.every((arg) => arg.nodeType === NodeType.VALUE && arg.getToken() === '1')) {
                return false;
            }
        }
        // In a single pass the interpreter checks the chosen arm before executing it.
        if (singlePass && isLazyCycleSelector(node)) {
            return canProbeRangeReads(node.getChildren()[0], true);
        }
    }
    return node.getChildren().every((child) => canProbeRangeReads(child, singlePass));
}

class UnsupportedCycleBranchError extends Error {}

function validateCycleBranch(selected?: BaseAstNode, retry = false): void {
    // Abort before an unsafe arm or an eager retry can run. A formula error
    // would be observable by an enclosing IFERROR and could select another arm.
    if (!selected || !canProbeRangeReads(selected, !retry)) {
        throw new UnsupportedCycleBranchError();
    }
}

const DYNAMIC_DEPENDENCY_RESCHEDULE_LIMIT = 8;

interface IFeatureOutput {
    runtimeCellData: IRuntimeUnitDataType;
    dirtyRanges: IFeatureDirtyRangeType;
}

const PUBLIC_FEATURE_OWNER = Symbol('public feature output');

export class CalculateFormulaService extends Disposable implements ICalculateFormulaService {
    private readonly _featureOutputs = new Map<string, Map<string | symbol, IFeatureOutput>>();
    private readonly _releasedFeatureRanges = new Set<IUnitRange>();
    private _consumedFeatureRanges: Record<string, IFeatureDirtyRangeType> = Object.create(null);
    private readonly _pendingFeatureRanges: IUnitRange[] = [];
    private _activeFeatureCalculation?: { unitId: string; subUnitId: string; featureId: string; invalidated: boolean };
    protected readonly _executionInProgressListener$ = new Subject<IExecutionInProgressParams>();

    readonly executionInProgressListener$ = this._executionInProgressListener$.asObservable();

    protected readonly _executionCompleteListener$ = new Subject<IAllRuntimeData>();

    readonly executionCompleteListener$ = this._executionCompleteListener$.asObservable();

    protected readonly _executionQueue = new SerialTaskQueue();

    protected _isCalculateTreeModel: boolean = false;

    protected _workbookCalculationSettings: Record<string, IWorkbookCalculationSettings> = {};

    protected _preserveCircularUnits = new Set<string>();

    private readonly _normalizedCalculationSettings = new Map<string, IWorkbookCalculationSettings>();

    protected _loadCalculationSettings(settings?: Record<string, IWorkbookCalculationSettings>): void {
        this._workbookCalculationSettings = settings ?? {};
        this._normalizedCalculationSettings.clear();
    }

    protected _getCalculationSettings(unitId: string): IWorkbookCalculationSettings {
        let settings = this._normalizedCalculationSettings.get(unitId);
        if (settings == null) {
            settings = normalizeWorkbookCalculationSettings(this._workbookCalculationSettings[unitId]);
            this._normalizedCalculationSettings.set(unitId, settings);
        }
        return settings;
    }

    protected _getIterationCell(tree: { unitId: string; subUnitId: string; row: number; column: number }): Pick<ICellData, 'v' | 't'> {
        const cell = this._runtimeService.getUnitData()[tree.unitId]?.[tree.subUnitId]?.getValue(tree.row, tree.column) ??
            this._currentConfigService.getUnitData()[tree.unitId]?.[tree.subUnitId]?.cellData.getValue(tree.row, tree.column) ??
            { v: 0 };
        return cell.v == null ? { v: 0, t: CellValueType.NUMBER } : cell;
    }

    private _getCycleNode({ unitId, subUnitId, row, column, formula, refOffsetX, refOffsetY }: ICycleFormula) {
        return generateAstNode(unitId, formula, this._lexer, this._astTreeBuilder, this._currentConfigService, subUnitId, column - refOffsetX, row - refOffsetY);
    }

    private _readCycleRange<T extends ICycleFormula>(
        range: BaseReferenceObject | ArrayValueObject,
        cache: FormulaCalculationCache,
        members: ReadonlyMap<string, ReadonlyMap<string, ObjectMatrix<T>>>,
        allowSpill: boolean
    ): BaseValueObject | undefined {
        const { startRow, endRow, startColumn, endColumn } = range.getRangePosition();
        if (startRow !== endRow || startColumn !== endColumn) {
            if (!allowSpill) {
                return;
            }
            // A reference may span a whole column. Check only cycle members in the returned slice.
            if (range.isReferenceObject()) {
                const reference = range as BaseReferenceObject;
                const unit = reference.getUnitId();
                const sheet = reference.getSheetId();
                members.get(unit)?.get(sheet)?.forValue((r, c) => {
                    if (r >= startRow && r <= endRow && c >= startColumn && c <= endColumn) {
                        cache.readCycleCell?.(unit, sheet, r, c);
                    }
                });
            } else {
                // A computed array can still have deferred reads after its anchor.
                range.iterator(() => true);
            }
        }
        return range.getFirstCell();
    }

    private _evaluateCycleFormula<T extends ICycleFormula>(
        tree: T,
        cache: FormulaCalculationCache,
        members: ReadonlyMap<string, ReadonlyMap<string, ObjectMatrix<T>>>,
        singlePass: boolean,
        results?: Map<T, ICycleScalarResult>
    ): ICellData | undefined {
        const { unitId, subUnitId, row, column, rowCount, columnCount, refOffsetX, refOffsetY } = tree;
        this._runtimeService.setCurrent(row, column, rowCount, columnCount, subUnitId, unitId);
        const node = this._getCycleNode(tree);
        const restoreRefInfo = this._runtimeService.setFunctionRefInfoOverride(1, 1);
        try {
            if (!results && this._interpreter.checkAsyncNode(node)) {
                return;
            }
            cache.probingArrayReads = results != null;
            cache.validateCycleBranch = singlePass ? validateCycleBranch : undefined;
            const before = results && this._currentConfigService.calculationRegionReadCount;
            const value = this._interpreter.execute({ node, refOffsetX, refOffsetY });
            const isScalar = !value.isReferenceObject() && !value.isArray();
            let scalar = isScalar
                ? value as BaseValueObject
                : this._readCycleRange(value as BaseReferenceObject | ArrayValueObject, cache, members, cache.probingArrayReads && !singlePass);
            if (!scalar) {
                return;
            }
            if (scalar.isNull()) scalar = NumberValueObject.create(0);
            if (!scalar.isCube() && !scalar.isHyperlink() && !scalar.isImage()) {
                // Keep a volatile selector's original draw. For a checked scalar,
                // reuse the same value and runtime references without a second scan.
                const checked = singlePass ? scalar : this._getReusableCycleValue(tree, cache, value, scalar);
                if (results && checked) {
                    results.set(tree, {
                        value: checked,
                        regionRead: before !== this._currentConfigService.calculationRegionReadCount,
                        references: tree.hasDynamicDeps ? this._collectAddressFunctionRuntimeReferences(node) : [],
                    });
                }
                return objectValueToCellValue(scalar);
            }
        } catch (error) {
            if (!(error instanceof UnsupportedCycleBranchError)) {
                throw error;
            }
        } finally {
            cache.probingArrayReads = false;
            cache.validateCycleBranch = undefined;
            cache.pendingRangeReads = undefined;
            restoreRefInfo();
            node.resetCalculationState();
        }
    }

    private _getReusableCycleValue(tree: ICycleFormula, cache: FormulaCalculationCache, value: FunctionVariantType, scalar: BaseValueObject) {
        if (!cache.pendingRangeReads || value.isReferenceObject() || !isSingleValueObject(value) || !this._hasScalarCycleContext(tree)) {
            return;
        }
        // Re-evaluating an indexed 1x1 slice can intersect its condition at the formula row.
        // Keep the checked array shape while retaining scalar blank-to-zero conversion.
        return value.isArray() ? value : scalar;
    }

    private _hasScalarCycleContext(tree: ICycleFormula): boolean {
        const { unitId, subUnitId, row, column } = tree;
        if (this._getCalculationSettings(unitId).iterativeCalculation) {
            return false;
        }
        const range = this._currentConfigService.getArrayFormulaRange()[unitId]?.[subUnitId]?.[row]?.[column];
        return !range || (range.startRow === range.endRow && range.startColumn === range.endColumn);
    }

    private _getCycleOrder<T extends ICycleFormula>(
        group: T[],
        results: Map<T, ICycleScalarResult>,
        indices?: ReadonlyMap<T, CalcNodeIndex>
    ): T[] | undefined {
        if (group.some((tree) => tree.formulaId != null || tree.featureId != null)) {
            return;
        }
        const trackRangeReads = group.some((tree) =>
            (tree.formula.includes('!') || /\bOFFSET\s*\(/i.test(tree.formula)) && needsRangeReadTracking(this._getCycleNode(tree))
        );
        // Preserve ordinary conditional cycles, including defined names. The
        // stricter executor checks apply only to the additional range probes.
        if (!trackRangeReads) {
            if (!group.some(({ formula }) => /\b(?:IF|IFERROR|INDEX)\s*\(/i.test(formula))) {
                return;
            }
            const arrays = this._currentConfigService.getArrayFormulaRange();
            if (group.some((tree) => tree.hasDynamicDeps ||
                arrays[tree.unitId]?.[tree.subUnitId]?.[tree.row]?.[tree.column] != null ||
                /\b(?:INDIRECT|OFFSET|RAND|RANDBETWEEN|RANDARRAY|NOW|TODAY)\s*\(/i.test(tree.formula))) {
                return;
            }
            return this._resolveConditionalCycle(group, false, new Set(), results);
        }

        const blocked = new Set<T>();
        const singlePass = new Set<T>();
        for (const tree of group) {
            const node = this._getCycleNode(tree);
            if (canProbeRangeReads(node)) {
                continue;
            }
            if (this._hasScalarCycleContext(tree) && canProbeRangeReads(node, true)) {
                singlePass.add(tree);
            } else {
                blocked.add(tree);
            }
        }

        // Prefer a normal calculation for volatile dependents whenever the pure
        // members alone can establish an order.
        if (singlePass.size > 0 && singlePass.size + blocked.size < group.length) {
            const pending = new Set([...blocked, ...singlePass]);
            const ready = this._resolveConditionalCycle(group, true, pending, results);
            if (ready?.length) {
                return this._orderRemainingMembers(ready, pending, indices);
            }
        }

        const order = this._resolveConditionalCycle(group, true, blocked, results, singlePass);
        if (!order?.length || order.length === group.length) {
            return order;
        }

        return this._orderRemainingMembers(order, blocked, indices);
    }

    private _orderRemainingMembers<T extends ICycleFormula>(
        order: T[],
        blocked: ReadonlySet<T>,
        indices?: ReadonlyMap<T, CalcNodeIndex>
    ): T[] | undefined {
        // Schedule the remaining dependents using the original graph.
        if (indices) {
            const generator = this._formulaDependencyGenerator as FormulaDependencyGenerator;
            if (typeof generator.orderCycleRemainder !== 'function') {
                return;
            }
            const pending = new Map<CalcNodeIndex, T>();
            for (const tree of blocked) {
                pending.set(indices.get(tree)!, tree);
            }
            return order.concat(generator.orderCycleRemainder(pending));
        }
    }

    private _resolveConditionalCycle<T extends ICycleFormula>(
        group: T[],
        trackRangeReads: boolean,
        blocked: Set<T>,
        results: Map<T, ICycleScalarResult>,
        singlePass?: ReadonlySet<T>
    ): T[] | undefined {
        const cache = this._runtimeService.getCalculationCache?.();
        if (cache == null) return;

        const members = indexCycleMembers(group);
        const resolved = new Map<T, ICellData>();
        const resolving = new Set<T>();
        const stack: T[] = [];
        const order: T[] = [];
        const read = trackCycleReads(cache, members, resolved);
        this._runtimeService.setFormulaCycleIndex(0);
        try {
            for (const start of group) {
                if (blocked.has(start) || resolved.has(start)) continue;
                stack.push(start);
                resolving.add(start);
                while (stack.length > 0) {
                    if (this._runtimeService.isStopExecution()) return;
                    const tree = stack[stack.length - 1];
                    cache.references.clear();
                    cache.invertedIndex.clear();
                    read.pending = undefined;
                    const once = singlePass?.has(tree) ?? false;
                    const cell = this._evaluateCycleFormula(tree, cache, members, once, trackRangeReads ? results : undefined);

                    // Retry once the first unfinished read has a value. Later reads
                    // may change when that value selects a different branch.
                    const precedent = read.pending;
                    if (precedent) {
                        results.delete(tree);
                    }
                    if (!once && precedent && !resolving.has(precedent) && !blocked.has(precedent)) {
                        resolving.add(precedent);
                        stack.push(precedent);
                        continue;
                    }
                    if (!precedent && cell != null) {
                        resolved.set(tree, cell);
                        order.push(tree);
                        stack.pop();
                        resolving.delete(tree);
                        continue;
                    }
                    // Another member may still be independent of this path once
                    // its selected branch is known.
                    if (!trackRangeReads) return;
                    for (const member of stack) {
                        blocked.add(member);
                    }
                    resolving.clear();
                    stack.length = 0;
                }
            }
            return order.length ? order : undefined;
        } finally {
            cache.readCycleCell = undefined;
            cache.references.clear();
            cache.invertedIndex.clear();
        }
    }

    protected async* _iterateCalculationGroup<T extends ICycleFormula>(
        group: T[],
        groupId: string,
        indices?: ReadonlyMap<T, CalcNodeIndex>
    ): AsyncGenerator<{ tree: T; preserve: boolean; iteration: number; result?: ICycleScalarResult }> {
        const results = new Map<T, ICycleScalarResult>();
        const order = this._getCycleOrder(group, results, indices);
        if (order != null) {
            const cache = this._runtimeService.getCalculationCache?.();
            for (const tree of order) {
                cache?.references.clear();
                cache?.invertedIndex.clear();
                yield { tree, preserve: false, iteration: 0, result: results.get(tree) };
            }
            cache?.references.clear();
            cache?.invertedIndex.clear();
            if (order.length < group.length) {
                // A genuine loop in an unselected branch does not make the
                // successfully evaluated selector circular.
                const done = new Set(order);
                const remaining = group.filter((tree) => !done.has(tree));
                yield* this._iterateCalculationGroup(remaining, groupId, indices);
            }
            return;
        }
        yield* this._iterateCircularGroup(group, groupId);
    }

    private async* _iterateCircularGroup<T extends ICycleFormula>(group: T[], groupId: string) {
        const settings = group.map((item) => this._getCalculationSettings(item.unitId));
        if (group.every((item, i) => {
            const cell = this._currentConfigService.getUnitData()[item.unitId]?.[item.subUnitId]?.cellData.getValue(item.row, item.column);
            const formula = (item.formula ?? cell?.f ?? '').toUpperCase();
            // Match native materialization: INDEX can narrow a static self-containing
            // range to another cell, while classic LOOKUP retains cache-backed cycles.
            const requiresRecalculation = formula.includes(`${FUNCTION_NAMES_LOOKUP.INDEX}(`) &&
                !(formula.includes(`${FUNCTION_NAMES_LOOKUP.LOOKUP}(`) && !formula.includes(`${FUNCTION_NAMES_LOOKUP.XLOOKUP}(`));
            return settings[i].iterativeCalculation && this._preserveCircularUnits.has(item.unitId) &&
                cell?.v != null && !requiresRecalculation;
        })) {
            for (const tree of group) {
                yield { tree, preserve: true, iteration: 0 };
            }
            this._runtimeService.recordCircularReferences(group.map((item) => ({
                unitId: item.unitId,
                sheetId: item.subUnitId,
                row: item.row,
                column: item.column,
                groupId,
                iterations: 0,
            })));
            return;
        }
        const limit = settings.reduce((limit, setting) => Math.max(limit, setting.iterativeCalculation ? setting.maxIterations : 0), 1);
        let converged = false;
        let iterations = 0;
        const beforeValues: ICellData['v'][] = [];
        const beforeTypes: ICellData['t'][] = [];
        for (let iteration = 0; iteration < limit; iteration++) {
            for (let i = 0; i < group.length; i++) {
                if (settings[i].iterativeCalculation) {
                    const before = this._getIterationCell(group[i]);
                    beforeValues[i] = before.v;
                    beforeTypes[i] = before.t;
                }
            }
            for (let i = 0; i < group.length; i++) {
                if (iteration < (settings[i].iterativeCalculation ? settings[i].maxIterations : 1)) {
                    // Each member can change a range read by the next member in this round.
                    this._runtimeService.getCalculationCache?.()?.references.clear();
                    yield { tree: group[i], preserve: !settings[i].iterativeCalculation, iteration };
                }
            }
            iterations = iteration + 1;
            converged = group.every((item, i) => {
                if (!settings[i].iterativeCalculation) {
                    return true;
                }
                const after = this._getIterationCell(item);
                const previousValue = beforeValues[i];
                return typeof after.v === 'number' && typeof previousValue === 'number' &&
                    (after.t == null || after.t === CellValueType.NUMBER) &&
                    (beforeTypes[i] == null || beforeTypes[i] === CellValueType.NUMBER)
                    ? Number.isFinite(after.v) && Math.abs(after.v - previousValue) <= settings[i].maxChange
                    : after.t === beforeTypes[i] && after.v === previousValue;
            });
            if (converged) {
                break;
            }
        }
        this._runtimeService.getCalculationCache?.()?.references.clear();
        this._runtimeService.recordCircularReferences(group.map((item, i) => ({
            unitId: item.unitId,
            sheetId: item.subUnitId,
            row: item.row,
            column: item.column,
            groupId,
            iterations: settings[i].iterativeCalculation ? Math.min(iterations, settings[i].maxIterations) : 0,
            converged: settings[i].iterativeCalculation ? converged : undefined,
        })));
    }

    constructor(
        @IConfigService protected readonly _configService: IConfigService,
        @Inject(Lexer) protected readonly _lexer: Lexer,
        @IFormulaCurrentConfigService protected readonly _currentConfigService: IFormulaCurrentConfigService,
        @IFormulaRuntimeService protected readonly _runtimeService: IFormulaRuntimeService,
        @IFormulaDependencyGenerator protected readonly _formulaDependencyGenerator: IFormulaDependencyGenerator,
        @Inject(Interpreter) protected readonly _interpreter: Interpreter,
        @Inject(AstTreeBuilder) protected readonly _astTreeBuilder: AstTreeBuilder,
        @Inject(FormulaResultService) protected readonly _formulaResultService: FormulaResultService,
        @Optional(IFormulaExternalReferenceDataLoader) private readonly _externalReferenceDataLoader?: IFormulaExternalReferenceDataLoader,
        @Optional(IFeatureCalculationManagerService) protected readonly _features?: IFeatureCalculationManagerService
    ) {
        super();
        if (_features) {
            this.disposeWithMe(_features.onChanged$.subscribe(({ unitId, subUnitId, featureIds }) => {
                const active = this._activeFeatureCalculation;
                if (active?.unitId === unitId && active.subUnitId === subUnitId && featureIds.includes(active.featureId)) {
                    active.invalidated = true;
                }
                for (const id of featureIds) {
                    const owners = this._featureOutputs.get(id);
                    const owner = JSON.stringify([unitId, subUnitId]);
                    const previous = owners?.get(owner) ?? owners?.get(PUBLIC_FEATURE_OWNER);
                    if (!owners || !previous) {
                        continue;
                    }
                    this._invalidateFeatureOutput(previous.runtimeCellData);
                    owners.delete(owner);
                    owners.delete(PUBLIC_FEATURE_OWNER);
                    this._publishFeatureOutput(id, owners);
                    if (!owners.size) {
                        this._featureOutputs.delete(id);
                    }
                }
            }));
        }
    }

    private _invalidateFeatureOutput(cells: IRuntimeUnitDataType): void {
        for (const [unitId, sheets] of Object.entries(cells)) {
            for (const [sheetId, matrix] of Object.entries(sheets ?? {})) {
                const range = matrix.getDataRange();
                if (range.endRow >= range.startRow && range.endColumn >= range.startColumn) {
                    this._releasedFeatureRanges.add({ unitId, sheetId, range });
                }
            }
        }
    }

    protected _loadFeatureDirtyRanges(config: IFormulaDatasetConfig): IUnitRange[] {
        this._pendingFeatureRanges.length = 0;
        const released = [...this._releasedFeatureRanges];
        this._consumedFeatureRanges = { ...this._runtimeService.getRuntimeFeatureRange() };
        const { dirtyRanges } = this._getArrayFormulaDirtyRangeAndExcludedRange({}, this._consumedFeatureRanges);
        const pending = [...released, ...dirtyRanges];
        this._currentConfigService.load(pending.length ? { ...config, dirtyRanges: [...config.dirtyRanges, ...pending] } : config);
        return released;
    }

    protected _acknowledgeReleasedRanges(released: IUnitRange[]): void {
        if (!this._runtimeService.isStopExecution()) {
            for (const range of released) {
                this._releasedFeatureRanges.delete(range);
            }
        }
    }

    protected _setFeatureOutput(id: string, unitId: string, sheetId: string, output: IFeatureOutput, plannedRanges: IUnitRange[] = []): void {
        let owners = this._featureOutputs.get(id);
        if (!owners) {
            owners = new Map();
            this._featureOutputs.set(id, owners);
        }
        const publicOutput = owners.get(PUBLIC_FEATURE_OWNER);
        owners.delete(PUBLIC_FEATURE_OWNER);
        owners.set(JSON.stringify([unitId, sheetId]), output);
        this._publishFeatureOutput(id, owners);
        const ranges: IFeatureDirtyRangeType = { ...this._runtimeService.getRuntimeFeatureRange()[id] };
        const published = this._getArrayFormulaDirtyRangeAndExcludedRange({}, { [id]: output.dirtyRanges }).dirtyRanges;
        // Taking ownership replaces the whole public snapshot, including cells this owner no longer supplies.
        for (const [book, sheets] of Object.entries(publicOutput?.runtimeCellData ?? {})) {
            const target: Record<string, IRange[]> = ranges[book] = { ...ranges[book] };
            for (const [sheet, matrix] of Object.entries(sheets ?? {})) {
                const range = matrix.getDataRange();
                if (range.endRow >= range.startRow && range.endColumn >= range.startColumn) {
                    target[sheet] = [...target[sheet] ?? [], range];
                    published.push({ unitId: book, sheetId: sheet, range });
                }
            }
        }
        for (const [book, sheets] of Object.entries(output.dirtyRanges)) {
            const target: Record<string, IRange[]> = ranges[book] = { ...ranges[book] };
            for (const [sheet, dirty] of Object.entries(sheets ?? {})) {
                target[sheet] = [...target[sheet] ?? [], ...dirty];
            }
        }
        this._runtimeService.setRuntimeFeatureRange(id, ranges);
        for (const { unitId, sheetId, range } of published) {
            const planned = plannedRanges.filter((item) => item.unitId === unitId && item.sheetId === sheetId);
            for (const pending of Rectangle.subtractMulti([range], planned.map((item) => item.range))) {
                this._pendingFeatureRanges.push({ unitId, sheetId, range: pending });
            }
        }
        this._consumedFeatureRanges[id] = ranges;
    }

    private _publishFeatureOutput(id: string, owners: Map<string | symbol, IFeatureOutput>): void {
        if (owners.size === 1) {
            const [output] = owners.values();
            this._runtimeService.setRuntimeFeatureCellData(id, output.runtimeCellData);
            return;
        }
        const cells: IRuntimeUnitDataType = Object.create(null);
        for (const output of owners.values()) {
            for (const [book, sheets] of Object.entries(output.runtimeCellData)) {
                const target: Record<string, ObjectMatrix<Nullable<ICellData>>> = cells[book] ??= Object.create(null);
                for (const [sheet, matrix] of Object.entries(sheets ?? {})) {
                    if (!target[sheet]) {
                        target[sheet] = matrix;
                    } else {
                        const combined = new ObjectMatrix<Nullable<ICellData>>();
                        target[sheet].forValue((r, c, cell) => combined.setValue(r, c, cell));
                        matrix.forValue((r, c, cell) => combined.setValue(r, c, cell));
                        target[sheet] = combined;
                    }
                }
            }
        }
        this._runtimeService.setRuntimeFeatureCellData(id, cells);
    }

    override dispose() {
        if (this._disposed) {
            return;
        }
        this._runtimeService.stopExecution();
        this._runtimeService.releaseCalculationCache?.();
        super.dispose();

        for (const id of this._featureOutputs.keys()) {
            this._runtimeService.setRuntimeFeatureCellData(id, {});
            this._runtimeService.setRuntimeFeatureRange(id, {});
        }
        this._featureOutputs.clear();
        this._releasedFeatureRanges.clear();
        this._consumedFeatureRanges = Object.create(null);
        this._pendingFeatureRanges.length = 0;
        this._executionInProgressListener$.complete();
        this._executionCompleteListener$.complete();
    }

    /**
     * Stop the execution of the formula.
     */
    stopFormulaExecution() {
        this._runtimeService.stopExecution();
    }

    /**
     * When the feature is loading,
     * the pre-calculated content needs to be input to the formula engine in advance,
     * so that the formula can read the correct values.
     * @param featureId
     * @param featureData
     */
    setRuntimeFeatureCellData(featureId: string, featureData: IRuntimeUnitDataType) {
        const previous = this._runtimeService.getRuntimeFeatureCellData()[featureId];
        if (previous) this._invalidateFeatureOutput(previous);
        const registrations: string[] = [];
        for (const [unitId, sheets] of this._features?.getReferenceExecutorMap() ?? []) {
            for (const [sheetId, features] of sheets) {
                if (features.has(featureId)) registrations.push(JSON.stringify([unitId, sheetId]));
            }
        }
        // The public setter replaces a feature-wide snapshot; target sheets do not identify its source owner.
        const owner = registrations.length === 1 ? registrations[0] : PUBLIC_FEATURE_OWNER;
        this._featureOutputs.set(featureId, new Map([[owner, { runtimeCellData: featureData, dirtyRanges: {} }]]));
        this._runtimeService.setRuntimeFeatureCellData(featureId, featureData);
    }

    setRuntimeFeatureRange(featureId: string, featureRange: IFeatureDirtyRangeType) {
        this._runtimeService.setRuntimeFeatureRange(featureId, featureRange);
    }

    protected async _completeExecution(): Promise<void> {
        const consumed = { ...this._consumedFeatureRanges };
        const data = this._runtimeService.getAllRuntimeData();
        // Materialized results no longer need calculation caches while model application awaits.
        this._runtimeService.releaseCalculationCache?.();
        if (data.functionsExecutedState === FormulaExecutedStateType.SUCCESS) {
            await this._formulaResultService.applyResult(data);
        } else if (data.functionsExecutedState === FormulaExecutedStateType.NOT_EXECUTED) {
            await this._formulaResultService.applyTreeResult(data);
        }
        if (!this._runtimeService.isStopExecution()) {
            for (const [id, ranges] of Object.entries(consumed)) {
                // Only acknowledge changes consumed by this plan; listeners may already have published another batch.
                if (this._runtimeService.getRuntimeFeatureRange()[id] === ranges) {
                    this._runtimeService.setRuntimeFeatureRange(id, {});
                }
                if (this._consumedFeatureRanges[id] === ranges) delete this._consumedFeatureRanges[id];
            }
        }
        if (this._runtimeService.isStopExecution()) data.functionsExecutedState = FormulaExecutedStateType.STOP_EXECUTION;
        if (!this._disposed) this._executionCompleteListener$.next(data);
    }

    protected _getArrayFormulaDirtyRangeAndExcludedRange(
        arrayFormulaRange: IArrayFormulaRangeType,
        runtimeFeatureRange: { [featureId: string]: IFeatureDirtyRangeType }
    ) {
        const dirtyRanges: IUnitRange[] = [];
        const excludedCell: IUnitExcludedCell = Object.create(null);
        Object.keys(arrayFormulaRange).forEach((unitId) => {
            const sheetArrayFormulaRange = arrayFormulaRange[unitId];

            if (sheetArrayFormulaRange == null) {
                return true;
            }

            Object.keys(sheetArrayFormulaRange).forEach((sheetId) => {
                const cellValue = new ObjectMatrix(sheetArrayFormulaRange[sheetId]);

                if (cellValue == null) {
                    return true;
                }

                const newCellData = new ObjectMatrix<boolean>();

                cellValue.forValue((row, column, range) => {
                    newCellData.setValue(row, column, true);

                    dirtyRanges.push({ unitId, sheetId, range });
                });

                const previousRanges = new ObjectMatrix(this._currentConfigService.getArrayFormulaRange()[unitId]?.[sheetId]);
                const runtimeData = this._runtimeService.getUnitData()[unitId]?.[sheetId];
                previousRanges.forValue((row, column, range) => {
                    const runtimeAnchor = runtimeData?.getValue(row, column);
                    if (!runtimeAnchor || isFormulaString(runtimeAnchor.f) || isFormulaId(runtimeAnchor.si) ||
                        (range.startRow === range.endRow && range.startColumn === range.endColumn)) {
                        return;
                    }

                    newCellData.setValue(row, column, true);
                    const newRange = cellValue.getValue(row, column);
                    // Removed spill cells can have dependents outside the new footprint.
                    if (!newRange || !Rectangle.contains(newRange, range)) {
                        dirtyRanges.push({ unitId, sheetId, range });
                    }
                });

                if (excludedCell[unitId] == null) {
                    excludedCell[unitId] = Object.create(null);
                }

                excludedCell[unitId]![sheetId] = newCellData;
            });
        });

        Object.keys(runtimeFeatureRange).forEach((featureId) => {
            const arrayRange = runtimeFeatureRange[featureId];
            Object.keys(arrayRange).forEach((unitId) => {
                const sheetArrayFormulaRange = arrayRange[unitId];

                if (sheetArrayFormulaRange == null) {
                    return true;
                }

                Object.keys(sheetArrayFormulaRange).forEach((sheetId) => {
                    const ranges = sheetArrayFormulaRange[sheetId];

                    if (ranges == null) {
                        return true;
                    }

                    for (const range of ranges) {
                        dirtyRanges.push({ unitId, sheetId, range });
                    }
                });
            });
        });

        return { dirtyRanges, excludedCell };
    }

    async executeFormulas(formulas: IFormulaStringMap, rowData?: IUnitRowData, region?: string) {
        if (this._disposed) {
            return Object.create(null) as IFormulaExecuteResultMap;
        }
        try {
            this._currentConfigService.loadDataLite(rowData, region);

            const unitData = this._currentConfigService.getUnitData();

            this._runtimeService.reset();

            const result: IFormulaExecuteResultMap = Object.create(null);

            for (const unitId of Object.keys(formulas)) {
                const sheetFormulas = formulas[unitId];
                if (sheetFormulas == null) continue;

                result[unitId] = Object.create(null);

                for (const sheetId of Object.keys(sheetFormulas)) {
                    const rowFormulas = sheetFormulas[sheetId];
                    if (rowFormulas == null) continue;

                    const sheetItem = unitData[unitId]?.[sheetId];

                    if (sheetItem == null) continue;

                    result[unitId]![sheetId] = Object.create(null);

                    for (const rowString of Object.keys(rowFormulas)) {
                        const row = Number.parseInt(rowString);
                        result[unitId]![sheetId]![row] = Object.create(null);

                        const cellData = rowFormulas[row];
                        if (!cellData) continue;

                        for (const columnString of Object.keys(cellData)) {
                            const column = Number.parseInt(columnString);
                            const formulaStrings = cellData[column];
                            if (!formulaStrings) continue;

                            const rowCount = sheetItem.rowCount || 0;
                            const columnCount = sheetItem.columnCount || 0;

                            this._runtimeService.setCurrent(
                                row,
                                column,
                                rowCount,
                                columnCount,
                                sheetId,
                                unitId
                            );

                            const item: IFormulaExecuteResultItem[] = [];

                            for (const formulaString of formulaStrings) {
                                let resultCell = await this.calculate(formulaString);
                                if (this._disposed) {
                                    return Object.create(null) as IFormulaExecuteResultMap;
                                }
                                if (!resultCell) {
                                    item.push({
                                        value: null,
                                        formula: formulaString,
                                    });

                                    continue;
                                }

                                if (resultCell.isReferenceObject()) {
                                    resultCell = (resultCell as BaseReferenceObject).toArrayValueObject();
                                }

                                const resultRefObject = resultCell as BaseValueObject;

                                if (resultRefObject.isArray()) {
                                    const resultRefArrayObject = resultRefObject as ArrayValueObject;
                                    if (resultRefArrayObject.getRowCount() === 1 && resultRefArrayObject.getColumnCount() === 1) {
                                        item.push({
                                            value: resultRefArrayObject.getFirstCell().getValue(),
                                            formula: formulaString,
                                        });
                                        continue;
                                    }

                                    item.push({
                                        value: resultRefArrayObject.toValue(),
                                        formula: formulaString,
                                    });

                                    continue;
                                }

                                item.push({
                                    value: resultRefObject.getValue(),
                                    formula: formulaString,
                                });
                            }

                            result[unitId]![sheetId]![row]![column] = item;
                        }
                    }
                }
            }

            return result;
        } finally {
            this._runtimeService.releaseCalculationCache?.();
        }
    }

    async calculate(formulaString: string, transformSuffix = true, unitId?: string) {
        // TODO how to observe @alex
        // this.getObserver('onBeforeFormulaCalculateObservable')?.notifyObservers(formulaString);
        const executeUnitId = unitId || this._runtimeService.currentUnitId || this._currentConfigService.getExecuteUnitId();
        const lexerNode = this._lexer.treeBuilder(formulaString, transformSuffix, executeUnitId);

        if (Object.values(ErrorType).includes(lexerNode as ErrorType)) {
            return;
        }

        const astNode = this._astTreeBuilder.parse(lexerNode as LexerNode);

        const interpreter = this._interpreter;

        if (astNode == null) {
            return;
        }

        const nodeData = {
            node: astNode,
            refOffsetX: 0,
            refOffsetY: 0,
        };

        if (interpreter.checkAsyncNode(astNode)) {
            return await interpreter.executeAsync(nodeData);
        } else {
            return interpreter.execute(nodeData);
        }
    }

    async getAllDependencyJson(): Promise<IFormulaDependencyTreeJson[]> {
        this._currentConfigService.loadDataLite();
        return this._formulaDependencyGenerator.getAllDependencyJson();
    }

    async getCellDependencyJson(unitId: string, sheetId: string, row: number, column: number): Promise<IFormulaDependencyTreeFullJson | undefined> {
        this._currentConfigService.loadDataLite();
        return this._formulaDependencyGenerator.getCellDependencyJson(unitId, sheetId, row, column);
    }

    async getRangeDependents(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]> {
        this._currentConfigService.loadDataLite();
        return this._formulaDependencyGenerator.getRangeDependents(unitRanges);
    }

    async getInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]> {
        this._currentConfigService.loadDataLite();
        return this._formulaDependencyGenerator.getInRangeFormulas(unitRanges);
    }

    async getDependentsAndInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependentsAndInRangeResults> {
        this._currentConfigService.loadDataLite();
        return this._formulaDependencyGenerator.getRangeDependentsAndInRangeFormulas(unitRanges);
    }

    private _dynamicRuntimeRanges: IUnitRange[] | undefined;

    private _runtimeExternalDataLoaded = false;

    private _calculateCircularOnly = false;

    async execute(formulaDatasetConfig: IFormulaDatasetConfig) {
        if (this._disposed) {
            return;
        }
        return this._executionQueue.run(async () => {
            if (this._disposed) {
                return;
            }
            this._runtimeService.setFormulaExecuteStage(FormulaExecuteStageType.START);
            this._executionInProgressListener$.next(this._runtimeService.getRuntimeState());
            const released = this._loadFeatureDirtyRanges(formulaDatasetConfig);
            this._runtimeService.reset();
            this._loadCalculationSettings(formulaDatasetConfig.calculationSettings);
            this._preserveCircularUnits = new Set(formulaDatasetConfig.preserveCircularUnits);
            this._calculateCircularOnly = formulaDatasetConfig.calculateCircularOnly === true;
            this._runtimeService.beginCircularReferences();
            this._isCalculateTreeModel = formulaDatasetConfig.isCalculateTreeModel || false;
            try {
                let completed = false;
                try {
                    await this._executeStep();
                    completed = !this._runtimeService.isStopExecution();
                } finally {
                    this._formulaDependencyGenerator.finishReferenceContext?.(completed);
                }
                if (this._disposed) {
                    return;
                }
                this._runtimeService.completeCircularReferences();
                this._runtimeService.setFormulaExecuteStage(FormulaExecuteStageType.CALCULATION_COMPLETED);
                this._executionInProgressListener$.next(this._runtimeService.getRuntimeState());
                await this._completeExecution();
                this._acknowledgeReleasedRanges(released);
            } finally {
                this._runtimeService.clearInvertedIndexCache?.();
                this._runtimeService.reset();
                this._runtimeService.releaseCalculationCache?.();
            }
        });
    }

    /** Discover base-revision dependencies and cached cycles without executing a circular iteration. */
    async initializeChangesetDependencies(config: IFormulaDatasetConfig): Promise<IFormulaCalculationTree[]> {
        if (this._disposed) {
            return [];
        }
        return this._executionQueue.run(async () => {
            if (this._disposed) {
                return [];
            }
            this._currentConfigService.load(config);
            this._runtimeService.reset();
            this._loadCalculationSettings(config.calculationSettings);
            const generator = this._formulaDependencyGenerator as FormulaDependencyGenerator;
            try {
                const { dependencyTree } = await generator.generatePro();
                if (this._disposed) {
                    return [];
                }
                for (const [index, tree] of dependencyTree) {
                    if (!generator.hasDynamicDepsByIndex(index)) {
                        continue;
                    }
                    this._runtimeService.setCurrent(tree.row, tree.column, tree.rowCount, tree.columnCount, tree.subUnitId, tree.unitId);
                    const nodeData = this._getCalculationNodeData(tree, index, generator);
                    // Resolve address expressions against cached inputs so edits to their runtime targets become dirty.
                    // Executing the entire formula here would prematurely advance the base revision's circular cache.
                    const addressNodes: BaseAstNode[] = [];
                    const collect = (node: BaseAstNode) => {
                        if (node.isAddress()) {
                            addressNodes.push(node);
                            return;
                        }
                        node.getChildren().forEach(collect);
                    };
                    collect(nodeData.node);
                    const restore = this._setFunctionRefInfoForTree(tree);
                    try {
                        for (const node of addressNodes) {
                            const data = { ...nodeData, node };
                            if (this._interpreter.checkAsyncNode(node)) {
                                await this._interpreter.executeAsync(data);
                            } else {
                                this._interpreter.execute(data);
                            }
                            if (this._disposed) {
                                return [];
                            }
                        }
                        await this._refreshDynamicDepsAfterCalculate(generator, index, tree, nodeData.node);
                    } finally {
                        restore();
                        nodeData.node.resetCalculationState();
                    }
                }
                const cycles: IFormulaCalculationTree[] = [];
                for (const forest of generator.getCalculationOrder().calculationForest) {
                    for (const item of forest.plan) {
                        if (item.type === 'cycle') {
                            for (const index of item.nodeIndices) {
                                const tree = dependencyTree.get(index);
                                if (tree) {
                                    cycles.push(tree);
                                }
                            }
                        }
                    }
                }
                return cycles;
            } finally {
                generator.clearCachedCalculationNodeData();
                generator.clearCachedCalculationTree();
                this._runtimeExternalDataLoaded = false;
                this._runtimeService.reset();
            }
        });
    }

    protected async _executeStep() {
        const executeState = await this._apply(false);

        if (executeState == null) {
            return;
        }

        const propagated: IUnitRange[] = [];
        let arrayFormulaRange = executeState.arrayFormulaRange;
        for (let pass = 0; ; pass++) {
            // Execution can publish cells outside the footprint discovered before its precedents ran.
            const { dirtyRanges, excludedCell } = this._getArrayFormulaDirtyRangeAndExcludedRange(
                arrayFormulaRange,
                {}
            );
            dirtyRanges.push(...this._pendingFeatureRanges.splice(0));
            const pending = dirtyRanges.filter(({ unitId, sheetId, range }) => !propagated.some((previous) =>
                previous.unitId === unitId && previous.sheetId === sheetId && Rectangle.contains(previous.range, range)
            ));
            if (pending.length === 0) {
                break;
            }
            if (pass >= DYNAMIC_DEPENDENCY_RESCHEDULE_LIMIT) {
                throw new Error('Feature output ranges did not stabilize');
            }
            propagated.push(...pending);
            this._runtimeService.clearArrayObjectCache();
            this._currentConfigService.loadDirtyRangesAndExcludedCell(pending, excludedCell);
            const propagatedState = await this._apply(true);
            if (propagatedState == null) {
                return;
            }
            arrayFormulaRange = propagatedState.arrayFormulaRange;
        }

        return true;
    }

    // eslint-disable-next-line max-lines-per-function
    protected async _apply(isArrayFormulaState = false) {
        this._setFormulaExecuteStage(
            isArrayFormulaState,
            FormulaExecuteStageType.START_DEPENDENCY,
            FormulaExecuteStageType.START_DEPENDENCY_ARRAY_FORMULA
        );

        this._executionInProgressListener$.next(this._runtimeService.getRuntimeState());

        const config = this._configService.getConfig(ENGINE_FORMULA_PLUGIN_CONFIG_KEY) as IUniverEngineFormulaConfig;
        const intervalCount = config?.intervalCount || DEFAULT_INTERVAL_COUNT;

        const formulaDependencyGenerator = this._formulaDependencyGenerator as FormulaDependencyGenerator;
        try {
            let { calculationOrderResult, dependencyTree } = await formulaDependencyGenerator.generatePro(this._isCalculateTreeModel, this._calculateCircularOnly);
            if (this._disposed) {
                return;
            }

            this._clearPlannedCircularReferenceCells(calculationOrderResult, dependencyTree);

            const knownCycleNodes = new Set<CalcNodeIndex>();
            for (const forest of calculationOrderResult.calculationForest) {
                for (const item of forest.plan) {
                    if (item.type === 'cycle') {
                        item.nodeIndices.forEach((index) => knownCycleNodes.add(index));
                    }
                }
            }

            let treeCount = this._getCalculationPlanTreeCount(
                calculationOrderResult,
                dependencyTree
            );

            if (calculationOrderResult.hasCycle) {
                this._runtimeService.enableCycleDependency();
            }

            this._setFormulaExecuteStage(
                isArrayFormulaState,
                FormulaExecuteStageType.START_CALCULATION,
                FormulaExecuteStageType.START_CALCULATION_ARRAY_FORMULA
            );
            this._setTotalFormulasToCalculate(isArrayFormulaState, treeCount);

            this._executionInProgressListener$.next(this._runtimeService.getRuntimeState());

            const pendingTasks: (() => void)[] = [];
            const calculatedNodeIndices: CalcNodeIndex[] = [];
            const calculatedNodeIndexSet = new Set<CalcNodeIndex>();
            let stopped = false;
            let i = 0;
            let dynamicRescheduleCount = 0;

            this._runtimeService.setFormulaCycleIndex(0);

            while (true) {
                let dynamicChanged = false;
                await this._forEachCalculationPlanTree(
                    calculationOrderResult,
                    dependencyTree,
                    async (tree, nodeIndex, cycleIndex, shouldPreserveCycleTree, result) => {
                        this._runtimeService.setFormulaCycleIndex(cycleIndex ?? 0);

                        if (await this._waitForExecutionSlot(i, intervalCount, isArrayFormulaState, tree, pendingTasks)) {
                            stopped = true;
                            return false;
                        }

                        if (shouldPreserveCycleTree) {
                            this._runtimeService.setCurrent(tree.row, tree.column, tree.rowCount, tree.columnCount, tree.subUnitId, tree.unitId);
                            this._runtimeService.preserveCurrentCellData();
                            if (!calculatedNodeIndexSet.has(nodeIndex)) {
                                calculatedNodeIndexSet.add(nodeIndex);
                                calculatedNodeIndices.push(nodeIndex);
                            }
                            i++;
                            return;
                        }

                        const didDynamicChange = await this._calculateDependencyTree(
                            tree,
                            nodeIndex,
                            formulaDependencyGenerator,
                            result
                        );
                        const shouldRescheduleForExternalData = this._runtimeExternalDataLoaded;
                        this._runtimeExternalDataLoaded = false;
                        if (
                            didDynamicChange &&
                            (shouldRescheduleForExternalData || this._shouldRescheduleAfterDynamicChange(
                                formulaDependencyGenerator,
                                nodeIndex,
                                calculatedNodeIndexSet
                            ))
                        ) {
                            dynamicChanged = true;
                        }

                        if (!calculatedNodeIndexSet.has(nodeIndex)) {
                            calculatedNodeIndexSet.add(nodeIndex);
                            calculatedNodeIndices.push(nodeIndex);
                        }

                        i++;
                    }
                );

                calculationOrderResult.calculationForest.length = 0;

                if (stopped || !dynamicChanged) {
                    break;
                }

                dynamicRescheduleCount++;

                if (dynamicRescheduleCount > DYNAMIC_DEPENDENCY_RESCHEDULE_LIMIT) {
                    throw new Error('Dynamic dependency did not stabilize');
                }

                // Provisional INDIRECT/OFFSET evaluation may have materialized a
                // reference before its precedent ran. Replanning must read fresh values.
                this._runtimeService.clearArrayObjectCache();
                formulaDependencyGenerator.clearCachedCalculationNodeData();
                calculationOrderResult = formulaDependencyGenerator.getCalculationOrder(this._calculateCircularOnly);
                this._clearPlannedCircularReferenceCells(calculationOrderResult, dependencyTree);
                // Dynamic references can reveal a cycle after a provisional calculation.
                // Restart that group from the workbook cache so discovery does not spend an iteration.
                for (const forest of calculationOrderResult.calculationForest) {
                    for (const item of forest.plan) {
                        if (item.type !== 'cycle' || item.nodeIndices.every((index) => knownCycleNodes.has(index))) {
                            continue;
                        }
                        for (const index of item.nodeIndices) {
                            knownCycleNodes.add(index);
                            const tree = dependencyTree.get(index);
                            if (tree) {
                                this._runtimeService.getUnitData()[tree.unitId]?.[tree.subUnitId]
                                    ?.realDeleteValue(tree.row, tree.column);
                            }
                        }
                        this._runtimeService.clearArrayObjectCache();
                    }
                }

                if (calculationOrderResult.hasCycle) {
                    this._runtimeService.enableCycleDependency();
                }

                treeCount = this._getCalculationPlanTreeCount(
                    calculationOrderResult,
                    dependencyTree
                );

                this._setTotalFormulasToCalculate(isArrayFormulaState, treeCount);
            }

            for (let taskIndex = 0; taskIndex < pendingTasks.length; taskIndex++) {
                pendingTasks[taskIndex]();
            }

            if (calculatedNodeIndices.length > 0) {
                formulaDependencyGenerator.clearCalculatedDirty(calculatedNodeIndices);
            }

            if (stopped) {
                return;
            }

            if (treeCount > 0 || calculatedNodeIndices.length > 0) {
                this._runtimeService.markedAsSuccessfullyExecuted();
            } else if (!isArrayFormulaState) {
                this._runtimeService.markedAsNoFunctionsExecuted();
            }

            return this._runtimeService.getAllRuntimeData();
        } finally {
            formulaDependencyGenerator.clearCachedCalculationNodeData();
            formulaDependencyGenerator.clearCachedCalculationTree();
            this._dynamicRuntimeRanges = undefined;
        }
    }

    private _clearPlannedCircularReferenceCells(
        order: Pick<ICalculationOrderResult, 'calculationForest'>,
        dependencyTree: Map<CalcNodeIndex, IFormulaCalculationTree>
    ): void {
        const cells: IFormulaCalculationTree[] = [];
        for (const forest of order.calculationForest) {
            for (const item of forest.plan) {
                const indices = item.type === 'node' ? [item.nodeIndex] : item.nodeIndices;
                for (const index of indices) {
                    const tree = dependencyTree.get(index);
                    if (tree) {
                        cells.push(tree);
                    }
                }
            }
        }
        this._runtimeService.clearCircularReferenceCells(cells);
    }

    private _setFormulaExecuteStage(
        isArrayFormulaState: boolean,
        formulaStage: FormulaExecuteStageType,
        arrayFormulaStage: FormulaExecuteStageType
    ): void {
        this._runtimeService.setFormulaExecuteStage(isArrayFormulaState ? arrayFormulaStage : formulaStage);
    }

    private _setTotalFormulasToCalculate(isArrayFormulaState: boolean, treeCount: number): void {
        if (isArrayFormulaState) {
            this._runtimeService.setTotalArrayFormulasToCalculate(treeCount);
            return;
        }
        this._runtimeService.setTotalFormulasToCalculate(treeCount);
    }

    private _shouldRescheduleAfterDynamicChange(
        formulaDependencyGenerator: FormulaDependencyGenerator,
        nodeIndex: CalcNodeIndex,
        calculatedNodeIndices: ReadonlySet<CalcNodeIndex>
    ): boolean {
        const generator = formulaDependencyGenerator as FormulaDependencyGenerator & {
            hasUncalculatedDirtyPrecedentByIndex?: (
                nodeIndex: CalcNodeIndex,
                calculatedNodeIndices: ReadonlySet<CalcNodeIndex>
            ) => boolean;
        };

        if (typeof generator.hasUncalculatedDirtyPrecedentByIndex !== 'function') {
            return true;
        }

        return generator.hasUncalculatedDirtyPrecedentByIndex(nodeIndex, calculatedNodeIndices);
    }

    protected async _forEachCalculationPlanTree(
        calculationOrderResult: Pick<ICalculationOrderResult, 'calculationForest'>,
        dependencyTree: Map<CalcNodeIndex, IFormulaCalculationTree>,
        visitor: (
            tree: IFormulaCalculationTree,
            nodeIndex: CalcNodeIndex,
            cycleIndex?: number,
            shouldPreserveCycleTree?: boolean,
            result?: ICycleScalarResult
        ) => Promise<boolean | void>
    ) {
        for (let forestIndex = 0; forestIndex < calculationOrderResult.calculationForest.length; forestIndex++) {
            const tree = calculationOrderResult.calculationForest[forestIndex];

            for (let planIndex = 0; planIndex < tree.plan.length; planIndex++) {
                const item = tree.plan[planIndex];

                if (item.type === 'node') {
                    const dependency = dependencyTree.get(item.nodeIndex);
                    if (
                        dependency != null &&
                        await visitor(dependency, item.nodeIndex, undefined, false) === false
                    ) {
                        return;
                    }

                    continue;
                }

                if (item.type === 'nodes') {
                    for (let nodeIndex = 0; nodeIndex < item.nodeIndices.length; nodeIndex++) {
                        const calculationNodeIndex = item.nodeIndices[nodeIndex];
                        const dependency = dependencyTree.get(calculationNodeIndex);
                        if (
                            dependency != null &&
                            await visitor(dependency, calculationNodeIndex, undefined, false) === false
                        ) {
                            return;
                        }
                    }

                    item.nodeIndices.length = 0;
                    continue;
                }

                const group = item.nodeIndices
                    .map((nodeIndex) => ({ tree: dependencyTree.get(nodeIndex), nodeIndex }))
                    .filter((entry): entry is { tree: IFormulaCalculationTree; nodeIndex: CalcNodeIndex } => entry.tree != null);
                const groupId = item.nodeIndices.join(',');
                const indices = new Map(group.map((entry) => [entry.tree, entry.nodeIndex]));
                for await (const step of this._iterateCalculationGroup(group.map((entry) => entry.tree), groupId, indices)) {
                    if (await visitor(step.tree, indices.get(step.tree)!, step.iteration, step.preserve, step.result) === false) {
                        return;
                    }
                }
            }
        }
    }

    protected _getCalculationPlanTreeCount(
        calculationOrderResult: Pick<ICalculationOrderResult, 'calculationForest'>,
        dependencyTree: Map<CalcNodeIndex, IFormulaCalculationTree>
    ) {
        let count = 0;

        for (let forestIndex = 0; forestIndex < calculationOrderResult.calculationForest.length; forestIndex++) {
            const tree = calculationOrderResult.calculationForest[forestIndex];

            for (let planIndex = 0; planIndex < tree.plan.length; planIndex++) {
                const item = tree.plan[planIndex];

                if (item.type === 'node') {
                    if (dependencyTree.has(item.nodeIndex)) {
                        count++;
                    }

                    continue;
                }

                if (item.type === 'nodes') {
                    for (let nodeIndex = 0; nodeIndex < item.nodeIndices.length; nodeIndex++) {
                        if (dependencyTree.has(item.nodeIndices[nodeIndex])) {
                            count++;
                        }
                    }

                    continue;
                }

                let cycleNodeCount = 0;
                for (let nodeIndex = 0; nodeIndex < item.nodeIndices.length; nodeIndex++) {
                    const dependency = dependencyTree.get(item.nodeIndices[nodeIndex]);
                    if (dependency) {
                        const settings = this._getCalculationSettings(dependency.unitId);
                        cycleNodeCount += settings.iterativeCalculation ? settings.maxIterations : 1;
                    }
                }

                count += cycleNodeCount;
            }
        }

        return count;
    }

    protected _getDynamicResolver(): IDynamicResolver | undefined {
        const ranges = this._dynamicRuntimeRanges;
        if (ranges == null) {
            return undefined;
        }

        return createAddressDependencyResolver(ranges);
    }

    private async _refreshDynamicDepsAfterCalculate(
        formulaDependencyGenerator: FormulaDependencyGenerator,
        nodeIndex: CalcNodeIndex,
        tree: IFormulaCalculationTree,
        node: BaseAstNode,
        result?: ICycleScalarResult
    ): Promise<{ dynamicChanged: boolean; hasSelfReference: boolean }> {
        if (tree.hasDynamicDeps === false) {
            return { dynamicChanged: false, hasSelfReference: false };
        }

        if (!formulaDependencyGenerator.hasDynamicDepsByIndex(nodeIndex)) {
            return { dynamicChanged: false, hasSelfReference: false };
        }

        const runtimeReferences = result?.references ?? this._collectAddressFunctionRuntimeReferences(node);
        if (runtimeReferences.length === 0) {
            return { dynamicChanged: false, hasSelfReference: false };
        }
        const loadResults = await Promise.all(runtimeReferences.map((reference) =>
            this._externalReferenceDataLoader?.loadRuntimeRange?.({
                hostUnitId: tree.unitId,
                ...reference,
            })
        ));
        if (this._disposed) {
            return { dynamicChanged: false, hasSelfReference: false };
        }
        this._runtimeExternalDataLoaded = loadResults.some((result) => result === true);
        const runtimeRanges = runtimeReferences.map(({ unitId, sheetId, range }) => ({
            unitId,
            sheetId,
            range,
        }));
        // Keep the entire dynamic range for future edits. Its bounds alone cannot
        // invalidate a scalar that finished without reading itself.
        const hasSelfReference = tree.formulaId == null && !result && runtimeRanges.some(({ unitId, sheetId, range }) =>
            unitId === tree.unitId &&
            sheetId === tree.subUnitId &&
            tree.row >= range.startRow &&
            tree.row <= range.endRow &&
            tree.column >= range.startColumn &&
            tree.column <= range.endColumn
        );

        this._dynamicRuntimeRanges = runtimeRanges;

        try {
            const resolver = this._getDynamicResolver();
            if (resolver == null) {
                return { dynamicChanged: false, hasSelfReference };
            }

            return {
                dynamicChanged: formulaDependencyGenerator.refreshDynamicDepsByIndex(nodeIndex, resolver)
                    || this._runtimeExternalDataLoaded,
                hasSelfReference,
            };
        } finally {
            this._dynamicRuntimeRanges = undefined;
        }
    }

    private _collectAddressFunctionRuntimeReferences(node: BaseAstNode): Array<IUnitRange & {
        sheetName?: string;
    }> {
        const references: Array<IUnitRange & { sheetName?: string }> = [];
        this._collectAddressFunctionRuntimeReferencesInternal(node, references);
        return references;
    }

    private _collectAddressFunctionRuntimeReferencesInternal(
        node: BaseAstNode,
        references: Array<IUnitRange & { sheetName?: string }>
    ): void {
        if (node.isAddress()) {
            const value = node.getValue();
            const targets = node.getAddressDependencyReferences() ?? (value instanceof BaseReferenceObject ? [value] : []);
            for (const target of targets) {
                references.push({
                    ...target.toUnitRange(),
                    sheetName: target.getForcedSheetName() || undefined,
                });
            }
        }
        for (const child of node.getChildren()) {
            this._collectAddressFunctionRuntimeReferencesInternal(child, references);
        }
    }

    private async _waitForExecutionSlot(
        index: number,
        intervalCount: number,
        isArrayFormulaState: boolean,
        tree: IFormulaCalculationTree,
        pendingTasks: (() => void)[]
    ) {
        if (index % intervalCount !== 0) {
            return false;
        }

        /**
         * For every functions, execute a setTimeout to wait for external command input.
         */
        await new Promise((resolve) => {
            const calCancelTask = requestImmediateMacroTask(resolve);
            pendingTasks.push(calCancelTask);
        });

        if (isArrayFormulaState) {
            this._runtimeService.setFormulaExecuteStage(
                FormulaExecuteStageType.CURRENTLY_CALCULATING_ARRAY_FORMULA
            );

            this._runtimeService.setCompletedArrayFormulasCount(index + 1);
        } else {
            this._runtimeService.setFormulaExecuteStage(FormulaExecuteStageType.CURRENTLY_CALCULATING);

            this._runtimeService.setCompletedFormulasCount(index + 1);
        }

        this._executionInProgressListener$.next(this._runtimeService.getRuntimeState());

        if (this._runtimeService.isStopExecution() || (tree.formula == null && tree.getDirtyData == null)) {
            this._runtimeService.setFormulaExecuteStage(FormulaExecuteStageType.IDLE);
            this._runtimeService.markedAsStopFunctionsExecuted();
            return true;
        }

        return false;
    }

    private async _calculateDependencyTree(
        tree: IFormulaCalculationTree,
        nodeIndex: CalcNodeIndex,
        formulaDependencyGenerator: FormulaDependencyGenerator,
        result?: ICycleScalarResult
    ): Promise<boolean> {
        const getDirtyData = tree.getDirtyData;

        this._runtimeService.setCurrent(tree.row, tree.column, tree.rowCount, tree.columnCount, tree.subUnitId, tree.unitId);

        if (getDirtyData != null && tree.featureId != null) {
            const featureId = tree.featureId;
            /**
             * Execute the dependencies registered by the feature,
             * and return the dirty area marked by the feature,
             * so as to allow the formulas depending on the dirty area to continue the calculation.
             */
            const registration = this._features?.get(tree.unitId, tree.subUnitId, featureId);
            if (this._features && registration?.getDirtyData !== getDirtyData) {
                return false;
            }
            const active = { unitId: tree.unitId, subUnitId: tree.subUnitId, featureId, invalidated: false };
            this._activeFeatureCalculation = active;
            let output: IFeatureOutput;
            try {
                output = getDirtyData(this._currentConfigService.getDirtyData(true), this._runtimeService.getAllRuntimeData());
            } finally {
                this._activeFeatureCalculation = undefined;
            }

            // Even re-registering the same object invalidates work from its previous lifetime.
            if (this._disposed || active.invalidated || (this._features && this._features.get(tree.unitId, tree.subUnitId, featureId) !== registration)) {
                return false;
            }
            this._setFeatureOutput(featureId, tree.unitId, tree.subUnitId, output, tree.featureDirtyRanges);
            return false;
        }

        const nodeData = this._getCalculationNodeData(tree, nodeIndex, formulaDependencyGenerator);
        const node = nodeData.node;

        let value: FunctionVariantType;

        try {
            const config = this._currentConfigService;
            const readsBefore = 'calculationRegionReadCount' in config ? config.calculationRegionReadCount : undefined;
            const restoreFunctionRefInfo = this._setFunctionRefInfoForTree(tree);
            try {
                if (result) {
                    value = result.value;
                } else if (this._interpreter.checkAsyncNode(nodeData.node)) {
                    value = await this._interpreter.executeAsync(nodeData);
                } else {
                    value = this._interpreter.execute(nodeData);
                }
            } finally {
                restoreFunctionRefInfo();
            }

            if (this._disposed) {
                return false;
            }

            if ('calculationRegionReadCount' in config) {
                formulaDependencyGenerator.recordCalculationRegionRead(nodeIndex, result?.regionRead ?? (config.calculationRegionReadCount !== readsBefore));
            }

            const { dynamicChanged, hasSelfReference } = await this._refreshDynamicDepsAfterCalculate(
                formulaDependencyGenerator,
                nodeIndex,
                tree,
                node,
                result
            );
            if (this._disposed) {
                return false;
            }
            if (!hasSelfReference || this._getCalculationSettings(tree.unitId).iterativeCalculation) {
                if (tree.formulaId != null) {
                    this._runtimeService.setRuntimeOtherData(tree.formulaId, tree.refOffsetX, tree.refOffsetY, value);
                } else {
                    this._runtimeService.setRuntimeData(value);
                }
            }
            if (hasSelfReference && !this._getCalculationSettings(tree.unitId).iterativeCalculation) {
                this._runtimeService.preserveCurrentCellData();
            }
            return dynamicChanged;
        } finally {
            node.resetCalculationState();
        }
    }

    private _setFunctionRefInfoForTree(tree: IFormulaCalculationTree): () => void {
        if (tree.formulaId != null) {
            return () => {};
        }

        const arrayFormulaRange = this._currentConfigService.getArrayFormulaRange()[tree.unitId]?.[tree.subUnitId]?.[tree.row]?.[tree.column];
        if (arrayFormulaRange != null) {
            return this._runtimeService.setFunctionRefInfoOverride(
                arrayFormulaRange.endRow - arrayFormulaRange.startRow + 1,
                arrayFormulaRange.endColumn - arrayFormulaRange.startColumn + 1
            );
        }

        return this._runtimeService.setFunctionRefInfoOverride(1, 1);
    }

    private _getCalculationNodeData(
        tree: IFormulaCalculationTree,
        nodeIndex: CalcNodeIndex,
        formulaDependencyGenerator: FormulaDependencyGenerator
    ): IFormulaCalculationNodeData {
        const cachedNodeData = formulaDependencyGenerator.getCachedCalculationNodeData(nodeIndex);
        if (cachedNodeData?.node != null) {
            return cachedNodeData;
        }

        const node = generateAstNode(
            tree.unitId,
            tree.formula,
            this._lexer,
            this._astTreeBuilder,
            this._currentConfigService,
            tree.subUnitId,
            tree.column - tree.refOffsetX,
            tree.row - tree.refOffsetY
        );

        return {
            node,
            refOffsetX: tree.refOffsetX,
            refOffsetY: tree.refOffsetY,
        };
    }
}
