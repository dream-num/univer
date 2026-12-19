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

import type { ICellData, IUnitRange, IWorkbookCalculationSettings, Nullable } from '@univerjs/core';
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
    IFormulaCellResultItem,
    IFormulaCellResultMap,
    IFormulaDatasetConfig,
    IFormulaExecuteResultItem,
    IFormulaExecuteResultMap,
    IFormulaQueryOverrides,
    IFormulaQueryResultMap,
    IFormulaStringMap,
    IRuntimeUnitDataType,
    IUnitExcludedCell,
    IUnitRowData,
} from '../basics/common';
import type { IUniverEngineFormulaConfig } from '../config/config';
import type { LexerNode } from '../engine/analysis/lexer-node';
import type { BaseAstNode } from '../engine/ast-node/base-ast-node';
import type { CalcNodeIndex, ICalculationOrderResult, IDecodedCell, IDynamicResolver } from '../engine/dependency-engine/types';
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
import { FORMULA_QUERY_TIMEOUT } from '../basics/common';
import { ErrorType } from '../basics/error-type';
import { matchToken } from '../basics/token';
import { ENGINE_FORMULA_PLUGIN_CONFIG_KEY } from '../config/config';
import { Lexer } from '../engine/analysis/lexer';
import { AstTreeBuilder } from '../engine/analysis/parser';
import { FunctionNode } from '../engine/ast-node/function-node';
import { NodeType } from '../engine/ast-node/node-type';
import { createAddressDependencyResolver } from '../engine/dependency-engine/helpers';
import { DIGIT_LEADING_SHEET_REFERENCE, IFormulaDependencyGenerator } from '../engine/dependency/formula-dependency';
import { Interpreter } from '../engine/interpreter/interpreter';
import { BaseReferenceObject } from '../engine/reference-object/base-reference-object';
import { generateAstNode } from '../engine/utils/generate-ast-node';
import { deserializeRangeWithSheet } from '../engine/utils/reference';
import { objectValueToCellValue } from '../engine/utils/value-object';
import { ErrorValueObject } from '../engine/value-object/base-value-object';
import { NumberValueObject } from '../engine/value-object/primitive-object';
import { FUNCTION_NAMES_LOOKUP } from '../functions/lookup/function-names';
import { Offset } from '../functions/lookup/offset';
import { FormulaDataModel } from '../models/formula-data.model';
import { IFormulaCurrentConfigService } from './current-data.service';
import { IDependencyManagerService } from './dependency-manager.service';
import { IFormulaExternalReferenceDataLoader } from './external-reference-data-loader.service';
import { checkQueryDeadline, FormulaQueryOverlay, FormulaQueryScope, MAX_QUERY_BATCH_RETRIES } from './formula-query-scope';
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
    executeFormulas(formulas: IFormulaStringMap, rowData?: IUnitRowData, region?: string, overrides?: IFormulaQueryOverrides, deadline?: number): Promise<IFormulaExecuteResultMap>;
    executeFormulaCells?(formulas: IFormulaStringMap, rowData?: IUnitRowData, region?: string, overrides?: IFormulaQueryOverrides, deadline?: number): Promise<IFormulaCellResultMap>;
    getAllDependencyJson(rowData?: IUnitRowData): Promise<IFormulaDependencyTreeJson[]>;
    getCellDependencyJson(unitId: string, sheetId: string, row: number, column: number, rowData?: IUnitRowData): Promise<IFormulaDependencyTreeFullJson | undefined>;
    getRangeDependents(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]>;
    getInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependencyTreeJson[]>;
    getDependentsAndInRangeFormulas(unitRanges: IUnitRange[]): Promise<IFormulaDependentsAndInRangeResults>;
}

export const ICalculateFormulaService = createIdentifier<ICalculateFormulaService>('engine-formula.calculate-formula.service');

function queryValue(formula: string, value?: BaseValueObject): IFormulaExecuteResultItem {
    if (!value?.isArray()) return { formula, value: value ? value.getValue() : null };
    const array = value as ArrayValueObject;
    return {
        formula,
        value: array.getRowCount() === 1 && array.getColumnCount() === 1 ? array.getFirstCell().getValue() : array.toValue(),
    };
}

