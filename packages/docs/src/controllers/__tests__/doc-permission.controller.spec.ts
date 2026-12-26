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

import type { ICommand, IDocumentData, TextXAction, Univer } from '@univerjs/core';
import {
    BuildTextUtils,
    CommandType,
    CustomDecorationType,
    CustomRangeType,
    DOCS_COMMENT_EDITOR_UNIT_ID_KEY,
    DocumentFlavor,
    DrawingTypeEnum,
    ErrorService,
    IAuthzIoService,
    ICommandService,
    IConfigService,
    IPermissionService,
    IUndoRedoService,
    IUniverInstanceService,
    JSONX,
    OBJECT_PERMISSION_CONFIG_KEY,
    RedoCommand,
    TextX,
    TextXActionType,
    UndoCommand,
    UniverInstanceType,
    UpdateDocsAttributeType,
} from '@univerjs/core';
import { UnitAction, UnitObject } from '@univerjs/protocol';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { FDocument } from '../../facade/f-document';
import { InsertTextCommand } from '../../commands/commands/core-editing.command';
import { DeleteDocumentSectionBreakCommand } from '../../commands/commands/update-document-section.command';
import { RichTextEditingMutation } from '../../commands/mutations/core-editing.mutation';
import { DocsRenameMutation } from '../../commands/mutations/docs-rename.mutation';
import { createDocumentData, createTableDocument, createTestBed } from '../../facade/__tests__/create-test-bed';
import { registerDocumentReviewCommentLookup } from '../../services/doc-review.service';
import { isDocCommentDecorationMutation } from '../../services/permission/doc-comment-decoration';
import {
    createDocumentPermissionPoint,
    DOCUMENT_UNIT_PERMISSION_ACTIONS,
    getDocumentEntityPermissionObjectId,
    getDocumentParagraphPermissionObjectId,
    getDocumentSectionPermissionObjectId,
    hasDocumentObjectEditPoints,
} from '../../services/permission/document-permission';
import { DocPermissionController } from '../doc-permission.controller';

function createTwoSectionDocument(): IDocumentData {
    const data = createDocumentData('permission-test', {
        dataStream: 'One\r\nTwo\r\n',
        paragraphs: [
            { startIndex: 3, paragraphId: 'paragraph-one' },
            { startIndex: 8, paragraphId: 'paragraph-two' },
        ],
        sectionBreaks: [
            { sectionId: 'section-one', startIndex: 4 },
            { sectionId: 'section-two', startIndex: 9 },
        ],
    });
    data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
    return data;
}

function createSharedHeaderDocument(): IDocumentData {
    const data = createTwoSectionDocument();
    data.headers = {
        'shared-header': {
            headerId: 'shared-header',
            body: {
                dataStream: 'Head\r\n',
                paragraphs: [{ startIndex: 4, paragraphId: 'header-paragraph' }],
                sectionBreaks: [],
            },
        },
    };
    data.documentStyle.defaultHeaderId = 'shared-header';
    return data;
}

function createDrawingDocument(): IDocumentData {
    const data = createDocumentData('permission-drawing', {
        dataStream: 'A\b\r\n',
        paragraphs: [{ startIndex: 2, paragraphId: 'drawing-paragraph' }],
        sectionBreaks: [{ sectionId: 'drawing-section', startIndex: 3 }],
        customBlocks: [{ startIndex: 1, blockId: 'drawing-one' }],
    });
    data.drawings = {
        'drawing-one': {
            drawingId: 'drawing-one',
            drawingType: DrawingTypeEnum.DRAWING_IMAGE,
            docTransform: { angle: 0 },
        } as never,
    };
    data.drawingsOrder = ['drawing-one'];
    return data;
}

