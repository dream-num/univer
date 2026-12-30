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

import type { IDocumentBody, IDocumentData, JSONXActions } from '@univerjs/core';
import type { ISuccinctDocRangeParam } from '@univerjs/engine-render';
import {
    BooleanNumber,
    CustomRangeType,
    DataStreamTreeTokenType,
    DocumentFlavor,
    getRichTextEditPath,
    ICommandService,
    IUndoRedoService,
    IUniverInstanceService,
    JSONX,
    RedoCommand,
    TextX,
    Tools,
    UndoCommand,
    UniverInstanceType,
} from '@univerjs/core';
import { NORMAL_TEXT_SELECTION_PLUGIN_STYLE, registerDocumentLayoutPresentation } from '@univerjs/engine-render';
import { describe, expect, it, vi } from 'vitest';
import type { IRichTextEditingMutationParams } from '../core-editing.mutation';
import { createDocumentData, createTestBed } from '../../../facade/__tests__/create-test-bed';
import { DocSelectionManagerService } from '../../../services/doc-selection-manager.service';
import { DocStateChangeManagerService } from '../../../services/doc-state-change-manager.service';
import { DocStateEmitService } from '../../../services/doc-state-emit.service';
import { InsertTextCommand } from '../../commands/core-editing.command';
import { RichTextEditingMutation, transformDocumentTextRanges } from '../core-editing.mutation';

describe('transformDocumentTextRanges', () => {
    it('moves an active body caret through an insertion with right priority', () => {
        expect(transformDocumentTextRanges(['body', {
            et: 'text-x',
            e: [
                { t: 'r', len: 10 },
                { t: 'i', len: 6, body: { dataStream: 'REMOTE' } },
            ],
        }], [{
            startOffset: 14,
            endOffset: 14,
            collapsed: true,
            isActive: true,
            segmentId: '',
        }])).toEqual([expect.objectContaining({
            startOffset: 20,
            endOffset: 20,
            collapsed: true,
            isActive: true,
        })]);
    });

    it('treats an omitted segment id as the document body', () => {
        expect(transformDocumentTextRanges(['body', {
            et: 'text-x',
            e: [
                { t: 'i', len: 6, body: { dataStream: 'REMOTE' } },
            ],
        }], [{
            startOffset: 14,
            endOffset: 14,
            collapsed: true,
            isActive: true,
        }])).toEqual([expect.objectContaining({
            startOffset: 20,
            endOffset: 20,
            collapsed: true,
            isActive: true,
        })]);
    });

    it('does not move a body selection through a header mutation', () => {
        const range = {
            startOffset: 14,
            endOffset: 18,
            collapsed: false,
            segmentId: '',
        };
        expect(transformDocumentTextRanges(['header-1', 'body', {
            et: 'text-x',
            e: [{ t: 'i', len: 6, body: { dataStream: 'REMOTE' } }],
        }], [range])).toEqual([range]);
    });
});

describe('RichTextEditingMutation without a renderer', () => {
    it('edits and reverses text with only the Docs plugin dependencies', () => {
        const bed = createTestBed(createDocumentData('headless-docs', { dataStream: 'Body\r\n' }), { render: false });
        try {
            const commands = bed.get(ICommandService);
            const unitId = bed.doc.getUnitId();
            const actions = JSONX.getInstance().editOp(new TextX().insert(3, { dataStream: 'Hi ' }).serialize(), ['body']);
            const undo = commands.syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(
                RichTextEditingMutation.id,
                { unitId, actions, textRanges: null }
            );
            expect(bed.doc.getBody()?.dataStream).toBe('Hi Body\r\n');
            commands.syncExecuteCommand(RichTextEditingMutation.id, undo);
            expect(bed.doc.getBody()?.dataStream).toBe('Body\r\n');
        } finally {
            bed.univer.dispose();
        }
    });
});

function createHeaderDocSnapshot(
    id: string,
    bodyText: string,
    headerText: string,
    headerId = 'header',
    extraHeaderBody?: Partial<IDocumentBody>
) {
    const bodyStream = `${bodyText}\r\n`;
    const headerStream = `${headerText}\r\n`;
    const snapshot = createDocumentData(id, {
        dataStream: bodyStream,
        paragraphs: [{ paragraphId: `${id}-p`, startIndex: bodyStream.length - 2 }],
        sectionBreaks: [{ sectionId: `${id}-s`, startIndex: bodyStream.length - 1 }],
    });
    snapshot.headers = {
        [headerId]: {
            headerId,
            body: {
                dataStream: headerStream,
                paragraphs: [{ paragraphId: `${id}-hp`, startIndex: headerStream.length - 2 }],
                sectionBreaks: [{ sectionId: `${id}-hs`, startIndex: headerStream.length - 1 }],
                ...extraHeaderBody,
            },
        },
    };
    return snapshot;
}

function setLogicalCaret(
    selections: DocSelectionManagerService,
    unitId: string,
    segmentId: string,
    startOffset: number,
    segmentPage = segmentId ? 0 : -1
) {
    const target = { unitId, subUnitId: unitId };
    selections.replaceSelectionInfoWithoutRefresh({
        segmentId,
        segmentPage,
        isEditing: true,
        style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
        textRanges: [{ segmentId, segmentPage, startOffset, endOffset: startOffset, collapsed: true, isActive: true }],
        rectRanges: [],
    }, target);
    return target;
}

