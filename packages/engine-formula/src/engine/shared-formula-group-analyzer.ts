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
import type { IFormulaData, IFormulaDataItem } from '../basics/common';

const GROUP_ID_SEPARATOR = '\0';
const DEFAULT_MIN_SHARED_GROUP_SIZE = 32;

export type SharedFormulaFallbackReason =
    | 'small-group'
    | 'non-rectangular-fill-range'
    | 'missing-anchor-formula'
    | 'ambiguous-anchor-formula'
    | 'unsupported-dynamic-reference'
    | 'volatile-function'
    | 'self-overlap'
    | 'array-formula'
    | 'spill-formula'
    | 'external-reference'
    | 'unsupported-range-pattern';

export interface ISharedFormulaAnalyzerConfig {
    minSharedGroupSize?: number;
}

export interface ISharedFormulaCellAddress {
    unitId: string;
    sheetId: string;
    row: number;
    col: number;
}

export interface ISharedFormulaGroupSummary {
    groupId: string;
    unitId: string;
    sheetId: string;
    si: string;
    anchor?: ISharedFormulaCellAddress;
    fillRange?: IUnitRange;
    width: number;
    height: number;
    size: number;
    virtualFormulaCount: number;
    mode: 'candidate' | 'expanded';
    fallbackReason?: SharedFormulaFallbackReason;
}

export interface ISharedFormulaCompressionMetrics {
    totalFormulaNodes: number;
    totalSharedFormulaGroups: number;
    compressedSharedFormulaGroups: number;
    compressibleSharedFormulaGroups: number;
    expandedSharedFormulaGroups: number;
    totalVirtualFormulaNodesInCompressedGroups: number;
    totalVirtualFormulaNodesInCompressibleGroups: number;
    skippedExpandedDependencyRegistrationCount: number;
    sharedPatternCount: number;
    sharedSourceCoverageEntryCount: number;
    fallbackReasonCounts: Partial<Record<SharedFormulaFallbackReason, number>>;
}

export interface ISharedFormulaAnalysisResult {
    groups: ISharedFormulaGroupSummary[];
    metrics: ISharedFormulaCompressionMetrics;
}

interface ICollectedSharedFormulaMember {
    row: number;
    col: number;
    item: IFormulaDataItem;
}

interface ICollectedSharedFormulaGroup {
    groupId: string;
    unitId: string;
    sheetId: string;
    si: string;
    members: ICollectedSharedFormulaMember[];
}

interface ISharedFormulaGroupScanSummary {
    minRow: number;
    maxRow: number;
    minCol: number;
    maxCol: number;
    anchorCount: number;
    anchor?: ICollectedSharedFormulaMember;
}

export function createEmptySharedFormulaCompressionMetrics(): ISharedFormulaCompressionMetrics {
    return {
        totalFormulaNodes: 0,
        totalSharedFormulaGroups: 0,
        compressedSharedFormulaGroups: 0,
        compressibleSharedFormulaGroups: 0,
        expandedSharedFormulaGroups: 0,
        totalVirtualFormulaNodesInCompressedGroups: 0,
        totalVirtualFormulaNodesInCompressibleGroups: 0,
        skippedExpandedDependencyRegistrationCount: 0,
        sharedPatternCount: 0,
        sharedSourceCoverageEntryCount: 0,
        fallbackReasonCounts: {},
    };
}

export function analyzeSharedFormulaGroups(
    formulaData: IFormulaData,
    config: ISharedFormulaAnalyzerConfig = {}
): ISharedFormulaAnalysisResult {
    const minSharedGroupSize = config.minSharedGroupSize ?? DEFAULT_MIN_SHARED_GROUP_SIZE;
    const metrics = createEmptySharedFormulaCompressionMetrics();
    const collectedGroups = collectSharedFormulaGroups(formulaData, metrics);
    const groups: ISharedFormulaGroupSummary[] = [];

    collectedGroups.forEach((group) => {
        const summary = summarizeSharedFormulaGroup(group, minSharedGroupSize);
        groups.push(summary);

        metrics.totalSharedFormulaGroups++;

        if (summary.mode === 'candidate') {
            metrics.compressibleSharedFormulaGroups++;
            metrics.totalVirtualFormulaNodesInCompressibleGroups += summary.virtualFormulaCount;
            return;
        }

        metrics.expandedSharedFormulaGroups++;
        if (summary.fallbackReason) {
            metrics.fallbackReasonCounts[summary.fallbackReason] =
                (metrics.fallbackReasonCounts[summary.fallbackReason] ?? 0) + 1;
        }
    });

    return {
        groups,
        metrics,
    };
}

function collectSharedFormulaGroups(
    formulaData: IFormulaData,
    metrics: ISharedFormulaCompressionMetrics
) {
    const groups = new Map<string, ICollectedSharedFormulaGroup>();
    const unitIds = Object.keys(formulaData);

    for (let unitIndex = 0; unitIndex < unitIds.length; unitIndex++) {
        const unitId = unitIds[unitIndex];
        const unitData = formulaData[unitId];
        if (unitData == null) continue;

        const sheetIds = Object.keys(unitData);
        for (let sheetIndex = 0; sheetIndex < sheetIds.length; sheetIndex++) {
            const sheetId = sheetIds[sheetIndex];
            const sheetData = unitData[sheetId];
            if (sheetData == null) continue;

            const rowKeys = Object.keys(sheetData);
            for (let rowIndex = 0; rowIndex < rowKeys.length; rowIndex++) {
                const row = +rowKeys[rowIndex];
                const rowData = sheetData[row];
                if (rowData == null) continue;

                const columnKeys = Object.keys(rowData);
                for (let columnIndex = 0; columnIndex < columnKeys.length; columnIndex++) {
                    const col = +columnKeys[columnIndex];
                    const item = rowData[col];
                    if (item == null) continue;

                    metrics.totalFormulaNodes++;

                    if (item.si == null) continue;

                    const si = String(item.si);
                    const groupId = createSharedFormulaGroupId(unitId, sheetId, si);
                    let group = groups.get(groupId);

                    if (group == null) {
                        group = {
                            groupId,
                            unitId,
                            sheetId,
                            si,
                            members: [],
                        };
                        groups.set(groupId, group);
                    }

                    group.members.push({
                        row,
                        col,
                        item,
                    });
                }
            }
        }
    }

    return groups;
}

