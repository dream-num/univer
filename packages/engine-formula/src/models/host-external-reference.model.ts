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

import { Disposable, Tools, UniverInstanceType } from '@univerjs/core';
import type { FormulaUnitType } from '../basics/common';
import { normalizeFormulaUnitName } from '../services/unit-reference-resolver.service';

/**
 * Snapshot resource key shared by Sheet, Document, Slide, Board, and Base Hosts.
 * The resource stores identity mappings only; it never stores Source formula data.
 */
export const UNIVER_EXTERNAL_REFERENCE_PLUGIN = 'UNIVER_EXTERNAL_REFERENCE_PLUGIN';

/** One Host-owned mapping from a public formula qualifier to a stable Source Unit. */
export interface IHostExternalReference {
    /** Source name used in formula text, without brackets or quotes. */
    qualifier: string;
    /** Stable Source Unit ID used for external data reads. */
    sourceUnitId: string;
    /** Sheet or Base Source type. */
    sourceUnitType: FormulaUnitType;
}

/**
 * Value persisted under {@link UNIVER_EXTERNAL_REFERENCE_PLUGIN}.
 *
 * `references` is keyed by an opaque Host-local reference ID. Callers should use
 * Facade/command APIs for runtime writes instead of constructing those IDs.
 */
export interface IHostExternalReferenceResource {
    references: Record<string, IHostExternalReference>;
}

export type HostExternalReferenceBindingResult =
    | { status: 'resolved'; referenceId: string; reference: IHostExternalReference }
    | { status: 'missing' | 'ambiguous' };

export type HostExternalReferenceLoadError = 'invalid-resource';

export function createEmptyHostExternalReferenceResource(): IHostExternalReferenceResource {
    return {
        references: {},
    };
}

export function isReservedExternalReferenceQualifier(qualifier: string): boolean {
    return /^[1-9]\d*$/.test(qualifier.trim());
}

export function normalizeHostExternalReferenceQualifier(qualifier: string): string {
    return normalizeFormulaUnitName(qualifier);
}

export function isHostExternalReference(value: unknown): value is IHostExternalReference {
    if (!value || typeof value !== 'object') {
        return false;
    }
    if (!('qualifier' in value) || !('sourceUnitId' in value) || !('sourceUnitType' in value)) {
        return false;
    }

    return typeof value.qualifier === 'string'
        && value.qualifier.trim().length > 0
        && !isReservedExternalReferenceQualifier(value.qualifier)
        && typeof value.sourceUnitId === 'string'
        && value.sourceUnitId.length > 0
        && (
            value.sourceUnitType === UniverInstanceType.UNIVER_SHEET
            || value.sourceUnitType === UniverInstanceType.UNIVER_BASE
        );
}

export class HostExternalReferenceModel extends Disposable {
    private readonly _resources = new Map<string, IHostExternalReferenceResource>();
    private readonly _rawResources = new Map<string, unknown>();
    private readonly _loadErrors = new Map<string, HostExternalReferenceLoadError>();
    private readonly _revisions = new Map<string, number>();

    load(hostUnitId: string, value: unknown): boolean {
        if (!value || typeof value !== 'object') {
            this._preserveInvalid(hostUnitId, value, 'invalid-resource');
            return false;
        }

        if (!isHostExternalReferenceResource(value)) {
            this._preserveInvalid(hostUnitId, value, 'invalid-resource');
            return false;
        }

        this._resources.set(hostUnitId, { references: Tools.deepClone(value.references) });
        this._rawResources.delete(hostUnitId);
        this._loadErrors.delete(hostUnitId);
        this._bumpRevision(hostUnitId);
        return true;
    }

    set(hostUnitId: string, resource: IHostExternalReferenceResource): boolean {
        if (!isHostExternalReferenceResource(resource)) {
            return false;
        }

        this._resources.set(hostUnitId, { references: Tools.deepClone(resource.references) });
        this._rawResources.delete(hostUnitId);
        this._loadErrors.delete(hostUnitId);
        this._bumpRevision(hostUnitId);
        return true;
    }

