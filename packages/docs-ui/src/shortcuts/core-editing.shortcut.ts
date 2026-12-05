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

import type { IAccessor } from '@univerjs/core';
import type { IShortcutItem } from '@univerjs/ui';
import { DataStreamTreeTokenType, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { DocSkeletonManagerService } from '@univerjs/docs';
import { DocumentEditArea, IRenderManagerService, withCurrentTypeOfRenderer } from '@univerjs/engine-render';
import { KeyCode, MetaKeys } from '@univerjs/ui';

import { EnterCommand, InsertDocControlCharacterCommand } from '../commands/commands/auto-format.command';
import { DeleteLeftCommand, DeleteRightCommand } from '../commands/commands/doc-delete.command';
import { CloseHeaderFooterCommand } from '../commands/commands/doc-header-footer.command';
import { whenDocAndEditorFocused, whenDocAndEditorFocusedWithBreakLine, whenTextEditorFocused } from './utils';

export const BreakLineShortcut: IShortcutItem = {
    id: EnterCommand.id,
    preconditions: whenDocAndEditorFocusedWithBreakLine,
    binding: KeyCode.ENTER,
};

export const SoftBreakLineShortcut: IShortcutItem = {
    id: InsertDocControlCharacterCommand.id,
    preconditions: whenDocAndEditorFocusedWithBreakLine,
    binding: KeyCode.ENTER | MetaKeys.SHIFT,
    // An unmarked vertical tab is the same manual line break used by DOCX import.
    staticParameters: { value: DataStreamTreeTokenType.COLUMN_BREAK },
};

export const PageBreakShortcut: IShortcutItem = {
    id: InsertDocControlCharacterCommand.id,
    preconditions: whenDocAndEditorFocusedWithBreakLine,
    binding: KeyCode.ENTER | MetaKeys.CTRL_COMMAND,
    staticParameters: { value: DataStreamTreeTokenType.PAGE_BREAK },
};

export const DeleteLeftShortcut: IShortcutItem = {
    id: DeleteLeftCommand.id,
    preconditions: whenDocAndEditorFocused,
    binding: KeyCode.BACKSPACE,
};

export const DeleteRightShortcut: IShortcutItem = {
    id: DeleteRightCommand.id,
    preconditions: whenDocAndEditorFocused,
    binding: KeyCode.DELETE,
};

export function createCloseHeaderFooterShortcut(accessor: IAccessor): IShortcutItem {
    return {
        id: CloseHeaderFooterCommand.id,
        binding: KeyCode.ESC,
        preconditions: (context) => {
            // Matching a shortcut consumes Escape even when its command returns false.
            // Leave it available to an open sidebar while the caret is in the body.
            if (!whenDocAndEditorFocused(context)) {
                return false;
            }

            // Formula editors also register Docs shortcuts without a document renderer.
            const skeleton = withCurrentTypeOfRenderer(
                UniverInstanceType.UNIVER_DOC,
                DocSkeletonManagerService,
                accessor.get(IUniverInstanceService),
                accessor.get(IRenderManagerService)
            );
            const area = skeleton?.getViewModel()?.getEditArea();
            return area === DocumentEditArea.HEADER || area === DocumentEditArea.FOOTER;
        },
    };
}

export const DeleteWordLeftShortcut: IShortcutItem = {
    id: DeleteLeftCommand.id,
    preconditions: whenTextEditorFocused,
    binding: KeyCode.BACKSPACE | MetaKeys.CTRL_COMMAND,
    mac: KeyCode.BACKSPACE | MetaKeys.ALT,
    staticParameters: { granularity: 'word' },
};

export const DeleteWordRightShortcut: IShortcutItem = {
    id: DeleteRightCommand.id,
    preconditions: whenTextEditorFocused,
    mac: KeyCode.DELETE | MetaKeys.ALT,
    staticParameters: { granularity: 'word' },
};

export const DeleteLineStartShortcut: IShortcutItem = {
    id: DeleteLeftCommand.id,
    preconditions: whenTextEditorFocused,
    mac: KeyCode.BACKSPACE | MetaKeys.CTRL_COMMAND,
    staticParameters: { granularity: 'line' },
};

export const DeleteLineEndShortcut: IShortcutItem = {
    id: DeleteRightCommand.id,
    preconditions: whenTextEditorFocused,
    binding: KeyCode.DELETE | MetaKeys.CTRL_COMMAND,
    mac: KeyCode.DELETE | MetaKeys.MAC_CTRL,
    staticParameters: { granularity: 'line' },
};
