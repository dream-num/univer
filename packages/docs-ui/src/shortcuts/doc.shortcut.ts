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
import {
    BreakLineShortcut,
    createCloseHeaderFooterShortcut,
    DeleteLeftShortcut,
    DeleteLineEndShortcut,
    DeleteLineStartShortcut,
    DeleteRightShortcut,
    DeleteWordLeftShortcut,
    DeleteWordRightShortcut,
    SoftBreakLineShortcut,
} from './core-editing.shortcut';
import {
    MoveCursorDocumentEndShortcut,
    MoveCursorDocumentStartShortcut,
    MoveCursorDownShortcut,
    MoveCursorLeftShortcut,
    MoveCursorLineEndShortcut,
    MoveCursorLineStartShortcut,
    MoveCursorParagraphDownShortcut,
    MoveCursorParagraphUpShortcut,
    MoveCursorRightShortcut,
    MoveCursorUpShortcut,
    MoveCursorWordLeftShortcut,
    MoveCursorWordRightShortcut,
    MoveSelectionDocumentEndShortcut,
    MoveSelectionDocumentStartShortcut,
    MoveSelectionDownShortcut,
    MoveSelectionLeftShortcut,
    MoveSelectionLineEndShortcut,
    MoveSelectionLineStartShortcut,
    MoveSelectionParagraphDownShortcut,
    MoveSelectionParagraphUpShortcut,
    MoveSelectionRightShortcut,
    MoveSelectionUpShortcut,
    MoveSelectionWordLeftShortcut,
    MoveSelectionWordRightShortcut,
    SelectAllShortcut,
} from './cursor.shortcut';
import { ShiftTabShortCut, TabShortCut } from './format.shortcut';
import {
    H1HeadingShortcut,
    H2HeadingShortcut,
    H3HeadingShortcut,
    H4HeadingShortcut,
    H5HeadingShortcut,
    NormalTextHeadingShortcut,
} from './heading.shortcut';
import {
    AlignCenterShortCut,
    AlignJustifyShortCut,
    AlignLeftShortCut,
    AlignRightShortCut,
    BoldShortCut,
    BulletListShortCut,
    ItalicShortCut,
    OrderListShortCut,
    StrikeThroughShortCut,
    SubscriptShortCut,
    SuperscriptShortCut,
    UnderlineShortCut,
} from './toolbar.shortcut';

/** Typing, deleting, caret and heading keys, shared by the desktop and mobile editors. */
export function createDocEditingShortcuts(accessor: IAccessor): IShortcutItem[] {
    return [
        MoveCursorUpShortcut,
        MoveCursorDownShortcut,
        MoveCursorRightShortcut,
        MoveCursorLeftShortcut,
        MoveSelectionUpShortcut,
        MoveSelectionDownShortcut,
        MoveSelectionLeftShortcut,
        MoveSelectionRightShortcut,
        MoveCursorLineStartShortcut,
        MoveCursorLineEndShortcut,
        MoveSelectionLineStartShortcut,
        MoveSelectionLineEndShortcut,
        MoveCursorParagraphUpShortcut,
        MoveCursorParagraphDownShortcut,
        MoveSelectionParagraphUpShortcut,
        MoveSelectionParagraphDownShortcut,
        MoveCursorDocumentStartShortcut,
        MoveCursorDocumentEndShortcut,
        MoveSelectionDocumentStartShortcut,
        MoveSelectionDocumentEndShortcut,
        MoveCursorWordLeftShortcut,
        MoveCursorWordRightShortcut,
        MoveSelectionWordLeftShortcut,
        MoveSelectionWordRightShortcut,
        SelectAllShortcut,
        DeleteLeftShortcut,
        DeleteWordLeftShortcut,
        DeleteWordRightShortcut,
        DeleteLineStartShortcut,
        DeleteLineEndShortcut,
        DeleteRightShortcut,
        createCloseHeaderFooterShortcut(accessor),
        BreakLineShortcut,
        SoftBreakLineShortcut,
        ShiftTabShortCut,
        NormalTextHeadingShortcut,
        H1HeadingShortcut,
        H2HeadingShortcut,
        H3HeadingShortcut,
        H4HeadingShortcut,
        H5HeadingShortcut,
    ];
}

/** Inline format, alignment and list keys, shared by the desktop and mobile editors. */
export const DOC_FORMAT_SHORTCUTS: IShortcutItem[] = [
    BoldShortCut,
    ItalicShortCut,
    UnderlineShortCut,
    StrikeThroughShortCut,
    SubscriptShortCut,
    SuperscriptShortCut,
    AlignCenterShortCut,
    AlignJustifyShortCut,
    AlignRightShortCut,
    AlignLeftShortCut,
    OrderListShortCut,
    BulletListShortCut,
    TabShortCut,
];
