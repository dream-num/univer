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

import { Disposable, ICommandService } from '@univerjs/core';
import { ExpandSheetTableOnPasteCommand } from '@univerjs/sheets-table';
import { ISheetClipboardService } from '@univerjs/sheets-ui';

export class SheetTableClipboardController extends Disposable {
    constructor(
        @ISheetClipboardService clipboard: ISheetClipboardService,
        @ICommandService commands: ICommandService
    ) {
        super();
        this.disposeWithMe(clipboard.addClipboardHook({
            id: ExpandSheetTableOnPasteCommand.id,
            onAfterPaste: (success, paste) => {
                if (success && paste) {
                    commands.syncExecuteCommand(ExpandSheetTableOnPasteCommand.id, paste);
                }
            },
        }));
    }
}
