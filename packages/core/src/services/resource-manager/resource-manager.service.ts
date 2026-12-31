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

import { Subject } from 'rxjs';
import type { IResourceHook, IResourceManagerService, IResourceName, IResources } from './type';
import { UniverInstanceType } from '../../common/unit';
import { Disposable, toDisposable } from '../../shared/lifecycle';
import { ILogService } from '../log/log.service';

export class ResourceManagerService extends Disposable implements IResourceManagerService {
    private _resourceMap = new Map<IResourceName, IResourceHook>();

    private readonly _register$ = new Subject<IResourceHook>();
    public readonly register$ = this._register$.asObservable();

    constructor(@ILogService private readonly _logService: ILogService) {
        super();
    }

    public getAllResourceHooks() {
        const list = [...this._resourceMap.values()];
        return list;
    }

    public getResources(unitId: string): IResources;
    public getResources(unitId: string, type: UniverInstanceType, storedResources?: IResources): IResources;
    public getResources(unitId: string, type?: UniverInstanceType, storedResources?: IResources): IResources {
        if (type) {
            const resources = this.getResourcesByType(unitId, type);
            if (type === UniverInstanceType.UNIVER_DOC && storedResources?.length) {
                // Only the plugin that owns a stored resource can replace or clear it.
                const serialized = new Set(resources.map((entry) => entry.name));
                for (const entry of storedResources) {
                    if (!serialized.has(entry.name)) resources.push({ ...entry });
                }
            }
            return resources;
        }

        const resourceHooks = this.getAllResourceHooks();
        const resources = resourceHooks.map((resourceHook) => {
            const data = resourceHook.toJson(unitId);
            return {
                name: resourceHook.pluginName,
                data,
            };
        });
        return resources;
    }

    public getResourcesByType(unitId: string, type: UniverInstanceType) {
        const resourceHooks = this.getAllResourceHooks();
        const resources: IResources = [];
        for (let i = 0; i < resourceHooks.length; i++) {
            const resourceHook = resourceHooks[i];
            if (!resourceHook.businesses.includes(type)) {
                continue;
            }
            const data = resourceHook.toJson(unitId);
            resources.push({
                name: resourceHook.pluginName,
                data,
            });
        }
        return resources;
    }

    public registerPluginResource<T = unknown>(hook: IResourceHook<T>) {
        const resourceName = hook.pluginName;
        if (this._resourceMap.has(resourceName)) {
            throw new Error(`the pluginName is registered {${resourceName}}`);
        }
        this._resourceMap.set(resourceName, hook);
        this._register$.next(hook);
        return toDisposable(() => this._resourceMap.delete(resourceName));
    }

    public disposePluginResource(pluginName: IResourceName) {
        this._resourceMap.delete(pluginName);
    }

    public loadResources(unitId: string, resources?: IResources) {
        const hooks = this.getAllResourceHooks();
        for (let i = 0; i < hooks.length; i++) {
            const hook = hooks[i];
            const data = resources?.find((resource) => resource.name === hook.pluginName)?.data;
            if (data) {
                try {
                    const model = hook.parseJson(data);
                    hook.onLoad(unitId, model);
                } catch (err: unknown) {
                    this._logService.error('[ResourceManagerService]', 'loadResources error', err);
                }
            }
        }
    }

    public unloadResources(unitId: string, type: UniverInstanceType) {
        const hooks = this.getAllResourceHooks();
        for (let i = 0; i < hooks.length; i++) {
            const hook = hooks[i];
            if (!hook.businesses.includes(type)) {
                continue;
            }
            hook.onUnLoad(unitId);
        }
    }

    override dispose(): void {
        this._register$.complete();
        this._resourceMap.clear();
    }
}
