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

import type { FormulaSequenceNode } from '../formula-editor-helpers';
import type {
    HostExternalReferenceBindingResult,
    IHostExternalReference,
} from '../models/host-external-reference.model';
import { deserializeRangeWithSheet, splitTableStructuredRef } from '../engine/utils/reference';
import { sequenceNodeType } from '../engine/utils/sequence';
import { normalizeHostExternalReferenceQualifier } from '../models/host-external-reference.model';

export type HostFormulaExternalReferenceResolution =
    | {
        status: 'resolved';
        references: readonly IHostExternalReference[];
    }
    | {
        status: 'missing' | 'ambiguous';
        qualifier: string;
    };

export function collectFormulaExternalReferenceQualifiers(
    sequenceNodes: FormulaSequenceNode[]
): string[] {
    const qualifiers = new Map<string, string>();
    for (const node of sequenceNodes) {
        if (typeof node === 'string') {
            continue;
        }
        let qualifier = '';
        if (node.nodeType === sequenceNodeType.REFERENCE) {
            qualifier = deserializeRangeWithSheet(node.token).unitId;
        } else if (node.nodeType === sequenceNodeType.TABLE) {
            qualifier = splitTableStructuredRef(node.token).unitQualifier;
        }
        const trimmed = qualifier.trim();
        if (trimmed) {
            qualifiers.set(normalizeHostExternalReferenceQualifier(trimmed), trimmed);
        }
    }
    return Array.from(qualifiers.values());
}

export function resolveHostFormulaExternalReferences(options: {
    qualifiers: readonly string[];
    explicitReferences: readonly IHostExternalReference[];
    resolveBinding: (qualifier: string) => HostExternalReferenceBindingResult;
}): HostFormulaExternalReferenceResolution {
    const explicit = new Map<string, IHostExternalReference>();
    for (const reference of options.explicitReferences) {
        const key = normalizeHostExternalReferenceQualifier(reference.qualifier);
        const existing = explicit.get(key);
        if (
            existing &&
            (
                existing.sourceUnitId !== reference.sourceUnitId ||
                existing.sourceUnitType !== reference.sourceUnitType
            )
        ) {
            return { status: 'ambiguous', qualifier: reference.qualifier };
        }
        explicit.set(key, reference);
    }

    const references: IHostExternalReference[] = [];
    for (const qualifier of options.qualifiers) {
        const selected = explicit.get(normalizeHostExternalReferenceQualifier(qualifier));
        if (selected) {
            references.push(selected);
            continue;
        }
        const binding = options.resolveBinding(qualifier);
        if (binding.status !== 'resolved') {
            return { status: binding.status, qualifier };
        }
        references.push(binding.reference);
    }
    return { status: 'resolved', references };
}
