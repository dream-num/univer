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

import { Disposable, ICommandService, Inject, Injector } from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '../commands/mutations/core-editing.mutation';
import { prepareRichTextEdit } from '../commands/commands/prepare-rich-text-edit';
import { RICH_TEXT_EDITING_MUTATION_ID } from '../commands/mutations/core-editing.mutation-id';

/**
 * Prepare local text edits after permission checks and before mutation execution.
 * UniverDocsPlugin registers this controller. Custom command setups must initialize it once.
 */
export class DocRichTextEditController extends Disposable {
    constructor(
        @ICommandService commands: ICommandService,
        @Inject(Injector) injector: Injector
    ) {
        super();
        this.disposeWithMe(commands.beforeCommandExecuted(({ id, params }, options) => {
            if (id === RICH_TEXT_EDITING_MUTATION_ID) {
                injector.invoke(prepareRichTextEdit, params as IRichTextEditingMutationParams, options);
            }
        }));
    }
}
