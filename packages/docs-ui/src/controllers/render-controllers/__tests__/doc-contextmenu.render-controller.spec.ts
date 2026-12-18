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

import type { DocumentDataModel, IDocumentData, IExecutionOptions } from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import {
    createInternalEditorID,
    DataStreamTreeTokenType,
    DOCS_COMMENT_EDITOR_UNIT_ID_KEY,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    DocumentBlockRangeType,
    EventSubject,
    FOCUSING_COMMON_DRAWINGS,
    ICommandService,
    IContextService,
    IUniverInstanceService,
    JSONX,
    TextX,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSelectionManagerService, DocStateEmitService, RichTextEditingMutation } from '@univerjs/docs';
import { ContextMenuPosition, ContextMenuService, IContextMenuService } from '@univerjs/ui';
import { describe, expect, it, onTestFinished } from 'vitest';
import { DocEventManagerService } from '../../../services/doc-event-manager.service';
import { IEditorService } from '../../../services/editor/editor-manager.service';
import { DocContextMenuRenderController } from '../doc-contextmenu.render-controller';

function createTestBed(unitId = 'doc', codeBlock = false) {
    const univer = new Univer();
    const injector = univer.__getInjector();
    const hitTest: Pick<DocEventManagerService, 'getParagraphByOffset' | 'isPointerOnNonChecklistBullet'> = {
        getParagraphByOffset: () => null,
        isPointerOnNonChecklistBullet: () => false,
    };
    injector.add([DocEventManagerService, { useValue: hitTest as DocEventManagerService }]);
    const editor: Pick<IEditorService, 'getFocusId'> = { getFocusId: () => null };
    injector.add([IEditorService, { useValue: editor as IEditorService }]);
    injector.add([DocSelectionManagerService]);
    injector.add([DocStateEmitService]);
    injector.add([IContextMenuService, { useClass: ContextMenuService }]);

    const doc = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: unitId,
        body: codeBlock
            ? {
                dataStream: `${DataStreamTreeTokenType.BLOCK_START}code${DataStreamTreeTokenType.BLOCK_END}\r\n`,
                blockRanges: [{ blockId: 'code', startIndex: 0, endIndex: 5, blockType: DocumentBlockRangeType.CODE }],
            }
            : { dataStream: 'Text\r\n' },
    });
    const instances = injector.get(IUniverInstanceService);
    instances.focusUnit(unitId);
    const commands = injector.get(ICommandService);
    commands.registerCommand(RichTextEditingMutation);
    const menus = injector.get(IContextMenuService);
    let openMenu: string | null = null;
    menus.registerContextMenuHandler({
        get visible() { return openMenu !== null; },
        handleContextMenu(_event, position) { openMenu = position; },
        hideContextMenu() { openMenu = null; },
    });

    const onPointerDown$ = new EventSubject<MouseEvent>();
    const controller = injector.createInstance(DocContextMenuRenderController, {
        unitId,
        mainComponent: { onPointerDown$ },
    } as never);
    onTestFinished(() => {
        controller.dispose();
        univer.dispose();
    });

    function edit(targetId: string, options?: IExecutionOptions, isSync?: boolean) {
        const params: IRichTextEditingMutationParams = {
            unitId: targetId,
            actions: JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'X' }).serialize(), ['body']),
            textRanges: null,
            isSync,
        };
        commands.syncExecuteCommand(RichTextEditingMutation.id, params, options);
    }

    function openSheetMenu() {
        const sheet = univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'sheet' });
        instances.focusUnit(sheet.getUnitId());
        menus.triggerContextMenu(new MouseEvent('contextmenu'), ContextMenuPosition.ROW_HEADER, { unitId: sheet.getUnitId() });
    }

    const rightClick = () => onPointerDown$.emitEvent(new MouseEvent('pointerdown', { button: 2 }));
    return { injector, doc, hitTest, editor, edit, rightClick, openSheetMenu, getMenu: () => openMenu };
}

