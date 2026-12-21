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

import type { IDisposable } from '../../common/di';
import type { UniverInstanceType } from '../../common/unit';
import type { IResources } from '../resource-manager/type';
import { createIdentifier } from '../../common/di';

export type SaveSnapshotHook<T = object> = (unitId: string, snapshot: T) => void;

export const IResourceLoaderService = createIdentifier<IResourceLoaderService>('resource-loader-service');
export interface IResourceLoaderService {
    saveUnit<T = object>(unitId: string): T & { resources: IResources } | null;
    registerSaveSnapshotHook<T = object>(type: UniverInstanceType, hook: SaveSnapshotHook<T>): IDisposable;
}