describe('RichTextEditingMutation selection scheduling', () => {
    it('infers a header segment when omitted and does not fabricate body segment for documentStyle-only mutations', async () => {
        const bed = createTestBed(createHeaderDocSnapshot('segment-inference', 'Body', 'Head'));
        const selections = bed.get(DocSelectionManagerService);
        const unitId = bed.doc.getUnitId();
        const target = setLogicalCaret(selections, unitId, 'header', 1, 0);
        const published: ISuccinctDocRangeParam[][] = [];
        const subscription = selections.refreshSelection$.subscribe((event) => {
            if (event?.unitId === unitId) {
                published.push(event.docRanges);
            }
        });
        try {
            const commands = bed.get(ICommandService);
            // Header body edit omitting params.segmentId and textRanges[0].segmentId must infer 'header'.
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                actions: JSONX.getInstance().editOp(new TextX().retain(1).insert(1, { dataStream: '!' }).serialize(), ['headers', 'header', 'body']),
                textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true }],
                trigger: 'test.header-edit-without-segment',
            });
            await Promise.resolve();
            expect(selections.getSelectionInfo(target)?.segmentId).toBe('header');
            expect(published[published.length - 1]).toMatchObject([{ startOffset: 2, endOffset: 2, segmentId: 'header' }]);

            // documentStyle-only edit omitting segmentId must preserve current 'header' instead of fabricating ''.
            published.length = 0;
            const prevFirstPage = bed.doc.getDocumentStyle().useFirstPageHeaderFooter;
            const styleAction = prevFirstPage === undefined
                ? JSONX.getInstance().insertOp(['documentStyle', 'useFirstPageHeaderFooter'], BooleanNumber.TRUE)
                : JSONX.getInstance().replaceOp(['documentStyle', 'useFirstPageHeaderFooter'], prevFirstPage, BooleanNumber.TRUE);
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                actions: styleAction,
                textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true }],
                trigger: 'test.header-style-toggle',
            });
            await Promise.resolve();
            expect(selections.getSelectionInfo(target)?.segmentId).toBe('header');
            const lastPublished = published[published.length - 1];
            expect(lastPublished).toHaveLength(1);
            expect(lastPublished?.[0]).toMatchObject({ startOffset: 0, endOffset: 0 });
            expect(lastPublished?.[0].segmentId).toBeUndefined();

            // Explicit params.segmentId: '' must never be swallowed by || when paired with metadata actions.
            published.length = 0;
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                segmentId: '',
                actions: JSONX.getInstance().replaceOp(['documentStyle', 'useFirstPageHeaderFooter'], BooleanNumber.TRUE, BooleanNumber.FALSE),
                textRanges: [{ startOffset: 1, endOffset: 1, collapsed: true }],
                trigger: 'test.explicit-body-segment',
            });
            await Promise.resolve();
            expect(selections.getSelectionInfo(target)?.segmentId).toBe('');
            expect(published[published.length - 1]).toMatchObject([{ startOffset: 1, endOffset: 1, segmentId: '' }]);
        } finally {
            subscription.unsubscribe();
            bed.univer.dispose();
        }
    });

    it('preserves explicit isActive, filters mixed-segment ranges by pre-switch owner, and inherits same-segment segmentPage into redo', async () => {
        const bed = createTestBed(createHeaderDocSnapshot('mixed-active-page', 'BodyText', 'HeaderText'));
        const selections = bed.get(DocSelectionManagerService);
        const commands = bed.get(ICommandService);
        const unitId = bed.doc.getUnitId();
        const target = setLogicalCaret(selections, unitId, '', 5);
        selections.__TEST_ONLY_setCurrentSelection(target);
        try {
            // Mixed request while in Body: omitted range belongs to Body and must not leak into Header;
            // explicit isActive on index 1 must not be overwritten by the last range.
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                actions: JSONX.getInstance().editOp(new TextX().retain(1).insert(1, { dataStream: '!' }).serialize(), ['headers', 'header', 'body']),
                textRanges: [
                    { startOffset: 5, endOffset: 5, collapsed: true },
                    { startOffset: 2, endOffset: 3, collapsed: false, segmentId: 'header', segmentPage: 4, isActive: true },
                    { startOffset: 0, endOffset: 1, collapsed: false, segmentId: 'header', segmentPage: 4 },
                ],
                trigger: 'test.mixed-active',
            });
            await Promise.resolve();
            const afterMixed = selections.getSelectionInfo(target)!;
            expect(afterMixed.segmentId).toBe('header');
            expect(afterMixed.segmentPage).toBe(4);
            expect(afterMixed.textRanges).toHaveLength(2);
            expect(afterMixed.textRanges.find((range) => range.isActive)).toMatchObject({
                segmentId: 'header',
                segmentPage: 4,
                startOffset: 2,
                endOffset: 3,
            });

            // The command captures the page before dispatch, even when the requested caret omits it.
            expect(commands.syncExecuteCommand(InsertTextCommand.id, {
                unitId,
                segmentId: 'header',
                range: { startOffset: 2, endOffset: 2, collapsed: true },
                body: { dataStream: 'Z' },
                debounce: false,
            })).toBe(true);
            await Promise.resolve();
            expect(selections.getSelectionInfo(target)?.segmentPage).toBe(4);
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            await Promise.resolve();
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            await Promise.resolve();
            expect(selections.getSelectionInfo(target)).toMatchObject({
                segmentId: 'header',
                segmentPage: 4,
            });
            expect(selections.getSelectionInfo(target)?.textRanges[0]).toMatchObject({
                segmentId: 'header',
                segmentPage: 4,
                startOffset: 3,
                endOffset: 3,
            });
        } finally {
            bed.univer.dispose();
        }
    });

    it('replays the same serialized header edit with identical events and redo ranges on different local pages', () => {
        const unitId = 'header-replay';
        const payload = JSON.stringify({
            unitId,
            actions: JSONX.getInstance().editOp(new TextX().retain(1).insert(1, { dataStream: '!' }).serialize(), ['headers', 'header', 'body']),
            textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true }],
            trigger: 'test.header-edit',
        });
        const replay = (page: number) => {
            const bed = createTestBed(createHeaderDocSnapshot(unitId, 'Body', 'Head'));
            const selections = bed.get(DocSelectionManagerService);
            setLogicalCaret(selections, unitId, 'header', 1, page);
            const events: unknown[] = [];
            const subscription = bed.get(DocStateEmitService).docStateChangeParams$.subscribe((change) => {
                if (change) {
                    events.push(change);
                }
            });
            try {
                const inverse = bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, JSON.parse(payload));
                const redo = bed.get(IUndoRedoService).pitchTopUndoElement()?.redoMutations;
                expect(bed.doc.getSnapshot().headers?.header.body?.dataStream).toBe('H!ead\r\n');
                expect(redo).toMatchObject([{ params: { textRanges: [{ segmentId: 'header', startOffset: 2 }] } }]);
                expect(events).toHaveLength(1);
                return { inverse, events, redo };
            } finally {
                subscription.unsubscribe();
                bed.univer.dispose();
            }
        };
        expect(replay(0)).toEqual(replay(4));
    });

    it('captures undo selection from the target unit rather than another focused document with a matching header id', () => {
        const bed = createTestBed(createHeaderDocSnapshot('doc-a', 'Alpha', 'HeadA', 'shared-header'));
        bed.univer.createUnit(UniverInstanceType.UNIVER_DOC, createHeaderDocSnapshot('doc-b', 'Beta', 'HeadB', 'shared-header'));
        const selections = bed.get(DocSelectionManagerService);
        const commands = bed.get(ICommandService);
        setLogicalCaret(selections, 'doc-a', '', 2);
        const targetB = setLogicalCaret(selections, 'doc-b', 'shared-header', 4, 2);
        selections.__TEST_ONLY_setCurrentSelection(targetB);
        try {
            const undo = commands.syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(RichTextEditingMutation.id, {
                unitId: 'doc-a',
                segmentId: '',
                actions: JSONX.getInstance().editOp(new TextX().retain(2).insert(1, { dataStream: '!' }).serialize(), ['body']),
                ...selections.prepareEditingSelection('doc-a', '', [{ startOffset: 3, endOffset: 3, collapsed: true }]),
                trigger: 'test.edit-doc-a',
            });
            expect(undo.textRanges).toMatchObject([{ segmentId: '', startOffset: 2, endOffset: 2 }]);
            expect(undo.textRanges?.[0]?.segmentId).not.toBe('shared-header');
        } finally {
            bed.univer.dispose();
        }
    });

    it('rejects live collab locked-header cross-segment moves but faithfully reconstructs legacy fromChangeset history', () => {
        const snapshot = createHeaderDocSnapshot('legacy-changeset', 'Body', 'A\bB', 'header', {
            customBlocks: [{ startIndex: 1, blockId: 'img' }],
            customRanges: [{
                startIndex: 0,
                endIndex: 2,
                rangeId: 'locked-header-sdt',
                rangeType: CustomRangeType.SDT,
                properties: { kind: 'text', placement: 'inline', lock: 'contentLocked' },
            }],
        });
        const jsonX = JSONX.getInstance();
        const legacyCrossMove = JSONX.compose(
            jsonX.editOp(new TextX().retain(1).delete(1).serialize(), ['headers', 'header', 'body']),
            jsonX.editOp(new TextX().retain(1).insert(1, {
                dataStream: '\b',
                customBlocks: [{ startIndex: 0, blockId: 'img' }],
            }).serialize(), ['body'])
        );

        const collabBed = createTestBed(Tools.deepClone(snapshot));
        const changesetBed = createTestBed(Tools.deepClone(snapshot));
        try {
            // Live collab enforces multi-segment SDT lock identically to local edits.
            const collabResult = collabBed.get(ICommandService).syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(
                RichTextEditingMutation.id,
                { unitId: 'legacy-changeset', actions: Tools.deepClone(legacyCrossMove), textRanges: null },
                { fromCollab: true }
            );
            expect(collabResult.actions).toEqual([]);
            expect(collabBed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('A\bB\r\n');

            // Persisted historical changeset from v1.6.3 reconstructs faithfully without silent drop.
            const changesetResult = changesetBed.get(ICommandService).syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(
                RichTextEditingMutation.id,
                { unitId: 'legacy-changeset', actions: Tools.deepClone(legacyCrossMove), textRanges: null },
                { fromChangeset: true }
            );
            expect(changesetResult.actions?.length).toBeGreaterThan(0);
            expect(changesetBed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('AB\r\n');
            expect(changesetBed.doc.getBody()?.dataStream).toBe('B\body\r\n');

            // Structural integrity validation still rejects malformed changesets and rolls back cleanly.
            const beforeMalformed = structuredClone(changesetBed.doc.getSnapshot());
            const malformedTable = jsonX.editOp(
                new TextX().insert(1, { dataStream: DataStreamTreeTokenType.TABLE_START }).serialize(),
                ['body']
            );
            expect(() => changesetBed.get(ICommandService).syncExecuteCommand(
                RichTextEditingMutation.id,
                { unitId: 'legacy-changeset', actions: malformedTable, textRanges: null },
                { fromChangeset: true }
            )).toThrow('unbalanced-table');
            expect(changesetBed.doc.getSnapshot()).toEqual(beforeMalformed);
        } finally {
            collabBed.univer.dispose();
            changesetBed.univer.dispose();
        }
    });

    it('blocks undo after a peer locks a header SDT without diverging peers or destroying retryable history, and succeeds once unlocked or only renamed', async () => {
        const makeHeaderSdtDoc = (unitId: string) => createHeaderDocSnapshot(unitId, 'Body', 'X\bYZ', 'header', {
            customBlocks: [{ startIndex: 1, blockId: 'img-1' }],
            customRanges: [{
                startIndex: 0,
                endIndex: 3,
                rangeId: 'header-sdt',
                rangeType: CustomRangeType.SDT,
                properties: { kind: 'richText', placement: 'inline', lock: 'unlocked', title: 'Initial' },
            }],
        });

        const clientA = createTestBed(makeHeaderSdtDoc('collab-lock-doc'));
        const clientB = createTestBed(makeHeaderSdtDoc('collab-lock-doc'));
        const server = createTestBed(makeHeaderSdtDoc('collab-lock-doc'));
        const emittedByA: JSONXActions[] = [];
        const subA = clientA.get(DocStateChangeManagerService).docStateChange$.subscribe((change) => {
            if (change?.redoState.actions) {
                emittedByA.push(Tools.deepClone(change.redoState.actions));
            }
        });

        const getImgOffset = (bed: ReturnType<typeof createTestBed>) =>
            bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.customBlocks?.find((b) => b.blockId === 'img-1')?.startIndex;
        const getLock = (bed: ReturnType<typeof createTestBed>) =>
            bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.customRanges?.[0]?.properties?.lock;

        const applyWireEdit = (bed: ReturnType<typeof createTestBed>, actions: JSONXActions, fromCollab: boolean) => {
            bed.get(ICommandService).syncExecuteCommand(
                RichTextEditingMutation.id,
                { unitId: 'collab-lock-doc', actions: Tools.deepClone(actions), textRanges: null },
                fromCollab ? { fromCollab: true } : undefined
            );
        };

        try {
            const jsonX = JSONX.getInstance();
            // 1. Client A moves image inside unlocked header SDT from offset 1 -> 2 (X\bYZ -> XY\bZ).
            const moveEdit = new TextX()
                .retain(1)
                .delete(1)
                .retain(1)
                .insert(1, { dataStream: '\b', customBlocks: [{ startIndex: 0, blockId: 'img-1' }] })
                .serialize();
            const moveActions = jsonX.editOp(moveEdit, ['headers', 'header', 'body']);
            clientA.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: 'collab-lock-doc',
                segmentId: 'header',
                actions: moveActions,
                textRanges: [{ startOffset: 2, endOffset: 3, collapsed: false, segmentId: 'header' }],
                trigger: 'test.move-header-img',
            });
            clientA.get(DocStateChangeManagerService).flushPendingChanges('collab-lock-doc');
            expect(emittedByA).toHaveLength(1);
            applyWireEdit(clientB, emittedByA[0], true);
            applyWireEdit(server, emittedByA[0], false);
            expect([getImgOffset(clientA), getImgOffset(clientB), getImgOffset(server)]).toEqual([2, 2, 2]);

            // 2. Peer B locks the header SDT to contentLocked and syncs to Server and Client A.
            const makeSdtPropUpdate = (
                bed: ReturnType<typeof createTestBed>,
                patch: Partial<{ lock: 'unlocked' | 'contentLocked'; title: string }>
            ) => {
                const body = bed.doc.getSelfOrHeaderFooterModel('header')!.getBody()!;
                const range = body.customRanges![0];
                return jsonX.editOp(
                    new TextX().retain(range.endIndex + 1, {
                        dataStream: '',
                        customRanges: [{ ...range, properties: { ...range.properties, ...patch } }],
                    }).serialize(),
                    ['headers', 'header', 'body']
                );
            };
            const lockActions = makeSdtPropUpdate(clientB, { lock: 'contentLocked' });
            applyWireEdit(clientB, lockActions, false);
            applyWireEdit(server, lockActions, false);
            applyWireEdit(clientA, lockActions, true);
            expect([getLock(clientA), getLock(clientB), getLock(server)]).toEqual(['contentLocked', 'contentLocked', 'contentLocked']);

            // 3. Client A attempts Undo: must fail explicitly, keep undo stack intact, emit nothing, and keep all replicas at offset 2.
            const undoRedoA = clientA.get(IUndoRedoService);
            const undoBefore = undoRedoA.pitchTopUndoElement()!;
            expect(undoBefore).not.toBeNull();
            const emittedCountBeforeUndo = emittedByA.length;

            expect(await clientA.get(ICommandService).executeCommand(UndoCommand.id)).toBe(false);
            clientA.get(DocStateChangeManagerService).flushPendingChanges('collab-lock-doc');
            expect(emittedByA).toHaveLength(emittedCountBeforeUndo);
            expect([getImgOffset(clientA), getImgOffset(clientB), getImgOffset(server)]).toEqual([2, 2, 2]);
            expect([getLock(clientA), getLock(clientB), getLock(server)]).toEqual(['contentLocked', 'contentLocked', 'contentLocked']);
            expect(undoRedoA.getUndoRedoStatus('collab-lock-doc')).toEqual({ undos: 1, redos: 0 });
            const undoParams = undoRedoA.pitchTopUndoElement()?.undoMutations[0]?.params as IRichTextEditingMutationParams | undefined;
            expect(undoParams?.actions?.length).toBeGreaterThan(0);

            // 4. Peer B unlocks the SDT and renames its title -> retrying A's preserved Undo converges all replicas to offset 1.
            const unlockAndRename = makeSdtPropUpdate(clientB, { lock: 'unlocked', title: 'Renamed' });
            applyWireEdit(clientB, unlockAndRename, false);
            applyWireEdit(server, unlockAndRename, false);
            applyWireEdit(clientA, unlockAndRename, true);

            expect(await clientA.get(ICommandService).executeCommand(UndoCommand.id)).toBe(true);
            clientA.get(DocStateChangeManagerService).flushPendingChanges('collab-lock-doc');
            expect(emittedByA).toHaveLength(emittedCountBeforeUndo + 1);
            const wireUndo = emittedByA[emittedByA.length - 1];
            applyWireEdit(clientB, wireUndo, true);
            applyWireEdit(server, wireUndo, false);
            expect([getImgOffset(clientA), getImgOffset(clientB), getImgOffset(server)]).toEqual([1, 1, 1]);
            expect(undoRedoA.getUndoRedoStatus('collab-lock-doc')).toEqual({ undos: 0, redos: 1 });
        } finally {
            subA.unsubscribe();
            clientA.univer.dispose();
            clientB.univer.dispose();
            server.univer.dispose();
        }
    });

    it('distinguishes a header SDT lock introduced by the same history entry from a peer-applied or upgraded lock', async () => {
        const makeHeaderDoc = (id: string): IDocumentData => ({
            ...createDocumentData(id, {
                dataStream: 'Body\r\n',
                paragraphs: [{ startIndex: 4, paragraphId: 'p-body' }],
                sectionBreaks: [{ startIndex: 5, sectionId: 's-body' }],
            }),
            headers: {
                header: {
                    headerId: 'header',
                    body: {
                        dataStream: 'H\r\n',
                        paragraphs: [{ startIndex: 1, paragraphId: 'p-header' }],
                        sectionBreaks: [{ startIndex: 2, sectionId: 's-header' }],
                        customRanges: [],
                    },
                },
            },
        });

        const bed = createTestBed(makeHeaderDoc('header-sdt-provenance'));
        const commands = bed.get(ICommandService);
        const stateManager = bed.get(DocStateChangeManagerService);
        const jsonX = JSONX.getInstance();
        const setPeerHeaderSdtLock = (rangeId: string, lock: 'unlocked' | 'sdtLocked' | 'sdtContentLocked') => {
            const body = bed.doc.getSelfOrHeaderFooterModel('header')!.getBody()!;
            const range = body.customRanges!.find((item) => item.rangeId === rangeId)!;
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: 'header-sdt-provenance',
                actions: jsonX.editOp(
                    new TextX().updateCustomRangeProperties(range, { ...range.properties, lock }).serialize(),
                    ['headers', 'header', 'body']
                ),
                textRanges: null,
            }, { fromCollab: true });
        };

        try {
            // 1. Insert a newly locked SDT in the header -> Undo, Redo, and second Undo all succeed.
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: 'header-sdt-provenance',
                segmentId: 'header',
                actions: jsonX.editOp(
                    new TextX().insert(3, {
                        dataStream: 'ABC',
                        customRanges: [{
                            startIndex: 0,
                            endIndex: 2,
                            rangeId: 'self-locked',
                            rangeType: CustomRangeType.SDT,
                            properties: { kind: 'richText', placement: 'inline', lock: 'sdtLocked' },
                        }],
                    }).serialize(),
                    ['headers', 'header', 'body']
                ),
                textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, segmentId: 'header' }],
                trigger: 'test.insert-locked-header-sdt',
            });
            stateManager.flushPendingChanges('header-sdt-provenance');
            expect(bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('ABCH\r\n');

            // Peer upgrading sdtLocked -> sdtContentLocked must block undo until relaxed/unlocked.
            setPeerHeaderSdtLock('self-locked', 'sdtContentLocked');
            expect(await commands.executeCommand(UndoCommand.id)).toBe(false);
            expect(bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('ABCH\r\n');

            setPeerHeaderSdtLock('self-locked', 'sdtLocked');
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('H\r\n');
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            expect(bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('ABCH\r\n');
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('H\r\n');

            // 2. Insert an initially unlocked SDT, then peer locks it -> Undo must be rejected and retryable after unlock.
            commands.syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: 'header-sdt-provenance',
                segmentId: 'header',
                actions: jsonX.editOp(
                    new TextX().insert(3, {
                        dataStream: 'XYZ',
                        customRanges: [{
                            startIndex: 0,
                            endIndex: 2,
                            rangeId: 'peer-locked',
                            rangeType: CustomRangeType.SDT,
                            properties: { kind: 'richText', placement: 'inline', lock: 'unlocked' },
                        }],
                    }).serialize(),
                    ['headers', 'header', 'body']
                ),
                textRanges: [{ startOffset: 3, endOffset: 3, collapsed: true, segmentId: 'header' }],
                trigger: 'test.insert-unlocked-header-sdt',
            });
            stateManager.flushPendingChanges('header-sdt-provenance');
            setPeerHeaderSdtLock('peer-locked', 'sdtLocked');

            expect(await commands.executeCommand(UndoCommand.id)).toBe(false);
            expect(bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('XYZH\r\n');

            setPeerHeaderSdtLock('peer-locked', 'unlocked');
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(bed.doc.getSelfOrHeaderFooterModel('header')?.getBody()?.dataStream).toBe('H\r\n');
        } finally {
            bed.univer.dispose();
        }
    });
    it.each(['before', 'after'])('keeps an inactive comment draft without restoring its caret when updated %s switching editors', async (timing) => {
        const bed = createTestBed(createDocumentData('comment-sidebar', { dataStream: 'Draft\r\n' }));
        const selectionManager = bed.get(DocSelectionManagerService);
        const instances = bed.get(IUniverInstanceService);
        bed.univer.createUnit(UniverInstanceType.UNIVER_DOC, createDocumentData('comment-popup', { dataStream: 'Reply\r\n' }));
        const sidebar = { unitId: 'comment-sidebar', subUnitId: 'comment-sidebar' };
        const popup = { unitId: 'comment-popup', subUnitId: 'comment-popup' };
        for (const target of [sidebar, popup]) {
            selectionManager.replaceSelectionInfoWithoutRefresh({
                textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true, isActive: true }],
                rectRanges: [],
                segmentId: '',
                segmentPage: 0,
                isEditing: true,
                style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
            }, target);
        }
        instances.setCurrentUnitForType(sidebar.unitId);
        const refreshedUnits: string[] = [];
        const subscription = selectionManager.refreshSelection$.subscribe((event) => {
            if (event) {
                refreshedUnits.push(event.unitId);
            }
        });
        try {
            if (timing === 'after') {
                instances.setCurrentUnitForType(popup.unitId);
            }
            bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: sidebar.unitId,
                actions: JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'X' }).serialize(), ['body']),
                textRanges: [{ startOffset: 3, endOffset: 3 }],
                trigger: 'test.comment-draft-update',
            });
            instances.setCurrentUnitForType(popup.unitId);
            await Promise.resolve();

            expect(refreshedUnits).toEqual([]);
            expect(bed.doc.getBody()?.dataStream).toBe('XDraft\r\n');
            expect(selectionManager.getSelectionInfo(sidebar)?.textRanges).toMatchObject([{ startOffset: 3, endOffset: 3 }]);
            expect(selectionManager.getActiveTextRange()).toMatchObject({ startOffset: 2, endOffset: 2 });

            instances.setCurrentUnitForType(sidebar.unitId);
            bed.get(ICommandService).syncExecuteCommand(InsertTextCommand.id, {
                unitId: sidebar.unitId,
                range: selectionManager.getActiveTextRange()!,
                body: { dataStream: 'Y' },
            });
            await Promise.resolve();
            expect(refreshedUnits).toEqual([sidebar.unitId]);
            expect(bed.doc.getBody()?.dataStream).toBe('XDrYaft\r\n');
            expect(selectionManager.getActiveTextRange()).toMatchObject({ startOffset: 4, endOffset: 4 });
        } finally {
            subscription.unsubscribe();
            bed.univer.dispose();
        }
    });

    it.each(['', 'header', 'footer'])('replays formatting and history consistently in initialized segment %j', (segmentId) => {
        const plainBody = (): IDocumentBody => ({
            dataStream: 'Plain text\r\n',
            textRuns: [],
            paragraphs: [{ paragraphId: 'plain', startIndex: 10 }],
        });
        const snapshot = createDocumentData('format-collab', plainBody());
        snapshot.headers = { header: { headerId: 'header', body: plainBody() } };
        snapshot.footers = { footer: { footerId: 'footer', body: plainBody() } };
        const local = createTestBed(Tools.deepClone(snapshot));
        const peer = createTestBed(Tools.deepClone(snapshot));
        try {
            const params: IRichTextEditingMutationParams = {
                unitId: snapshot.id,
                segmentId,
                textRanges: null,
                actions: JSONX.getInstance().editOp(new TextX().retain(6).retain(4, {
                    dataStream: '',
                    textRuns: [{ st: 0, ed: 4, ts: { bl: 1, fs: 20 } }],
                }).serialize(), getRichTextEditPath(local.doc, segmentId)),
            };
            const command = local.get(ICommandService);
            const undo = command.syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(
                RichTextEditingMutation.id,
                params
            );
            // The collaboration entity transmits actions without the local segment/selection metadata.
            peer.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: params.unitId,
                actions: JSON.parse(JSON.stringify(params.actions)),
                textRanges: null,
            }, { fromCollab: true });
            expect(local.doc.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.textRuns)
                .toEqual([{ st: 6, ed: 10, ts: { bl: 1, fs: 20 } }]);
            expect(peer.doc.getSnapshot()).toEqual(local.doc.getSnapshot());
            const formatted = Tools.deepClone(local.doc.getSnapshot());
            const redo = command.syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(
                RichTextEditingMutation.id,
                undo
            );
            peer.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, JSON.parse(JSON.stringify(undo)), { fromCollab: true });
            expect(local.doc.getSelfOrHeaderFooterModel(segmentId)?.getBody()?.textRuns).toEqual([]);
            expect(peer.doc.getSnapshot()).toEqual(local.doc.getSnapshot());
            command.syncExecuteCommand(RichTextEditingMutation.id, redo);
            peer.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, JSON.parse(JSON.stringify(redo)), { fromCollab: true });
            expect(local.doc.getSnapshot()).toEqual(formatted);
            expect(peer.doc.getSnapshot()).toEqual(formatted);
        } finally {
            local.univer.dispose();
            peer.univer.dispose();
        }
    });

    it('rejects a locked keystroke without normalizing or modifying the imported snapshot', () => {
        const snapshot = createDocumentData('locked-input', {
            dataStream: 'ABCD\r\n',
            paragraphs: [{ paragraphId: 'p', startIndex: 4 }],
            sectionBreaks: [{ sectionId: 's', startIndex: 5 }],
            textRuns: [
                { st: 0, ed: 2, ts: { ff: 'Arial' } },
                { st: 2, ed: 4, ts: { ff: 'Arial' } },
            ],
            customRanges: [{ rangeId: 'locked', rangeType: CustomRangeType.SDT, startIndex: 0, endIndex: 3, properties: { kind: 'text', placement: 'inline', lock: 'contentLocked' } }],
        });
        const bed = createTestBed(snapshot);
        try {
            const before = structuredClone(bed.doc.getSnapshot());
            const params = {
                unitId: snapshot.id,
                textRanges: null,
                actions: JSONX.getInstance().editOp(new TextX().retain(1).insert(1, { dataStream: 'X' }).serialize(), ['body']),
            };
            expect(bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, params))
                .toEqual({ unitId: snapshot.id, actions: [], textRanges: [] });
            expect(params.actions).toEqual([]);
            expect(bed.doc.getSnapshot()).toEqual(before);
        } finally {
            bed.univer.dispose();
        }
    });

    it('rejects a remote footnote whose segment identity belongs to a header', () => {
        const snapshot = createDocumentData('note-collision', {
            dataStream: 'Body\r\n',
            paragraphs: [{ paragraphId: 'p', startIndex: 4 }],
            sectionBreaks: [{ sectionId: 's', startIndex: 5 }],
        });
        snapshot.headers = { shared: { headerId: 'shared', body: {
            dataStream: 'Header\r\n',
            paragraphs: [{ paragraphId: 'hp', startIndex: 6 }],
            sectionBreaks: [{ sectionId: 'hs', startIndex: 7 }],
        } } };
        const bed = createTestBed(snapshot);
        try {
            const before = structuredClone(bed.doc.getSnapshot());
            expect(() => bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: snapshot.id,
                segmentId: '',
                textRanges: null,
                actions: JSONX.getInstance().insertOp(['notes', 'shared'], { type: 'footnote' as const, noteId: 'shared', body: { dataStream: '\r\n', paragraphs: [{ paragraphId: 'np', startIndex: 0 }], sectionBreaks: [{ sectionId: 'ns', startIndex: 1 }] } }),
            }, { fromCollab: true })).toThrow('invalid-note-id');
            expect(bed.doc.getSnapshot()).toEqual(before);
            expect(bed.doc.getSelfOrHeaderFooterModel('shared')?.getBody()?.dataStream).toBe('Header\r\n');
        } finally {
            bed.univer.dispose();
        }
    });

    it('keeps consecutive text, spaces and paragraphs in the active footnote', async () => {
        const snapshot = createDocumentData('note-input', {
            dataStream: 'A\uFFFCB\r\n',
            paragraphs: [{ paragraphId: 'p', startIndex: 3 }],
            sectionBreaks: [{ sectionId: 's', startIndex: 4 }],
            customRanges: [{ rangeId: 'ref', rangeType: CustomRangeType.FOOTNOTE, startIndex: 1, endIndex: 1, wholeEntity: true, properties: { noteId: 'note' } }],
        });
        snapshot.documentStyle = { ...snapshot.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        snapshot.notes = { note: { type: 'footnote' as const, noteId: 'note', body: {
            dataStream: '\r\n',
            paragraphs: [{ paragraphId: 'np', startIndex: 0 }],
            sectionBreaks: [{ sectionId: 'ns', startIndex: 1 }],
        } } };
        const bed = createTestBed(snapshot);
        const selectionManager = bed.get(DocSelectionManagerService);
        const target = { unitId: 'note-input', subUnitId: 'note-input' };
        selectionManager.__TEST_ONLY_setCurrentSelection(target);
        selectionManager.replaceSelectionInfoWithoutRefresh({
            textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true, isActive: true, segmentId: 'note' }],
            rectRanges: [],
            segmentId: 'note',
            segmentPage: 0,
            isEditing: true,
            style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
        }, target);
        try {
            for (const text of ['First', ' ', 'line', '\r', 'Next', ' ', 'line']) {
                const range = selectionManager.getActiveTextRange()!;
                expect(range.segmentId).toBe('note');
                bed.get(ICommandService).syncExecuteCommand(InsertTextCommand.id, {
                    unitId: target.unitId,
                    range,
                    body: text === '\r'
                        ? { dataStream: text, paragraphs: [{ paragraphId: 'next-p', startIndex: 0 }] }
                        : { dataStream: text },
                });
                await Promise.resolve();
                expect(selectionManager.getSelectionInfo()?.segmentId).toBe('note');
            }
            expect(bed.doc.getSnapshot().notes?.note.body.dataStream).toBe('First line\rNext line\r\n');
            expect(bed.doc.getBody()?.dataStream).toBe('A\uFFFCB\r\n');
        } finally {
            bed.univer.dispose();
        }
    });

    it.each([1, 2])('publishes deletion at offset %i and its collaborative undo atomically', (offset) => {
        const snapshot = createDocumentData('note-delete', {
            dataStream: 'A\uFFFCB\r\n',
            customDecorations: [],
            paragraphs: [{ paragraphId: 'p', startIndex: 3 }],
            sectionBreaks: [{ sectionId: 's', startIndex: 4 }],
            customRanges: [{ rangeId: 'ref', rangeType: CustomRangeType.FOOTNOTE, startIndex: 1, endIndex: 1, wholeEntity: true, properties: { noteId: 'note' } }],
        });
        snapshot.documentStyle = { ...snapshot.documentStyle, documentFlavor: DocumentFlavor.TRADITIONAL };
        snapshot.notes = { note: { type: 'footnote' as const, noteId: 'note', body: {
            dataStream: 'Explanation\r\n',
            paragraphs: [{ paragraphId: 'np', startIndex: 11 }],
            sectionBreaks: [{ sectionId: 'ns', startIndex: 12 }],
        } } };
        const bed = createTestBed(structuredClone(snapshot));
        const peer = createTestBed(structuredClone(snapshot));
        const params: IRichTextEditingMutationParams = {
            unitId: 'note-delete',
            segmentId: '',
            textRanges: null,
            actions: JSONX.getInstance().editOp(new TextX().retain(offset).delete(1).serialize(), ['body']),
        };
        try {
            const before = structuredClone(bed.doc.getSnapshot());
            const expectedText = offset === 1 ? 'AB\r\n' : 'A\uFFFC\r\n';
            const noteExists = offset !== 1;
            const observed: Array<{ text?: string; noteExists: boolean }> = [];
            const subscription = bed.doc.change$.subscribe(() => observed.push({
                text: bed.doc.getBody()?.dataStream,
                noteExists: bed.doc.getSnapshot().notes?.note != null,
            }));
            observed.length = 0;
            const apply = vi.spyOn(JSONX, 'apply');
            const undo = bed.get(ICommandService).syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(RichTextEditingMutation.id, params);
            expect(apply).toHaveBeenCalledTimes(offset === 1 ? 2 : 1);
            apply.mockRestore();
            expect(bed.doc.getBody()?.dataStream).toBe(expectedText);
            expect(bed.doc.getSnapshot().notes?.note != null).toBe(noteExists);
            expect(observed).toEqual([{ text: expectedText, noteExists }]);
            peer.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, params, { fromCollab: true });
            expect(peer.doc.getSnapshot()).toEqual(bed.doc.getSnapshot());
            bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, undo);
            peer.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, undo, { fromCollab: true });
            expect(bed.doc.getSnapshot()).toEqual(before);
            expect(peer.doc.getSnapshot()).toEqual(before);
            expect(observed).toEqual([{ text: expectedText, noteExists }, { text: 'A\uFFFCB\r\n', noteExists: true }]);
            subscription.unsubscribe();
        } finally {
            bed.univer.dispose();
            peer.univer.dispose();
        }
    });

    it('does not refresh selection for metadata changes without ranges', async () => {
        const testBed = createTestBed();
        const selectionManager = testBed.get(DocSelectionManagerService);
        const refreshedUnits: string[] = [];
        const subscription = selectionManager.refreshSelection$.subscribe((event) => {
            if (event) {
                refreshedUnits.push(event.unitId);
            }
        });
        const documentStyle = testBed.doc.getDocumentStyle();
        const previousMargin = documentStyle.marginTop;
        const actions = JSONX.getInstance().replaceOp(
            ['documentStyle', 'marginTop'],
            previousMargin,
            (previousMargin ?? 0) + 1
        );

        testBed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
            unitId: testBed.doc.getUnitId(),
            actions,
            textRanges: [],
            trigger: 'test.metadata-command',
        });
        await Promise.resolve();

        expect(refreshedUnits).toEqual([]);
        expect(testBed.doc.getDocumentStyle().marginTop).toBe((previousMargin ?? 0) + 1);
        subscription.unsubscribe();
        testBed.univer.dispose();
    });
});