    serialize(hostUnitId: string): unknown {
        const resource = this._resources.get(hostUnitId);
        if (resource) {
            return Tools.deepClone(resource);
        }
        if (this._rawResources.has(hostUnitId)) {
            return Tools.deepClone(this._rawResources.get(hostUnitId));
        }
        return createEmptyHostExternalReferenceResource();
    }

    get(hostUnitId: string): IHostExternalReferenceResource | undefined {
        const resource = this._resources.get(hostUnitId);
        return resource ? Tools.deepClone(resource) : undefined;
    }

    getAll(): Record<string, IHostExternalReferenceResource> {
        return Object.fromEntries(
            Array.from(this._resources.entries(), ([unitId, resource]) => [unitId, Tools.deepClone(resource)])
        );
    }

    getLoadError(hostUnitId: string): HostExternalReferenceLoadError | undefined {
        return this._loadErrors.get(hostUnitId);
    }

    /**
     * Runtime revision used by derived Formula cache compare-and-set mutations.
     * It is intentionally not serialized into the Host resource.
     */
    getRevision(hostUnitId: string): number {
        return this._revisions.get(hostUnitId) ?? 0;
    }

    resolveBinding(hostUnitId: string, qualifier: string): HostExternalReferenceBindingResult {
        if (isReservedExternalReferenceQualifier(qualifier)) {
            return { status: 'missing' };
        }

        const references = Object.entries(this._resources.get(hostUnitId)?.references ?? {});
        const normalizedQualifier = qualifier.toLowerCase();
        const exactMatches = references.filter(([, reference]) =>
            reference.qualifier.toLowerCase() === normalizedQualifier
        );
        const matches = exactMatches.length > 0
            ? exactMatches
            : references.filter(([, reference]) =>
                normalizeHostExternalReferenceQualifier(reference.qualifier) ===
                normalizeHostExternalReferenceQualifier(qualifier)
            );

        if (matches.length === 0) {
            return { status: 'missing' };
        }
        if (matches.length > 1) {
            return { status: 'ambiguous' };
        }

        const [referenceId, reference] = matches[0];
        return {
            status: 'resolved',
            referenceId,
            reference: Tools.deepClone(reference),
        };
    }

    remove(hostUnitId: string): void {
        this._resources.delete(hostUnitId);
        this._rawResources.delete(hostUnitId);
        this._loadErrors.delete(hostUnitId);
        this._bumpRevision(hostUnitId);
    }

    override dispose(): void {
        super.dispose();
        this._resources.clear();
        this._rawResources.clear();
        this._loadErrors.clear();
        this._revisions.clear();
    }

    private _preserveInvalid(
        hostUnitId: string,
        value: unknown,
        error: HostExternalReferenceLoadError
    ): void {
        this._resources.delete(hostUnitId);
        this._rawResources.set(hostUnitId, Tools.deepClone(value));
        this._loadErrors.set(hostUnitId, error);
        this._bumpRevision(hostUnitId);
    }

    private _bumpRevision(hostUnitId: string): void {
        this._revisions.set(hostUnitId, this.getRevision(hostUnitId) + 1);
    }
}

function isHostExternalReferenceResource(
    resource: unknown
): resource is IHostExternalReferenceResource {
    if (
        !resource ||
        typeof resource !== 'object' ||
        !('references' in resource) ||
        typeof resource.references !== 'object' ||
        !resource.references ||
        Array.isArray(resource.references)
    ) {
        return false;
    }

    const qualifiers = new Set<string>();
    for (const [referenceId, value] of Object.entries(resource.references)) {
        if (!referenceId || !isHostExternalReference(value)) {
            return false;
        }
        const qualifier = value.qualifier.trim();
        if (!qualifier || isReservedExternalReferenceQualifier(qualifier)) {
            return false;
        }
        const normalized = normalizeHostExternalReferenceQualifier(qualifier);
        if (qualifiers.has(normalized)) {
            return false;
        }
        qualifiers.add(normalized);
    }
    return true;
}
