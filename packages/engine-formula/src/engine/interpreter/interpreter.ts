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

import type { DateSystem, Nullable } from '@univerjs/core';
import { Disposable } from '@univerjs/core';
import type { BaseAstNode } from '../ast-node/base-ast-node';
import type { LambdaNode } from '../ast-node/lambda-node';
import type { ReferenceNode } from '../ast-node/reference-node';
import type { BaseReferenceObject, FunctionVariantType } from '../reference-object/base-reference-object';
import type { IExecuteAstNodeData } from '../utils/ast-node-tool';
import type { PreCalculateNodeType } from '../utils/node-type';
import type { ArrayValueObject } from '../value-object/array-value-object';
import type { BaseValueObject } from '../value-object/base-value-object';
import { AstNodePromiseType } from '../../basics/common';
import { ErrorType } from '../../basics/error-type';
import { operatorToken } from '../../basics/token';
import { resolveSelectionArgument, selectionResult } from '../../functions/logical/excel-logical';
import { Ifna } from '../../functions/logical/ifna';
import { conditionValue, Ifs } from '../../functions/logical/ifs';
import { Switch, switchValuesEqual } from '../../functions/logical/switch';
import { Choose } from '../../functions/lookup/choose';
import { IFormulaCurrentConfigService } from '../../services/current-data.service';
import { IFormulaRuntimeService } from '../../services/runtime.service';
import { FunctionNode } from '../ast-node/function-node';
import { NodeType } from '../ast-node/node-type';
import { MultiAreaReferenceObject } from '../reference-object/multi-area-reference-object';
import { isExplicitDynamicArrayFormula } from '../utils/array-object';
import { ErrorValueObject } from '../value-object/base-value-object';
import { BooleanValueObject, NullValueObject } from '../value-object/primitive-object';

type InterpreterRuntimeService = Pick<
    IFormulaRuntimeService,
    'currentColumn' | 'currentRow' | 'currentUnitId' | 'currentSubUnitId' | 'isStopExecution' | 'getCalculationCache'
>;

export class Interpreter extends Disposable {
    constructor(
        @IFormulaRuntimeService private readonly _runtimeService: InterpreterRuntimeService,
        @IFormulaCurrentConfigService private readonly _currentConfigService: IFormulaCurrentConfigService
    ) {
        super();
    }

    private readonly _readRegion = (): string => this._currentConfigService.getCalculationRegion();

    async executeAsync(nodeData: IExecuteAstNodeData): Promise<FunctionVariantType> {
        // if (!this._interpreterCalculateProps) {
        //     return ErrorValueObject.create(ErrorType.ERROR);
        // }

        if (!nodeData || !nodeData.node) {
            return Promise.resolve(ErrorValueObject.create(ErrorType.VALUE));
        }

        const node = nodeData.node;
        const refOffsetX = nodeData.refOffsetX;
        const refOffsetY = nodeData.refOffsetY;

        await this._executeAsync(node, this.getDateSystem(), refOffsetX, refOffsetY);

        const value = node.getValue();

        if (value == null) {
            return Promise.resolve(ErrorValueObject.create(ErrorType.VALUE));
        }

        return Promise.resolve(value);
    }

    execute(nodeData: IExecuteAstNodeData): FunctionVariantType {
        // if (!this._interpreterCalculateProps) {
        //     return ErrorValueObject.create(ErrorType.ERROR);
        // }

        if (!nodeData || !nodeData.node) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const node = nodeData.node;
        const refOffsetX = nodeData.refOffsetX;
        const refOffsetY = nodeData.refOffsetY;

        this._execute(node, this.getDateSystem(), refOffsetX, refOffsetY);

        const value = node.getValue();

        if (value == null) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        return value;
    }

    executePreCalculateNode(node: PreCalculateNodeType) {
        node.execute(this.getDateSystem());
        return node.getValue();
    }

    checkAsyncNode(node: Nullable<BaseAstNode>) {
        if (node == null) {
            return false;
        }
        if (node.isAsync()) {
            return true;
        }
        const result: boolean[] = [];
        this._checkAsyncNode(node, result);

        for (let i = 0, len = result.length; i < len; i++) {
            const item = result[i];
            if (item === true) {
                return true;
            }
        }

        return false;
    }

    private _checkAsyncNode(node: BaseAstNode, resultList: boolean[]) {
        const children = node.getChildren();
        const childrenCount = children.length;
        for (let i = 0; i < childrenCount; i++) {
            const item = children[i];
            resultList.push(item.isAsync());
            this._checkAsyncNode(item, resultList);
        }
    }

