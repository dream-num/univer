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

import type { IAccessor, ICommandInfo } from '@univerjs/core';
import { IUndoRedoService, RedoCommandId, UndoCommandId } from '@univerjs/core';

export function getDocumentHistoryMutations(accessor: IAccessor, direction: unknown): ICommandInfo[] {
    if ((direction !== UndoCommandId && direction !== RedoCommandId) || !accessor.has(IUndoRedoService)) return [];
    const history = accessor.get(IUndoRedoService);
    return direction === UndoCommandId
        ? history.pitchTopUndoElement()?.undoMutations ?? []
        : history.pitchTopRedoElement()?.redoMutations ?? [];
}

// Core forwards the exact params object from the active history item to each mutation.
export function isDocumentHistoryMutation(accessor: IAccessor, id: string, params?: object): boolean {
    if (!params || typeof params !== 'object' || !('trigger' in params)) return false;
    return getDocumentHistoryMutations(accessor, params.trigger).some((item) => item.id === id && item.params === params);
}