function summarizeSharedFormulaGroup(
    group: ICollectedSharedFormulaGroup,
    minSharedGroupSize: number
): ISharedFormulaGroupSummary {
    const scanSummary = scanSharedFormulaGroup(group.members);
    const width = scanSummary.maxCol - scanSummary.minCol + 1;
    const height = scanSummary.maxRow - scanSummary.minRow + 1;
    const fillRange = {
        unitId: group.unitId,
        sheetId: group.sheetId,
        range: {
            startRow: scanSummary.minRow,
            endRow: scanSummary.maxRow,
            startColumn: scanSummary.minCol,
            endColumn: scanSummary.maxCol,
        },
    };
    const anchor = scanSummary.anchorCount === 1 && scanSummary.anchor != null
        ? {
            unitId: group.unitId,
            sheetId: group.sheetId,
            row: scanSummary.anchor.row,
            col: scanSummary.anchor.col,
        }
        : undefined;
    const fallbackReason = getFallbackReason(
        group,
        fillRange,
        scanSummary.anchorCount,
        minSharedGroupSize,
        scanSummary.anchor?.item.f ?? ''
    );

    return {
        groupId: group.groupId,
        unitId: group.unitId,
        sheetId: group.sheetId,
        si: group.si,
        anchor,
        fillRange,
        width,
        height,
        size: group.members.length,
        virtualFormulaCount: Math.max(0, group.members.length - 1),
        mode: fallbackReason == null ? 'candidate' : 'expanded',
        fallbackReason,
    };
}

function scanSharedFormulaGroup(members: ICollectedSharedFormulaMember[]): ISharedFormulaGroupScanSummary {
    let minRow = Number.POSITIVE_INFINITY;
    let maxRow = Number.NEGATIVE_INFINITY;
    let minCol = Number.POSITIVE_INFINITY;
    let maxCol = Number.NEGATIVE_INFINITY;
    let anchorCount = 0;
    let anchor: ICollectedSharedFormulaMember | undefined;

    for (let i = 0; i < members.length; i++) {
        const member = members[i];
        minRow = Math.min(minRow, member.row);
        maxRow = Math.max(maxRow, member.row);
        minCol = Math.min(minCol, member.col);
        maxCol = Math.max(maxCol, member.col);

        if (isSharedFormulaAnchor(member.item)) {
            anchorCount++;
            anchor = member;
        }
    }

    return {
        minRow,
        maxRow,
        minCol,
        maxCol,
        anchorCount,
        anchor,
    };
}

function getFallbackReason(
    group: ICollectedSharedFormulaGroup,
    fillRange: IUnitRange,
    anchorCount: number,
    minSharedGroupSize: number,
    anchorFormula: string
): SharedFormulaFallbackReason | undefined {
    if (anchorCount === 0) return 'missing-anchor-formula';
    if (anchorCount > 1) return 'ambiguous-anchor-formula';
    if (!isRectangularGroup(group.members, fillRange)) return 'non-rectangular-fill-range';
    if (group.members.length < minSharedGroupSize) return 'small-group';

    if (hasExternalReference(anchorFormula)) return 'external-reference';
    if (hasDynamicReference(anchorFormula)) return 'unsupported-dynamic-reference';
    if (hasVolatileFunction(anchorFormula)) return 'volatile-function';
    if (hasArrayFormulaSyntax(anchorFormula)) return 'array-formula';
    if (hasSpillFormulaSyntax(anchorFormula)) return 'spill-formula';

    return undefined;
}

function createSharedFormulaGroupId(unitId: string, sheetId: string, si: string) {
    return [unitId, sheetId, si].join(GROUP_ID_SEPARATOR);
}

function isSharedFormulaAnchor(item: IFormulaDataItem) {
    return (item.x ?? 0) === 0 && (item.y ?? 0) === 0;
}

function isRectangularGroup(
    members: ICollectedSharedFormulaMember[],
    fillRange: IUnitRange
) {
    const width = fillRange.range.endColumn - fillRange.range.startColumn + 1;
    const height = fillRange.range.endRow - fillRange.range.startRow + 1;

    // Members are collected from row/column object keys, so duplicate coordinates cannot occur here.
    return width * height === members.length;
}

function hasDynamicReference(formula: string) {
    return hasFunctionCall(formula, ['INDIRECT', 'OFFSET']);
}

function hasVolatileFunction(formula: string) {
    return hasFunctionCall(formula, ['RAND', 'RANDBETWEEN', 'NOW', 'TODAY']);
}

function hasExternalReference(formula: string) {
    return /\[[^\]]+\]/.test(formula);
}

function hasArrayFormulaSyntax(formula: string) {
    return /^\s*\{=.*\}\s*$/.test(formula);
}

function hasSpillFormulaSyntax(formula: string) {
    return /#/.test(formula);
}

function hasFunctionCall(formula: string, functionNames: string[]) {
    for (let i = 0; i < functionNames.length; i++) {
        const pattern = new RegExp(`(^|[^A-Z0-9_.])${functionNames[i]}\\s*\\(`, 'i');

        if (pattern.test(formula)) {
            return true;
        }
    }

    return false;
}
