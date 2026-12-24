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

import type { DocumentDataModel, IAccessor, ICommandInfo } from '@univerjs/core';
import {
    CommandType,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    IUniverInstanceService,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSelectionManagerService } from '@univerjs/docs';
import { IEditorService } from '@univerjs/docs-ui';
import {
    INTERCEPTOR_POINT,
    SetRangeValuesMutation,
    SetSelectionsOperation,
    SetWorksheetActiveOperation,
    SheetInterceptorService,
} from '@univerjs/sheets';

export function isStyleChange(accessor: IAccessor, command: ICommandInfo): boolean {
    const { id } = command;
    if (id === SetRangeValuesMutation.id || id === SetSelectionsOperation.id || id === SetWorksheetActiveOperation.id) return true;
    return command.type === CommandType.MUTATION
        && !!accessor.get(SheetInterceptorService).fetchThroughInterceptors(INTERCEPTOR_POINT.STYLE_MUTATION)(false, command);
}

export function getFontStyleAtCursor(accessor: IAccessor) {
    const univerInstanceService = accessor.get(IUniverInstanceService);
    const textSelectionService = accessor.get(DocSelectionManagerService);
    const editorService = accessor.get(IEditorService);

    const editorUnitId = editorService.getFocusId() ?? DOCS_NORMAL_EDITOR_UNIT_ID_KEY;
    const editorDataModel = univerInstanceService.getUnit<DocumentDataModel>(editorUnitId, UniverInstanceType.UNIVER_DOC);
    const activeTextRange = textSelectionService.getActiveTextRange();

    if (editorDataModel == null || activeTextRange == null) return null;

    const textRuns = editorDataModel.getBody()?.textRuns;

    if (textRuns == null) return;

    const { startOffset, endOffset } = activeTextRange;
    const textRun = textRuns.find(({ st, ed }) => startOffset >= st && endOffset <= ed);

    if (textRun == null) return;

    return {
        ...textRun,
        ts: {
            ...textRun.ts,
            fs: textRun.ts?.fs ?? editorDataModel.getDocumentStyle().textStyle?.fs,
        },
    };
}