    private async _executeAsync(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX = 0,
        refOffsetY = 0
    ): Promise<AstNodePromiseType> {
        if (this._runtimeService.isStopExecution()) {
            return Promise.resolve(AstNodePromiseType.ERROR);
        }
        if (await this._executeLazyFunctionAsync(node, dateSystem, refOffsetX, refOffsetY)) {
            return Promise.resolve(AstNodePromiseType.SUCCESS);
        }
        const children = node.getChildren();
        const childrenCount = children.length;
        for (let i = 0; i < childrenCount; i++) {
            const item = children[i];
            /**
             * If the lambda expression has no parameters, then do not execute further.
             */
            if (
                item.nodeType === NodeType.LAMBDA &&
                (item as LambdaNode).isEmptyParamFunction()
            ) {
                item.execute(dateSystem);
                continue;
            }
            await this._executeAsync(item, dateSystem, refOffsetX, refOffsetY);
        }

        if (node.nodeType === NodeType.REFERENCE) {
            (node as ReferenceNode).setRefOffset(refOffsetX, refOffsetY);
        }

        if (node.isAsync()) {
            await node.executeAsync(dateSystem, this._readRegion);
        } else {
            node.execute(dateSystem, this._readRegion);
        }

        this._intersectBoundReference(node);
        return Promise.resolve(AstNodePromiseType.SUCCESS);
    }

    private _execute(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX = 0,
        refOffsetY = 0
    ): AstNodePromiseType {
        if (this._runtimeService.isStopExecution()) {
            return AstNodePromiseType.ERROR;
        }
        if (this._executeLazyFunction(node, dateSystem, refOffsetX, refOffsetY)) {
            return AstNodePromiseType.SUCCESS;
        }
        const children = node.getChildren();
        const childrenCount = children.length;
        for (let i = 0; i < childrenCount; i++) {
            const item = children[i];
            /**
             * If the lambda expression has no parameters, then do not execute further.
             */
            if (
                item.nodeType === NodeType.LAMBDA &&
                (item as LambdaNode).isEmptyParamFunction()
            ) {
                item.execute(dateSystem);
                continue;
            }
            this._execute(item, dateSystem, refOffsetX, refOffsetY);
        }

        if (node.nodeType === NodeType.REFERENCE) {
            (node as ReferenceNode).setRefOffset(refOffsetX, refOffsetY);
        }

        node.execute(dateSystem, this._readRegion);
        this._intersectBoundReference(node);

        return AstNodePromiseType.SUCCESS;
    }

    private async _executeLazyFunctionAsync(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX: number,
        refOffsetY: number
    ): Promise<boolean> {
        if (node.nodeType !== NodeType.FUNCTION) {
            return false;
        }

        const token = node.getToken().toUpperCase();
        if (token === 'IF') {
            return await this._executeLazyIfAsync(node, dateSystem, refOffsetX, refOffsetY);
        }
        if (token === 'IFERROR') {
            return await this._executeLazyIfErrorAsync(node, dateSystem, refOffsetX, refOffsetY);
        }
        return false;
    }

    private _executeLazyFunction(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX: number,
        refOffsetY: number
    ): boolean {
        if (node.nodeType !== NodeType.FUNCTION) {
            return false;
        }

        const token = node.getToken().toUpperCase();
        if (token === 'IF') {
            return this._executeLazyIf(node, dateSystem, refOffsetX, refOffsetY);
        }
        if (token === 'IFERROR') {
            return this._executeLazyIfError(node, dateSystem, refOffsetX, refOffsetY);
        }
        if (token !== 'IFNA' && token !== 'CHOOSE' && token !== 'IFS' && token !== 'SWITCH') {
            return false;
        }
        if (!(node instanceof FunctionNode) || !this._runtimeService.getCalculationCache?.()?.probingArrayReads) {
            return false;
        }
        if (token === 'IFNA' && node.usesExecutor(Ifna)) {
            return this._executeLazyIfError(node, dateSystem, refOffsetX, refOffsetY, true);
        }
        if (token === 'CHOOSE' && node.usesExecutor(Choose)) {
            return this._executeCycleChoose(node, dateSystem, refOffsetX, refOffsetY);
        }
        if (!this._runtimeService.getCalculationCache?.()?.probingScalarBranches) {
            return false;
        }
        if ((token === 'IFS' && node.usesExecutor(Ifs)) || (token === 'SWITCH' && node.usesExecutor(Switch))) {
            return this._executeCycleSelection(node, dateSystem, refOffsetX, refOffsetY);
        }
        return false;
    }

