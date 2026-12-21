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

import type { IAccessor, ICellData, IObjectMatrixPrimitiveType, IRange, Nullable, Worksheet } from '@univerjs/core';
import { IPermissionService, isFormulaId, isFormulaString, Rectangle } from '@univerjs/core';
import { deserializeRangeWithSheet } from '@univerjs/engine-formula';
import { RangeProtectionRuleModel } from '../../../models/range-protection-rule.model';
import { RangeProtectionPermissionEditPoint } from '../../../services/permission/permission-point/range/edit';

function isCellCoveredByReadonlyRules(row: number, col: number, readonlyRanges: IRange[]): boolean {
    for (let i = 0; i < readonlyRanges.length; i++) {
        const range = readonlyRanges[i];
        if (row >= range.startRow && row <= range.endRow && col >= range.startColumn && col <= range.endColumn) {
            return true;
        }
    }
    return false;
}

function getReadonlyProtectionRanges(
    accessor: IAccessor,
    unitId: string,
    subUnitId: string,
    targetRange: IRange
): IRange[] {
    if (!accessor.has(RangeProtectionRuleModel) || !accessor.has(IPermissionService)) {
        return [];
    }

    const rules = accessor.get(RangeProtectionRuleModel).getSubunitRuleList(unitId, subUnitId);
    if (!rules.length) {
        return [];
    }

    const permissionService = accessor.get(IPermissionService);
    const readonlyRanges: IRange[] = [];
    for (let i = 0; i < rules.length; i++) {
        const rule = rules[i];
        const intersecting = rule.ranges.filter((ruleRange) => Rectangle.intersects(ruleRange, targetRange));
        if (!intersecting.length) {
            continue;
        }
        const permission = permissionService.getPermissionPoint(
            new RangeProtectionPermissionEditPoint(unitId, subUnitId, rule.permissionId).id
        );
        if (!permission?.value) {
            readonlyRanges.push(...intersecting);
        }
    }
    return readonlyRanges;
}

function parseMultiCellArrayRef(ref: string): IRange | null {
    const { range } = deserializeRangeWithSheet(ref);
    const valid =
        Number.isFinite(range.startRow) &&
        Number.isFinite(range.startColumn) &&
        Number.isFinite(range.endRow) &&
        Number.isFinite(range.endColumn) &&
        range.startRow >= 0 &&
        range.startColumn >= 0 &&
        range.endRow >= range.startRow &&
        range.endColumn >= range.startColumn;
    if (!valid || (range.startRow === range.endRow && range.startColumn === range.endColumn)) {
        return null;
    }
    return range;
}

function isAnchorFormulaClearedOrReplaced(anchor: ICellData, newCell: Nullable<ICellData>): boolean {
    if (newCell === null) {
        return true;
    }
    if (!newCell) {
        return false;
    }
    if ((newCell.f === null || newCell.f === '') && !isFormulaId(newCell.si)) {
        return true;
    }
    return newCell.f !== undefined && newCell.f !== anchor.f;
}

function isClearableSpillFollower(follower: Nullable<ICellData>, anchorRef: string): boolean {
    return (
        follower != null &&
        follower.ref === anchorRef &&
        !isFormulaString(follower.f) &&
        !isFormulaId(follower.si) &&
        follower.p == null
    );
}

function collectFollowersForAnchor(
    rawMatrix: IObjectMatrixPrimitiveType<Nullable<ICellData>>,
    cellValue: IObjectMatrixPrimitiveType<Nullable<ICellData>>,
    anchorRow: number,
    anchorCol: number,
    anchorRef: string,
    range: IRange,
    readonlyRanges: IRange[],
    seen: Set<string>,
    out: Array<{ row: number; col: number }>
): void {
    const matrixRowKeys = Object.keys(rawMatrix);
    for (let ri = 0; ri < matrixRowKeys.length; ri++) {
        const r = Number(matrixRowKeys[ri]);
        if (r < range.startRow || r > range.endRow) {
            continue;
        }
        const matrixRow = rawMatrix[r];
        if (!matrixRow) {
            continue;
        }
        const matrixColKeys = Object.keys(matrixRow);
        for (let ci = 0; ci < matrixColKeys.length; ci++) {
            const c = Number(matrixColKeys[ci]);
            if (c < range.startColumn || c > range.endColumn || (r === anchorRow && c === anchorCol)) {
                continue;
            }
            if (cellValue[r]?.[c] !== undefined) {
                continue;
            }
            if (!isClearableSpillFollower(matrixRow[c], anchorRef)) {
                continue;
            }
            if (readonlyRanges.length > 0 && isCellCoveredByReadonlyRules(r, c, readonlyRanges)) {
                continue;
            }
            const key = `${r}:${c}`;
            if (!seen.has(key)) {
                seen.add(key);
                out.push({ row: r, col: c });
            }
        }
    }
}

/**
 * When a user clears or replaces an array formula anchor cell that carries an imported
 * or persisted spill `ref`, append explicit value/ref cleanup patches for its cached
 * follower cells so they do not survive as orphaned static values.
 */
export function appendClearedArrayFormulaSpillCache(
    accessor: IAccessor,
    unitId: string,
    subUnitId: string,
    worksheet: Worksheet,
    cellValue: IObjectMatrixPrimitiveType<Nullable<ICellData>>
): void {
    const rawMatrix = worksheet.getCellMatrix().getMatrix();
    const followersToClear: Array<{ row: number; col: number }> = [];
    const seen = new Set<string>();

    const rowKeys = Object.keys(cellValue);
    for (let i = 0; i < rowKeys.length; i++) {
        const row = Number(rowKeys[i]);
        const rowData = cellValue[row];
        if (!rowData) {
            continue;
        }

        const colKeys = Object.keys(rowData);
        for (let j = 0; j < colKeys.length; j++) {
            const col = Number(colKeys[j]);
            const anchor = worksheet.getCellRaw(row, col);
            if (
                !anchor?.ref ||
                !isFormulaString(anchor.f) ||
                isFormulaId(anchor.si) ||
                !isAnchorFormulaClearedOrReplaced(anchor, rowData[col])
            ) {
                continue;
            }

            const range = parseMultiCellArrayRef(anchor.ref);
            if (!range || row !== range.startRow || col !== range.startColumn) {
                continue;
            }

            const readonlyRanges = getReadonlyProtectionRanges(accessor, unitId, subUnitId, range);
            collectFollowersForAnchor(rawMatrix, cellValue, row, col, anchor.ref, range, readonlyRanges, seen, followersToClear);
        }
    }

    for (let i = 0; i < followersToClear.length; i++) {
        const { row, col } = followersToClear[i];
        if (!cellValue[row]) {
            cellValue[row] = {};
        }
        cellValue[row][col] = { v: null, t: null, p: null, ref: null };
    }
}
