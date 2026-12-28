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

import type { UnitModel } from '@univerjs/core';
import { Disposable, Inject, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { ExternalReferenceOverlayModel } from '../models/external-reference-overlay.model';
import { createExternalSyntheticUnitId, ExternalReferenceModel } from '../models/external-reference.model';

export class ExternalReferenceRenameController extends Disposable {
    private readonly _names = new Map<string, string>();

    constructor(
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(ExternalReferenceModel) externalReferenceModel: ExternalReferenceModel,
        @Inject(ExternalReferenceOverlayModel) externalReferenceOverlayModel: ExternalReferenceOverlayModel
    ) {
        super();
        for (const type of [UniverInstanceType.UNIVER_SHEET, UniverInstanceType.UNIVER_BASE]) {
            this._univerInstanceService.getAllUnitsForType<UnitModel>(type).forEach((unit) => {
                externalReferenceOverlayModel.invalidateSourceMetadata(unit.getUnitId());
                this._watch(unit, externalReferenceModel, externalReferenceOverlayModel);
            });
            this.disposeWithMe(this._univerInstanceService.getTypeOfUnitAdded$<UnitModel>(type).subscribe(({ unit }) => {
                externalReferenceOverlayModel.invalidateSourceMetadata(unit.getUnitId());
                this._watch(unit, externalReferenceModel, externalReferenceOverlayModel);
            }));
            this.disposeWithMe(this._univerInstanceService.getTypeOfUnitDisposed$<UnitModel>(type).subscribe((unit) => {
                externalReferenceOverlayModel.invalidateSourceMetadata(unit.getUnitId());
                const name = this._names.get(unit.getUnitId());
                if (name) externalReferenceOverlayModel.invalidateSourceMetadata(name);
                this._names.delete(unit.getUnitId());
            }));
        }
    }

    private _watch(
        unit: UnitModel,
        externalReferenceModel: ExternalReferenceModel,
        externalReferenceOverlayModel: ExternalReferenceOverlayModel
    ): void {
        const unitId = unit.getUnitId();
        this.disposeWithMe(unit.name$.subscribe((name) => {
            const oldName = this._names.get(unitId);
            this._names.set(unitId, name);
            if (oldName == null) {
                externalReferenceOverlayModel.invalidateSourceMetadata(name);
                return;
            }
            if (oldName === name) return;
            externalReferenceOverlayModel.invalidateSourceMetadata(unitId);
            externalReferenceOverlayModel.invalidateSourceMetadata(oldName);
            for (const binding of externalReferenceModel.renameLiveTarget(unitId, oldName, name)) {
                externalReferenceOverlayModel.invalidateSyntheticUnit(
                    createExternalSyntheticUnitId(binding.hostUnitId, binding.slot)
                );
            }
        }));
    }
}
