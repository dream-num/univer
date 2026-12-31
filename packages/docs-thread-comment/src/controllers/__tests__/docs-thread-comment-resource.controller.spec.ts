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

import type { IDocumentData } from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import {
    BuildTextUtils,
    CustomDecorationType,
    DocumentFlavor,
    ICommandService,
    IResourceLoaderService,
    IUniverInstanceService,
    JSONX,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import {
    DOCUMENT_UNIT_PERMISSION_ACTIONS,
    registerDocumentReviewCommentLookup,
    ReviewDocumentRevisionCommand,
    RichTextEditingMutation,
} from '@univerjs/docs';
import {
    AddCommentCommand,
    AddCommentMutation,
    DeleteCommentMutation,
    IThreadCommentDataSourceService,
    ThreadCommentDataSourceService,
    ThreadCommentModel,
} from '@univerjs/thread-comment';
import { afterEach, describe, expect, it } from 'vitest';
import { AddDocCommentDecorationMutation } from '../../commands/commands/create-doc-text-range-comment.command';
import { DEFAULT_DOC_SUBUNIT_ID } from '../../common/const';
import { UniverDocsThreadCommentPlugin } from '../../plugin';
import {
    DOC_UNIVER_THREAD_COMMENT_PLUGIN,
    DocsThreadCommentResourceController,
} from '../docs-thread-comment-resource.controller';
import '@univerjs/docs/facade';

describe('DocsThreadCommentResourceController', () => {
    let univer: Univer | undefined;

    afterEach(() => univer?.dispose());

    it.each(['accept', 'reject', 'accept-text', 'reject-text', 'missing', 'recreated', 'ambiguous', 'overlap', 'removed-before-undo', 'recreated-before-undo', 'controller-disposed', 'lookup-replaced'] as const)('reviews a deleted Word comment reference and preserves independent comments (%s)', async (scenario) => {
        univer = new Univer();
        univer.registerPlugin(UniverDocsThreadCommentPlugin);
        const unitId = 'review-comments';
        const id = 'word-comment-0';
        const revisionId = 'word/document.xml-revision-id-25';
        const comment = {
            id,
            threadId: id,
            ref: 'Anchor',
            unitId,
            subUnitId: DEFAULT_DOC_SUBUNIT_ID,
            dT: '2024-01-01',
            authorName: 'Reader',
            personId: 'reader',
            text: { dataStream: 'Comment\r\n' },
            sourceWordAnchor: { referenceRevisionId: revisionId, markers: [{ kind: 'Reference', scope: ['del', '25'] }] },
            children: [{ id: 'child', threadId: id, parentId: id, ref: '', dT: '2024-01-02', personId: 'peer', text: { dataStream: 'Reply\r\n' } }],
        };
        const decoration = { id, type: CustomDecorationType.COMMENT, startIndex: 4, endIndex: 9 };
        const data: IDocumentData = {
            id: unitId,
            documentStyle: {},
            body: { dataStream: 'The Anchor.\r\n', paragraphs: [{ startIndex: 11, paragraphId: 'para_main' }], sectionBreaks: [{ startIndex: 12, sectionId: 'section_main' }], customDecorations: [decoration], revisions: { [revisionId]: { kind: 'delete', author: { name: 'Editor' }, at: { offset: 10, bias: 'left' }, fragment: { dataStream: '' }, commentReferenceId: id, source: { part: 'word/document.xml', id: '25' } } } },
            resources: [{ name: DOC_UNIVER_THREAD_COMMENT_PLUGIN, data: JSON.stringify({ [DEFAULT_DOC_SUBUNIT_ID]: [comment] }) }],
        };
        const split = scenario === 'accept-text' || scenario === 'reject-text';
        if (split) {
            const run = {
                kind: 'delete' as const,
                at: { offset: 10, bias: 'left' as const },
                author: { name: 'Writer' },
                date: '2026-01-01T00:00:00Z',
            };
            const revisions = data.body!.revisions!;
            const reference = revisions[revisionId];
            if (reference.kind !== 'delete') throw new Error('Expected a deleted reference');
            data.body!.customDecorations = [];
            data.body!.revisions = {
                left: { ...run, order: 0, fragment: { dataStream: 'A' }, source: { part: 'word/document.xml', id: '24' } },
                [revisionId]: { ...reference, order: 1 },
                right: { ...run, order: 2, fragment: { dataStream: 'B' }, source: { part: 'word/document.xml', id: '26' } },
            };
        }
        univer.createUnit(UniverInstanceType.UNIVER_DOC, data);
        const injector = univer.__getInjector();
        injector.get(IUniverInstanceService).focusUnit(unitId);
        const doc = FUniver.newAPI(injector).getActiveDocument()!;
        for (const point of DOCUMENT_UNIT_PERMISSION_ACTIONS) await doc.getPermission().setPoint(point, true);
        const model = injector.get(ThreadCommentModel);
        const commands = injector.get(ICommandService);
        commands.registerCommand(ReviewDocumentRevisionCommand);
        const target = { unitId, subUnitId: DEFAULT_DOC_SUBUNIT_ID };
        const active = () => JSON.parse(doc.save().resources?.find((item) => item.name === DOC_UNIVER_THREAD_COMMENT_PLUGIN)?.data || '{}')[DEFAULT_DOC_SUBUNIT_ID] ?? [];
        expect(model.getThread(unitId, DEFAULT_DOC_SUBUNIT_ID, id)?.children).toHaveLength(1);
        if (split) {
            expect(doc.getTrackedChangeById(revisionId)!.reject()).toBe(true);
            expect(active()).toHaveLength(1);
            const remaining = doc.getTrackedChanges();
            expect(remaining).toHaveLength(1);
            expect(remaining[0].groupRevisionIds).toEqual(['left', 'right']);
            const remove = scenario === 'accept-text';
            expect(remaining[0][remove ? 'accept' : 'reject']()).toBe(true);
            expect(doc.getTrackedChanges()).toHaveLength(0);
            expect(active()).toHaveLength(remove ? 0 : 1);
            if (remove) {
                const saved = doc.save().resources!.find((item) => item.name === DOC_UNIVER_THREAD_COMMENT_PLUGIN)!;
                expect(JSON.parse(saved.data).reviewArchive.default_doc[0].children[0].id).toBe('child');
            }
            expect(doc.undo()).toBe(true);
            expect(active()[0].children[0].id).toBe('child');
            expect(doc.getTrackedChanges()).toHaveLength(1);
            expect(doc.redo()).toBe(true);
            expect(active()).toHaveLength(remove ? 0 : 1);
            return;
        }
        if (scenario === 'reject') {
            expect(doc.getTrackedChanges()[0].reject()).toBe(true);
            expect(doc.getBody().customDecorations).toEqual([decoration]);
            expect(active()[0].children[0].id).toBe('child');
            return;
        }
        if (scenario === 'controller-disposed') {
            // Removing the live discussion leaves the original import in the document snapshot.
            expect(commands.syncExecuteCommand(DeleteCommentMutation.id, { ...target, commentId: id })).toBe(true);
            const controller = injector.get(DocsThreadCommentResourceController);
            controller.dispose();
            controller.dispose();
            expect(doc.getTrackedChanges()[0].accept()).toBe(true);
            expect(doc.getBody().customDecorations ?? []).toHaveLength(0);
            return;
        }
        if (scenario === 'lookup-replaced') {
            const document = doc.getDocumentDataModel();
            const release = registerDocumentReviewCommentLookup(document, () => comment);
            const replacement = registerDocumentReviewCommentLookup(document, () => undefined);
            try {
                release();
                release();
                expect(doc.getTrackedChanges()[0].accept()).toBe(true);
                expect(doc.getBody().customDecorations).toEqual([decoration]);
            } finally {
                replacement();
            }
            return;
        }
        if (scenario === 'missing' || scenario === 'recreated' || scenario === 'ambiguous') {
            expect(commands.syncExecuteCommand(DeleteCommentMutation.id, { ...target, commentId: id })).toBe(true);
            if (scenario !== 'missing') {
                const markers = [comment.sourceWordAnchor.markers[0], comment.sourceWordAnchor.markers[0]];
                const replacement = { ...comment, sourceWordAnchor: scenario === 'ambiguous' ? { ...comment.sourceWordAnchor, markers } : undefined };
                expect(commands.syncExecuteCommand(AddCommentMutation.id, { ...target, comment: replacement })).toBe(true);
            }
            expect(doc.getTrackedChanges()[0].accept()).toBe(true);
            expect(doc.save().review?.decisions?.[revisionId].commentReferenceId).toBeUndefined();
            expect(doc.getBody().customDecorations).toEqual([decoration]);
            expect(active()).toHaveLength(scenario === 'missing' ? 0 : 1);
            expect(doc.undo()).toBe(true);
            expect(active()).toHaveLength(scenario === 'missing' ? 0 : 1);
            return;
        }
        expect(doc.getTrackedChanges()[0].accept()).toBe(true);
        expect(doc.getBody().customDecorations ?? []).toHaveLength(0);
        if (scenario === 'removed-before-undo' || scenario === 'recreated-before-undo') {
            expect(commands.syncExecuteCommand(DeleteCommentMutation.id, { ...target, commentId: id }, { fromCollab: true })).toBe(true);
            if (scenario === 'recreated-before-undo') {
                const replacement = { ...comment, threadId: 'other-thread', sourceWordAnchor: undefined, children: [] };
                expect(commands.syncExecuteCommand(AddCommentMutation.id, { ...target, comment: replacement }, { fromCollab: true })).toBe(true);
            }
            expect(doc.undo()).toBe(false);
            expect(doc.getBody().customDecorations ?? []).toHaveLength(0);
            expect(doc.getTrackedChanges()).toHaveLength(0);
            expect(active().map((root: { threadId: string }) => root.threadId)).toEqual(scenario === 'recreated-before-undo' ? ['other-thread'] : []);
            return;
        }
        if (scenario === 'overlap') {
            const independent = { ...comment, id: 'new-peer-comment', threadId: 'new-peer-comment', sourceWordAnchor: undefined, children: [] };
            const { startIndex, endIndex } = decoration;
            const overlapping = { ...decoration, id: independent.id, startIndex: startIndex + 1, endIndex: endIndex - 1 };
            const text = BuildTextUtils.customDecoration.add({ id: independent.id, type: CustomDecorationType.COMMENT, ranges: [{ startOffset: overlapping.startIndex, endOffset: overlapping.endIndex + 1, collapsed: false }] });
            expect(commands.syncExecuteCommand(AddCommentMutation.id, { ...target, comment: independent }, { fromCollab: true })).toBe(true);
            expect(commands.syncExecuteCommand(AddDocCommentDecorationMutation.id, { unitId, actions: JSONX.getInstance().editOp(text.serialize()) }, { fromCollab: true })).toBeTruthy();
            expect(doc.getBody().customDecorations).toEqual([overlapping]);
            expect(doc.undo()).toBe(true);
            expect(doc.getBody().customDecorations).toEqual(expect.arrayContaining([decoration, overlapping]));
            expect(doc.redo()).toBe(true);
            expect(doc.getBody().customDecorations).toEqual([overlapping]);
            expect(model.getThread(unitId, DEFAULT_DOC_SUBUNIT_ID, independent.id)?.root.id).toBe(independent.id);
            return;
        }
        expect(model.getThread(unitId, DEFAULT_DOC_SUBUNIT_ID, id)).toBeUndefined();
        const peer = { ...comment.children[0], ...target, id: 'peer-reply' };
        expect(await commands.executeCommand(AddCommentCommand.id, { ...target, comment: peer })).toBe(false);
        // A peer's already submitted reply can still arrive from the comment service while the root is hidden.
        expect(commands.syncExecuteCommand(AddCommentMutation.id, { ...target, comment: peer }, { fromChangeset: true })).toBe(true);
        expect(active()).toHaveLength(0);
        const saved = doc.save();
        const raw = JSON.parse(saved.resources!.find((item) => item.name === DOC_UNIVER_THREAD_COMMENT_PLUGIN)!.data);
        expect(raw.reviewArchive.default_doc[0].children.map((child: { id: string }) => child.id)).toEqual(['child', 'peer-reply']);
        let inverse: IRichTextEditingMutationParams | undefined;
        const listener = commands.onCommandExecuted((command) => {
            if (command.id === RichTextEditingMutation.id) inverse = command.params as IRichTextEditingMutationParams;
        });
        expect(doc.undo()).toBe(true);
        listener.dispose();
        expect(doc.getBody().customDecorations).toEqual([decoration]);
        expect(model.getThread(unitId, DEFAULT_DOC_SUBUNIT_ID, id)?.children.map((child) => child.id)).toEqual(['child', 'peer-reply']);
        expect(active()).toHaveLength(1);
        expect(doc.redo()).toBe(true);
        expect(active()).toHaveLength(0);
        injector.get(IUniverInstanceService).disposeUnit(unitId);
        univer.createUnit(UniverInstanceType.UNIVER_DOC, saved);
        expect(model.getThread(unitId, DEFAULT_DOC_SUBUNIT_ID, id)).toBeUndefined();
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, inverse, { fromCollab: true })).toBeTruthy();
        expect(model.getThread(unitId, DEFAULT_DOC_SUBUNIT_ID, id)?.children.map((child) => child.id)).toEqual(['child', 'peer-reply']);
    });

    it.each([
        [DocumentFlavor.MODERN, false],
        [DocumentFlavor.TRADITIONAL, false],
        [DocumentFlavor.MODERN, true],
        [DocumentFlavor.TRADITIONAL, true],
    ] as const)(
        'preserves Word comments in flavor %s with malformed decisions: %s',
        (documentFlavor, malformed) => {
            univer = new Univer();
            const injector = univer.__getInjector();
            injector.add([IThreadCommentDataSourceService, { useClass: ThreadCommentDataSourceService }]);
            injector.add([ThreadCommentModel]);
            injector.add([DocsThreadCommentResourceController]);
            const loader = injector.get(IResourceLoaderService);
            injector.get(DocsThreadCommentResourceController);
            const root = {
                id: 'word-comment-0',
                threadId: 'word-comment-0',
                dT: '2026-10-20T10:00:00Z',
                personId: '',
                authorName: 'Reader',
                text: { dataStream: 'Review\r\n', paragraphs: [{ startIndex: 6 }] },
                unitId: 'imported-word-unit',
                subUnitId: DEFAULT_DOC_SUBUNIT_ID,
                ref: 'A😀',
                startOffset: 0,
                endOffset: 3,
                segmentId: '',
                collapsed: false,
                resolved: true,
                children: [{
                    id: 'word-comment-3',
                    threadId: 'word-comment-0',
                    parentId: 'word-comment-0',
                    dT: '2026-10-20T11:00:00Z',
                    personId: '',
                    authorName: 'Reply author',
                    unitId: 'imported-word-unit',
                    subUnitId: DEFAULT_DOC_SUBUNIT_ID,
                    text: { dataStream: 'Reply\r\n', paragraphs: [{ startIndex: 5 }] },
                }],
            };
            const extra = [
                { ...root, id: 'malformed', threadId: 'malformed', children: [], sourceWordAnchor: { markers: {} } },
                {
                    ...root,
                    id: 'mixed',
                    threadId: 'mixed',
                    children: [],
                    sourceWordAnchor: { markers: [null, { scope: [] }, { kind: 'Reference', scope: {} }, { kind: 'Start' }] },
                },
            ];
            const snapshot: IDocumentData = {
                id: 'edited-unit',
                review: {
                    decisions: malformed
                        ? {
                            invalid: null as never,
                            valid: { result: 'accepted', author: { id: 'alice', name: 'Alice' } },
                        }
                        : {},
                },
                documentStyle: { documentFlavor },
                body: {
                    dataStream: 'A😀Z\r\n',
                    paragraphs: [{ startIndex: 4, paragraphId: 'body-paragraph' }],
                    customDecorations: [{
                        id: root.id,
                        type: CustomDecorationType.COMMENT,
                        startIndex: 0,
                        endIndex: 2,
                    }],
                },
                resources: [{
                    name: DOC_UNIVER_THREAD_COMMENT_PLUGIN,
                    data: JSON.stringify({ [DEFAULT_DOC_SUBUNIT_ID]: [root, ...extra] }),
                }],
            };
            univer.createUnit(UniverInstanceType.UNIVER_DOC, snapshot);
            const model = injector.get(ThreadCommentModel);
            const thread = model.getThread(snapshot.id, DEFAULT_DOC_SUBUNIT_ID, root.threadId);
            const { children, ...rootData } = root;
            expect(thread?.root).toMatchObject({ ...rootData, unitId: snapshot.id });
            expect(thread?.children).toMatchObject([{ ...children[0], unitId: snapshot.id }]);
            const saved = loader.saveUnit<IDocumentData>(snapshot.id);
            const data = saved?.resources?.find((resource) => resource.name === DOC_UNIVER_THREAD_COMMENT_PLUGIN)?.data;
            const savedComments = JSON.parse(data ?? '{}')[DEFAULT_DOC_SUBUNIT_ID];
            expect(savedComments[0]).toMatchObject({
                id: root.id,
                authorName: root.authorName,
                resolved: true,
                startOffset: 0,
                endOffset: 3,
                children: [{ id: root.children[0].id, threadId: root.id }],
            });
            expect(saved?.review?.decisions).toEqual(malformed ? { valid: snapshot.review?.decisions?.valid } : {});
            expect(savedComments).toHaveLength(3);
            expect(savedComments[1].sourceWordAnchor.markers).toBeUndefined();
            expect(savedComments[2].sourceWordAnchor.markers).toEqual([{ kind: 'Start' }]);
            expect(saved?.body?.customDecorations).toEqual(snapshot.body?.customDecorations);
            injector.get(IUniverInstanceService).disposeUnit(snapshot.id);
            expect(model.getThread(snapshot.id, DEFAULT_DOC_SUBUNIT_ID, root.id)).toBeUndefined();
            univer.createUnit(UniverInstanceType.UNIVER_DOC, saved!);
            expect(model.getThread(snapshot.id, DEFAULT_DOC_SUBUNIT_ID, root.id)?.children).toHaveLength(1);
            expect(model.getThread(snapshot.id, DEFAULT_DOC_SUBUNIT_ID, 'malformed')?.root.id).toBe('malformed');
            expect(loader.saveUnit<IDocumentData>(snapshot.id)?.review?.decisions).toEqual(saved?.review?.decisions);
        }
    );
});
