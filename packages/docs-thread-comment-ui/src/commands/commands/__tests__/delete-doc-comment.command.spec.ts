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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import { CustomDecorationType, ICommandService, IUniverInstanceService, Univer, UniverInstanceType } from '@univerjs/core';
import {
    DocReviewService,
    DocSelectionManagerService,
    DocStateEmitService,
    ReviewDocumentRevisionCommand,
    RichTextEditingMutation,
} from '@univerjs/docs';
import { IRenderManagerService, RenderManagerService } from '@univerjs/engine-render';
import { UnitAction } from '@univerjs/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DeleteDocCommentComment } from '../delete-doc-comment.command';

function createDocData(id: string): IDocumentData {
    return {
        id,
        body: {
            dataStream: 'Hello world\r\n',
            customDecorations: [{ id: 'c1', startIndex: 0, endIndex: 5, type: CustomDecorationType.COMMENT }],
        },
        headers: {
            'header-1': {
                headerId: 'header-1',
                body: {
                    dataStream: 'Header text\r\n',
                    customDecorations: [{ id: 'h1', startIndex: 0, endIndex: 5, type: CustomDecorationType.COMMENT }],
                },
            },
        },
        documentStyle: {
            pageSize: { width: 100, height: 100 },
            marginTop: 0,
            marginBottom: 0,
            marginLeft: 0,
            marginRight: 0,
        },
    };
}

describe('DeleteDocCommentComment', () => {
    let univer: Univer;
    let injector: ReturnType<Univer['__getInjector']>;
    let commandService: ICommandService;

    beforeEach(() => {
        univer = new Univer();
        univer.registerPlugin(UniverDocsPlugin);
        injector = univer.__getInjector();
        injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
        commandService = injector.get(ICommandService);
        commandService.registerCommand(DeleteDocCommentComment);
        commandService.registerCommand(ReviewDocumentRevisionCommand);
        commandService.registerCommand(RichTextEditingMutation);
    });

    afterEach(() => {
        univer.dispose();
    });

    it.each(['direct', 'suggest'] as const)('removes a comment anchor in %s mode', async (mode) => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());

        injector.get(DocReviewService).setWriteMode(doc, mode);
        const ok = await commandService.executeCommand(DeleteDocCommentComment.id, { unitId: 'doc-1', commentId: 'c1' });

        expect(ok).toBe(true);
        expect(doc.getBody()?.customDecorations).toEqual([]);
    });

    it.each([
        ['header-1', 'h1', 'footer-1'],
        ['footer-1', 'f1', 'header-1'],
    ])('only removes the comment decoration in %s', async (segmentId, commentId, otherSegmentId) => {
        const data = createDocData('doc-1');
        data.footers = {
            'footer-1': {
                footerId: 'footer-1',
                body: {
                    dataStream: 'Footer text\r\n',
                    customDecorations: [{ id: 'f1', startIndex: 0, endIndex: 5, type: CustomDecorationType.COMMENT }],
                },
            },
        };
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, data);
        const unitId = doc.getUnitId();
        injector.get(IUniverInstanceService).focusUnit(unitId);
        const permissions = injector.get(IPermissionService);
        setDocumentPermissionValue(permissions, unitId, unitId, UnitAction.Edit, false);
        setDocumentPermissionValue(permissions, unitId, unitId, UnitAction.Comment, true);
        const beforeBody = structuredClone(doc.getBody());
        const beforeOther = structuredClone(doc.getSelfOrHeaderFooterModel(otherSegmentId)?.getBody());
        const beforeText = doc.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.dataStream;

        const ok = await commandService.executeCommand(DeleteDocCommentComment.id, { unitId, commentId, segmentId });

        expect(ok).toBe(true);
        const target = doc.getSelfOrHeaderFooterModel(segmentId)?.getBody();
        expect(target?.customDecorations).toEqual([]);
        expect(target?.dataStream).toBe(beforeText);
        expect(doc.getBody()).toEqual(beforeBody);
        expect(doc.getSelfOrHeaderFooterModel(otherSegmentId)?.getBody()).toEqual(beforeOther);
    });

    it('keeps the body intact when the target segment is missing', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());
        const before = structuredClone(doc.getBody());
        const ok = await commandService.executeCommand(DeleteDocCommentComment.id, {
            unitId: doc.getUnitId(),
            commentId: 'c1',
            segmentId: 'missing',
        });

        expect(ok).toBe(false);
        expect(doc.getBody()).toEqual(before);
    });

    it('rejects an incomplete delete request without changing the document', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());

        const ok = await commandService.executeCommand(DeleteDocCommentComment.id);

        expect(ok).toBe(false);
        expect(doc.getBody()?.customDecorations).toEqual([{ id: 'c1', startIndex: 0, endIndex: 5, type: CustomDecorationType.COMMENT }]);
    });

    it('allows a commenter without Edit permission to remove body and header comment decorations', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());
        const permissions = injector.get(IPermissionService);
        setDocumentPermissionValue(permissions, 'doc-1', 'doc-1', UnitAction.Edit, false);
        setDocumentPermissionValue(permissions, 'doc-1', 'doc-1', UnitAction.Comment, true);

        const outgoing: string[] = [];
        const listener = commandService.onMutationExecutedForCollab((info, options) => {
            if (!options?.onlyLocal && !options?.fromCollab) {
                outgoing.push(info.id);
            }
        });
        try {
            const bodyOk = await commandService.executeCommand(DeleteDocCommentComment.id, {
                unitId: 'doc-1',
                commentId: 'c1',
            });
            const headerOk = await commandService.executeCommand(DeleteDocCommentComment.id, {
                unitId: 'doc-1',
                commentId: 'h1',
                segmentId: 'header-1',
            });

            expect(bodyOk).toBe(true);
            expect(headerOk).toBe(true);
            expect(outgoing).toEqual([RichTextEditingMutation.id, RichTextEditingMutation.id]);
            expect(doc.getBody()?.customDecorations).toEqual([]);
            expect(doc.getSelfOrHeaderFooterModel('header-1')?.getBody()?.customDecorations).toEqual([]);
        } finally {
            listener.dispose();
        }
    });

    it('denies deleting a comment decoration when UnitAction.Comment is false even if Edit is true', async () => {
        const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, createDocData('doc-1'));
        injector.get(IUniverInstanceService).focusUnit(doc.getUnitId());
        const permissions = injector.get(IPermissionService);
        setDocumentPermissionValue(permissions, 'doc-1', 'doc-1', UnitAction.Edit, true);
        setDocumentPermissionValue(permissions, 'doc-1', 'doc-1', UnitAction.Comment, false);

        const ok = await commandService.executeCommand(DeleteDocCommentComment.id, {
            unitId: 'doc-1',
            commentId: 'c1',
        });
        expect(ok).toBe(false);
        expect(doc.getBody()?.customDecorations).toHaveLength(1);
    });
});
