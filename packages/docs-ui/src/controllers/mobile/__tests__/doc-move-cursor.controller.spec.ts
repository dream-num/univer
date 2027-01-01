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

import type { DocSelectionManagerService } from '@univerjs/docs';
import type { IRenderManagerService } from '@univerjs/engine-render';
import { Direction, ICommandService, IUniverInstanceService, RANGE_DIRECTION, Univer, UniverInstanceType } from '@univerjs/core';
import { UniverDocsPlugin } from '@univerjs/docs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoveSelectionOperation } from '../../../commands/operations/doc-cursor.operation';
import { DocMoveCursorController } from '../../doc-move-cursor.controller';
import { MobileDocMoveCursorController } from '../doc-move-cursor.controller';

describe('MobileDocMoveCursorController', () => {
    const instances: Univer[] = [];

    afterEach(() => instances.splice(0).forEach((univer) => univer.dispose()));

    it.each([
        ['desktop', DocMoveCursorController, false],
        ['mobile', MobileDocMoveCursorController, true],
    ])('publishes a selection moved by key on %s', (_name, Controller, isEditing) => {
        const univer = new Univer();
        instances.push(univer);
        univer.registerPlugin(UniverDocsPlugin);
        univer.createUnit(UniverInstanceType.UNIVER_DOC, {
            id: 'doc',
            documentStyle: {},
            body: { dataStream: 'hello\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'p' }] },
        });
        const injector = univer.__getInjector();
        const ranges = [
            { startOffset: 0, endOffset: 1, collapsed: false, direction: RANGE_DIRECTION.FORWARD },
            { startOffset: 2, endOffset: 3, collapsed: false, direction: RANGE_DIRECTION.FORWARD },
        ];
        const replaceDocRanges = vi.fn();
        const commandService = injector.get(ICommandService);
        commandService.registerCommand(MoveSelectionOperation);
        const controller = new Controller(
            injector.get(IUniverInstanceService),
            {
                getRenderUnitById: () => ({ with: () => ({ getSkeleton: () => ({}) }), components: new Map() }),
            } as unknown as IRenderManagerService,
            {
                getActiveTextRange: () => ranges[1],
                getTextRanges: () => ranges,
                replaceDocRanges,
            } as unknown as DocSelectionManagerService,
            commandService
        );

        commandService.syncExecuteCommand(MoveSelectionOperation.id, { direction: Direction.RIGHT });

        expect(replaceDocRanges).toHaveBeenCalledTimes(1);
        expect(replaceDocRanges.mock.calls[0][2]).toBe(isEditing);
        controller.dispose();
    });
});
