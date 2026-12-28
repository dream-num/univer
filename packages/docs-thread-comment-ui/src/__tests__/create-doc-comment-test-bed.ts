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

import type { DocumentDataModel, IDocumentBody, IDocumentData, Injector } from '@univerjs/core';
import type { IThreadComment } from '@univerjs/thread-comment';
import {
    CustomDecorationType,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { DocSelectionManagerService } from '@univerjs/docs';
import { DEFAULT_DOC_SUBUNIT_ID } from '@univerjs/docs-thread-comment';
import { IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import {
    IThreadCommentAuthzService,
    IThreadCommentDataSourceService,
    ThreadCommentAuthzService,
    ThreadCommentDataSourceService,
    ThreadCommentModel,
} from '@univerjs/thread-comment';
import {
    SetActiveCommentOperation,
    ThreadCommentDraftService,
    ThreadCommentPanelService,
} from '@univerjs/thread-comment-ui';
import threadCommentEnUS from '@univerjs/thread-comment-ui/locale/en-US';
import {
    ComponentManager,
    ContextMenuHostService,
    DesktopSidebarService,
    IContextMenuHostService,
    ISidebarService,
} from '@univerjs/ui';
import docsThreadCommentEnUS from '../locale/en-US';
import { DocThreadCommentService } from '../services/doc-thread-comment.service';

export const DOC_ID = 'doc-thread-comment-panel-test';

export function createDocData(decorationIds: string[]): IDocumentData {
    return {
        id: DOC_ID,
        body: {
            dataStream: 'Alpha beta gamma\r\n',
            textRuns: [],
            paragraphs: [],
            sectionBreaks: [],
            customBlocks: [],
            customDecorations: decorationIds.map((id) => ({
                id,
                type: CustomDecorationType.COMMENT,
                startIndex: 0,
                endIndex: 4,
            })),
        },
        documentStyle: {
            pageSize: {
                width: 594.3,
                height: 840.51,
            },
            marginTop: 72,
            marginBottom: 72,
            marginRight: 90,
            marginLeft: 90,
        },
    };
}

function createTextBody(text: string): IDocumentBody {
    const dataStream = `${text}\r\n`;
    return {
        dataStream,
        textRuns: [],
        paragraphs: [
            {
                startIndex: dataStream.length - 2,
                paragraphId: `paragraph-${text}`,
            },
        ],
        sectionBreaks: [
            {
                sectionId: `section-${text}`,
                startIndex: dataStream.length - 1,
            },
        ],
    };
}

export function createThread(id: string, text: string): IThreadComment {
    return {
        id,
        threadId: id,
        ref: `Range ${id}`,
        unitId: DOC_ID,
        subUnitId: DEFAULT_DOC_SUBUNIT_ID,
        dT: '2026-06-17T00:00:00.000Z',
        personId: 'user-1',
        resolved: false,
        text: createTextBody(text),
    };
}

export function createDocCommentTestBed(data = createDocData([])) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const get = injector.get.bind(injector) as Injector['get'];
    const localeService = get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: { ...threadCommentEnUS, ...docsThreadCommentEnUS } });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');

    injector.add([ComponentManager]);
    injector.add([DocSelectionManagerService]);
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([IThreadCommentAuthzService, { useClass: ThreadCommentAuthzService }]);
    injector.add([IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }]);
    injector.add([ThreadCommentModel]);
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injector.add([ThreadCommentDraftService]);
    injector.add([ThreadCommentPanelService]);
    injector.add([DocThreadCommentService]);

    const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, data);
    get(IUniverInstanceService).focusUnit(DOC_ID);
    get(UserManagerService).setCurrentUser({ userID: 'user-1', name: 'Ada' });
    get(ICommandService).registerCommand(SetActiveCommentOperation);

    return { univer, injector, get, doc, threadCommentModel: get(ThreadCommentModel) };
}
