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

import type { ICommand, IMutationInfo } from '@univerjs/core';
import { CommandType, generateRandomId, ICommandService, IUndoRedoService, Tools } from '@univerjs/core';
import type { FormulaUnitType } from '../../basics/common';
import type {
    IHostExternalReference,
    IHostExternalReferenceResource,
} from '../../models/host-external-reference.model';
import type { ISetHostExternalReferenceMutationParams } from '../mutations/set-host-external-reference.mutation';
import {
    createEmptyHostExternalReferenceResource,
    HostExternalReferenceModel,
    isHostExternalReference,
    normalizeHostExternalReferenceQualifier,
} from '../../models/host-external-reference.model';
import { SetHostExternalReferenceMutation } from '../mutations/set-host-external-reference.mutation';

export interface IUpsertHostExternalReferenceCommandParams {
    /** Stable ID of the Host Unit that owns the formula and persisted mapping. */
    unitId: string;
    /**
     * Public Source name used in formula text, without brackets or quotes.
     * Positive integers are invalid because Excel reserves them as external-link slots.
     */
    qualifier: string;
    /** Stable Source Unit ID used for Formula Reference Data requests. */
    sourceUnitId: string;
    /** Source business type; product External References support Sheet and Base. */
    sourceUnitType: FormulaUnitType;
    /** Existing Host-local reference ID when the caller needs to update that exact entry. */
    referenceId?: string;
}

export interface IRemoveHostExternalReferenceCommandParams {
    /** Stable ID of the Host Unit that owns the mapping. */
    unitId: string;
    /** Host-local reference ID to remove. Supply this or `qualifier`. */
    referenceId?: string;
    /** Public Source qualifier to remove. Supply this or `referenceId`. */
    qualifier?: string;
}

export interface IUpsertHostExternalReferencesCommandParams {
    /** Stable ID of the Host Unit that owns the formula and persisted mappings. */
    unitId: string;
    /** Complete set of Source bindings required by one authoring operation. */
    references: readonly IHostExternalReference[];
}

export interface IHostExternalReferenceMutationPair {
    redoMutation?: IMutationInfo<ISetHostExternalReferenceMutationParams>;
    undoMutation?: IMutationInfo<ISetHostExternalReferenceMutationParams>;
}

export const UpsertHostExternalReferenceCommand: ICommand<IUpsertHostExternalReferenceCommandParams> = {
    id: 'formula.command.upsert-host-external-reference',
    type: CommandType.COMMAND,
    handler: (accessor, params) => upsertReferences(accessor, params?.unitId, params
        ? [{
            qualifier: params.qualifier,
            sourceUnitId: params.sourceUnitId,
            sourceUnitType: params.sourceUnitType,
            referenceId: params.referenceId,
        }]
        : []),
};

export const UpsertHostExternalReferencesCommand: ICommand<IUpsertHostExternalReferencesCommandParams> = {
    id: 'formula.command.upsert-host-external-references',
    type: CommandType.COMMAND,
    handler: (accessor, params) => upsertReferences(
        accessor,
        params?.unitId,
        params?.references ?? []
    ),
};

export const RemoveHostExternalReferenceCommand: ICommand<IRemoveHostExternalReferenceCommandParams> = {
    id: 'formula.command.remove-host-external-reference',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params?.unitId || (!params.referenceId && !params.qualifier)) {
            return false;
        }

        const model = accessor.get(HostExternalReferenceModel);
        if (model.getLoadError(params.unitId)) {
            return false;
        }
        const previous = model.get(params.unitId) ?? createEmptyHostExternalReferenceResource();
        const referenceId = params.referenceId ?? resolveReferenceId(model, params.unitId, params.qualifier!);
        if (!referenceId || !previous.references[referenceId]) {
            return false;
        }

        const next = Tools.deepClone(previous);
        delete next.references[referenceId];
        return executeResourceChange(accessor, params.unitId, previous, next);
    },
};

function resolveReferenceId(
    model: HostExternalReferenceModel,
    unitId: string,
    qualifier: string
): string | undefined {
    const binding = model.resolveBinding(unitId, qualifier);
    return binding.status === 'resolved' ? binding.referenceId : undefined;
}

function upsertReferences(
    accessor: Parameters<ICommand['handler']>[0],
    unitId: string | undefined,
    references: ReadonlyArray<IHostExternalReference & { referenceId?: string }>
): boolean {
    if (!unitId) {
        return false;
    }
    const pair = buildUpsertHostExternalReferenceMutations(accessor, unitId, references);
    if (!pair) {
        return false;
    }
    if (!pair.redoMutation || !pair.undoMutation) {
        return true;
    }

    const commandService = accessor.get(ICommandService);
    if (!commandService.syncExecuteCommand(pair.redoMutation.id, pair.redoMutation.params)) {
        return false;
    }
    accessor.get(IUndoRedoService).pushUndoRedo({
        unitID: unitId,
        undoMutations: [pair.undoMutation],
        redoMutations: [pair.redoMutation],
    });
    return true;
}

