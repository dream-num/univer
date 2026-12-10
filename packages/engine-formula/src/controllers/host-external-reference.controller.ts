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

import { Disposable, ICommandService, Inject, IResourceManagerService, UniverInstanceType } from '@univerjs/core';
import type { IHostExternalReferenceResource } from '../models/host-external-reference.model';
import {
    RemoveHostExternalReferenceCommand,
    UpsertHostExternalReferenceCommand,
    UpsertHostExternalReferencesCommand,
} from '../commands/commands/host-external-reference.command';
import { SetHostExternalReferenceMutation } from '../commands/mutations/set-host-external-reference.mutation';
import { HostExternalReferenceModel, UNIVER_EXTERNAL_REFERENCE_PLUGIN } from '../models/host-external-reference.model';

export class HostExternalReferenceController extends Disposable {
    constructor(
        @ICommandService commandService: ICommandService,
        @IResourceManagerService resourceManagerService: IResourceManagerService,
        @Inject(HostExternalReferenceModel) model: HostExternalReferenceModel
    ) {
        super();

        [
            SetHostExternalReferenceMutation,
            UpsertHostExternalReferenceCommand,
            UpsertHostExternalReferencesCommand,
            RemoveHostExternalReferenceCommand,
        ].forEach((command) => {
            this.disposeWithMe(commandService.registerCommand(command));
        });

        this.disposeWithMe(
            resourceManagerService.registerPluginResource<IHostExternalReferenceResource>({
                pluginName: UNIVER_EXTERNAL_REFERENCE_PLUGIN,
                businesses: [
                    UniverInstanceType.UNIVER_SHEET,
                    UniverInstanceType.UNIVER_DOC,
                    UniverInstanceType.UNIVER_SLIDE,
                    UniverInstanceType.UNIVER_BASE,
                    UniverInstanceType.UNIVER_BOARD,
                ],
                toJson: (unitId) => JSON.stringify(model.serialize(unitId)),
                parseJson: (json) => JSON.parse(json),
                onLoad: (unitId, resource) => model.load(unitId, resource),
                onUnLoad: (unitId) => model.remove(unitId),
            })
        );
    }
}
