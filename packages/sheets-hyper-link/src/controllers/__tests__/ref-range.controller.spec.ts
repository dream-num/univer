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
    Direction,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    RedoCommand,
    UndoCommand,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { InsertRowCommand, RemoveRowCommand } from '@univerjs/sheets';
import enUS from '@univerjs/sheets/locale/en-US';
import { describe, expect, it } from 'vitest';
import { AddHyperLinkMutation } from '../../commands/mutations/add-hyper-link.mutation';
import { HyperLinkModel } from '../../models/hyper-link.model';
import { UniverSheetsHyperLinkPlugin } from '../../plugin';

describe('internal hyperlink references', () => {
    it.each([
        { name: 'insert before target', command: InsertRowCommand.id, row: 3, hostRow: 6, address: 'D7:D9' },
        { name: 'remove part of target', command: RemoveRowCommand.id, row: 6, hostRow: 5, address: 'D6:D7' },
    ])('restores internal and external links after $name', async ({ command, row, hostRow, address }) => {
        const univer = new Univer();
        try {
            univer.registerPlugin(UniverSheetsHyperLinkPlugin);
            univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
                id: 'test',
                sheetOrder: ['items'],
                sheets: { items: { id: 'items', name: 'Items' } },
            });
            const injector = univer.__getInjector();
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            injector.get(IUniverInstanceService).focusUnit('test');
            const commands = injector.get(ICommandService);
            const model = injector.get(HyperLinkModel);
            const links = [
                { id: 'internal', row: 5, column: 5, payload: '#gid=items&range=D6:D8', tooltip: 'Jump' },
                { id: 'external', row: 5, column: 6, payload: 'https://example.com/', tooltip: 'Open' },
            ];
            for (const link of links) {
                commands.syncExecuteCommand(AddHyperLinkMutation.id, { unitId: 'test', subUnitId: 'items', link: { ...link } });
            }
            expect(await commands.executeCommand(command, {
                unitId: 'test',
                subUnitId: 'items',
                direction: Direction.UP,
                range: { startRow: row, endRow: row, startColumn: 0, endColumn: 25 },
            })).toBe(true);
            const checkMoved = () => {
                const internal = model.getHyperLinkByLocation('test', 'items', hostRow, 5);
                expect(internal).toMatchObject({ id: 'internal', tooltip: 'Jump' });
                expect(new URLSearchParams(internal!.payload.slice(1)).get('range')).toBe(address);
                expect(model.getHyperLinkByLocation('test', 'items', hostRow, 6)).toMatchObject({ ...links[1], row: hostRow });
            };
            checkMoved();
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            const restored = model.getHyperLinkByLocation('test', 'items', 5, 5)!;
            expect(restored).toMatchObject({ id: 'internal', row: 5, column: 5, tooltip: 'Jump' });
            // Workbook imports can use ':' or '%3A' for the same fragment address.
            expect(new URLSearchParams(restored.payload.slice(1)).toString()).toBe(new URLSearchParams(links[0].payload.slice(1)).toString());
            expect(model.getHyperLinkByLocation('test', 'items', 5, 6)).toMatchObject(links[1]);
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            checkMoved();
        } finally {
            univer.dispose();
        }
    });

    it.each(['target first', 'host first', 'different target sheet'])('restores the full link across repeated undo with %s', async (order) => {
        const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
        try {
            univer.registerPlugin(UniverSheetsHyperLinkPlugin);
            univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
                id: 'test',
                sheetOrder: ['items', 'summary'],
                sheets: { items: { id: 'items', name: 'Items' }, summary: { id: 'summary', name: 'Summary' } },
            });
            const injector = univer.__getInjector();
            injector.get(IUniverInstanceService).focusUnit('test');
            const commands = injector.get(ICommandService);
            const model = injector.get(HyperLinkModel);
            const host = order === 'different target sheet' ? 'summary' : 'items';
            const original = { id: 'link', row: 5, column: 5, payload: '#gid=items&range=D6', tooltip: 'Destination', display: 'Open' };
            const add = (isTarget: boolean) => commands.syncExecuteCommand(AddHyperLinkMutation.id, {
                unitId: 'test',
                subUnitId: isTarget ? 'items' : host,
                link: isTarget ? { id: 'other', row: 5, column: 3, payload: 'https://example.com' } : { ...original },
            });
            add(order === 'target first');
            add(order !== 'target first');
            const read = () => model.getHyperLinkByLocation('test', host, 5, 5);
            const checkDeleted = () => {
                if (host === 'items') {
                    expect(read()).toBeUndefined();
                } else {
                    expect(read()?.payload).toBe('#gid=items&range=err');
                }
            };
            expect(await commands.executeCommand(RemoveRowCommand.id, {
                unitId: 'test',
                subUnitId: 'items',
                range: { startRow: 5, endRow: 5, startColumn: 0, endColumn: 25 },
            })).toBe(true);
            checkDeleted();
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(read()).toMatchObject(original);
            expect(await commands.executeCommand(RedoCommand.id)).toBe(true);
            checkDeleted();
            expect(await commands.executeCommand(UndoCommand.id)).toBe(true);
            expect(read()).toMatchObject(original);
        } finally {
            univer.dispose();
        }
    });
});