describe('DocPermissionController', () => {
    let univer: Univer;
    let document: FDocument;
    let get: ReturnType<typeof createTestBed>['get'];

    beforeEach(() => {
        const testBed = createTestBed(createTwoSectionDocument());
        univer = testBed.univer;
        get = testBed.get;
        document = testBed.univerAPI.getActiveDocument()!;
    });

    afterEach(() => {
        univer.dispose();
    });

    it('types directly without scanning paragraph targets when only unit permissions exist', async () => {
        const model = document.getDocumentDataModel();
        await document.getPermission().setPoint(UnitAction.Edit, true);
        const controller = get(DocPermissionController);
        const resolve = vi.spyOn(controller as unknown as { _resolveTargetObjectIds: (...args: unknown[]) => unknown }, '_resolveTargetObjectIds');
        for (let i = 0; i < 6; i++) expect(document.insertText(i, 'x', '', 'direct')).toBe(true);
        expect(resolve).not.toHaveBeenCalled();
        expect(model.getBody()?.dataStream.startsWith('xxxxxx')).toBe(true);
    });

    it('registers every whole-Document permission point when the unit is created', () => {
        const permissionService = get(IPermissionService);
        DOCUMENT_UNIT_PERMISSION_ACTIONS.forEach((action) => {
            expect(permissionService.getPermissionPoint(
                createDocumentPermissionPoint(document.getId(), document.getId(), action).id
            )).not.toBeNull();
        });
    });

    it('tracks object edit permissions per document without enumerating unrelated permissions on input', () => {
        const permissions = get(IPermissionService);
        const scan = vi.spyOn(permissions, 'getAllPermissionPoint');
        const id = document.getId();
        const objects = ['one', 'two'].map((key) => getDocumentParagraphPermissionObjectId('', key));
        const points = objects.map((key) => createDocumentPermissionPoint(id, key, UnitAction.Edit));
        permissions.addPermissionPoint(createDocumentPermissionPoint('other', objects[0], UnitAction.Edit));
        expect(hasDocumentObjectEditPoints(permissions, id)).toBe(false);
        for (const point of points) permissions.addPermissionPoint(point);
        permissions.deletePermissionPoint(points[0].id);
        expect(hasDocumentObjectEditPoints(permissions, id)).toBe(true);
        permissions.deletePermissionPoint(points[1].id);
        expect(hasDocumentObjectEditPoints(permissions, id)).toBe(false);
        expect(hasDocumentObjectEditPoints(permissions, 'other')).toBe(true);
        permissions.addPermissionPoint({ ...points[0], id: 'legacy-point', unitId: undefined });
        expect(hasDocumentObjectEditPoints(permissions, id)).toBe(true);
        permissions.clearPermissionMap();
        expect(hasDocumentObjectEditPoints(permissions, 'other')).toBe(false);
        expect(scan).not.toHaveBeenCalled();
    });

    it('allows local comment drafts while the document is waiting for its permissions', () => {
        get(IConfigService).setConfig(OBJECT_PERMISSION_CONFIG_KEY, [UnitObject.Document]);
        const list = vi.spyOn(get(IAuthzIoService), 'list');
        const draftId = `${DOCS_COMMENT_EDITOR_UNIT_ID_KEY}_PANEL`;
        const hostId = 'reviewed-document';
        const instances = get(IUniverInstanceService);
        for (const id of [hostId, draftId]) {
            instances.createUnit(UniverInstanceType.UNIVER_DOC, { ...createTwoSectionDocument(), id }, { makeCurrent: false });
        }

        const insert = {
            range: { startOffset: 0, endOffset: 0, collapsed: true },
            body: { dataStream: 'A' },
            noNeedSetTextRange: true,
        };
        const commands = get(ICommandService);
        expect(commands.syncExecuteCommand(InsertTextCommand.id, { ...insert, unitId: draftId })).toBe(true);
        expect(commands.syncExecuteCommand(InsertTextCommand.id, { ...insert, unitId: hostId })).toBe(false);
        expect(list.mock.calls.map(([request]) => request.unitID)).toEqual([hostId]);
    });

    it('uses dedicated UnitObject values for stable Document scopes', () => {
        const unitId = document.getId();
        expect(createDocumentPermissionPoint(
            unitId,
            getDocumentSectionPermissionObjectId('', 'section-one'),
            UnitAction.Edit
        ).type).toBe(UnitObject.DocumentSection);
        expect(createDocumentPermissionPoint(
            unitId,
            getDocumentParagraphPermissionObjectId('', 'paragraph-one'),
            UnitAction.Edit
        ).type).toBe(UnitObject.DocumentParagraph);
        expect(createDocumentPermissionPoint(
            unitId,
            getDocumentEntityPermissionObjectId('', 'table', 'table-one'),
            UnitAction.Edit
        ).type).toBe(UnitObject.DocumentEntity);
    });

    it('enforces document edit permission through the facade and command pipeline', async () => {
        await document.getPermission().setReadOnly();

        const targets: Array<string | undefined> = [];
        const subscription = get(ErrorService).error$.subscribe((error) => targets.push(error.permissionTarget));
        expect(document.getPermission().canEdit()).toBe(false);
        expect(document.getParagraph('paragraph-one')!.setText('Denied')).toBe(false);
        expect(document.getParagraph('paragraph-two')!.setText('Also denied')).toBe(false);
        expect(document.getParagraph('paragraph-one')!.setText('Denied again')).toBe(false);
        expect(targets).toHaveLength(3);
        expect(targets[0]).toBeDefined();
        expect(targets[1]).not.toBe(targets[0]);
        expect(targets[2]).toBe(targets[0]);
        expect(document.getParagraph('paragraph-one')!.getText()).toBe('One');
        expect(document.getParagraph('paragraph-two')!.getText()).toBe('Two');
        subscription.unsubscribe();
    });

    it('uses section and paragraph ids as hierarchical edit boundaries', async () => {
        const firstSection = document.getSection(0)!;
        const firstParagraph = document.getParagraphs()[0];
        const secondParagraph = document.getParagraph('paragraph-two')!;
        if (!firstParagraph) {
            throw new Error('Paragraph not found.');
        }

        await firstSection.getPermission().setReadOnly();

        expect(firstSection.getPermission().canEdit()).toBe(false);
        expect(firstParagraph.getPermission().canEdit()).toBe(false);
        expect(secondParagraph.getPermission().canEdit()).toBe(true);
        expect(firstParagraph.setText('Denied')).toBe(false);
        expect(secondParagraph.setText('Allowed')).toBe(true);

        await document.getSection(0)!.getPermission().setEditable();
        await document.getParagraph('paragraph-one')!.getPermission().setEditable(false);
        expect(document.getParagraph('paragraph-one')!.setText('Denied again')).toBe(false);
    });

    it('requires every owner Section to edit a shared header', async () => {
        univer.dispose();
        const testBed = createTestBed(createSharedHeaderDocument());
        univer = testBed.univer;
        get = testBed.get;
        document = testBed.univerAPI.getActiveDocument()!;
        await document.getSection(1)!.getPermission().setEditable(false);

        expect(get(ICommandService).syncExecuteCommand(InsertTextCommand.id, {
            unitId: document.getId(),
            segmentId: 'shared-header',
            range: { startOffset: 1, endOffset: 1, collapsed: true },
            body: { dataStream: 'X' },
        })).toBe(false);

        await document.getSection(1)!.getPermission().setEditable(true);
        expect(get(ICommandService).syncExecuteCommand(InsertTextCommand.id, {
            unitId: document.getId(),
            segmentId: 'shared-header',
            range: { startOffset: 1, endOffset: 1, collapsed: true },
            body: { dataStream: 'X' },
        })).toBe(true);
    });

    it('accepts collaboration mutations despite local edit permission', async () => {
        await document.getPermission().setReadOnly();
        const errors: string[] = [];
        const subscription = get(ErrorService).error$.subscribe((error) => errors.push(error.code ?? ''));
        expect(get(ICommandService).syncExecuteCommand(DocsRenameMutation.id, {
            unitId: document.getId(),
            name: 'Blocked local name',
        })).toBe(false);
        expect(errors).toEqual(['PERMISSION_DENIED']);
        errors.length = 0;

        await expect(get(ICommandService).executeCommand(DocsRenameMutation.id, {
            unitId: document.getId(),
            name: 'Remote name',
        }, { fromCollab: true })).resolves.toBe(true);
        expect(document.getName()).toBe('Remote name');
        expect(errors).toEqual([]);
        subscription.unsubscribe();
    });

    it('applies incoming changesets without creating local Undo history', async () => {
        get(IUndoRedoService).clearUndoRedo(document.getId());
        await document.getPermission().setReadOnly();

        await expect(get(ICommandService).executeCommand(DocsRenameMutation.id, {
            unitId: document.getId(),
            name: 'Remote changeset',
        }, { fromChangeset: true })).resolves.toBe(true);
        await document.getPermission().setEditable(true);

        expect(get(ICommandService).syncExecuteCommand(UndoCommand.id)).toBe(false);
        expect(document.getName()).toBe('Remote changeset');
    });

    it('enforces stable entity ids together with their current Section parent', async () => {
        univer.dispose();
        const testBed = createTestBed(createTableDocument('permission-entity'));
        univer = testBed.univer;
        document = testBed.univerAPI.getActiveDocument()!;

        await document.getEntityPermission('', 'table', 'table-1').setEditable(false);

        expect(document.getEntityPermission('', 'table', 'table-1').canEdit()).toBe(false);
        expect(document.getTextRange(0, 2).setText('Denied')).toBe(false);
    });

    it('blocks local suggestions in Original while allowing replies and review decisions', async () => {
        univer.dispose();
        const bed = createTestBed(createDocumentData('preview', {
            dataStream: 'AB\r\n',
            paragraphs: [{ startIndex: 2, paragraphId: 'para_ab' }],
        }), { render: false });
        univer = bed.univer;
        document = bed.univerAPI.getActiveDocument()!;
        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await document.getPermission().setPoint(UnitAction.ReviewChanges, true);
        await document.getPermission().setPoint(UnitAction.Comment, true);
        bed.get(IUndoRedoService).clearUndoRedo(document.getId());
        document.setWriteMode('suggest').setReviewView('original');
        const before = document.getBody().dataStream;
        expect(document.insertText(1, 'Q')).toBe(false);
        expect(document.insertText(1, 'W', '', 'suggest')).toBe(false);
        expect(document.getBody().dataStream).toBe(before);
        expect(document.getTrackedChanges()).toHaveLength(0);
        expect(document.undo()).toBe(false);

        document.setReviewView('allMarkup');
        expect(document.insertText(1, 'Q')).toBe(true);
        document.setReviewView('original');
        const [change] = document.getTrackedChanges();
        expect(document.replyToRevision(change.revisionId, 'Looks good')).toBeTruthy();
        expect(document.getTrackedChanges()[0].accept()).toBe(true);
        expect(document.getBody().dataStream).toBe('AQB\r\n');
    });

    it.each([UndoCommand.id, RedoCommand.id])('validates local mutations outside the active history entry (%s)', async (trigger) => {
        const commands = get(ICommandService);
        const unitId = document.getId();
        const edit = () => ({
            unitId,
            actions: JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'Z' }).serialize()),
            textRanges: null,
        });
        document.setWriteMode('suggest');
        await document.getPermission().setPoint(UnitAction.Edit, true);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, false);
        await document.getPermission().setPoint(UnitAction.Comment, true);

        const before = document.getBody().dataStream;
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, { ...edit(), trigger })).toBe(false);
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
            ...edit(),
            reviewReplay: { originalKind: 'reply', direction: 'undo', operationId: 'unrelated', fromRevision: 0 },
        })).toBe(false);
        expect(document.getBody().dataStream).toBe(before);

        await document.getPermission().setPoint(UnitAction.SuggestChanges, true);
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, { ...edit(), trigger })).toBe(false);
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, { ...edit(), trigger, isSync: true })).toBe(false);
        expect(() => commands.syncExecuteCommand(RichTextEditingMutation.id, {
            ...edit(),
            reviewSubmission: { kind: 'suggest', author: { id: 'another-author', name: 'Another' } },
        })).toThrow('author does not match');
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, edit())).toBeTruthy();
        expect(document.getTrackedChanges()).toHaveLength(1);
        expect(document.getBody().dataStream).toBe(`Z${before}`);
    });

    it('uses the original edit permission only for the actual undo and redo entries in suggest mode', async () => {
        await document.getPermission().setPoint(UnitAction.Edit, true);
        await document.getPermission().setPoint(UnitAction.SuggestChanges, false);
        const before = document.getBody().dataStream;
        expect(document.insertText(0, 'Z', '', 'direct')).toBe(true);
        document.setWriteMode('suggest');
        expect(document.undo()).toBe(true);
        expect(document.getBody().dataStream).toBe(before);
        expect(document.redo()).toBe(true);
        expect(document.getBody().dataStream).toBe(`Z${before}`);
        expect(document.getTrackedChanges()).toHaveLength(0);
    });

    it('requires direct edit permission for untracked drawing layout in suggest mode', async () => {
        univer.dispose();
        const bed = createTestBed(createDrawingDocument());
        univer = bed.univer;
        const doc = bed.univerAPI.getActiveDocument()!;
        doc.setWriteMode('suggest');
        await doc.getPermission().setPoint(UnitAction.SuggestChanges, true);
        await doc.getPermission().setPoint(UnitAction.Edit, false);
        const rotate = () => bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: doc.getId(),
            segmentId: '',
            actions: JSONX.getInstance().replaceOp(['drawings', 'drawing-one', 'docTransform', 'angle'], 0, 15),
            textRanges: [],
        });
        const angle = () => doc.getDocumentDataModel().getSnapshot().drawings?.['drawing-one'].docTransform?.angle;
        expect(rotate()).toBe(false);
        expect(angle()).toBe(0);
        await doc.getPermission().setPoint(UnitAction.Edit, true);
        expect(rotate()).toBeTruthy();
        expect(angle()).toBe(15);
        await doc.getPermission().setPoint(UnitAction.Edit, false);
        const replay = bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: doc.getId(),
            trigger: UndoCommand.id,
            actions: JSONX.getInstance().removeOp(['drawings', 'drawing-one', 'docTransform', 'angle'], 15),
            textRanges: [],
        });
        expect(replay).toBe(false);
        expect(angle()).toBe(15);
    });

    it('enforces Drawing entity permission on direct JSONX transform mutations', async () => {
        univer.dispose();
        const testBed = createTestBed(createDrawingDocument());
        univer = testBed.univer;
        get = testBed.get;
        document = testBed.univerAPI.getActiveDocument()!;
        const drawingId = document.getDocumentDataModel().getSnapshot().drawingsOrder?.[0];
        if (!drawingId) {
            throw new Error('Drawing not found.');
        }
        await document.getEntityPermission('', 'drawing', drawingId).setReadOnly();
        const actions = JSONX.getInstance().replaceOp(
            ['drawings', drawingId, 'docTransform', 'angle'],
            0,
            15
        );

        expect(get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: document.getId(),
            segmentId: '',
            actions,
            textRanges: [],
        })).toBe(false);
        expect(document.getDocumentDataModel().getSnapshot().drawings?.[drawingId].docTransform?.angle).toBe(0);
    });

    it('enforces paragraph permission on direct RichText mutations used by paste and undo/redo', async () => {
        await document.getParagraph('paragraph-one')!.getPermission().setEditable(false);
        const actions = JSONX.getInstance().editOp([
            { t: TextXActionType.RETAIN, len: 1 },
            { t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } },
        ]);

        expect(get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: document.getId(),
            segmentId: '',
            actions,
            textRanges: [],
        })).toBe(false);
        expect(get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: document.getId(),
            segmentId: '',
            actions: JSONX.getInstance().editOp([{ t: TextXActionType.DELETE, len: 1 }]),
            textRanges: [],
        })).toBe(false);
        expect(document.getParagraph('paragraph-one')!.getText()).toBe('One');

        await document.getParagraph('paragraph-one')!.getPermission().setEditable(true);
        expect(get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: document.getId(),
            segmentId: '',
            actions,
            textRanges: [],
        })).toBeTruthy();
        expect(document.getParagraph('paragraph-one')!.getText()).toBe('OXne');
    });

    it('keeps denied Undo history available until the paragraph is editable again', async () => {
        const paragraph = document.getParagraph('paragraph-one')!;
        expect(paragraph.setText('Changed')).toBe(true);
        await paragraph.getPermission().setEditable(false);

        expect(get(ICommandService).syncExecuteCommand(UndoCommand.id)).toBe(false);
        expect(paragraph.getText()).toBe('Changed');

        await paragraph.getPermission().setEditable(true);
        expect(get(ICommandService).syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(paragraph.getText()).toBe('One');
    });

    it('checks the actual custom range for property updates and both directions of history', async () => {
        const commands = get(ICommandService);
        const unitId = document.getId();
        const range = {
            rangeId: 'bookmark',
            rangeType: CustomRangeType.BOOKMARK,
            startIndex: 0,
            endIndex: 2,
            properties: { bookmarkId: 'Original' },
        };
        const editRange: ICommand<TextX> = {
            id: 'doc.command.test-edit-custom-range',
            type: CommandType.COMMAND,
            handler: (_, text) => !!text && commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                actions: JSONX.getInstance().editOp(text.serialize(), ['body']),
                textRanges: null,
                noNeedSetTextRange: true,
                historyAction: 'set-bookmark',
                debounce: false,
            }),
        };
        const registration = commands.registerCommand(editRange);
        onTestFinished(() => registration.dispose());
        const mutate = (text: TextX) => commands.syncExecuteCommand(editRange.id, text);
        const ranges = () => document.getDocumentDataModel().getBody()!.customRanges ?? [];
        expect(mutate(new TextX().updateCustomRanges([{ rangeId: range.rangeId, range }]))).toBeTruthy();
        const permission = document.getSection(0)!.getPermission();
        await permission.setEditable(false);
        const update = new TextX().updateCustomRanges([{
            rangeId: range.rangeId,
            range: { ...range, startIndex: 5, endIndex: 7, properties: { bookmarkId: 'Changed' } },
            propertyPaths: [['bookmarkId']],
        }]);
        expect(mutate(update)).toBe(false);
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(false);
        expect(ranges()).toEqual([range]);

        await permission.setEditable(true);
        expect(commands.syncExecuteCommand(UndoCommand.id)).toBe(true);
        expect(ranges()).toEqual([]);
        await permission.setEditable(false);
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(false);
        expect(ranges()).toEqual([]);
        await permission.setEditable(true);
        expect(commands.syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(ranges()).toEqual([range]);
    });

    it.each([false, true])('checks the full bookmark span across protected paragraphs (with text edit: %s)', async (withTextEdit) => {
        const commands = get(ICommandService);
        await document.getParagraph('paragraph-two')!.getPermission().setEditable(false);
        const range = {
            rangeId: 'cross-paragraph',
            rangeType: CustomRangeType.BOOKMARK,
            startIndex: 1,
            endIndex: withTextEdit ? 8 : 7,
            properties: { bookmarkId: 'CrossParagraph', collapsed: true },
        };
        const actions: TextXAction[] = [];
        if (withTextEdit) {
            actions.push({ t: TextXActionType.INSERT, len: 1, body: { dataStream: 'X' } });
        }
        actions.push({ t: TextXActionType.RETAIN, len: 0, rangeUpdates: [{ rangeId: range.rangeId, range }] });
        expect(commands.syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: document.getId(),
            actions: JSONX.getInstance().editOp(actions, ['body']),
            textRanges: [],
        })).toBe(false);
        expect(document.getParagraph('paragraph-one')!.getText()).toBe('One');
        expect(document.getDocumentDataModel().getBody()?.customRanges ?? []).toEqual([]);
    });

    it('maps custom range positions back through text edits before checking protected sections', async () => {
        const commands = get(ICommandService);
        const unitId = document.getId();
        const mutate = (text: TextX) => commands.syncExecuteCommand(RichTextEditingMutation.id, {
            unitId,
            actions: JSONX.getInstance().editOp(text.serialize(), ['body']),
            textRanges: [],
        });
        await document.getSection(1)!.getPermission().setEditable(false);
        const denied = {
            rangeId: 'denied',
            rangeType: CustomRangeType.BOOKMARK,
            startIndex: 3,
            endIndex: 3,
            properties: { bookmarkId: 'Denied', collapsed: true },
        };
        expect(mutate(new TextX().delete(2).updateCustomRanges([{ rangeId: denied.rangeId, range: denied }]))).toBe(false);
        expect(document.getParagraph('paragraph-one')!.getText()).toBe('One');

        const allowed = {
            ...denied,
            rangeId: 'allowed',
            startIndex: 6,
            endIndex: 7,
            properties: { bookmarkId: 'Allowed' },
        };
        expect(mutate(new TextX().retain(1).insert(8, { dataStream: 'abcdefgh' })
            .updateCustomRanges([{ rangeId: allowed.rangeId, range: allowed }]))).toBeTruthy();
        expect(document.getParagraph('paragraph-two')!.getText()).toBe('Two');
        expect(document.getDocumentDataModel().getBody()!.customRanges).toEqual([allowed]);
    });

    it('keeps denied Redo history available until the paragraph is editable again', async () => {
        const paragraph = document.getParagraph('paragraph-one')!;
        expect(paragraph.setText('Changed')).toBe(true);
        expect(get(ICommandService).syncExecuteCommand(UndoCommand.id)).toBe(true);
        await paragraph.getPermission().setEditable(false);

        expect(get(ICommandService).syncExecuteCommand(RedoCommand.id)).toBe(false);
        expect(paragraph.getText()).toBe('One');

        await paragraph.getPermission().setEditable(true);
        expect(get(ICommandService).syncExecuteCommand(RedoCommand.id)).toBe(true);
        expect(paragraph.getText()).toBe('Changed');
    });

    it('rejects a range edit when any covered Paragraph is read-only', async () => {
        await document.getParagraph('paragraph-two')!.getPermission().setEditable(false);

        expect(document.getTextRange(0, 8).setText('Denied')).toBe(false);
        expect(document.getParagraph('paragraph-one')!.getText()).toBe('One');
        expect(document.getParagraph('paragraph-two')!.getText()).toBe('Two');
    });

    it('requires both adjacent Sections before deleting their shared boundary', async () => {
        await document.getSection(1)!.getPermission().setEditable(false);

        expect(get(ICommandService).syncExecuteCommand(DeleteDocumentSectionBreakCommand.id, {
            unitId: document.getId(),
            sectionId: 'section-one',
        })).toBe(false);
        expect(document.getSection(0)?.getId()).toBe('section-one');
        expect(document.getSection(1)?.getId()).toBe('section-two');
    });

    it.each([
        [UnitAction.Copy, 'doc.command.copy-current-paragraph'],
        [UnitAction.Print, 'docs.operation.print'],
        [UnitAction.Export, 'docs-exchange-client.operation.export-doc'],
        [UnitAction.Comment, 'docs.command.add-comment'],
        [UnitAction.Comment, 'docs.operation.add-drawing-comment'],
    ] as const)('enforces unit action %s on its existing command surface', async (point, commandId) => {
        const commandService = get(ICommandService);
        commandService.registerCommand({ id: commandId, type: CommandType.OPERATION, handler: () => true });
        await document.getPermission().setPoint(point, false);

        expect(commandService.syncExecuteCommand(commandId)).toBe(false);
    });

    it('keeps Copy and Comment available when only Document Edit is denied', async () => {
        const commandService = get(ICommandService);
        commandService.registerCommand({ id: 'doc.command.copy-current-paragraph', type: CommandType.OPERATION, handler: () => true });
        commandService.registerCommand({ id: 'docs.command.add-comment', type: CommandType.COMMAND, handler: () => true });
        await document.getPermission().setReadOnly();

        expect(commandService.syncExecuteCommand('doc.command.copy-current-paragraph')).toBe(true);
        expect(commandService.syncExecuteCommand('docs.command.add-comment')).toBe(true);
    });

    it('allows a comment-only reviewer to anchor the saved discussion at its selected text', async () => {
        const unitId = document.getId();
        const model = document.getDocumentDataModel();
        const release = registerDocumentReviewCommentLookup(model, (id) => id === 'discussion'
            ? { id, segmentId: '', startOffset: 0, endOffset: 2 }
            : undefined);
        onTestFinished(release);
        await document.getPermission().setPoint(UnitAction.Edit, false);
        await document.getPermission().setPoint(UnitAction.Comment, true);
        const apply = (edits: TextXAction[]) => get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId,
            writeMode: 'direct',
            noNeedSetTextRange: true,
            textRanges: null,
            actions: JSONX.getInstance().editOp(edits),
        });
        const anchor: TextXAction = { t: TextXActionType.RETAIN, len: 2, body: {
            dataStream: '',
            customDecorations: [{ id: 'discussion', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 1 }],
        } };
        expect(apply([{ t: TextXActionType.RETAIN, len: 1 }, anchor])).toBe(false);
        expect(apply([anchor])).toBeTruthy();
        expect(apply([{ t: TextXActionType.RETAIN, len: 1 }, anchor])).toBe(false);
        expect(apply([anchor, { t: TextXActionType.DELETE, len: 1 }])).toBe(false);
        await document.getPermission().setPoint(UnitAction.Comment, false);
        expect(apply([anchor])).toBe(false);
    });

    it('blocks local comment mutations and still accepts remote comments', async () => {
        const commandService = get(ICommandService);
        commandService.registerCommand({ id: 'thread-comment.mutation.add-comment', type: CommandType.MUTATION, handler: () => true });
        await document.getPermission().setPoint(UnitAction.Comment, false);
        const params = { unitId: document.getId() };

        expect(commandService.syncExecuteCommand('thread-comment.mutation.add-comment', params)).toBe(false);
        await expect(commandService.executeCommand(
            'thread-comment.mutation.add-comment',
            params,
            { fromChangeset: true }
        )).resolves.toBe(true);
    });

    it('blocks extension edit commands and resource mutations at the Unit ceiling', async () => {
        const commandService = get(ICommandService);
        commandService.registerCommand({ id: 'doc.command.insert-float-image', type: CommandType.COMMAND, handler: () => true });
        commandService.registerCommand({ id: 'doc.command.switch-mode', type: CommandType.COMMAND, handler: () => true });
        commandService.registerCommand({ id: 'docs-code.mutation.set-config', type: CommandType.MUTATION, handler: () => true });
        commandService.registerCommand({ id: 'doc.command.open-header-footer-panel', type: CommandType.COMMAND, handler: () => true });
        await document.getPermission().setReadOnly();
        const params = { unitId: document.getId() };

        expect(commandService.syncExecuteCommand('doc.command.insert-float-image', params)).toBe(false);
        expect(commandService.syncExecuteCommand('doc.command.switch-mode', params)).toBe(false);
        expect(commandService.syncExecuteCommand('docs-code.mutation.set-config', params)).toBe(false);
        expect(commandService.syncExecuteCommand('doc.command.open-header-footer-panel', params)).toBe(true);
    });

    it('enforces stable Entity permissions on direct extension mutations', async () => {
        const commandService = get(ICommandService);
        commandService.registerCommand({ id: 'doc.mutation.update-shape-data', type: CommandType.MUTATION, handler: () => true });
        await document.getEntityPermission('', 'custom-block', 'shape-one').setEditable(false);
        const params = { unitId: document.getId(), shapeId: 'shape-one' };

        expect(commandService.syncExecuteCommand('doc.mutation.update-shape-data', params)).toBe(false);
        expect(commandService.syncExecuteCommand('doc.mutation.update-shape-data', {
            ...params,
            formulaLastValueGuard: { sessionId: 1 },
        })).toBe(true);
        await expect(commandService.executeCommand(
            'doc.mutation.update-shape-data',
            params,
            { fromChangeset: true }
        )).resolves.toBe(true);
    });

    it('keeps derived Formula persistence available in read-only Documents', async () => {
        const commandService = get(ICommandService);
        commandService.registerCommand({ id: 'docs-formula.mutation.set-last-values', type: CommandType.MUTATION, handler: () => true });
        await document.getPermission().setReadOnly();

        expect(commandService.syncExecuteCommand('docs-formula.mutation.set-last-values', {
            unitId: document.getId(),
            updates: [],
        })).toBe(true);
    });

    it('uses the execution Unit instead of the active Document for external actions', async () => {
        const commandService = get(ICommandService);
        commandService.registerCommand({ id: 'docs.operation.print', type: CommandType.OPERATION, handler: () => true });
        await document.getPermission().setPoint(UnitAction.Print, false);
        univer.createUnit(UniverInstanceType.UNIVER_DOC, createDocumentData('other-doc', {
            dataStream: '\r\n',
            paragraphs: [{ startIndex: 0, paragraphId: 'other-paragraph' }],
        }));

        expect(commandService.syncExecuteCommand(
            'docs.operation.print',
            undefined,
            { unitId: document.getId() }
        )).toBe(false);
    });

    it('clears Unit and object permissions when the Document is disposed', async () => {
        const unitPermission = document.getPermission();
        const paragraphPermission = document.getParagraph('paragraph-one')!.getPermission();
        await unitPermission.setReadOnly();
        await paragraphPermission.setEditable(false);

        expect(get(IUniverInstanceService).disposeUnit(document.getId())).toBe(true);
        expect(unitPermission.getPoint(UnitAction.Edit)).toBe(true);
        expect(paragraphPermission.canEdit()).toBe(true);
    });

    it('authorizes pure comment decoration RichTextEditingMutation with UnitAction.Comment', async () => {
        const commandService = get(ICommandService);
        const unitId = document.getId();
        await document.getPermission().setPoint(UnitAction.Edit, false);
        await document.getPermission().setPoint(UnitAction.Comment, true);

        const addTextX = BuildTextUtils.customDecoration.add({
            ranges: [{ startOffset: 0, endOffset: 3, collapsed: false }],
            id: 'comment-1',
            type: CustomDecorationType.COMMENT,
        });
        const addParams = {
            unitId,
            actions: JSONX.getInstance().editOp(addTextX.serialize(), ['body']),
            textRanges: null,
        };
        expect(isDocCommentDecorationMutation({ id: RichTextEditingMutation.id, params: addParams }, { unitId })).toBe(true);
        expect(commandService.syncExecuteCommand(RichTextEditingMutation.id, addParams)).toBeTruthy();

        // REPLACE coverType can wipe other decorations and must still require Edit.
        const replaceParams = {
            unitId,
            actions: JSONX.getInstance().editOp([
                {
                    t: TextXActionType.RETAIN,
                    len: 3,
                    coverType: UpdateDocsAttributeType.REPLACE,
                    body: {
                        dataStream: '',
                        customDecorations: [{ id: 'comment-2', type: CustomDecorationType.COMMENT, startIndex: 0, endIndex: 2 }],
                    },
                },
            ], ['body']),
            textRanges: null,
        };
        expect(isDocCommentDecorationMutation({ id: RichTextEditingMutation.id, params: replaceParams }, { unitId })).toBe(false);
        expect(commandService.syncExecuteCommand(RichTextEditingMutation.id, replaceParams)).toBe(false);

        // Deleting an existing COMMENT decoration is authorized by UnitAction.Comment.
        const model = get(IUniverInstanceService).getUnit(unitId, UniverInstanceType.UNIVER_DOC);
        const deleteTextX = BuildTextUtils.customDecoration.delete({
            id: 'comment-1',
            documentDataModel: model as never,
        });
        expect(deleteTextX).not.toBe(false);
        const deleteParams = {
            unitId,
            actions: JSONX.getInstance().editOp((deleteTextX as TextX).serialize(), ['body']),
            textRanges: null,
        };
        expect(commandService.syncExecuteCommand(RichTextEditingMutation.id, deleteParams)).toBeTruthy();

        // Denying UnitAction.Comment blocks comment decoration even when UnitAction.Edit is true.
        await document.getPermission().setPoint(UnitAction.Edit, true);
        await document.getPermission().setPoint(UnitAction.Comment, false);
        expect(commandService.syncExecuteCommand(RichTextEditingMutation.id, addParams)).toBe(false);
    });
});