function queryCells(formula: string, value?: BaseValueObject): IFormulaCellResultItem {
    const cell = (item: Nullable<BaseValueObject>) => objectValueToCellValue(item) ?? { v: null };
    if (!value?.isArray()) return { formula, cells: [[cell(value)]] };
    const array = value as ArrayValueObject;
    const cells = Array.from({ length: array.getRowCount() }, (_, row) =>
        Array.from({ length: array.getColumnCount() }, (_, col) => cell(array.get(row, col))));
    return { formula, cells };
}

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

const BRANCH_SELECTOR = /\b(?:IF|IFERROR|IFNA|IFS|SWITCH|CHOOSE)\s*\(/i;
const ARRAY_SELECTOR =
    /\b(?:INDEX|[HVX]LOOKUP|X?MATCH|SUMIFS|AVERAGEIFS|MAXIFS|MINIFS|TAKE|DROP|CHOOSECOLS|CHOOSEROWS|FILTER|ISREF|ISFORMULA)\s*\(/i;

function isCycleSelector(formula: string): boolean {
    return BRANCH_SELECTOR.test(formula) || ARRAY_SELECTOR.test(formula);
}

// Apply the same rule to the current result and a spill from the previous edit.
function canProbeSpill(inherited: boolean, hasNumericSheet: boolean, formula: string): boolean {
    return inherited || (hasNumericSheet && isCycleSelector(formula));
}

function hasDigitLeadingSheetReference(node: BaseAstNode): boolean {
    if (node.nodeType === NodeType.REFERENCE) {
        return DIGIT_LEADING_SHEET_REFERENCE.test(node.getToken());
    }
    return node.getChildren().some(hasDigitLeadingSheetReference);
}

// A selector can use a digit-leading sheet while a separate OFFSET reads
// local cells. Keep OFFSETs containing the qualified reference on their own path.
function hasIndependentOffsets(node: BaseAstNode): boolean {
    let found = false;
    const visit = (current: BaseAstNode): boolean => {
        if (current.isAsync() || current.isForcedCalculateFunction() || current.getDefinedNames()?.length) {
            return false;
        }
        if (current.isAddress()) {
            if (!(current instanceof FunctionNode) || !current.usesExecutor(Offset) || hasDigitLeadingSheetReference(current)) {
                return false;
            }
            found = true;
        }
        return current.getChildren().every(visit);
    };
    return visit(node) && found;
}

function hasInheritedOffsetRange(node: BaseAstNode): boolean {
    const children = node.getChildren();
    if (node instanceof FunctionNode && node.usesExecutor(Offset)) {
        const [base, , , height, width] = children;
        if (base?.nodeType !== NodeType.UNION || base.getToken() !== matchToken.COLON) {
            return false;
        }
        const [start, end] = base.getChildren();
        if (start?.nodeType !== NodeType.REFERENCE || end?.nodeType !== NodeType.REFERENCE) {
            return false;
        }
        const { range } = deserializeRangeWithSheet(`${start.getToken()}:${end.getToken()}`);
        return ((height == null || height.nodeType === NodeType.NULL) && range.startRow !== range.endRow) ||
            ((width == null || width.nodeType === NodeType.NULL) && range.startColumn !== range.endColumn);
    }
    return children.some(hasInheritedOffsetRange);
}

const DYNAMIC_DEPENDENCY_RESCHEDULE_LIMIT = 8;

export class CalculateFormulaService extends Disposable implements ICalculateFormulaService {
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

    private _getCycleNode({ unitId, subUnitId, row, column, formula }: ICycleFormula) {
        return generateAstNode(unitId, formula, this._lexer, this._astTreeBuilder, this._currentConfigService, subUnitId, column, row);
    }

    private _evaluateCycleFormula<T extends ICycleFormula>(
        tree: T,
        cache: FormulaCalculationCache,
        members: ReadonlyMap<string, ReadonlyMap<string, ObjectMatrix<T>>>,
        hasNumericSheet: boolean
    ): ICellData | undefined {
        const { unitId, subUnitId, row, column, rowCount, columnCount, formula, refOffsetX, refOffsetY } = tree;
        this._runtimeService.setCurrent(row, column, rowCount, columnCount, subUnitId, unitId);
        const node = this._getCycleNode(tree);
        const restoreRefInfo = this._runtimeService.setFunctionRefInfoOverride(1, 1);
        try {
            if (this._interpreter.checkAsyncNode(node)) {
                return;
            }
            const inherited = /\bOFFSET\s*\(/i.test(formula) && hasInheritedOffsetRange(node);
            // Keep full ranges for edits, but observe only the selected elements
            // when testing whether the group actually reads back into itself.
            cache.probingScalarBranches = inherited || hasNumericSheet;
            cache.probingArrayReads = inherited || (hasNumericSheet && ARRAY_SELECTOR.test(formula));
            const value = this._interpreter.execute({ node, refOffsetX, refOffsetY });
            let scalar = value as BaseValueObject;
            if (value.isReferenceObject() || scalar.isArray()) {
                const range = value as BaseReferenceObject | ArrayValueObject;
                const { startRow, endRow, startColumn, endColumn } = range.getRangePosition();
                if (startRow !== endRow || startColumn !== endColumn) {
                    if (!canProbeSpill(inherited, hasNumericSheet, formula)) {
                        return;
                    }
                    // Only the returned slice spills. A computed array can still have
                    // deferred reads after its anchor, unlike a reference with known bounds.
                    if (value.isReferenceObject()) {
                        // A reference may span a whole column. Only cycle members
                        // inside the returned bounds can block the calculation.
                        const reference = value as BaseReferenceObject;
                        const unit = reference.getUnitId();
                        const sheet = reference.getSheetId();
                        members.get(unit)?.get(sheet)?.forValue((r, c) => {
                            if (r >= startRow && r <= endRow && c >= startColumn && c <= endColumn) {
                                cache.readCycleCell?.(unit, sheet, r, c);
                            }
                        });
                    } else {
                        range.iterator(() => true);
                    }
                }
                scalar = range.getFirstCell();
            }
            if (scalar.isNull()) scalar = NumberValueObject.create(0);
            if (!scalar.isCube() && !scalar.isHyperlink() && !scalar.isImage()) {
                return objectValueToCellValue(scalar);
            }
        } finally {
            cache.probingArrayReads = false;
            cache.probingScalarBranches = false;
            restoreRefInfo();
            node.resetCalculationState();
        }
    }

    private _canProbeCycleMember(tree: ICycleFormula, hasNumericSheet: boolean): boolean {
        const { formula, unitId, subUnitId, row, column } = tree;
        if (/\b(?:INDIRECT|RAND|RANDBETWEEN|RANDARRAY|NOW|TODAY)\s*\(/i.test(formula)) {
            return false;
        }

        const hasOffset = /\bOFFSET\s*\(/i.test(formula);
        const node = hasOffset ? this._getCycleNode(tree) : undefined;
        const inherited = node != null && hasInheritedOffsetRange(node);
        if (this._currentConfigService.getArrayFormulaRange()[unitId]?.[subUnitId]?.[row]?.[column] != null) {
            // An edit can revisit a spill created by the previous calculation.
            if (!canProbeSpill(inherited, hasNumericSheet, formula)) {
                return false;
            }
        }

        // A previous MATCH can point OFFSET back into the group. Recheck its
        // actual reads when the selector changes, even if the old edge is dynamic.
        if (hasOffset && /\bMATCH\s*\(/i.test(formula)) {
            return true;
        }
        if (!tree.hasDynamicDeps && (!node || inherited || (hasNumericSheet && BRANCH_SELECTOR.test(formula)))) {
            return true;
        }
        return node != null && hasNumericSheet && isCycleSelector(formula) && hasIndependentOffsets(node);
    }

    private _getCycleOrder<T extends ICycleFormula>(group: T[], indices?: ReadonlyMap<T, CalcNodeIndex>): T[] | undefined {
        if (group.some((tree) => tree.formulaId != null || tree.featureId != null)) {
            return;
        }
        const hasOffset = group.some(({ formula }) => /\bOFFSET\s*\(/i.test(formula));
        if (!hasOffset && !group.some(({ formula }) => isCycleSelector(formula))) {
            return;
        }
        // The numeric sheet reference and selector can be in different cells.
        const hasNumericSheet = group.some((tree) =>
            tree.formula.includes('!') && hasDigitLeadingSheetReference(this._getCycleNode(tree))
        );
        if (!hasNumericSheet && !hasOffset && !group.some(({ formula }) => /\b(?:IF|IFERROR|INDEX)\s*\(/i.test(formula))) {
            return;
        }
        if (group.every((tree) => this._canProbeCycleMember(tree, hasNumericSheet))) {
            const order = this._resolveConditionalCycle(group, hasNumericSheet);
            if (order) {
                return order;
            }
        }

        if (indices && (hasOffset || hasNumericSheet)) {
            return this._getPartialCycleOrder(group, indices, hasNumericSheet);
        }
    }

    // Probe only safe selectors. Unread volatile or dynamic dependents
    // can then be scheduled by their own edges without executing them twice.
    private _getPartialCycleOrder<T extends ICycleFormula>(
        group: T[],
        indices: ReadonlyMap<T, CalcNodeIndex>,
        hasNumericSheet: boolean
    ): T[] | undefined {
        const generator = this._formulaDependencyGenerator as FormulaDependencyGenerator;
        if (typeof generator.orderCycleRemainder !== 'function') {
            return;
        }
        const probes = new Set<T>();
        const pending = new Map<CalcNodeIndex, T>();
        for (const tree of group) {
            const selects = hasNumericSheet && isCycleSelector(tree.formula);
            const inherited = !selects && /\bOFFSET\s*\(/i.test(tree.formula) && hasInheritedOffsetRange(this._getCycleNode(tree));
            if ((selects || inherited) && this._canProbeCycleMember(tree, hasNumericSheet)) {
                probes.add(tree);
            } else {
                pending.set(indices.get(tree)!, tree);
            }
        }
        if (probes.size === 0 || pending.size === 0) {
            return;
        }
        const order = this._resolveConditionalCycle(group, hasNumericSheet, probes);
        if (!order) {
            return;
        }
        return order.concat(generator.orderCycleRemainder(pending));
    }

    private _resolveConditionalCycle<T extends ICycleFormula>(
        group: T[],
        hasNumericSheet: boolean,
        probes?: ReadonlySet<T>
    ): T[] | undefined {
        const cache = this._runtimeService.getCalculationCache?.();
        if (cache == null) return;

        const members = new Map<string, Map<string, ObjectMatrix<T>>>();
        for (const tree of group) {
            let sheets = members.get(tree.unitId);
            if (sheets == null) members.set(tree.unitId, sheets = new Map());
            let cells = sheets.get(tree.subUnitId);
            if (cells == null) sheets.set(tree.subUnitId, cells = new ObjectMatrix());
            cells.setValue(tree.row, tree.column, tree);
        }
        const resolved = new Map<T, ICellData>();
        const resolving = new Set<T>();
        const stack: T[] = [];
        const order: T[] = [];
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

        this._runtimeService.setFormulaCycleIndex(0);
        try {
            for (const start of probes ?? group) {
                if (resolved.has(start)) continue;
                stack.push(start);
                resolving.add(start);
                while (stack.length > 0) {
                    if (this._runtimeService.isStopExecution()) return;
                    const tree = stack[stack.length - 1];
                    cache.references.clear();
                    cache.invertedIndex.clear();
                    read.pending = undefined;
                    const cell = this._evaluateCycleFormula(tree, cache, members, hasNumericSheet);

                    // Retry once the first unfinished read has a value. Later reads
                    // may change when that value selects a different branch.
                    const precedent = read.pending;
                    if (precedent != null) {
                        if (resolving.has(precedent) || (probes && !probes.has(precedent))) {
                            return;
                        }
                        resolving.add(precedent);
                        stack.push(precedent);
                    } else {
                        if (cell == null) return;
                        resolved.set(tree, cell);
                        order.push(tree);
                        stack.pop();
                        resolving.delete(tree);
                    }
                }
            }
            return order;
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
    ): AsyncGenerator<{ tree: T; preserve: boolean; iteration: number }> {
        const order = this._getCycleOrder(group, indices);
        if (order != null) {
            const cache = this._runtimeService.getCalculationCache?.();
            for (const tree of order) {
                cache?.references.clear();
                cache?.invertedIndex.clear();
                yield { tree, preserve: false, iteration: 0 };
            }
            cache?.references.clear();
            cache?.invertedIndex.clear();
            if (order.length < group.length) {
                // A genuine loop in an unselected branch does not make the
                // successfully evaluated selector circular.
                const done = new Set(order);
                const remaining = group.filter((tree) => !done.has(tree));
                yield* this._iterateCalculationGroup(remaining, groupId);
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
        @Optional(FormulaQueryScope) private readonly _queryScope?: FormulaQueryScope
    ) {
        super();
    }

    override dispose() {
        if (this._disposed) {
            return;
        }
        this._runtimeService.stopExecution();
        this._runtimeService.releaseCalculationCache?.();
        super.dispose();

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
        this._runtimeService.setRuntimeFeatureCellData(featureId, featureData);
    }

    setRuntimeFeatureRange(featureId: string, featureRange: IFeatureDirtyRangeType) {
        this._runtimeService.setRuntimeFeatureRange(featureId, featureRange);
    }

    protected async _completeExecution(): Promise<void> {
        const data = this._runtimeService.getAllRuntimeData();
        // Materialized results no longer need calculation caches while model application awaits.
        this._runtimeService.releaseCalculationCache?.();
        if (data.functionsExecutedState === FormulaExecutedStateType.SUCCESS) {
            await this._formulaResultService.applyResult(data);
        } else if (data.functionsExecutedState === FormulaExecutedStateType.NOT_EXECUTED) {
            await this._formulaResultService.applyTreeResult(data);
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

    async executeFormulas(
        formulas: IFormulaStringMap,
        rowData?: IUnitRowData,
        region?: string,
        overrides?: IFormulaQueryOverrides,
        deadline?: number
    ): Promise<IFormulaExecuteResultMap> {
        return this._runQueries(formulas, queryValue, rowData, region, overrides, deadline);
    }

    executeFormulaCells(
        formulas: IFormulaStringMap,
        rowData?: IUnitRowData,
        region?: string,
        overrides?: IFormulaQueryOverrides,
        deadline?: number
    ): Promise<IFormulaCellResultMap> {
        return this._runQueries(formulas, queryCells, rowData, region, overrides, deadline);
    }

    private async _runQueries<T>(
        formulas: IFormulaStringMap,
        serialize: (formula: string, value?: BaseValueObject) => T,
        rowData?: IUnitRowData,
        region?: string,
        overrides?: IFormulaQueryOverrides,
        deadline?: number
    ): Promise<IFormulaQueryResultMap<T>> {
        if (this._disposed) {
            return Object.create(null);
        }
        checkQueryDeadline(deadline);
        const scope = this._queryScope?.create();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            const calculator = scope?.get(CalculateFormulaService) ?? this;
            const config = calculator._currentConfigService;
            config.loadDataLite(rowData, region, true);
            if (overrides && !scope) {
                throw new Error('Formula query scope is unavailable');
            }
            const overlay = overrides && scope
                ? new FormulaQueryOverlay(config.getUnitData(), overrides, scope.get(IDependencyManagerService), scope.get(FormulaDataModel), config.getUnitStylesData(), deadline)
                : undefined;
            // An async custom function may never settle. Bound the wait for
            // the entire request as well as checking synchronous work below.
            const timeout = deadline === undefined
                ? undefined
                : new Promise<never>((_, reject) => {
                    timer = setTimeout(() => reject(new Error(FORMULA_QUERY_TIMEOUT)), deadline - Date.now());
                });
            // Discovery can occur after earlier query positions have already
            // been materialized. Only return a batch from a stable view.
            for (let retry = 0; retry <= MAX_QUERY_BATCH_RETRIES; retry++) {
                checkQueryDeadline(deadline);
                const batch = calculator._evaluateQueries(formulas, serialize, overlay, deadline);
                const result = await (timeout ? Promise.race([batch, timeout]) : batch);
                checkQueryDeadline(deadline);
                const done = calculator._disposed || !overlay || overlay.finishBatch();
                checkQueryDeadline(deadline);
                if (done) return result;
            }
            throw new Error('Formula query batch retry limit exceeded');
        } finally {
            if (timer !== undefined) clearTimeout(timer);
            scope?.dispose();
        }
    }

    private async _evaluateQueries<T>(
        formulas: IFormulaStringMap,
        serialize: (formula: string, value?: BaseValueObject) => T,
        overlay?: FormulaQueryOverlay,
        deadline?: number
    ) {
        const unitData = this._currentConfigService.getUnitData();
        const runtime = this._runtimeService;
        let nextYield = Date.now() + 16;
        const execute = async ({ row, col, sheetId, unitId }: IDecodedCell, text: string) => {
            if (deadline !== undefined) {
                if (Date.now() >= nextYield) {
                    await new Promise<void>((resolve) => setTimeout(resolve, 0));
                    nextYield = Date.now() + 16;
                }
                checkQueryDeadline(deadline);
            }
            const sheet = unitData[unitId]![sheetId];
            if (overlay) {
                runtime.setCurrent(row, col, sheet.rowCount || 0, sheet.columnCount || 0, sheetId, unitId);
            }
            const expression = text.trim();
            if (!expression || expression === '=') return ErrorValueObject.create(ErrorType.VALUE);
            const result = await this.calculate(text);
            checkQueryDeadline(deadline);
            if (result?.isReferenceObject()) {
                // Runtime references such as INDIRECT may only carry the value provider.
                const reference = result as BaseReferenceObject;
                if (serialize !== queryCells) return reference.toArrayValueObject();
                reference.setUnitStylesData(this._currentConfigService.getUnitStylesData());
                return reference.toArrayValueObject(false, true);
            }
            return result as BaseValueObject | undefined;
        };
        try {
            runtime.reset();
            const result: IFormulaQueryResultMap<T> = Object.create(null);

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

                            if (!overlay) {
                                runtime.setCurrent(row, column, sheetItem.rowCount || 0, sheetItem.columnCount || 0, sheetId, unitId);
                            }
                            const item: T[] = [];

                            for (const formulaString of formulaStrings) {
                                const position = { unitId, sheetId, row, col: column, formula: formulaString };
                                const resultCell = overlay
                                    ? await overlay.evaluate(position, execute, () => runtime.reset())
                                    : await execute(position, formulaString);
                                if (this._disposed) {
                                    return Object.create(null) as IFormulaQueryResultMap<T>;
                                }
                                item.push(serialize(formulaString, resultCell));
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
            this._currentConfigService.load(formulaDatasetConfig);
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

        const { arrayFormulaRange } = executeState;

        // FeatureCalculation dependencies are already part of the indexed calculation plan.
        // The second pass here is only for array formula spill ranges.
        const { dirtyRanges, excludedCell } = this._getArrayFormulaDirtyRangeAndExcludedRange(
            arrayFormulaRange,
            {}
        );

        if (dirtyRanges == null || dirtyRanges.length === 0) {
            return true;
        }

        this._runtimeService.clearArrayObjectCache();

        this._currentConfigService.loadDirtyRangesAndExcludedCell(dirtyRanges, excludedCell);

        await this._apply(true);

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
                    async (tree, nodeIndex, cycleIndex, shouldPreserveCycleTree) => {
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
                            formulaDependencyGenerator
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
            shouldPreserveCycleTree?: boolean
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
                    if (await visitor(step.tree, indices.get(step.tree)!, step.iteration, step.preserve) === false) {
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
        node: BaseAstNode
    ): Promise<{ dynamicChanged: boolean; hasSelfReference: boolean }> {
        if (tree.hasDynamicDeps === false) {
            return { dynamicChanged: false, hasSelfReference: false };
        }

        if (!formulaDependencyGenerator.hasDynamicDepsByIndex(nodeIndex)) {
            return { dynamicChanged: false, hasSelfReference: false };
        }

        const runtimeReferences = this._collectAddressFunctionRuntimeReferences(node);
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
        const hasSelfReference = tree.formulaId == null && runtimeRanges.some(({ unitId, sheetId, range }) =>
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
        formulaDependencyGenerator: FormulaDependencyGenerator
    ): Promise<boolean> {
        const getDirtyData = tree.getDirtyData;

        this._runtimeService.setCurrent(
            tree.row,
            tree.column,
            tree.rowCount,
            tree.columnCount,
            tree.subUnitId,
            tree.unitId
        );

        if (getDirtyData != null && tree.featureId != null) {
            const featureId = tree.featureId;
            /**
             * Execute the dependencies registered by the feature,
             * and return the dirty area marked by the feature,
             * so as to allow the formulas depending on the dirty area to continue the calculation.
             */
            const { runtimeCellData, dirtyRanges } = getDirtyData(this._currentConfigService.getDirtyData(true), this._runtimeService.getAllRuntimeData());

            this._runtimeService.setRuntimeFeatureCellData(featureId, runtimeCellData);

            this._runtimeService.setRuntimeFeatureRange(featureId, dirtyRanges);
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
                if (this._interpreter.checkAsyncNode(nodeData.node)) {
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
                formulaDependencyGenerator.recordCalculationRegionRead(nodeIndex, config.calculationRegionReadCount !== readsBefore);
            }

            const { dynamicChanged, hasSelfReference } = await this._refreshDynamicDepsAfterCalculate(
                formulaDependencyGenerator,
                nodeIndex,
                tree,
                node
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
