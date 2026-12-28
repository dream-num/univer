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

import type { IAccessor, IRange } from '@univerjs/core';
import { AbsoluteRefType, MAX_COLUMN_COUNT, MAX_ROW_COUNT, moveRangeByOffset, RANGE_TYPE } from '@univerjs/core';
import type { IFormulaDataItem } from '../../basics/common';
import type { DatabaseCriterionEvaluator } from '../../basics/database';
import type { IFunctionNames } from '../../basics/function';
import type { BaseAstNode } from '../../engine/ast-node/base-ast-node';
import type { FunctionVariantType } from '../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../engine/value-object/base-value-object';
import type { BaseFunction } from '../base-function';
import { ErrorType } from '../../basics/error-type';
import { Lexer } from '../../engine/analysis/lexer';
import { LexerNode } from '../../engine/analysis/lexer-node';
import { LexerTreeBuilder } from '../../engine/analysis/lexer-tree-builder';
import { AstTreeBuilder } from '../../engine/analysis/parser';
import { Interpreter } from '../../engine/interpreter/interpreter';
import { BaseReferenceObject } from '../../engine/reference-object/base-reference-object';
import { RangeReferenceObject } from '../../engine/reference-object/range-reference-object';
import { serializeRangeToRefString } from '../../engine/utils/reference';
import { deserializeRangeWithSheetWithCache } from '../../engine/utils/reference-cache';
import { generateStringWithSequence, sequenceNodeType } from '../../engine/utils/sequence';
import { ArrayValueObject } from '../../engine/value-object/array-value-object';
import { IFormulaCurrentConfigService } from '../../services/current-data.service';
import { IFormulaRuntimeService } from '../../services/runtime.service';
import { FUNCTION_NAMES_DATABASE } from './function-names';

interface IDatabaseFunction extends BaseFunction {
    calculate(database: FunctionVariantType, field: FunctionVariantType, criteria: FunctionVariantType): BaseValueObject;
    calculateWithCriterion(database: BaseValueObject, field: FunctionVariantType, criteria: BaseValueObject, evaluate?: DatabaseCriterionEvaluator): BaseValueObject;
}

type DatabaseConstructor = new (name: IFunctionNames) => IDatabaseFunction;

const DATABASE_FUNCTION_NAMES = new Set<string>(Object.values(FUNCTION_NAMES_DATABASE));

export function isExcelDatabaseFunction(name: string): boolean {
    return DATABASE_FUNCTION_NAMES.has(name.toUpperCase());
}

function isAbsoluteRow(type: AbsoluteRefType | undefined): boolean {
    return type === AbsoluteRefType.ROW || type === AbsoluteRefType.ALL;
}

function translateRange(range: IRange, x: number, y: number): IRange {
    const shifted = moveRangeByOffset(range, x, y);
    const wrap = (value: number, limit: number) => ((value % limit) + limit) % limit;
    const startRow = wrap(shifted.startRow, MAX_ROW_COUNT);
    const endRow = wrap(shifted.endRow, MAX_ROW_COUNT);
    const startColumn = wrap(shifted.startColumn, MAX_COLUMN_COUNT);
    const endColumn = wrap(shifted.endColumn, MAX_COLUMN_COUNT);
    return {
        ...shifted,
        startRow: Math.min(startRow, endRow),
        endRow: Math.max(startRow, endRow),
        startColumn: Math.min(startColumn, endColumn),
        endColumn: Math.max(startColumn, endColumn),
    };
}

function collectAddressReferences(ast: BaseAstNode, collect: (reference: BaseReferenceObject) => void): void {
    const dependencies = ast.getAddressDependencyReferences();
    if (dependencies !== undefined) {
        dependencies.forEach(collect);
    } else if (ast.isAddress()) {
        const value = ast.getValue();
        if (value instanceof BaseReferenceObject) {
            collect(value);
        }
    }
    ast.getChildren().forEach((child) => collectAddressReferences(child, collect));
}

