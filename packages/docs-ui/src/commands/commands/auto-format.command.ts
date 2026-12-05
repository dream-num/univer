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

import type { DocumentDataModel, ICommand } from '@univerjs/core';
import {
    CommandType,
    DataStreamTreeTokenType,
    ICommandService,
    IUniverInstanceService,
    sequenceExecuteAsync,
    SHEET_EDITOR_UNITS,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSelectionManagerService, InsertTextCommand } from '@univerjs/docs';
import { getTextRunForSelection } from '../../basics/paragraph';
import { DocAutoFormatService } from '../../services/doc-auto-format.service';
import { DocMenuStyleService } from '../../services/doc-menu-style.service';
import { getEditorRuntimeConfig } from '../../services/editor/editor-runtime-config';

const TabCommandId = 'doc.command.tab';

export interface ITabCommandParams {
    shift?: boolean;
}

const inlineCharacters = [DataStreamTreeTokenType.TAB, DataStreamTreeTokenType.COLUMN_BREAK, DataStreamTreeTokenType.PAGE_BREAK] as const;
type InlineCharacter = typeof inlineCharacters[number];

export const InsertDocControlCharacterCommand: ICommand<{ value: InlineCharacter }> = {
    id: 'doc.command.insert-control-character',
    type: CommandType.COMMAND,
    handler(accessor, params) {
        const unit = accessor.get(IUniverInstanceService).getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        const selections = accessor.get(DocSelectionManagerService);
        const range = selections.getActiveTextRange();
        const body = unit?.getSelfOrHeaderFooterModel(range?.segmentId)?.getBody();
        if (!unit || !range || !body || !params || !inlineCharacters.includes(params.value) || selections.getRectRanges()?.length) {
            return false;
        }
        const unitId = unit.getUnitId();
        const styles = accessor.get(DocMenuStyleService);
        const style = getTextRunForSelection(
            body,
            range,
            styles.getDefaultStyle(),
            styles.getStyleCache(),
            SHEET_EDITOR_UNITS.includes(unitId),
            getEditorRuntimeConfig(unit)?.inheritParagraphStartStyle === true
        );
        const offset = range.startOffset + 1;
        return accessor.get(ICommandService).syncExecuteCommand(InsertTextCommand.id, {
            unitId,
            range,
            segmentId: range.segmentId,
            body: { dataStream: params.value, textRuns: [{ ...style, st: 0, ed: 1 }] },
            textRanges: [{ startOffset: offset, endOffset: offset, collapsed: true, segmentId: range.segmentId, style: range.style }],
        });
    },
};

export const TabCommand: ICommand<ITabCommandParams> = {
    id: TabCommandId,
    type: CommandType.COMMAND,
    async handler(accessor, params) {
        const autoFormatService = accessor.get(DocAutoFormatService);
        const mutations = autoFormatService.onAutoFormat(TabCommand.id, params);

        return (await sequenceExecuteAsync(mutations, accessor.get(ICommandService))).result;
    },
};

const AfterSpaceCommandId = 'doc.command.after-space';

export const AfterSpaceCommand: ICommand = {
    id: AfterSpaceCommandId,
    type: CommandType.COMMAND,
    async handler(accessor) {
        const autoFormatService = accessor.get(DocAutoFormatService);
        const mutations = autoFormatService.onAutoFormat(AfterSpaceCommand.id);

        return (await sequenceExecuteAsync(mutations, accessor.get(ICommandService))).result;
    },
};

export const EnterCommand: ICommand = {
    id: 'doc.command.enter',
    type: CommandType.COMMAND,
    async handler(accessor) {
        const autoFormatService = accessor.get(DocAutoFormatService);
        const mutations = autoFormatService.onAutoFormat(EnterCommand.id);

        return (await sequenceExecuteAsync(mutations, accessor.get(ICommandService))).result;
    },
};
