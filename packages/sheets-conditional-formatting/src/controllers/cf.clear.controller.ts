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

import type { IClearSelectionFormatCommandParams } from '@univerjs/sheets';
import { Disposable, Inject, Injector } from '@univerjs/core';
import { ClearSelectionAllCommand, ClearSelectionFormatCommand, SheetInterceptorService } from '@univerjs/sheets';
import { getClearRangeCfMutations } from '../commands/commands/clear-range-cf.command';

export class ConditionalFormattingClearController extends Disposable {
    constructor(
        @Inject(Injector) injector: Injector,
        @Inject(SheetInterceptorService) sheetInterceptorService: SheetInterceptorService
    ) {
        super();

        this.disposeWithMe(sheetInterceptorService.interceptCommand({
            getMutations: ({ id, params }) => {
                if (id === ClearSelectionFormatCommand.id || id === ClearSelectionAllCommand.id) {
                    return getClearRangeCfMutations(injector, params as Required<IClearSelectionFormatCommandParams>);
                }
                return { redos: [], undos: [] };
            },
        }));
        this.disposeWithMe(sheetInterceptorService.interceptRanges({
            getMutations: (params) => getClearRangeCfMutations(injector, params),
        }));
    }
}