export function buildUpsertHostExternalReferenceMutations(
    accessor: Parameters<ICommand['handler']>[0],
    unitId: string | undefined,
    references: ReadonlyArray<IHostExternalReference & { referenceId?: string }>
): IHostExternalReferenceMutationPair | null {
    if (!unitId) {
        return null;
    }

    const normalized = normalizeReferences(unitId, references);
    if (!normalized) {
        return null;
    }
    if (normalized.size === 0) {
        return {};
    }

    const model = accessor.get(HostExternalReferenceModel);
    if (model.getLoadError(unitId)) {
        return null;
    }

    const previous = model.get(unitId) ?? createEmptyHostExternalReferenceResource();
    const next = Tools.deepClone(previous);
    let changed = false;

    for (const reference of normalized.values()) {
        const result = updateResource(model, unitId, next, reference);
        if (result == null) {
            return null;
        }
        changed ||= result;
    }

    if (!changed) {
        return {};
    }
    return {
        redoMutation: {
            id: SetHostExternalReferenceMutation.id,
            params: { unitId, resource: next },
        },
        undoMutation: {
            id: SetHostExternalReferenceMutation.id,
            params: { unitId, resource: previous },
        },
    };
}

function normalizeReferences(
    unitId: string,
    references: ReadonlyArray<IHostExternalReference & { referenceId?: string }>
): Map<string, IHostExternalReference & { referenceId?: string }> | null {
    const normalized = new Map<string, IHostExternalReference & { referenceId?: string }>();
    for (const reference of references) {
        const nextReference = {
            qualifier: reference.qualifier?.trim(),
            sourceUnitId: reference.sourceUnitId,
            sourceUnitType: reference.sourceUnitType,
            referenceId: reference.referenceId,
        };
        if (
            !isHostExternalReference(nextReference) ||
            nextReference.sourceUnitId === unitId
        ) {
            return null;
        }

        const key = normalizeHostExternalReferenceQualifier(nextReference.qualifier);
        const current = normalized.get(key);
        if (
            current &&
            (
                current.sourceUnitId !== nextReference.sourceUnitId ||
                current.sourceUnitType !== nextReference.sourceUnitType ||
                current.referenceId !== nextReference.referenceId
            )
        ) {
            return null;
        }
        normalized.set(key, nextReference);
    }
    return normalized;
}

function updateResource(
    model: HostExternalReferenceModel,
    unitId: string,
    resource: IHostExternalReferenceResource,
    reference: IHostExternalReference & { referenceId?: string }
): boolean | null {
    const existing = model.resolveBinding(unitId, reference.qualifier);
    if (
        existing.status === 'ambiguous' ||
        (
            existing.status === 'resolved' &&
            reference.referenceId != null &&
            reference.referenceId !== existing.referenceId
        )
    ) {
        return null;
    }
    if (
        existing.status === 'resolved' &&
        existing.reference.sourceUnitId === reference.sourceUnitId &&
        existing.reference.sourceUnitType === reference.sourceUnitType &&
        existing.reference.qualifier === reference.qualifier
    ) {
        return false;
    }

    const referenceId = reference.referenceId ??
        (existing.status === 'resolved' ? existing.referenceId : generateRandomId());
    resource.references[referenceId] = {
        qualifier: reference.qualifier,
        sourceUnitId: reference.sourceUnitId,
        sourceUnitType: reference.sourceUnitType,
    };
    return true;
}

function executeResourceChange(
    accessor: Parameters<ICommand['handler']>[0],
    unitId: string,
    previous: IHostExternalReferenceResource,
    next: IHostExternalReferenceResource
): boolean {
    const commandService = accessor.get(ICommandService);
    if (!commandService.syncExecuteCommand(SetHostExternalReferenceMutation.id, {
        unitId,
        resource: next,
    })) {
        return false;
    }
    accessor.get(IUndoRedoService).pushUndoRedo({
        unitID: unitId,
        undoMutations: [{
            id: SetHostExternalReferenceMutation.id,
            params: { unitId, resource: previous },
        }],
        redoMutations: [{
            id: SetHostExternalReferenceMutation.id,
            params: { unitId, resource: next },
        }],
    });
    return true;
}
