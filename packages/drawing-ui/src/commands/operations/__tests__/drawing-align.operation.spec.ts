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

import type { ICommandInfo } from '@univerjs/core';
import { ICommandService, Univer } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    AlignType,
    SetDrawingAlignBottomOperation,
    SetDrawingAlignCenterOperation,
    SetDrawingAlignHorizonOperation,
    SetDrawingAlignLeftOperation,
    SetDrawingAlignMiddleOperation,
    SetDrawingAlignOperation,
    SetDrawingAlignRightOperation,
    SetDrawingAlignTopOperation,
    SetDrawingAlignVerticalOperation,
} from '../drawing-align.operation';

describe('drawing-align operations', () => {
    let univer: Univer;
    let commandService: ICommandService;

    beforeEach(() => {
        univer = new Univer();
        const injector = univer.__getInjector();

        commandService = injector.get(ICommandService);
        commandService.registerCommand(SetDrawingAlignOperation);
        commandService.registerCommand(SetDrawingAlignLeftOperation);
        commandService.registerCommand(SetDrawingAlignCenterOperation);
        commandService.registerCommand(SetDrawingAlignRightOperation);
        commandService.registerCommand(SetDrawingAlignTopOperation);
        commandService.registerCommand(SetDrawingAlignMiddleOperation);
        commandService.registerCommand(SetDrawingAlignBottomOperation);
        commandService.registerCommand(SetDrawingAlignHorizonOperation);
        commandService.registerCommand(SetDrawingAlignVerticalOperation);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('translates drawing alignment menu actions into concrete alignment operations', async () => {
        const executedCommands: ICommandInfo[] = [];
        commandService.onCommandExecuted((command) => executedCommands.push(command));

        expect(await commandService.executeCommand(SetDrawingAlignLeftOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingAlignCenterOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingAlignRightOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingAlignTopOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingAlignMiddleOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingAlignBottomOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingAlignHorizonOperation.id)).toBe(true);
        expect(await commandService.executeCommand(SetDrawingAlignVerticalOperation.id)).toBe(true);

        const alignTypes: AlignType[] = [];
        for (const command of executedCommands) {
            if (command.id === SetDrawingAlignOperation.id) {
                alignTypes.push((command.params as { alignType: AlignType }).alignType);
            }
        }

        expect(alignTypes).toEqual([
            AlignType.left,
            AlignType.center,
            AlignType.right,
            AlignType.top,
            AlignType.middle,
            AlignType.bottom,
            AlignType.horizon,
            AlignType.vertical,
        ]);
    });
});
