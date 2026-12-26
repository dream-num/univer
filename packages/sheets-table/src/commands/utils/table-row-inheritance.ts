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

import type { IAccessor, ICellData, IMutationInfo, IRange, IUndoRedoCommandInfos, Worksheet } from '@univerjs/core';
import type { ISetCellsNumfmt, ISheetLocationBase } from '@univerjs/sheets';
import { Direction, FormulaType, IPermissionService, isFormulaId, Tools } from '@univerjs/core';
import {
    BooleanValue,
    DEFAULT_TOKEN_TYPE_PARAMETER,
    DEFAULT_TOKEN_TYPE_ROOT,
    ErrorType,
    FormulaDataModel,
    FUNCTION_NAMES_DATE,
    FUNCTION_NAMES_INFORMATION,
    FUNCTION_NAMES_LOGICAL,
    FUNCTION_NAMES_MATH,
    FUNCTION_NAMES_STATISTICAL,
    FUNCTION_NAMES_TEXT,
    isReferenceStringWithEffectiveColumn,
    LexerNode,
    LexerTreeBuilder,
    matchToken,
    OPERATOR_TOKEN_SET,
} from '@univerjs/engine-formula';
import {
    AUTO_FILL_APPLY_TYPE,
    factorySetNumfmtUndoMutation,
    IAutoFillService,
    SetNumfmtMutation,
    SetRangeValuesMutation,
    transformCellsToRange,
    WorksheetSetCellStylePermission,
    WorksheetSetCellValuePermission,
} from '@univerjs/sheets';
import type { Table } from '../../models/table';
import { normalizeCalculatedColumnFormula } from './calculated-column';

/** Identifies native writes belonging to the same automatic row expansion. */
export interface ITableRowInheritance {
    tableId: string;
    editId: string;
    /** Only formula writes replace cell content. Columns without a prior value are blank. */
    before?: Record<number, Pick<ICellData, 'v' | 't' | 'p' | 'f' | 'si'>>;
}

function inferFormula(sheet: Worksheet, col: number, source: IRange, model: FormulaDataModel, lexer: LexerTreeBuilder) {
    // A lone formula without a column definition does not establish a pattern.
    if (source.startRow >= source.endRow) return;
    let anchor: string | undefined;
    for (let row = source.startRow; row <= source.endRow; row++) {
        const cell = sheet.getCellRaw(row, col);
        if (!cell || cell.ref || cell.ft === FormulaType.ARRAY || cell.ft === FormulaType.DATA_TABLE) return;
        const formula = cell.f || (isFormulaId(cell.si) && model.getFormulaStringByCell(row, col, sheet.getSheetId(), sheet.getUnitId()));
        if (!formula || !formula.startsWith('=') || formula.includes(ErrorType.REF)) return;
        if (!anchor) {
            anchor = formula;
        } else if (lexer.moveFormulaRefOffset(anchor, 0, row - source.startRow) !== formula) {
            return;
        }
    }
    return anchor;
}

function getNumberFormat(sheet: Worksheet, col: number, source: IRange) {
    let pattern: string | undefined;
    for (let row = source.startRow; row <= source.endRow; row++) {
        const current = sheet.getComposedCellStyleByCellData(row, col, sheet.getCellRaw(row, col)).n?.pattern;
        if (!current || (pattern && current !== pattern)) return;
        pattern = current;
    }
    return pattern;
}

