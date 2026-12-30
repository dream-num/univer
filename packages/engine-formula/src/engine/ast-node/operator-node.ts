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

import type { Ctor } from '@univerjs/core';
import { DateSystem } from '@univerjs/core';
import type { compareToken } from '../../basics/token';
import type { BaseFunction } from '../../functions/base-function';
import type { Compare } from '../../functions/meta/compare';
import type { FunctionVariantType } from '../reference-object/base-reference-object';
import type { ArrayValueObject } from '../value-object/array-value-object';
import type { BaseValueObject } from '../value-object/base-value-object';
import { ErrorType } from '../../basics/error-type';
import { OPERATOR_TOKEN_COMPARE_SET, OPERATOR_TOKEN_SET, operatorToken } from '../../basics/token';
import { FUNCTION_NAMES_MATH } from '../../functions/math/function-names';
import { FUNCTION_NAMES_META } from '../../functions/meta/function-names';
import { FUNCTION_NAMES_TEXT } from '../../functions/text/function-names';
import { IFunctionService } from '../../services/function.service';
import { IFormulaRuntimeService } from '../../services/runtime.service';
import { LexerNode } from '../analysis/lexer-node';
import { BaseReferenceObject } from '../reference-object/base-reference-object';
import { MultiAreaArrayMode, MultiAreaReferenceObject } from '../reference-object/multi-area-reference-object';
import { RangeReferenceObject } from '../reference-object/range-reference-object';
import { copyReferenceContext } from '../utils/three-dimensional-reference';
import { arithmeticOperandError, ErrorValueObject } from '../value-object/base-value-object';
import { NullValueObject } from '../value-object/primitive-object';
import { BaseAstNode, ErrorNode } from './base-ast-node';
import { BaseAstNodeFactory, DEFAULT_AST_NODE_FACTORY_Z_INDEX } from './base-ast-node-factory';
import { NODE_ORDER_MAP, NodeType } from './node-type';

const NUMERIC_OPERATORS = new Set<string>([
    operatorToken.PLUS,
    operatorToken.MINUS,
    operatorToken.MULTIPLY,
    operatorToken.DIVIDED,
    operatorToken.POWER,
]);

class ReferenceIntersectionNode extends BaseAstNode {
    override get nodeType() {
        return NodeType.OPERATOR;
    }

    override execute(): void {
        const [left, right] = this.getChildren().map((child) => child.getValue());
        if (left?.isError() || right?.isError()) {
            this.setValue((left?.isError() ? left : right)!);
            return;
        }
        if (!(left instanceof BaseReferenceObject) || !(right instanceof BaseReferenceObject)) {
            this.setValue(ErrorValueObject.create(ErrorType.VALUE));
            return;
        }

        const areas = (reference: BaseReferenceObject) => reference instanceof MultiAreaReferenceObject
            ? reference.getAreas().flat().filter((area): area is BaseReferenceObject => area instanceof BaseReferenceObject)
            : [reference];
        const rightAreas = areas(right);
        const intersections: BaseReferenceObject[] = [];
        for (const first of areas(left)) {
            const a = first.getRangePosition();
            for (const second of rightAreas) {
                if (first.getUnitId() !== second.getUnitId() || first.getSheetId() !== second.getSheetId()) {
                    continue;
                }
                const b = second.getRangePosition();
                const range = {
                    startRow: Math.max(a.startRow, b.startRow),
                    endRow: Math.min(a.endRow, b.endRow),
                    startColumn: Math.max(a.startColumn, b.startColumn),
                    endColumn: Math.min(a.endColumn, b.endColumn),
                };
                if (range.startRow <= range.endRow && range.startColumn <= range.endColumn) {
                    const result = new RangeReferenceObject(range, first.getSheetId(), first.getUnitId());
                    copyReferenceContext(first, result);
                    result.setForcedSheetName(first.getForcedSheetName());
                    result.setRefOffset(0, 0);
                    intersections.push(result);
                }
            }
        }
        if (intersections.length === 0) {
            this.setValue(ErrorValueObject.create(ErrorType.NULL));
        } else if (intersections.length === 1) {
            this.setValue(intersections[0]);
        } else {
            this.setValue(new MultiAreaReferenceObject('', [intersections], MultiAreaArrayMode.STACK_AREAS));
        }
    }
}

interface IFormulaResultOperator extends BaseFunction {
    calculateAtFormulaRoot?(left: BaseValueObject, right: BaseValueObject): BaseValueObject;
}

export class OperatorNode extends BaseAstNode {
    private declare _isFormulaResultOperator?: true;

    constructor(
        operatorString: string,
        private _functionExecutor: IFormulaResultOperator,
        private _runtimeService: IFormulaRuntimeService
    ) {
        super(operatorString);
    }

    override get nodeType() {
        return NodeType.OPERATOR;
    }

    usesExecutor(implementation: Ctor<BaseFunction>) {
        return !this._functionExecutor.isCustom() && this._functionExecutor.constructor === implementation;
    }

    setFormulaResultOperator() {
        if (this._functionExecutor.calculateAtFormulaRoot) {
            this._isFormulaResultOperator = true;
        }
    }