describe('host layout state at the mutation boundary', () => {
    it('restores local layout state with undo and redo without changing the document snapshot schema', () => {
        const bed = createTestBed(createDocumentData('runtime-history', { dataStream: 'AB\r\n' }));
        let layoutState = { offset: 1 };
        const runtime = registerDocumentLayoutPresentation(bed.doc, {
            getSnapshot: (document) => document,
            captureState: () => ({ ...layoutState }),
            applyActions: () => { layoutState = { offset: 2 }; },
            restoreState: (state) => { layoutState = state as typeof layoutState; },
        });
        try {
            const command = bed.get(ICommandService);
            const params: IRichTextEditingMutationParams = {
                unitId: bed.doc.getUnitId(),
                textRanges: null,
                actions: JSONX.getInstance().editOp(new TextX().retain(1).insert(1, { dataStream: 'X' }).serialize()),
            };
            const undo = command.syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(RichTextEditingMutation.id, params);
            expect(layoutState).toEqual({ offset: 2 });
            expect(bed.doc.getBody()?.dataStream).toBe('AXB\r\n');
            expect(bed.doc.getSnapshot()).not.toHaveProperty('layoutState');
            const redo = command.syncExecuteCommand<IRichTextEditingMutationParams, IRichTextEditingMutationParams>(RichTextEditingMutation.id, undo);
            expect(layoutState).toEqual({ offset: 1 });
            expect(bed.doc.getBody()?.dataStream).toBe('AB\r\n');
            command.syncExecuteCommand(RichTextEditingMutation.id, redo);
            expect(layoutState).toEqual({ offset: 2 });
            expect(bed.doc.getBody()?.dataStream).toBe('AXB\r\n');
        } finally {
            runtime.dispose();
            bed.univer.dispose();
        }
    });

    it('rolls back document content and host state together when layout adaptation fails', () => {
        const bed = createTestBed(createDocumentData('runtime-failure', { dataStream: 'AB\r\n' }));
        let layoutState = 1;
        const runtime = registerDocumentLayoutPresentation(bed.doc, {
            getSnapshot: (document) => document,
            captureState: () => layoutState,
            applyActions: () => {
                layoutState = 2;
                throw new Error('layout failed');
            },
            restoreState: (state) => { layoutState = state as number; },
        });
        try {
            expect(() => bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
                unitId: bed.doc.getUnitId(),
                textRanges: null,
                actions: JSONX.getInstance().editOp(new TextX().retain(1).insert(1, { dataStream: 'X' }).serialize()),
            })).toThrow('layout failed');
            expect(bed.doc.getBody()?.dataStream).toBe('AB\r\n');
            expect(layoutState).toBe(1);
        } finally {
            runtime.dispose();
            bed.univer.dispose();
        }
    });

    it('forwards clearTransformer: false to live selection updates while stripping it from history and collaboration payloads', async () => {
        const bed = createTestBed(createDocumentData('strip-clear-transformer', { dataStream: 'AB\r\n' }));
        const selectionManager = bed.get(DocSelectionManagerService);
        const unitId = bed.doc.getUnitId();
        const target = { unitId, subUnitId: unitId };
        const refreshedOptions: Array<Record<string, boolean> | undefined> = [];
        const emittedStates: Array<{ redoOptions?: Record<string, boolean>; undoOptions?: Record<string, boolean> }> = [];
        const refreshSub = selectionManager.refreshSelection$.subscribe((event) => {
            if (event?.unitId === unitId) {
                refreshedOptions.push(event.options);
            }
        });
        const emitSub = bed.get(DocStateEmitService).docStateChangeParams$.subscribe((info) => {
            if (info?.unitId === unitId) {
                emittedStates.push({
                    redoOptions: info.redoState.options,
                    undoOptions: info.undoState.options,
                });
            }
        });

        try {
            bed.get(IUniverInstanceService).focusUnit(unitId);
            selectionManager.replaceSelectionInfoWithoutRefresh({
                textRanges: [{ startOffset: 0, endOffset: 0, collapsed: true, isActive: true }],
                rectRanges: [],
                segmentId: '',
                segmentPage: -1,
                isEditing: true,
                style: NORMAL_TEXT_SELECTION_PLUGIN_STYLE,
                options: { clearTransformer: false, keepVisible: true },
            }, target);

            bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                actions: JSONX.getInstance().editOp(new TextX().insert(1, { dataStream: 'X' }).serialize(), ['body']),
                textRanges: [{ startOffset: 1, endOffset: 1, collapsed: true, segmentId: '' }],
                options: { clearTransformer: false },
                ...selectionManager.getSelectionForUndo(unitId),
                trigger: 'test.move-drawing',
            });
            await Promise.resolve();

            bed.get(ICommandService).syncExecuteCommand(RichTextEditingMutation.id, {
                unitId,
                actions: JSONX.getInstance().editOp(new TextX().retain(1).insert(1, { dataStream: 'Y' }).serialize(), ['body']),
                textRanges: [{ startOffset: 2, endOffset: 2, collapsed: true, segmentId: '' }],
                options: { clearTransformer: false, forceFocus: true },
                ...selectionManager.getSelectionForUndo(unitId),
                trigger: 'test.move-drawing-focus',
            });
            await Promise.resolve();

            expect(refreshedOptions).toEqual([
                { clearTransformer: false, preserveInputStyle: false },
                { clearTransformer: false, forceFocus: true, preserveInputStyle: false },
            ]);
            expect(emittedStates).toEqual([
                { redoOptions: undefined, undoOptions: { keepVisible: true } },
                { redoOptions: { forceFocus: true }, undoOptions: { preserveInputStyle: false } },
            ]);
        } finally {
            refreshSub.unsubscribe();
            emitSub.unsubscribe();
            bed.univer.dispose();
        }
    });
});