// An automatic write may only occupy one cell. Ranges are safe under scalar reductions,
// while pointwise functions require scalar arguments. Unknown return shapes are skipped.
const reductions = new Set<string>([
    FUNCTION_NAMES_MATH.SUM,
    FUNCTION_NAMES_MATH.PRODUCT,
    FUNCTION_NAMES_MATH.SUMPRODUCT,
    FUNCTION_NAMES_STATISTICAL.MIN,
    FUNCTION_NAMES_STATISTICAL.MAX,
    FUNCTION_NAMES_STATISTICAL.AVERAGE,
    FUNCTION_NAMES_STATISTICAL.COUNT,
    FUNCTION_NAMES_STATISTICAL.COUNTA,
    FUNCTION_NAMES_STATISTICAL.MEDIAN,
    FUNCTION_NAMES_LOGICAL.AND,
    FUNCTION_NAMES_LOGICAL.OR,
    FUNCTION_NAMES_TEXT.CONCAT,
]);
const scalarFunctions = new Set<string>([
    FUNCTION_NAMES_DATE.DATE,
    FUNCTION_NAMES_DATE.YEAR,
    FUNCTION_NAMES_DATE.MONTH,
    FUNCTION_NAMES_DATE.DAY,
    FUNCTION_NAMES_DATE.NOW,
    FUNCTION_NAMES_DATE.TODAY,
    FUNCTION_NAMES_INFORMATION.ISBLANK,
    FUNCTION_NAMES_INFORMATION.ISERROR,
    FUNCTION_NAMES_INFORMATION.ISNUMBER,
    FUNCTION_NAMES_LOGICAL.IF,
    FUNCTION_NAMES_LOGICAL.IFERROR,
    FUNCTION_NAMES_LOGICAL.IFNA,
    FUNCTION_NAMES_LOGICAL.NOT,
    FUNCTION_NAMES_LOGICAL.TRUE,
    FUNCTION_NAMES_LOGICAL.FALSE,
    FUNCTION_NAMES_MATH.ABS,
    FUNCTION_NAMES_MATH.INT,
    FUNCTION_NAMES_MATH.MOD,
    FUNCTION_NAMES_MATH.POWER,
    FUNCTION_NAMES_MATH.ROUND,
    FUNCTION_NAMES_MATH.ROUNDUP,
    FUNCTION_NAMES_MATH.ROUNDDOWN,
    FUNCTION_NAMES_MATH.SQRT,
    FUNCTION_NAMES_TEXT.TEXT,
    FUNCTION_NAMES_TEXT.LEFT,
    FUNCTION_NAMES_TEXT.RIGHT,
    FUNCTION_NAMES_TEXT.LEN,
    FUNCTION_NAMES_TEXT.LOWER,
    FUNCTION_NAMES_TEXT.UPPER,
    FUNCTION_NAMES_TEXT.TRIM,
]);