    private _executeCycleSelection(node: FunctionNode, dateSystem: DateSystem, refOffsetX: number, refOffsetY: number): boolean {
        const children = node.getChildren();
        const isSwitch = node.usesExecutor(Switch);
        if (children.length < (isSwitch ? 3 : 2) || (!isSwitch && children.length % 2 !== 0)) {
            return false;
        }

        // Evaluate conditions in order. An unused result or a later condition
        // can read a dependent cell even though it cannot affect the result.
        const evaluate = (child: BaseAstNode) => {
            this._execute(child, dateSystem, refOffsetX, refOffsetY);
            const value = child.getValue();
            return value && resolveSelectionArgument(value);
        };
        let index = 0;
        let expression: Nullable<BaseValueObject>;
        if (isSwitch) {
            expression = this._unwrapCycleScalar(evaluate(children[index++]));
            if (!expression || expression.isArray()) {
                return false;
            }
            if (expression.isError()) {
                node.setValue(expression);
                return true;
            }
        }

        for (; index + 1 < children.length; index += 2) {
            const condition = this._unwrapCycleScalar(evaluate(children[index]));
            if (!condition || condition.isArray()) {
                return false;
            }
            if (condition.isError()) {
                node.setValue(condition);
                return true;
            }
            const match = expression ? switchValuesEqual(expression, condition) : conditionValue(condition);
            if (typeof match !== 'boolean') {
                node.setValue(match);
                return true;
            }
            if (match) {
                index++;
                break;
            }
        }
        const result = children[index] && evaluate(children[index]);
        node.setValue(result ? selectionResult(result) : ErrorValueObject.create(ErrorType.NA));
        return true;
    }

    private _unwrapCycleScalar(value: Nullable<BaseValueObject>): Nullable<BaseValueObject> {
        if (value?.isArray()) {
            const array = value as ArrayValueObject;
            if (array.getRowCount() === 1 && array.getColumnCount() === 1) {
                return array.getFirstCell();
            }
        }
        return value;
    }

    private _executeCycleChoose(node: FunctionNode, dateSystem: DateSystem, refOffsetX: number, refOffsetY: number): boolean {
        // During the cycle probe an eager SUM in a discarded branch would
        // report a read that does not contribute to the selected value.
        const children = node.getChildren();
        if (children.length < 2) {
            return false;
        }
        this._execute(children[0], dateSystem, refOffsetX, refOffsetY);
        const index = this._unwrapCycleScalar(this._toLazyIfErrorValue(children[0].getValue()));
        if (index == null || index.isArray()) {
            return false;
        }

        // An invalid scalar selects no branch. Falling back to eager evaluation
        // would make an unused argument look circular before IFERROR can run.
        const number = index.isError() ? index : index.convertToNumberObjectValue();
        if (number.isError()) {
            node.setValue(number);
            return true;
        }
        const position = Math.trunc(Number(number.getValue()));
        const selected = children[position];
        if (position < 1 || !selected) {
            node.setValue(ErrorValueObject.create(ErrorType.VALUE));
            return true;
        }
        this._execute(selected, dateSystem, refOffsetX, refOffsetY);
        node.setValue(selected.getValue() ?? ErrorValueObject.create(ErrorType.VALUE));
        return true;
    }

    private async _executeLazyIfAsync(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX: number,
        refOffsetY: number
    ): Promise<boolean> {
        const children = node.getChildren();
        if (children.length < 2 || children.length > 3) {
            return false;
        }

        await this._executeAsync(children[0], dateSystem, refOffsetX, refOffsetY);
        const condition = this._getLazyIfCondition(children[0].getValue());
        if (condition == null) {
            return false;
        }
        if (condition.isError()) {
            node.setValue(condition);
            return true;
        }

        const selected = condition.getValue() ? children[1] : children[2];
        if (selected == null) {
            node.setValue(BooleanValueObject.create(false));
            return true;
        }

        await this._executeAsync(selected, dateSystem, refOffsetX, refOffsetY);
        node.setValue(this._toLazyIfSelectedValue(selected.getValue(), node));
        return true;
    }