describe('DocContextMenuRenderController', () => {
    it('closes the document menu when the user edits its text locally', () => {
        const { doc, rightClick, edit, getMenu } = createTestBed();
        rightClick();
        expect(getMenu()).toBe(ContextMenuPosition.MAIN_AREA);

        edit(doc.getUnitId());

        expect(getMenu()).toBeNull();
    });

    it('dismisses the menu on local typing after right-clicking back into the document with a draft still mounted', () => {
        const { doc, editor, injector, rightClick, edit, getMenu } = createTestBed();
        const instances = injector.get(IUniverInstanceService);
        const draft = instances.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: DOCS_COMMENT_EDITOR_UNIT_ID_KEY,
            body: { dataStream: 'Draft\r\n' },
        });
        editor.getFocusId = () => draft.getUnitId();

        // The draft owns editing while the host retains global focus.
        injector.get(IContextMenuService).triggerContextMenu(new MouseEvent('contextmenu'), ContextMenuPosition.MAIN_AREA, {
            unitId: draft.getUnitId(),
        });
        edit(doc.getUnitId());
        expect(getMenu()).toBe(ContextMenuPosition.MAIN_AREA);

        // Pointer down changes the current document before the draft editor reports blur.
        instances.setCurrentUnitForType(doc.getUnitId());
        rightClick();
        edit(doc.getUnitId());

        expect(getMenu()).toBeNull();
        expect(draft.getBody()?.dataStream).toBe('Draft\r\n');
    });

    it('opens the drawing context menu when a drawing is focused', () => {
        const { injector, rightClick, getMenu } = createTestBed();
        injector.get(IContextService).setContextValue(FOCUSING_COMMON_DRAWINGS, true);
        rightClick();
        expect(getMenu()).toBe(ContextMenuPosition.DRAWING);
    });

    it('does not open a context menu for non-checklist bullets', () => {
        const { hitTest, rightClick, getMenu } = createTestBed();
        hitTest.isPointerOnNonChecklistBullet = () => true;
        rightClick();
        expect(getMenu()).toBeNull();
    });

    it('does not open a context menu for selections inside code blocks', () => {
        const { injector, rightClick, getMenu } = createTestBed('doc', true);
        injector.get(DocSelectionManagerService).__TEST_ONLY_add([{ startOffset: 1, endOffset: 3, collapsed: false }]);
        rightClick();
        expect(getMenu()).toBeNull();
    });

    it.each([
        { fromCollab: true },
        { fromChangeset: true },
    ])('keeps the document menu open during synchronization %j', (options) => {
        const { doc, rightClick, edit, getMenu } = createTestBed();
        rightClick();

        edit(doc.getUnitId(), options);

        expect(doc.getBody()?.dataStream).toBe('XText\r\n');
        expect(getMenu()).toBe(ContextMenuPosition.MAIN_AREA);
    });

    it('keeps a shape text menu open when the host synchronizes its editor', () => {
        const { doc, editor, injector, rightClick, edit, getMenu } = createTestBed(createInternalEditorID('shape-text'));
        const instances = injector.get(IUniverInstanceService);
        const host = instances.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'host' });
        instances.focusUnit(host.getUnitId());
        editor.getFocusId = () => doc.getUnitId();
        rightClick();

        edit(doc.getUnitId(), { onlyLocal: true }, true);

        expect(getMenu()).toBe(ContextMenuPosition.MAIN_AREA);

        edit(doc.getUnitId());

        expect(getMenu()).toBeNull();
    });

    it.each([
        { fromCollab: true },
        { fromCollab: false },
    ])('keeps a sheet row menu open when a background document changes %j', (options) => {
        const { doc, openSheetMenu, edit, getMenu } = createTestBed();
        openSheetMenu();

        edit(doc.getUnitId(), options);

        expect(doc.getBody()?.dataStream).toBe('XText\r\n');
        expect(getMenu()).toBe(ContextMenuPosition.ROW_HEADER);
    });

    it('does not dismiss the shared menu for a local edit in a different editor', () => {
        const { injector, rightClick, edit, getMenu } = createTestBed();
        const editor = injector.get(IUniverInstanceService).createUnit<IDocumentData, DocumentDataModel>(
            UniverInstanceType.UNIVER_DOC,
            { id: DOCS_NORMAL_EDITOR_UNIT_ID_KEY, body: { dataStream: 'Cell\r\n' } },
            { makeCurrent: false }
        );
        rightClick();

        edit(editor.getUnitId());

        expect(editor.getBody()?.dataStream).toBe('XCell\r\n');
        expect(getMenu()).toBe(ContextMenuPosition.MAIN_AREA);
    });
});
