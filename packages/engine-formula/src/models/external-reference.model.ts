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

import { Disposable } from '@univerjs/core';
import type { FormulaUnitType } from '../basics/common';

export const SHEET_EXTERNAL_DATA_PLUGIN = 'SHEET_EXTERNAL_DATA_PLUGIN';

export interface IExternalReferenceCoverage {
    startRow: number;
    endRow: number;
    startColumn: number;
    endColumn: number;
}

export interface IExternalReferenceCachedCell {
    row: number;
    column: number;
    value: unknown;
    valueType?: number;
}

export interface IExternalReferenceCachedSheet {
    name: string;
    sheetId?: string;
    rowCount?: number;
    columnCount?: number;
    coverage: IExternalReferenceCoverage[];
    cells: IExternalReferenceCachedCell[];
}

export interface IExternalReferenceTableColumn {
    id?: string;
    name: string;
}

export interface IExternalReferenceTable {
    id?: string;
    name: string;
    sheetName?: string;
    columns: IExternalReferenceTableColumn[];
    range?: IExternalReferenceCoverage;
    /** Base virtual tables start with records at row 0; Sheet tables default to a physical header. */
    showHeader?: boolean;
}

export interface IExternalReferenceLink {
    /** Host-local OOXML slot. Slots are one-based and order is preserved. */
    slot: number;
    name: string;
    target: {
        name: string;
        unitType: FormulaUnitType;
        uri?: string;
        liveUnitId?: string;
    };
    sheetNames: Array<{ name: string; sheetId?: string }>;
    definedNames: Array<{ name: string; formulaOrRefString: string }>;
    tables: IExternalReferenceTable[];
    cache?: {
        revision?: string;
        freshness: 'fresh' | 'stale';
        complete: boolean;
        sheets: IExternalReferenceCachedSheet[];
    };
}

export interface IExternalReferenceResource {
    links: IExternalReferenceLink[];
}

export type ExternalReferenceBindingResult =
    | { status: 'resolved'; link: IExternalReferenceLink }
    | { status: 'missing' | 'ambiguous' };

export function createEmptyExternalReferenceResource(): IExternalReferenceResource {
    return {
        links: [],
    };
}

export function createExternalSyntheticUnitId(hostUnitId: string, slot: number): string {
    return `external:${encodeURIComponent(hostUnitId)}:${slot}`;
}

export class ExternalReferenceModel extends Disposable {
    private readonly _resources = new Map<string, IExternalReferenceResource>();
    private readonly _loadErrors = new Map<string, 'invalid-resource'>();

    load(hostUnitId: string, value: unknown): boolean {
        if (!value || typeof value !== 'object') {
            this._loadErrors.set(hostUnitId, 'invalid-resource');
            return false;
        }
        const resource = value as Partial<IExternalReferenceResource>;
        if (!Array.isArray(resource.links) || !resource.links.every(isExternalReferenceLink)) {
            this._loadErrors.set(hostUnitId, 'invalid-resource');
            return false;
        }

        this._resources.set(hostUnitId, { links: resource.links });
        this._loadErrors.delete(hostUnitId);
        return true;
    }

    set(hostUnitId: string, resource: IExternalReferenceResource): boolean {
        return this.load(hostUnitId, resource);
    }

    serialize(hostUnitId: string): IExternalReferenceResource {
        return this._resources.get(hostUnitId) ?? createEmptyExternalReferenceResource();
    }

    get(hostUnitId: string): IExternalReferenceResource | undefined {
        return this._resources.get(hostUnitId);
    }

    getLoadError(hostUnitId: string): 'invalid-resource' | undefined {
        return this._loadErrors.get(hostUnitId);
    }

    resolveBinding(hostUnitId: string, qualifier: string): ExternalReferenceBindingResult {
        const links = this._resources.get(hostUnitId)?.links ?? [];
        const numericSlot = /^[1-9]\d*$/.test(qualifier) ? Number(qualifier) : undefined;
        const normalized = qualifier.toLowerCase();
        const matches = links.filter((link) => numericSlot == null
            ? link.name.toLowerCase() === normalized || link.target.name.toLowerCase() === normalized
            : link.slot === numericSlot);

        if (matches.length === 0) {
            return { status: 'missing' };
        }
        if (matches.length > 1) {
            return { status: 'ambiguous' };
        }
        return { status: 'resolved', link: matches[0] };
    }

    renameLiveTarget(unitId: string, oldName: string, newName: string): Array<{ hostUnitId: string; slot: number }> {
        const affected: Array<{ hostUnitId: string; slot: number }> = [];
        for (const [hostUnitId, resource] of this._resources) {
            for (const link of resource.links) {
                const isTarget = link.target.liveUnitId === unitId ||
                    link.target.name.toLowerCase() === oldName.toLowerCase();
                if (!isTarget) continue;
                if (link.name.toLowerCase() === oldName.toLowerCase()) link.name = newName;
                link.target.name = newName;
                affected.push({ hostUnitId, slot: link.slot });
            }
        }
        return affected;
    }

    remove(hostUnitId: string): void {
        this._resources.delete(hostUnitId);
        this._loadErrors.delete(hostUnitId);
    }

    override dispose(): void {
        super.dispose();
        this._resources.clear();
        this._loadErrors.clear();
    }
}

function isExternalReferenceLink(value: unknown): value is IExternalReferenceLink {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const link = value as Partial<IExternalReferenceLink>;
    return Number.isInteger(link.slot)
        && Number(link.slot) > 0
        && typeof link.name === 'string'
        && !!link.target
        && typeof link.target.name === 'string'
        && Array.isArray(link.sheetNames)
        && Array.isArray(link.definedNames)
        && Array.isArray(link.tables);
}