    private _executeLazyIf(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX: number,
        refOffsetY: number
    ): boolean {
        const children = node.getChildren();
        if (children.length < 2 || children.length > 3) {
            return false;
        }

        this._execute(children[0], dateSystem, refOffsetX, refOffsetY);
        const condition = this._getLazyIfCondition(children[0].getValue());
        if (condition == null) {
            return false;
        }
        if (condition.isError()) {
            node.setValue(condition);
            return true;
        }

        const selected = condition.getValue() ? children[1] : children[2];
        if (selected == null) {
            node.setValue(BooleanValueObject.create(false));
            return true;
        }

        this._execute(selected, dateSystem, refOffsetX, refOffsetY);
        node.setValue(this._toLazyIfSelectedValue(selected.getValue(), node));
        return true;
    }

    private _getLazyIfCondition(value: Nullable<FunctionVariantType>): BaseValueObject | undefined {
        if (value == null) {
            return;
        }
        let condition = value as BaseValueObject;
        if (value.isArray()) {
            // A synchronous cycle probe needs the selected branch even when a
            // scalar predicate such as ISNUMBER returns a one-cell array.
            if (!this._runtimeService.getCalculationCache?.()?.probingArrayReads) {
                return;
            }
            const scalar = this._unwrapCycleScalar(condition);
            if (scalar == null || scalar.isArray()) {
                return;
            }
            condition = scalar;
        } else if (value.isReferenceObject()) {
            const reference = value as BaseReferenceObject;
            if (reference.getRowCount() !== 1 || reference.getColumnCount() !== 1) return;
            condition = reference.getCellByPosition();
        }
        if (condition.isString()) {
            switch (String(condition.getValue()).trim().toUpperCase()) {
                case 'TRUE': return BooleanValueObject.create(true);
                case 'FALSE': return BooleanValueObject.create(false);
                default: return ErrorValueObject.create(ErrorType.VALUE);
            }
        }
        return condition;
    }

    private async _executeLazyIfErrorAsync(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX: number,
        refOffsetY: number
    ): Promise<boolean> {
        const children = node.getChildren();
        if (children.length !== 2) {
            return false;
        }

        await this._executeAsync(children[0], dateSystem, refOffsetX, refOffsetY);
        const rawValue = children[0].getValue();
        const value = this._toLazyIfErrorValue(rawValue);
        if (value == null || value.isArray()) {
            return false;
        }
        if (!value.isError()) {
            node.setValue(value);
            return true;
        }

        await this._executeAsync(children[1], dateSystem, refOffsetX, refOffsetY);
        node.setValue(children[1].getValue() ?? ErrorValueObject.create(ErrorType.VALUE));
        return true;
    }

    private _executeLazyIfError(
        node: BaseAstNode,
        dateSystem: DateSystem,
        refOffsetX: number,
        refOffsetY: number,
        onlyNA = false
    ): boolean {
        const children = node.getChildren();
        if (children.length !== 2) {
            return false;
        }

        this._execute(children[0], dateSystem, refOffsetX, refOffsetY);
        const rawValue = children[0].getValue();
        let value = this._toLazyIfErrorValue(rawValue);
        if (value?.isArray() && this._runtimeService.getCalculationCache?.()?.probingArrayReads) {
            value = this._unwrapCycleScalar(value);
        }
        if (value == null || value.isArray()) {
            return false;
        }
        if (!value.isError() || (onlyNA && value.getValue() !== ErrorType.NA)) {
            node.setValue(value);
            return true;
        }

        this._execute(children[1], dateSystem, refOffsetX, refOffsetY);
        node.setValue(children[1].getValue() ?? ErrorValueObject.create(ErrorType.VALUE));
        return true;
    }

    getDateSystem(): DateSystem {
        return this._currentConfigService.getDateSystem(this._runtimeService.currentUnitId);
    }

    private _toLazyIfErrorValue(value: Nullable<FunctionVariantType>): Nullable<BaseValueObject> {
        if (value == null) {
            return null;
        }

        if (value instanceof MultiAreaReferenceObject && value.isArrayOfReferences()) {
            return value.toReferenceErrorGrid();
        }
        if (!value.isReferenceObject()) {
            return value as BaseValueObject;
        }

        const reference = value as BaseReferenceObject;

        if (reference.getRowCount() !== 1 || reference.getColumnCount() !== 1) {
            return reference.toArrayValueObject();
        }

        const { startRow, startColumn } = reference.getRangePosition();
        return reference.isCellBlank(startRow, startColumn) ? NullValueObject.create() : reference.getCellByPosition();
    }