function createCriterionEvaluator(
    injector: IAccessor,
    database: BaseReferenceObject,
    criteria: BaseReferenceObject,
    databaseValues: ReturnType<BaseReferenceObject['toArrayValueObject']>,
    criteriaValues: ReturnType<BaseReferenceObject['toArrayValueObject']>,
    collect: (reference: BaseReferenceObject) => void
): DatabaseCriterionEvaluator | undefined {
    const config = injector.get(IFormulaCurrentConfigService);
    const unitId = criteria.getUnitId();
    const sheetId = criteria.getSheetId();
    const formulas = config.getFormulaData()[unitId]?.[sheetId];
    if (!formulas) {
        return;
    }
    const criterionSource = new Map<number, IFormulaDataItem>();
    const criteriaBounds = criteria.getRangePosition();
    const criteriaWidth = criteriaValues.getColumnCount();
    const databaseHeadings = new Set<string>();
    for (let column = 0; column < databaseValues.getColumnCount(); column++) {
        const header = databaseValues.get(0, column);
        if (header && !header.isNull()) {
            databaseHeadings.add(String(header.getValue()).toLocaleLowerCase());
        }
    }
    for (let column = 0; column < criteriaWidth; column++) {
        const header = criteriaValues.get(0, column);
        if (header && !header.isNull() && databaseHeadings.has(String(header.getValue()).toLocaleLowerCase())) {
            continue;
        }
        for (let row = 1; row < criteriaValues.getRowCount(); row++) {
            const source = formulas[criteriaBounds.startRow + row]?.[criteriaBounds.startColumn + column];
            if (source?.f) {
                criterionSource.set(row * criteriaWidth + column, source);
            }
        }
    }
    if (criterionSource.size === 0) {
        return;
    }

    const databaseBounds = database.getRangePosition();
    const databaseUnitId = database.getUnitId();
    const databaseSheetId = database.getSheetId();
    const databaseSheetName = config.getSheetName(databaseUnitId, databaseSheetId);
    const sheet = config.getUnitData()[unitId]?.[sheetId];
    if (!sheet) {
        return;
    }
    const lexer = injector.get(Lexer);
    const lexerTree = injector.get(LexerTreeBuilder);
    const parser = injector.get(AstTreeBuilder);
    const interpreter = injector.get(Interpreter);
    const runtime = injector.get(IFormulaRuntimeService);

    return (databaseRow, criteriaRow, criteriaColumn) => {
        const source = criterionSource.get(criteriaRow * criteriaWidth + criteriaColumn);
        if (!source) {
            return;
        }
        const nodes = lexerTree.sequenceNodesBuilder(source.f);
        if (!nodes) {
            return false;
        }
        const sourceOffsetY = source.y ?? 0;
        const translated = nodes.map((node) => {
            if (typeof node === 'string') {
                return node;
            }
            if (node.nodeType === sequenceNodeType.STRING) {
                return { ...node, token: `"${node.token.slice(1, -1).replace(/"/g, '""')}"` };
            }
            if (node.nodeType !== sequenceNodeType.REFERENCE) {
                return node;
            }
            const address = deserializeRangeWithSheetWithCache(node.token);
            const hasRelativeRow = address.range.rangeType === RANGE_TYPE.COLUMN ||
                !isAbsoluteRow(address.range.startAbsoluteRefType) || !isAbsoluteRow(address.range.endAbsoluteRefType);
            const refersToDatabase = hasRelativeRow && !address.unitId &&
                (address.sheetName ? unitId === databaseUnitId && address.sheetName.toLocaleLowerCase() === databaseSheetName.toLocaleLowerCase() : true);
            let range = translateRange(address.range, source.x ?? 0, sourceOffsetY + (refersToDatabase ? databaseRow - 1 : 0));
            let { sheetName } = address;
            if (refersToDatabase) {
                range = {
                    startRow: Math.max(Number.isNaN(range.startRow) ? 0 : range.startRow, databaseBounds.startRow + 1),
                    endRow: Math.min(Number.isNaN(range.endRow) ? MAX_ROW_COUNT - 1 : range.endRow, databaseBounds.endRow),
                    startColumn: Math.max(Number.isNaN(range.startColumn) ? 0 : range.startColumn, databaseBounds.startColumn),
                    endColumn: Math.min(Number.isNaN(range.endColumn) ? MAX_COLUMN_COUNT - 1 : range.endColumn, databaseBounds.endColumn),
                };
                if (range.startRow > range.endRow || range.startColumn > range.endColumn) {
                    return ErrorType.VALUE;
                }
                if (databaseSheetId !== sheetId || databaseUnitId !== unitId) {
                    sheetName = databaseSheetName;
                }
            }
            return {
                ...node,
                token: serializeRangeToRefString({
                    range,
                    sheetName,
                    unitId: refersToDatabase && databaseUnitId !== unitId ? databaseUnitId : address.unitId,
                }),
            };
        });
        const formula = `=${generateStringWithSequence(translated)}`;
        const oldUnitId = config.getExecuteUnitId() ?? runtime.currentUnitId;
        const oldSheetId = config.getExecuteSubUnitId() ?? runtime.currentSubUnitId;
        config.setExecuteUnitId(unitId);
        config.setExecuteSubUnitId(sheetId);
        try {
            return runtime.withCurrentCell(
                criteriaBounds.startRow + criteriaRow,
                criteriaBounds.startColumn + criteriaColumn,
                sheet.rowCount,
                sheet.columnCount,
                sheetId,
                unitId,
                () => {
                    const lexerNode = lexer.treeBuilder(formula, true, unitId);
                    if (!(lexerNode instanceof LexerNode)) {
                        return false;
                    }
                    const ast = parser.parse(lexerNode);
                    if (!ast || interpreter.checkAsyncNode(ast)) {
                        return false;
                    }
                    let value = interpreter.execute({ node: ast, refOffsetX: 0, refOffsetY: 0 });
                    collectAddressReferences(ast, collect);
                    if (value instanceof BaseReferenceObject) {
                        value = value.getCellByPosition();
                    }
                    if (value instanceof ArrayValueObject && value.getRowCount() === 1 && value.getColumnCount() === 1) {
                        const scalar = value.get(0, 0);
                        if (scalar == null) {
                            return false;
                        }
                        value = scalar;
                    }
                    if (value.isBoolean() || value.isNumber()) {
                        return Boolean(value.getValue());
                    }
                    return value.isString() && String(value.getValue()).toUpperCase() === 'TRUE';
                }
            );
        } finally {
            config.setExecuteUnitId(oldUnitId);
            config.setExecuteSubUnitId(oldSheetId);
        }
    };
}

