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

import {
    awaitTime,
    BooleanNumber,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    DrawingTypeEnum,
    ICommandService,
    ObjectRelativeFromH,
    ObjectRelativeFromV,
    PositionedObjectLayoutType,
    RedoCommand,
    UndoCommand,
} from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocumentData, createTestBed } from '../../../facade/__tests__/create-test-bed';
import { SetSectionHeaderFooterLinkCommand } from '../set-section-header-footer-link.command';

describe('SetSectionHeaderFooterLinkCommand', () => {
    let testBed: ReturnType<typeof createTestBed>;
    let commandService: ICommandService;

    beforeEach(() => {
        const data = createDocumentData('section-header-link-doc', {
            dataStream: 'One\r\nTwo\r\nThree\r\n',
            paragraphs: [
                { startIndex: 3, paragraphId: 'para_one' },
                { startIndex: 8, paragraphId: 'para_two' },
                { startIndex: 15, paragraphId: 'para_three' },
            ],
            sectionBreaks: [
                { startIndex: 4, sectionId: 'section_one', defaultHeaderId: 'header-a' },
                { startIndex: 9, sectionId: 'section_two' },
                { startIndex: 16, sectionId: 'section_three', defaultHeaderId: 'header-c' },
            ],
        });
        data.documentStyle = { ...data.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        data.headers = {
            'header-a': {
                headerId: 'header-a',
                body: {
                    dataStream: 'Shared\r\n',
                    paragraphs: [{ startIndex: 6, paragraphId: 'header_para' }],
                    sectionBreaks: [{ startIndex: 7, sectionId: 'header_section' }],
                },
            },
            'header-c': {
                headerId: 'header-c',
                body: {
                    dataStream: 'Third\r\n',
                    paragraphs: [{ startIndex: 5, paragraphId: 'header_c_para' }],
                    sectionBreaks: [{ startIndex: 6, sectionId: 'header_c_section' }],
                },
            },
        };
        testBed = createTestBed(data);
        commandService = testBed.get(ICommandService);
    });

    afterEach(() => testBed.univer.dispose());

    it('unlinks by cloning the inherited resource and links again by removing the explicit reference', () => {
        const bodyBefore = testBed.doc.getBody()?.dataStream;
        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: false,
            segmentId: 'header-b',
        })).toBe(true);

        let snapshot = testBed.doc.getSnapshot();
        expect(snapshot.body?.sectionBreaks?.[1].defaultHeaderId).toBe('header-b');
        expect(snapshot.headers?.['header-b']).toEqual({
            ...snapshot.headers?.['header-a'],
            headerId: 'header-b',
        });

        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: true,
        })).toBe(true);

        snapshot = testBed.doc.getSnapshot();
        expect(snapshot.body?.sectionBreaks?.[1].defaultHeaderId).toBeUndefined();
        expect(snapshot.headers?.['header-b']).toBeUndefined();
        expect(snapshot.body?.dataStream).toBe(bodyBefore);
    });

    it('rejects linking the first section and duplicate unlink operations', () => {
        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_one',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: true,
        })).toBe(false);
        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_three',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: false,
            segmentId: 'header-d',
        })).toBe(false);
    });

    it('creates an empty independent footer when the previous section has none', () => {
        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'footer',
            variant: 'default',
            linkedToPrevious: false,
            segmentId: 'footer-b',
        })).toBe(true);

        const snapshot = testBed.doc.getSnapshot();
        expect(snapshot.body?.sectionBreaks?.[1].defaultFooterId).toBe('footer-b');
        expect(snapshot.footers?.['footer-b'].body?.dataStream).toBe('\r\n');
    });

    it('rejects the operation in modern documents', () => {
        testBed.doc.updateDocumentStyle({
            ...testBed.doc.getDocumentStyle(),
            documentFlavor: DocumentFlavor.MODERN,
        });
        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: false,
            segmentId: 'header-modern',
        })).toBe(false);
        expect(testBed.doc.getSnapshot().headers?.['header-modern']).toBeUndefined();
    });

    it('clones header drawings and group children with fresh ids on unlink and cleans unreferenced drawings on relink (U3)', () => {
        const snapshot = testBed.doc.getSnapshot();
        snapshot.headers!['header-a'].body = {
            dataStream: `${DataStreamTreeTokenType.CUSTOM_BLOCK}Shared\r\n`,
            customBlocks: [{ startIndex: 0, blockId: 'grp-1' }],
            paragraphs: [{ startIndex: 7, paragraphId: 'header_para' }],
            sectionBreaks: [{ startIndex: 8, sectionId: 'header_section' }],
        };
        snapshot.drawings = {
            'grp-1': {
                unitId: 'section-header-link-doc',
                subUnitId: 'section-header-link-doc',
                drawingId: 'grp-1',
                drawingType: DrawingTypeEnum.DRAWING_GROUP,
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                behindDoc: BooleanNumber.TRUE,
                docTransform: {
                    size: { width: 160, height: 90 },
                    positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 0 },
                    angle: 0,
                },
            },
            'img-child': {
                unitId: 'section-header-link-doc',
                subUnitId: 'section-header-link-doc',
                drawingId: 'img-child',
                groupId: 'grp-1',
                drawingType: DrawingTypeEnum.DRAWING_IMAGE,
                layoutType: PositionedObjectLayoutType.WRAP_NONE,
                behindDoc: BooleanNumber.TRUE,
                docTransform: {
                    size: { width: 160, height: 90 },
                    positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                    positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 0 },
                    angle: 0,
                },
            },
        };
        snapshot.drawingsOrder = ['grp-1', 'img-child'];

        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: false,
            segmentId: 'header-b',
        })).toBe(true);

        const afterUnlink = testBed.doc.getSnapshot();
        const blockA = afterUnlink.headers?.['header-a'].body.customBlocks?.[0].blockId;
        const blockB = afterUnlink.headers?.['header-b'].body.customBlocks?.[0].blockId;
        expect(blockA).toBe('grp-1');
        expect(blockB).toBeTruthy();
        expect(blockB).not.toBe('grp-1');
        const clonedChild = Object.values(afterUnlink.drawings ?? {}).find((drawing) => drawing.groupId === blockB);
        expect(clonedChild).toBeDefined();
        expect(clonedChild?.drawingId).not.toBe('img-child');
        expect(afterUnlink.drawingsOrder).toEqual(['grp-1', 'img-child', blockB, clonedChild!.drawingId]);

        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: true,
        })).toBe(true);

        const afterRelink = testBed.doc.getSnapshot();
        expect(afterRelink.headers?.['header-b']).toBeUndefined();
        expect(afterRelink.drawings?.[blockB!]).toBeUndefined();
        expect(afterRelink.drawings?.[clonedChild!.drawingId]).toBeUndefined();
        expect(afterRelink.drawings?.['grp-1']).toBeDefined();
        expect(afterRelink.drawings?.['img-child']).toBeDefined();
        expect(afterRelink.drawingsOrder).toEqual(['grp-1', 'img-child']);
    });

    it('keeps external-storage drawings (and groups containing them) untouched while cloning self-contained drawings with symmetric undo/redo (Scheme 8B)', async () => {
        const makeDrawing = (drawingId: string, drawingType: DrawingTypeEnum, groupId?: string) => ({
            unitId: 'section-header-link-doc',
            subUnitId: 'section-header-link-doc',
            drawingId,
            drawingType,
            ...(groupId ? { groupId } : {}),
            layoutType: PositionedObjectLayoutType.WRAP_NONE,
            behindDoc: BooleanNumber.TRUE,
            docTransform: {
                size: { width: 160, height: 90 },
                positionH: { relativeFrom: ObjectRelativeFromH.MARGIN, posOffset: 0 },
                positionV: { relativeFrom: ObjectRelativeFromV.MARGIN, posOffset: 0 },
                angle: 0,
            },
        });
        const snapshot = testBed.doc.getSnapshot();
        snapshot.headers!['header-a'].body = {
            dataStream: `${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}${DataStreamTreeTokenType.CUSTOM_BLOCK}Shared\r\n`,
            customBlocks: [
                { startIndex: 0, blockId: 'wm-img' },
                { startIndex: 1, blockId: 'ext-shape' },
                { startIndex: 2, blockId: 'mixed-grp' },
            ],
            paragraphs: [{ startIndex: 9, paragraphId: 'header_para' }],
            sectionBreaks: [{ startIndex: 10, sectionId: 'header_section' }],
        };
        snapshot.drawings = {
            'wm-img': makeDrawing('wm-img', DrawingTypeEnum.DRAWING_IMAGE),
            'ext-shape': makeDrawing('ext-shape', DrawingTypeEnum.DRAWING_SHAPE),
            'mixed-grp': makeDrawing('mixed-grp', DrawingTypeEnum.DRAWING_GROUP),
            'mixed-img': makeDrawing('mixed-img', DrawingTypeEnum.DRAWING_IMAGE, 'mixed-grp'),
            'mixed-shape': makeDrawing('mixed-shape', DrawingTypeEnum.DRAWING_SHAPE, 'mixed-grp'),
        };
        snapshot.drawingsOrder = ['wm-img', 'ext-shape', 'mixed-grp', 'mixed-img', 'mixed-shape'];
        const beforeUnlink = structuredClone(testBed.doc.getSnapshot());

        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: false,
            segmentId: 'header-b',
        })).toBe(true);

        const afterUnlink = structuredClone(testBed.doc.getSnapshot());
        const blocksB = afterUnlink.headers!['header-b'].body.customBlocks!;
        // Self-contained image was cloned with a fresh ID.
        expect(blocksB[0].blockId).not.toBe('wm-img');
        const clonedWmId = blocksB[0].blockId;
        expect(afterUnlink.drawings?.[clonedWmId]).toBeDefined();
        // External-storage shape and mixed group containing a shape keep their original IDs untouched.
        expect(blocksB[1].blockId).toBe('ext-shape');
        expect(blocksB[2].blockId).toBe('mixed-grp');
        expect(afterUnlink.drawingsOrder).toEqual(['wm-img', 'ext-shape', 'mixed-grp', 'mixed-img', 'mixed-shape', clonedWmId]);

        await awaitTime(350);
        expect(await commandService.executeCommand(UndoCommand.id)).toBe(true);
        expect(testBed.doc.getSnapshot()).toEqual(beforeUnlink);

        expect(await commandService.executeCommand(RedoCommand.id)).toBe(true);
        expect(testBed.doc.getSnapshot()).toEqual(afterUnlink);

        // Relink cleans only the unreferenced self-contained watermark clone, never external-storage drawings.
        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_two',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: true,
        })).toBe(true);

        const afterRelink = testBed.doc.getSnapshot();
        expect(afterRelink.headers?.['header-b']).toBeUndefined();
        expect(afterRelink.drawings?.[clonedWmId]).toBeUndefined();
        expect(afterRelink.drawings?.['wm-img']).toBeDefined();
        expect(afterRelink.drawings?.['ext-shape']).toBeDefined();
        expect(afterRelink.drawings?.['mixed-grp']).toBeDefined();
        expect(afterRelink.drawings?.['mixed-shape']).toBeDefined();
        expect(afterRelink.drawingsOrder).toEqual(['wm-img', 'ext-shape', 'mixed-grp', 'mixed-img', 'mixed-shape']);
    });

    it('returns false when RichTextEditingMutation rejects relinking a header protected by sdtLocked (Thread #9)', () => {
        const snapshot = testBed.doc.getSnapshot();
        snapshot.headers!['header-c'].body.customRanges = [{
            startIndex: 0,
            endIndex: 4,
            rangeId: 'sdt-lock',
            rangeType: CustomRangeType.SDT,
            properties: { kind: 'richText', placement: 'inline', lock: 'sdtLocked' },
        }];

        expect(commandService.syncExecuteCommand(SetSectionHeaderFooterLinkCommand.id, {
            unitId: 'section-header-link-doc',
            sectionId: 'section_three',
            kind: 'header',
            variant: 'default',
            linkedToPrevious: true,
        })).toBe(false);

        expect(testBed.doc.getSnapshot().body?.sectionBreaks?.[2].defaultHeaderId).toBe('header-c');
        expect(testBed.doc.getSnapshot().headers?.['header-c']).toBeDefined();
    });
});