    private _toLazyIfSelectedValue(value: Nullable<FunctionVariantType>, node: BaseAstNode): FunctionVariantType {
        if (value == null) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        const preserveArray = this._preserveLazyIfSelectedReferenceArray(node);
        if (value.isReferenceObject()) {
            const reference = value as BaseReferenceObject;
            if (preserveArray || (reference.getRowCount() === 1 && reference.getColumnCount() === 1)) {
                return reference;
            }
            value = reference.getImplicitIntersectionValue(this._runtimeService.currentRow || 0, this._runtimeService.currentColumn || 0);
        }

        if (value.isArray() && !preserveArray) {
            value = this._implicitLazyIfArrayValue(value as ArrayValueObject);
        }

        if (!value.isArray()) {
            const baseValue = value as BaseValueObject;
            if (!baseValue.isNull()) return baseValue;
            if (baseValue instanceof NullValueObject && baseValue.isOmitted() && node instanceof FunctionNode) {
                return node.getOmittedIfBranchResult() ?? NullValueObject.create();
            }
            return NullValueObject.create();
        }

        return value;
    }

    private _preserveLazyIfSelectedReferenceArray(node: BaseAstNode): boolean {
        const { currentUnitId, currentSubUnitId, currentRow, currentColumn } = this._runtimeService;
        if (isExplicitDynamicArrayFormula(this._currentConfigService, currentUnitId, currentSubUnitId, currentRow, currentColumn)) {
            return true;
        }
        let child: BaseAstNode = node;
        let parent = child.getParent();

        let nested = false;
        while (parent != null) {
            if (parent.nodeType === NodeType.UNION || parent.getToken() === operatorToken.INTERSECTION) return true;
            if (parent instanceof FunctionNode) {
                if (!nested && parent.preservesLazyIfReferenceArray(child)) return true;
                if (!parent.preservesReferenceInRangeEndpoint(child) || nested) {
                    const context = parent.getNestedArgumentArrayContext(child, nested || node.nodeType === NodeType.LAMBDA_PARAMETER);
                    if (context === 'array') return true;
                    if (context === 'scalar') return false;
                    nested = true;
                }
            } else if (parent.nodeType === NodeType.LAMBDA) {
                // LET values and LAMBDA arguments remain references until the body consumes them.
                const children = parent.getChildren();
                if (children[children.length - 1] !== child) return true;
            }
            child = parent;
            parent = parent.getParent();
        }

        return false;
    }

    private _intersectBoundReference(node: BaseAstNode): void {
        if (node.nodeType !== NodeType.LAMBDA_PARAMETER) return;
        const value = node.getValue();
        if (!value?.isReferenceObject()) return;
        const reference = value as BaseReferenceObject;
        if ((reference.getRowCount() > 1 || reference.getColumnCount() > 1) && !this._preserveLazyIfSelectedReferenceArray(node)) {
            node.setValue(reference.getImplicitIntersectionValue(this._runtimeService.currentRow || 0, this._runtimeService.currentColumn || 0));
        }
    }

    private _implicitLazyIfArrayValue(array: ArrayValueObject): FunctionVariantType {
        if (
            array.getUnitId() === '' ||
            array.getSheetId() === '' ||
            array.getCurrentRow() < 0 ||
            array.getCurrentColumn() < 0
        ) {
            return array;
        }

        const startRow = array.getCurrentRow();
        const startColumn = array.getCurrentColumn();
        const rowCount = array.getRowCount();
        const columnCount = array.getColumnCount();
        const currentRow = this._runtimeService.currentRow || 0;
        const currentColumn = this._runtimeService.currentColumn || 0;

        let rowIndex = -1;
        let columnIndex = -1;
        if (rowCount === 1 && columnCount === 1) {
            rowIndex = 0;
            columnIndex = 0;
        } else if (rowCount === 1) {
            rowIndex = 0;
            columnIndex = currentColumn - startColumn;
        } else if (columnCount === 1) {
            rowIndex = currentRow - startRow;
            columnIndex = 0;
        } else {
            rowIndex = currentRow - startRow;
            columnIndex = currentColumn - startColumn;
        }

        if (rowIndex < 0 || rowIndex >= rowCount || columnIndex < 0 || columnIndex >= columnCount) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }

        return (array.get(rowIndex, columnIndex) as BaseValueObject) || ErrorValueObject.create(ErrorType.VALUE);
    }
}
