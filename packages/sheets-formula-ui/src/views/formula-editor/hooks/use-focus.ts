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

import type { Editor } from '@univerjs/docs-ui';
import { Tools } from '@univerjs/core';
import { IEditorService } from '@univerjs/docs-ui';
import { useDependency, useEvent } from '@univerjs/ui';
import { isEventTargetInSameFormulaEmbedInteractionBoundary } from '../formula-embed-integration.service';

export function focusFormulaEditor(
    editorService: Pick<IEditorService, 'focus'>,
    editor?: Pick<Editor, 'getEditorId' | 'getSelectionRanges' | 'setSelectionRanges' | 'getDocumentData' | 'docSelectionRenderService'>,
    offset?: number
) {
    if (!editor) {
        return;
    }

    // Blurring the previous editor can publish its stale rendered selection.
    const selections = [...editor.getSelectionRanges()];
    editorService.focus(editor.getEditorId());
    editor.docSelectionRenderService.focus();
    if (editor.docSelectionRenderService.isOnPointerEvent) {
        return;
    }

    if (Tools.isDefine(offset)) {
        editor.setSelectionRanges([{ startOffset: offset, endOffset: offset }]);
    } else if (!selections.length) {
        const body = editor.getDocumentData().body?.dataStream ?? '\r\n';
        const offset = Math.max(body.length - 2, 0);
        editor.setSelectionRanges([{ startOffset: offset, endOffset: offset }]);
    } else {
        editor.setSelectionRanges(selections);
    }
}

export function getFormulaEditorMouseUpActions(options: {
    isActive: boolean;
    isFocusingAtRender: boolean | undefined;
    isPointerSelecting: boolean | undefined;
}) {
    // Pointer-down can focus the DOM before the formula bar has synchronized its caret.
    // Keep the render-time focus check and notify an inactive host independently.
    const refocus = !options.isPointerSelecting && !options.isFocusingAtRender;
    return {
        notifyFocus: refocus || (!options.isPointerSelecting && !options.isActive),
        refocus,
    };
}

export function hasActiveFormulaEmbedInteraction(scopeElement: HTMLElement | null | undefined): boolean {
    const ownerDocument = scopeElement?.ownerDocument;
    return isEventTargetInSameFormulaEmbedInteractionBoundary(scopeElement, ownerDocument?.activeElement);
}

export const useFocus = (editor?: Editor) => {
    const editorService = useDependency(IEditorService);
    const focus = useEvent((offset?: number) => {
        focusFormulaEditor(editorService, editor, offset);
    });

    return focus;
};
