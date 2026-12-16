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

import { Inject, UniverInstanceType } from '@univerjs/core';
import type {
    IFormulaUnitReferenceData,
    IFormulaUnitReferenceResolution,
    IFormulaUnitReferenceResolveInput,
} from './unit-reference-resolver.service';
import { ErrorType } from '../basics/error-type';
import { createExternalSyntheticUnitId, ExternalReferenceModel } from '../models/external-reference.model';
import { IFormulaCurrentConfigService } from './current-data.service';
import { FormulaUnitReferenceResolver, normalizeFormulaUnitName } from './unit-reference-resolver.service';

export class ExternalFormulaUnitReferenceResolver extends FormulaUnitReferenceResolver {
    constructor(
        @IFormulaCurrentConfigService currentConfigService: IFormulaUnitReferenceData,
        @Inject(ExternalReferenceModel) private readonly _externalReferenceModel: ExternalReferenceModel
    ) {
        super(currentConfigService);
    }

    override resolve(input: IFormulaUnitReferenceResolveInput): IFormulaUnitReferenceResolution | ErrorType {
        if (/^[1-9]\d*$/.test(input.qualifier)) {
            const binding = this._externalReferenceModel.resolveBinding(input.hostUnitId, input.qualifier);
            if (binding.status !== 'resolved') {
                if (binding.status === 'missing') {
                    input.onUnavailable?.();
                }
                return ErrorType.REF;
            }
            const { link } = binding;
            if (
                input.referenceKind === 'a1'
                && link.target.unitType === UniverInstanceType.UNIVER_BASE
            ) {
                return ErrorType.REF;
            }
            if (link.target.liveUnitId) {
                const live = super.resolve({ ...input, qualifier: link.target.liveUnitId, onUnavailable: undefined });
                if (typeof live !== 'string') {
                    return live;
                }
            }
            const liveByName = super.resolve({ ...input, qualifier: link.target.name, onUnavailable: undefined });
            if (typeof liveByName !== 'string' && (liveByName.unitType == null || liveByName.unitType === link.target.unitType)) {
                return liveByName;
            }
            return {
                unitId: createExternalSyntheticUnitId(input.hostUnitId, link.slot),
                unitType: link.target.unitType,
                externalReference: {
                    kind: 'ooxml',
                    qualifier: input.qualifier,
                    slot: link.slot,
                },
            };
        }

        const resource = this._currentConfigService.getExternalReferences()[input.hostUnitId];
        const bindings = Object.entries(resource?.references ?? {});
        const normalizedQualifier = input.qualifier.toLowerCase();
        const exactMatches = bindings.filter(([, item]) => item.qualifier.toLowerCase() === normalizedQualifier);
        const matches = exactMatches.length > 0
            ? exactMatches
            : bindings.filter(([, item]) =>
                normalizeFormulaUnitName(item.qualifier) === normalizeFormulaUnitName(input.qualifier)
            );
        if (matches.length > 1) {
            return ErrorType.REF;
        }
        if (matches.length === 1) {
            const [referenceId, binding] = matches[0];
            if (
                input.referenceKind === 'a1'
                && binding.sourceUnitType === UniverInstanceType.UNIVER_BASE
            ) {
                return ErrorType.REF;
            }
            return {
                unitId: binding.sourceUnitId,
                unitType: binding.sourceUnitType,
                externalReference: {
                    kind: 'host',
                    qualifier: input.qualifier,
                    referenceId,
                },
            };
        }

        return super.resolve(input);
    }
}