function isScalar(node: LexerNode | string): boolean {
    if (typeof node === 'string') {
        const token = node.trim();
        return OPERATOR_TOKEN_SET.has(token) || Tools.isStringNumber(token)
            || token.startsWith(matchToken.DOUBLE_QUOTATION)
            || token === BooleanValue.TRUE || token === BooleanValue.FALSE
            || /\[\[#This Row\],\[[^\]]+\]\]$/i.test(token)
            || (!token.includes(matchToken.COLON) && isReferenceStringWithEffectiveColumn(token));
    }

    const name = node.getToken().trim().toUpperCase();
    if (reductions.has(name)) return true;
    if (name !== DEFAULT_TOKEN_TYPE_ROOT && name !== DEFAULT_TOKEN_TYPE_PARAMETER
        && name !== '%' && !scalarFunctions.has(name)) {
        return false;
    }
    return node.getChildren().every(isScalar);
}

function canFillFormula(lexer: LexerTreeBuilder, formula: string) {
    if (formula.length < 2 || formula.includes(ErrorType.REF)) return false;
    const root = lexer.treeBuilder(formula);
    return root instanceof LexerNode && root.getChildren().length > 0 && isScalar(root);
}

// Keep styles and custom metadata independent of formula undo, including after recalculation.
function snapshotContent(sheet: Worksheet, row: number, col: number): ICellData {
    const cell = sheet.getCellRaw(row, col);
    return {
        f: cell?.f ?? null,
        v: cell?.v ?? null,
        t: cell?.t ?? null,
        p: Tools.deepClone(cell?.p ?? null),
        si: cell?.si ?? null,
    };
}

interface IInheritanceSource {
    formulas: Map<number, string>;
    patterns: Map<number, string>;
}

/** Resolve each column once, before any of the new rows exist. */
export function getInheritanceSource(
    accessor: IAccessor,
    table: Table,
    sheet: Worksheet,
    changed: ReadonlySet<number> = new Set()
): IInheritanceSource {
    const source = table.getTableFilterRange();
    const lexer = accessor.get(LexerTreeBuilder);
    const model = accessor.get(FormulaDataModel);
    const formulas = new Map<number, string>();
    const patterns = new Map<number, string>();
    for (let col = source.startColumn; col <= source.endColumn; col++) {
        const column = table.getTableColumnByIndex(col - source.startColumn);
        const pattern = column?.style?.n?.pattern || getNumberFormat(sheet, col, source);
        if (pattern) patterns.set(col, pattern);
        if (!column || column.formulaIsArray) continue;
        const stored = column.formula?.trim();
        const anchor = stored
            ? normalizeCalculatedColumnFormula(stored, table.getDisplayName())
            : !changed.has(col) && inferFormula(sheet, col, source, model, lexer);
        if (anchor && canFillFormula(lexer, anchor)) formulas.set(col, anchor);
    }
    return { formulas, patterns };
}

function prepareFormulas(
    accessor: IAccessor,
    table: Table,
    sheet: Worksheet,
    edit: ISheetLocationBase,
    owner: ITableRowInheritance,
    formulas: Map<number, string>,
    isWritten: (col: number) => boolean
) {
    const { unitId, subUnitId, row } = edit;
    const source = table.getTableFilterRange();
    const lexer = accessor.get(LexerTreeBuilder);
    const cells: Record<number, ICellData> = {};
    const before: Record<number, ICellData> = {};
    const cols: number[] = [];
    for (const [col, anchor] of formulas) {
        if (isWritten(col)) continue;
        const f = lexer.moveFormulaRefOffset(anchor, 0, row - source.startRow);
        if (!f || f.includes(ErrorType.REF)) continue;
        before[col] = snapshotContent(sheet, row, col);
        cells[col] = { f, v: null, t: null, p: null, si: null };
        cols.push(col);
    }
    if (!cols.length) return;
    const params = { unitId, subUnitId, cellValue: { [row]: cells } };
    // Check references at the destination, using the same preflight as a downward formula fill.
    const location = { unitId, subUnitId, source: { rows: [source.startRow], cols }, target: { rows: [row], cols } };
    for (const hook of accessor.get(IAutoFillService).getAllHooks()) {
        if (hook.onValidateFillData && !hook.disable?.(location, Direction.DOWN, AUTO_FILL_APPLY_TYPE.NO_FORMAT)) {
            hook.onValidateFillData(location, Direction.DOWN, AUTO_FILL_APPLY_TYPE.NO_FORMAT, params.cellValue);
        }
    }
    return {
        redo: { id: SetRangeValuesMutation.id, params: { ...params, tableRow: { ...owner, before } } },
        undo: { id: SetRangeValuesMutation.id, params: { unitId, subUnitId, cellValue: { [row]: before } } },
    };
}

export function getRowInheritanceMutations(
    accessor: IAccessor,
    table: Table,
    sheet: Worksheet,
    edit: ISheetLocationBase,
    tableRow: ITableRowInheritance,
    source: IInheritanceSource,
    isWritten: (col: number) => boolean,
    hasFormat: (col: number) => boolean
): IUndoRedoCommandInfos {
    const { unitId, subUnitId, row } = edit;
    const redos: IMutationInfo[] = [];
    const undos: IMutationInfo[] = [];
    const permissions = accessor.get(IPermissionService);
    if (permissions.getPermissionPoint(new WorksheetSetCellValuePermission(unitId, subUnitId).id)?.value) {
        const formulas = prepareFormulas(accessor, table, sheet, edit, tableRow, source.formulas, isWritten);
        if (formulas) {
            redos.push(formulas.redo);
            undos.push(formulas.undo);
        }
    }
    if (permissions.getPermissionPoint(new WorksheetSetCellStylePermission(unitId, subUnitId).id)?.value) {
        const formats: ISetCellsNumfmt = [];
        for (const [col, pattern] of source.patterns) {
            if (hasFormat(col) || sheet.getComposedCellStyleByCellData(row, col, sheet.getCellRaw(row, col)).n) continue;
            formats.push({ row, col, pattern });
        }
        if (formats.length) {
            const params = transformCellsToRange(unitId, subUnitId, formats);
            redos.push({ id: SetNumfmtMutation.id, params: { ...params, tableRow } });
            undos.unshift(...factorySetNumfmtUndoMutation(accessor, params));
        }
    }
    return { redos, undos };
}
