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

import type { DocumentDataModel, ICommand, IDocumentData } from '@univerjs/core';
import {
    DocumentFlavor,
    ICommandService,
    IUniverInstanceService,
    PageOrientType,
    UniverInstanceType,
} from '@univerjs/core';
import { DocReviewService, RichTextEditingMutation, UpdateDocumentSectionCommand } from '@univerjs/docs';
import { describe, expect, it, onTestFinished } from 'vitest';
import { DocPageSetupCommand } from '../doc-page-setup.command';
import { createCommandTestBed } from './create-command-test-bed';

function createBaseDoc(dataStream = 'Hello world\r\n'): IDocumentData {
    return {
        id: 'test-doc',
        body: {
            dataStream,
            textRuns: [{
                st: 0,
                ed: dataStream.length - 2,
                ts: {},
            }],
            paragraphs: [{ paragraphId: 'para_docs_ui_fixture_22', startIndex: dataStream.length - 2 }],
            sectionBreaks: [{
                sectionId: 'section_fixture_base',
                startIndex: dataStream.length - 1,
            }],
            customBlocks: [],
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

describe('DocPageSetupCommand', () => {
    it('suggests page size and orientation through Page Setup while keeping inherited margins', async () => {
        const data = createBaseDoc();
        data.documentStyle.documentFlavor = DocumentFlavor.TRADITIONAL;
        const { univer, get } = createCommandTestBed(data);
        onTestFinished(() => univer.dispose());
        const document = get(IUniverInstanceService).getUnit<DocumentDataModel>(data.id, UniverInstanceType.UNIVER_DOC)!;
        get(DocReviewService).setWriteMode(document, 'suggest');
        const commandService = get(ICommandService);
        commandService.registerCommand(DocPageSetupCommand);
        commandService.registerCommand(UpdateDocumentSectionCommand);
        commandService.registerCommand(RichTextEditingMutation as unknown as ICommand);
        const geometry = { pageSize: { width: 816, height: 1056 }, pageOrient: PageOrientType.LANDSCAPE, marginTop: 72, marginBottom: 72, marginRight: 90, marginLeft: 90 };
        expect(await commandService.executeCommand(DocPageSetupCommand.id, geometry)).toBe(true);
        const body = document.getBody()!;
        expect(body.sectionBreaks![0].pageSize).toEqual({ width: 1056, height: 816 });
        const records = Object.values(body.revisions!);
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({ kind: 'format', target: 'section' });
        if (records[0].kind !== 'format') throw new Error('Expected a section format change');
        expect(records[0].properties.map((p) => p.key).sort()).toEqual(['pageOrient', 'pageSize']);
        expect(await commandService.executeCommand(DocPageSetupCommand.id, geometry)).toBe(true);
        expect(Object.keys(document.getBody()!.revisions!)).toHaveLength(1);
    });
});
