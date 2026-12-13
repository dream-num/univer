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

import { Disposable, Inject, IResourceManagerService, UniverInstanceType } from '@univerjs/core';
import type { IExternalReferenceResource } from '../models/external-reference.model';
import { ExternalReferenceOverlayModel } from '../models/external-reference-overlay.model';
import { ExternalReferenceModel, SHEET_EXTERNAL_DATA_PLUGIN } from '../models/external-reference.model';

export class ExternalReferenceResourceController extends Disposable {
    constructor(
        @IResourceManagerService resourceManagerService: IResourceManagerService,
        @Inject(ExternalReferenceModel) externalReferenceModel: ExternalReferenceModel,
        @Inject(ExternalReferenceOverlayModel) externalReferenceOverlayModel: ExternalReferenceOverlayModel
    ) {
        super();
        this.disposeWithMe(resourceManagerService.registerPluginResource<IExternalReferenceResource>({
            pluginName: SHEET_EXTERNAL_DATA_PLUGIN,
            businesses: [UniverInstanceType.UNIVER_SHEET, UniverInstanceType.UNIVER_BASE],
            toJson: (unitId) => JSON.stringify(externalReferenceModel.serialize(unitId)),
            parseJson: (json) => JSON.parse(json),
            onLoad: (unitId, resource) => {
                externalReferenceOverlayModel.invalidateHost(unitId);
                return externalReferenceModel.load(unitId, resource);
            },
            onUnLoad: (unitId) => {
                externalReferenceOverlayModel.invalidateHost(unitId);
                externalReferenceModel.remove(unitId);
            },
        }));
    }
}