    override execute(dateSystem: DateSystem = DateSystem.Date1900, readRegion?: () => string) {
        const children = this.getChildren();
        if (this._functionExecutor.name === FUNCTION_NAMES_META.COMPARE) {
            (this._functionExecutor as Compare).setCompareType(this.getToken() as compareToken);
        }

        const child1 = children[0];
        const child2 = children[1];

        let object1 = child1?.getValue();
        let object2 = child2?.getValue();

        const token = this.getToken();

        if ((object1 == null || object2 == null) && token !== operatorToken.MINUS && token !== operatorToken.PLUS) {
            this.setValue(ErrorValueObject.create(ErrorType.VALUE));
            return;
        }

        if (object1 == null) {
            object1 = NullValueObject.create();
        }

        if (object2 == null) {
            object2 = NullValueObject.create();
        }

        if (object1.isReferenceObject()) {
            object1 = this._referenceToOperatorValue(object1 as BaseReferenceObject);
        }

        if (object2.isReferenceObject()) {
            object2 = this._referenceToOperatorValue(object2 as BaseReferenceObject);
        }

        object1 = object1.withDateSystem(dateSystem, readRegion);
        object2 = object2.withDateSystem(dateSystem, readRegion);
        let result: FunctionVariantType;
        if (object1.isError() && object2.isArray()) {
            result = (object2 as ArrayValueObject).mapValue(() => object1 as BaseValueObject);
        } else if (object2.isError() && NUMERIC_OPERATORS.has(token)) {
            const error = object2 as BaseValueObject;
            result = object1.isArray()
                ? (object1 as ArrayValueObject).mapValue((value) => value.isError() ? value : arithmeticOperandError(value) ?? error)
                : object1.isError() ? object1 : arithmeticOperandError(object1 as BaseValueObject) ?? error;
        } else if (object2.isError() && object1.isArray()) {
            result = (object1 as ArrayValueObject).mapValue((value) => value?.isError() ? value : object2 as BaseValueObject);
        } else {
            result = this._calculateOperator(object1 as BaseValueObject, object2 as BaseValueObject);
        }
        if (result.isError() && object1.isArray() !== object2.isArray()) {
            const error = result as BaseValueObject;
            const array = (object1.isArray() ? object1 : object2) as ArrayValueObject;
            result = array.mapValue((value) => value?.isError() ? value : error);
        }

        this._setEmbeddedArrayFormulaToResult(result);

        this.setValue(result.withDateSystem(dateSystem, readRegion));
    }

    private _calculateOperator(left: BaseValueObject, right: BaseValueObject): FunctionVariantType {
        return this._isFormulaResultOperator
            ? this._functionExecutor.calculateAtFormulaRoot!(left, right)
            : this._functionExecutor.calculate(left, right) as FunctionVariantType;
    }

    private _referenceToOperatorValue(reference: BaseReferenceObject): BaseValueObject {
        if (reference instanceof MultiAreaReferenceObject && reference.isArrayOfReferences()) {
            return reference.toReferenceErrorGrid();
        }
        const array = reference.toArrayValueObject();
        if (array.getRowCount() === 1 && array.getColumnCount() === 1) {
            return array.get(0, 0) as BaseValueObject;
        }

        return array;
    }

    /**
     * If it contains an array formula, set the current cell to the cache and send itself as a ref outward
     */
    private _setEmbeddedArrayFormulaToResult(result: FunctionVariantType) {
        if (!result.isArray()) {
            return;
        }

        const rowCount = (result as ArrayValueObject).getRowCount();
        const colCount = (result as ArrayValueObject).getColumnCount();

        if (rowCount <= 1 && colCount <= 1) {
            return;
        }

        this._runtimeService.setUnitArrayFormulaEmbeddedMap();
    }
}

export class OperatorNodeFactory extends BaseAstNodeFactory {
    constructor(
        @IFunctionService private readonly _functionService: IFunctionService,
        @IFormulaRuntimeService private readonly _runtimeService: IFormulaRuntimeService
    ) {
        super();
    }

    override get zIndex() {
        return NODE_ORDER_MAP.get(NodeType.OPERATOR) || DEFAULT_AST_NODE_FACTORY_Z_INDEX;
    }

    override create(param: string): BaseAstNode {
        if (param === operatorToken.INTERSECTION) {
            return new ReferenceIntersectionNode(param);
        }
        let functionName = '';
        const tokenTrim = param;
        if (tokenTrim === operatorToken.PLUS) {
            functionName = FUNCTION_NAMES_META.PLUS;
        } else if (tokenTrim === operatorToken.MINUS) {
            functionName = FUNCTION_NAMES_META.MINUS;
        } else if (tokenTrim === operatorToken.MULTIPLY) {
            functionName = FUNCTION_NAMES_META.MULTIPLY;
        } else if (tokenTrim === operatorToken.DIVIDED) {
            functionName = FUNCTION_NAMES_META.DIVIDED;
        } else if (tokenTrim === operatorToken.CONCATENATE) {
            functionName = FUNCTION_NAMES_TEXT.CONCATENATE;
        } else if (tokenTrim === operatorToken.POWER) {
            functionName = FUNCTION_NAMES_MATH.POWER;
        } else if (OPERATOR_TOKEN_COMPARE_SET.has(tokenTrim)) {
            functionName = FUNCTION_NAMES_META.COMPARE;
        }

        const functionExecutor = this._functionService.getExecutor(functionName);
        if (!functionExecutor) {
            console.error(`No function ${param}`);
            return ErrorNode.create(ErrorType.NAME);
        }
        return new OperatorNode(tokenTrim, functionExecutor, this._runtimeService);
    }

    override checkAndCreateNodeType(param: LexerNode | string) {
        if (param instanceof LexerNode) {
            return;
        }
        if (param === operatorToken.INTERSECTION) {
            return this.create(param);
        }
        const tokenTrim = param.trim();

        if (tokenTrim.charAt(0) === '"' && tokenTrim.charAt(tokenTrim.length - 1) === '"') {
            return;
        }

        if (OPERATOR_TOKEN_SET.has(tokenTrim)) {
            return this.create(tokenTrim);
        }
    }
}
