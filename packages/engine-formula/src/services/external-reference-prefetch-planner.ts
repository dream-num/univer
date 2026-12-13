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

import { Inject, Tools } from '@univerjs/core';
import type { IFormulaDatasetConfig } from '../basics/common';
import type { IExternalReferenceLink } from '../models/external-reference.model';
import type { IFormulaReferenceDataRangeRequest, IFormulaReferenceDataRequest } from './formula-reference-data.service';
import { createExternalSyntheticUnitId, ExternalReferenceModel } from '../models/external-reference.model';

const EXTERNAL_A1_REFERENCE = /'?\[([^\]]+)\]([^'!]+)'?!\$?([A-Za-z]+)\$?([1-9]\d*)(?:\s*:\s*\$?([A-Za-z]+)\$?([1-9]\d*))?/g;
const EXTERNAL_TABLE_REFERENCE = /(?:'((?:[^']|'')+)'|\[([^\]]+)\]|([A-Za-z0-9_.-]+))!([^\s!\[\]]+)\[/g;
const INDIRECT_LITERAL_REFERENCE = /\bINDIRECT\s*\(\s*"((?:[^"]|"")*)"/gi;

function getReferenceSegments(formula: string): string[] {
    let expression = '';
    let inString = false;
    for (let index = 0; index < formula.length; index++) {
        const character = formula[index];
        if (character !== '"') {
            if (!inString) expression += character;
            continue;
        }
        if (inString && formula[index + 1] === '"') {
            index++;
            continue;
        }
        inString = !inString;
        expression += ' ';
    }

    const segments = [expression];
    for (const match of formula.matchAll(INDIRECT_LITERAL_REFERENCE)) segments.push(match[1].replace(/""/g, '"'));
    return segments;
}

export class ExternalReferencePrefetchPlanner {
    private _calculationCounter = 0;
    private _requestCounter = 0;

    constructor(@Inject(ExternalReferenceModel) private readonly _externalReferenceModel: ExternalReferenceModel) {}

    plan(config: IFormulaDatasetConfig): IFormulaReferenceDataRequest[] {
        const calculationId = `external-calculation-${++this._calculationCounter}`;
        const requests = new Map<string, IFormulaReferenceDataRequest>();
        for (const [hostUnitId, unitFormulaData] of Object.entries(config.formulaData ?? {})) {
            if (!this._externalReferenceModel.get(hostUnitId)) continue;
            for (const sheetFormulaData of Object.values(unitFormulaData ?? {})) {
                for (const row of Object.values(sheetFormulaData ?? {})) {
                    for (const item of Object.values(row ?? {})) {
                        const formula = getFormula(item);
                        if (typeof formula !== 'string') continue;
                        for (const segment of getReferenceSegments(formula)) {
                            this._collectA1(requests, calculationId, hostUnitId, segment);
                            this._collectTables(requests, calculationId, hostUnitId, segment);
                        }
                    }
                }
            }
        }
        return Array.from(requests.values());
    }

    planDynamic(
        hostUnitId: string,
        references: Array<{ unitId: string; sheetName: string; range: IFormulaReferenceDataRangeRequest['range'] }>
    ): IFormulaReferenceDataRequest[] {
        const calculationId = `external-calculation-${++this._calculationCounter}`;
        const requests = new Map<string, IFormulaReferenceDataRequest>();
        const resource = this._externalReferenceModel.get(hostUnitId);
        if (!resource) return [];
        for (const reference of references) {
            const link = resource.links.find((item) =>
                createExternalSyntheticUnitId(hostUnitId, item.slot) === reference.unitId
            );
            if (!link || !reference.sheetName || !reference.range) continue;
            this._addRange(requests, calculationId, hostUnitId, link, {
                sheetName: reference.sheetName,
                range: reference.range,
            });
        }
        return Array.from(requests.values());
    }

    private _collectA1(
        requests: Map<string, IFormulaReferenceDataRequest>,
        calculationId: string,
        hostUnitId: string,
        formula: string
    ): void {
        for (const match of formula.matchAll(EXTERNAL_A1_REFERENCE)) {
            const binding = this._externalReferenceModel.resolveBinding(hostUnitId, match[1]);
            if (binding.status !== 'resolved') continue;
            const startColumn = Tools.ABCatNum(match[3]);
            const endColumn = Tools.ABCatNum(match[5] ?? match[3]);
            const startRow = Number(match[4]) - 1;
            const endRow = Number(match[6] ?? match[4]) - 1;
            this._addRange(requests, calculationId, hostUnitId, binding.link, {
                sheetName: match[2].replace(/''/g, "'"),
                range: {
                    startRow: Math.min(startRow, endRow),
                    endRow: Math.max(startRow, endRow),
                    startColumn: Math.min(startColumn, endColumn),
                    endColumn: Math.max(startColumn, endColumn),
                },
            });
        }
    }

    private _collectTables(
        requests: Map<string, IFormulaReferenceDataRequest>,
        calculationId: string,
        hostUnitId: string,
        formula: string
    ): void {
        for (const match of formula.matchAll(EXTERNAL_TABLE_REFERENCE)) {
            const qualifier = (match[1] ?? match[2] ?? match[3]).replace(/''/g, "'");
            const binding = this._externalReferenceModel.resolveBinding(hostUnitId, qualifier);
            if (binding.status !== 'resolved') continue;
            const table = binding.link.tables.find((item) => item.name.toLowerCase() === match[4].toLowerCase());
            this._addRange(requests, calculationId, hostUnitId, binding.link, {
                tableName: match[4],
                sheetName: table?.sheetName,
                range: table?.range,
            });
        }
    }

    private _addRange(
        requests: Map<string, IFormulaReferenceDataRequest>,
        calculationId: string,
        hostUnitId: string,
        link: IExternalReferenceLink,
        range: IFormulaReferenceDataRangeRequest
    ): void {
        const key = `${hostUnitId}\0${link.slot}`;
        const request: IFormulaReferenceDataRequest = requests.get(key) ?? {
            requestId: `external-request-${++this._requestCounter}`,
            calculationId,
            hostUnitId,
            bindingSlot: link.slot,
            syntheticUnitId: createExternalSyntheticUnitId(hostUnitId, link.slot),
            target: link.target,
            ranges: [],
            // Normal recalculation may use the saved OOXML cache when no live
            // provider is available. Explicit external-link refresh stays fresh-only.
            requireFresh: false,
        };
        if (!request.ranges.some((item) => JSON.stringify(item) === JSON.stringify(range))) request.ranges.push(range);
        requests.set(key, request);
    }
}

function getFormula(value: unknown): string | undefined {
    return value != null && typeof value === 'object' && 'f' in value && typeof value.f === 'string'
        ? value.f
        : undefined;
}