export function databaseFunction(ctor: DatabaseConstructor): DatabaseConstructor {
    return class extends ctor {
        constructor(name: IFunctionNames, private readonly _injector?: IAccessor) {
            super(name);
        }

        override needsReferenceObject = true;
        private _addressDependencies: BaseReferenceObject[] | undefined;

        override isAddress(): boolean {
            return true;
        }

        override takeAddressDependencyReferences(): readonly BaseReferenceObject[] | undefined {
            const dependencies = this._addressDependencies;
            this._addressDependencies = undefined;
            return dependencies;
        }

        override calculate(database: FunctionVariantType, field: FunctionVariantType, criteria: FunctionVariantType): BaseValueObject {
            const dateSystem = this.getDateSystem();
            const dbValues = database instanceof BaseReferenceObject ? database.withDateSystem(dateSystem).toArrayValueObject() : database as BaseValueObject;
            const criteriaValues = criteria instanceof BaseReferenceObject ? criteria.withDateSystem(dateSystem).toArrayValueObject() : criteria as BaseValueObject;
            const originalField = field instanceof BaseReferenceObject ? field.withDateSystem(dateSystem).toArrayValueObject() : field;
            if (!(database instanceof BaseReferenceObject) || !(criteria instanceof BaseReferenceObject) ||
                !dbValues.isArray() || !criteriaValues.isArray()) {
                return super.calculateWithCriterion(dbValues, originalField, criteriaValues);
            }
            const dependencies = new Map<string, BaseReferenceObject>();
            const evaluator = this._injector && createCriterionEvaluator(
                this._injector,
                database,
                criteria,
                dbValues as ReturnType<BaseReferenceObject['toArrayValueObject']>,
                criteriaValues as ReturnType<BaseReferenceObject['toArrayValueObject']>,
                (reference) => {
                    const unitId = reference.getUnitId();
                    const sheetId = reference.getSheetId();
                    const range = reference.getRangePosition();
                    const key = JSON.stringify([unitId, sheetId, range.startRow, range.endRow, range.startColumn, range.endColumn]);
                    if (!dependencies.has(key)) {
                        dependencies.set(key, new RangeReferenceObject(range, sheetId, unitId));
                    }
                }
            );
            const result = super.calculateWithCriterion(dbValues, originalField, criteriaValues, evaluator);
            this._addressDependencies = evaluator ? [...dependencies.values()] : undefined;
            return result;
        }
    };
}
