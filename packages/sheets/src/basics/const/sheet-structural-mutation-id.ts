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

/** IDs shared by structural mutation handlers and sheet range observers. */
export const SheetStructuralMutationId = {
    InsertRow: 'sheet.mutation.insert-row',
    InsertCol: 'sheet.mutation.insert-col',
    RemoveRow: 'sheet.mutation.remove-rows',
    RemoveCol: 'sheet.mutation.remove-col',
    RemoveSheet: 'sheet.mutation.remove-sheet',
    MoveRows: 'sheet.mutation.move-rows',
    MoveCols: 'sheet.mutation.move-columns',
    MoveRange: 'sheet.mutation.move-range',
} as const;
