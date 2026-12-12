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

import { DependentOn, IConfigService, Inject, Injector, merge, Plugin, UniverInstanceType } from '@univerjs/core';
import { UniverDocsPlugin } from '@univerjs/docs';
import { DOCS_THREAD_COMMENT_PLUGIN_CONFIG_KEY, UniverDocsThreadCommentPlugin } from '@univerjs/docs-thread-comment';
import { UniverDocsUIPlugin } from '@univerjs/docs-ui';
import { UniverDrawingPlugin } from '@univerjs/drawing';
import { IRenderManagerService, UniverRenderEnginePlugin } from '@univerjs/engine-render';
import { UniverThreadCommentPlugin } from '@univerjs/thread-comment';
import { UniverThreadCommentUIPlugin } from '@univerjs/thread-comment-ui';
import type { IUniverDocsThreadCommentUIConfig } from './config/config';
import pkg from '../package.json';
import { PLUGIN_NAME } from './common/const';
import { defaultPluginConfig, DOCS_THREAD_COMMENT_UI_PLUGIN_CONFIG_KEY } from './config/config';
import { ComponentsController } from './controllers/components.controller';
import { DocThreadCommentSelectionController } from './controllers/doc-thread-comment-selection.controller';
import { DocThreadCommentRenderController } from './controllers/render-controllers/render.controller';
import { DocThreadCommentUIController } from './controllers/ui.controller';
import { DocThreadCommentService } from './services/doc-thread-comment.service';

const STARTING_DEPENDENCIES: Array<Parameters<Injector['add']>[0]> = [
    [DocThreadCommentUIController],
    [DocThreadCommentSelectionController],
    [DocThreadCommentService],
];

@DependentOn(
    UniverDocsPlugin,
    UniverDocsThreadCommentPlugin,
    UniverThreadCommentPlugin,
    UniverDrawingPlugin,
    UniverRenderEnginePlugin,
    UniverDocsUIPlugin,
    UniverThreadCommentUIPlugin
)
export class UniverDocsThreadCommentUIPlugin extends Plugin {
    static override pluginName = PLUGIN_NAME;
    static override packageName = pkg.name;
    static override version = pkg.version;
    static override type = UniverInstanceType.UNIVER_DOC;

    constructor(
        private readonly _config: Partial<IUniverDocsThreadCommentUIConfig> = defaultPluginConfig,
        @Inject(Injector) protected _injector: Injector,
        @IRenderManagerService private readonly _renderManagerSrv: IRenderManagerService,
        @IConfigService private readonly _configService: IConfigService
    ) {
        super();

        // Manage the plugin configuration.
        const { menu, ...rest } = merge(
            {},
            defaultPluginConfig,
            this._config
        );
        if (menu) {
            this._configService.setConfig('menu', menu, { merge: true });
        }
        this._configService.setConfig(DOCS_THREAD_COMMENT_UI_PLUGIN_CONFIG_KEY, rest);
        if (rest.serverAddsCommentAnchor !== undefined) {
            this._configService.setConfig(DOCS_THREAD_COMMENT_PLUGIN_CONFIG_KEY, { serverAddsCommentAnchor: rest.serverAddsCommentAnchor }, { merge: true });
        }
    }

    override onStarting(): void {
        this._injector.add([ComponentsController]);
        this._injector.get(ComponentsController);
        STARTING_DEPENDENCIES.forEach((dep) => {
            this._injector.add(dep);
        });
    }

    override onRendered(): void {
        this._initRenderModule();

        this._injector.get(DocThreadCommentSelectionController);
        this._injector.get(DocThreadCommentUIController);
    }

    private _initRenderModule() {
        this._renderManagerSrv.registerRenderModule(UniverInstanceType.UNIVER_DOC, [DocThreadCommentRenderController]);
    }
}
