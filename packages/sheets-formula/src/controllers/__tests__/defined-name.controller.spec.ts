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

import type { Dependency, IWorkbookData } from '@univerjs/core';
import { ICommandService, IUniverInstanceService, LocaleType, UniverInstanceType } from '@univerjs/core';
import {
    DescriptionService,
    FunctionType,
    IDefinedNamesService,
    IDescriptionService,
    RemoveDefinedNameMutation,
    searchFormulaFunctions,
    SetDefinedNameMutation,
} from '@univerjs/engine-formula';
import {
    InsertDefinedNameCommand,
    SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
    SetWorksheetActiveOperation,
} from '@univerjs/sheets';
import { afterEach, describe, expect, it } from 'vitest';
import type { ITestBed } from '../../facade/__tests__/create-test-bed';
import { createFacadeTestBed } from '../../facade/__tests__/create-test-bed';
import { DefinedNameController } from '../defined-name.controller';

function createWorkbookData(id = 'test'): IWorkbookData {
    return {
        id,
        appVersion: '3.0.0-alpha',
        locale: LocaleType.EN_US,
        name: id,
        sheetOrder: ['sheet1', 'sheet2'],
        sheets: {
            sheet1: {
                id: 'sheet1',
                name: 'Sheet1',
                cellData: {},
                rowCount: 20,
                columnCount: 20,
            },
            sheet2: {
                id: 'sheet2',
                name: 'Sheet2',
                cellData: {},
                rowCount: 20,
                columnCount: 20,
            },
        },
        styles: {},
    };
}

function createControllerTestBed(): ITestBed {
    const dependencies: Dependency[] = [
        [IDescriptionService, { useClass: DescriptionService }],
        [DefinedNameController],
    ];

    return createFacadeTestBed(createWorkbookData(), dependencies);
}

describe('DefinedNameController', () => {
    let testBed: ITestBed;

    afterEach(() => {
        testBed?.univer.dispose();
    });

    it('should register descriptions by current sheet and refresh them when active sheet or unit changes', async () => {
        testBed = createControllerTestBed();

        const injector = testBed.injector;
        const commandService = injector.get(ICommandService);
        const descriptionService = injector.get(IDescriptionService);
        const definedNamesService = injector.get(IDefinedNamesService);
        const univerInstanceService = injector.get(IUniverInstanceService);

        commandService.registerCommand(SetWorksheetActiveOperation);
        injector.get(DefinedNameController);

        definedNamesService.registerDefinedNames('test', {
            workbook: {
                id: 'workbook',
                name: 'UNIT_SCOPE_NAME',
                formulaOrRefString: 'Sheet1!$A$1',
                localSheetId: SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
            },
            localSheet1: {
                id: 'local-sheet1',
                name: 'LOCAL_SHEET1_NAME',
                formulaOrRefString: 'Sheet1!$B$2',
                localSheetId: 'sheet1',
            },
            localSheet2: {
                id: 'local-sheet2',
                name: 'LOCAL_SHEET2_NAME',
                formulaOrRefString: 'Sheet2!$C$3',
                localSheetId: 'sheet2',
            },
        });

        expect(descriptionService.hasDescription('UNIT_SCOPE_NAME')).toBe(true);
        expect(descriptionService.hasDescription('LOCAL_SHEET1_NAME')).toBe(true);
        expect(descriptionService.hasDescription('LOCAL_SHEET2_NAME')).toBe(false);

        await commandService.executeCommand(SetWorksheetActiveOperation.id, { unitId: 'test', subUnitId: 'sheet2' });

        expect(descriptionService.hasDescription('UNIT_SCOPE_NAME')).toBe(true);
        expect(descriptionService.hasDescription('LOCAL_SHEET1_NAME')).toBe(false);
        expect(descriptionService.hasDescription('LOCAL_SHEET2_NAME')).toBe(true);

        testBed.univer.createUnit(UniverInstanceType.UNIVER_SHEET, createWorkbookData('secondary'));
        univerInstanceService.setCurrentUnitForType('test');
        definedNamesService.registerDefinedNames('secondary', {
            secondary: {
                id: 'secondary',
                name: 'SECONDARY_UNIT_NAME',
                formulaOrRefString: 'Sheet1!$D$4',
                localSheetId: SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
            },
            local: {
                id: 'local',
                name: 'LOCAL_SHEET2_NAME',
                formulaOrRefString: 'Sheet2!$E$5',
                localSheetId: 'sheet2',
            },
        });

        const localRefs = () => searchFormulaFunctions(descriptionService, 'LOCAL_SHEET2_NAME').map(({ desc }) => desc);
        // Both workbooks have a sheet2. Switching the background sheet must leave the current suggestions intact.
        await commandService.executeCommand(SetWorksheetActiveOperation.id, { unitId: 'secondary', subUnitId: 'sheet2' });
        expect(descriptionService.hasDescription('UNIT_SCOPE_NAME')).toBe(true);
        expect(descriptionService.hasDescription('SECONDARY_UNIT_NAME')).toBe(false);
        expect(localRefs()).toEqual(['Sheet2!$C$3']);

        univerInstanceService.setCurrentUnitForType('secondary');

        expect(descriptionService.hasDescription('UNIT_SCOPE_NAME')).toBe(false);
        expect(localRefs()).toEqual(['Sheet2!$E$5']);
        expect(descriptionService.hasDescription('SECONDARY_UNIT_NAME')).toBe(true);
    });

    it('excludes hidden names from suggestions but keeps them available for formula lookup', async () => {
        testBed = createControllerTestBed();
        const names = testBed.get(IDefinedNamesService);
        const descriptions = testBed.get(IDescriptionService);
        const commands = testBed.get(ICommandService);
        commands.registerCommand(SetDefinedNameMutation);
        const item = {
            id: 'internal',
            name: 'InternalRange',
            formulaOrRefString: 'Sheet1!$B$2',
            localSheetId: 'sheet1',
        };
        names.registerDefinedName('test', { ...item, hidden: true });
        testBed.get(DefinedNameController);
        const suggestions = () => searchFormulaFunctions(descriptions, 'internal').map(({ name }) => name);
        expect(suggestions()).toEqual([]);

        const params = { ...item, unitId: 'test' };
        await commands.executeCommand(SetDefinedNameMutation.id, { ...params, hidden: false });
        expect(suggestions()).toEqual([item.name]);
        await commands.executeCommand(SetDefinedNameMutation.id, { ...params, hidden: true });
        expect(suggestions()).toEqual([]);
        expect(names.getValueByName('test', item.name, 'sheet1')).toEqual({ ...item, hidden: true });
    });

    it.each([
        { workbookHidden: false, localHidden: false },
        { workbookHidden: false, localHidden: true },
        { workbookHidden: true, localHidden: false },
        { workbookHidden: true, localHidden: true },
    ])('resolves scope before visibility (workbook hidden: $workbookHidden, local hidden: $localHidden)', ({ workbookHidden, localHidden }) => {
        testBed = createControllerTestBed();
        const names = testBed.get(IDefinedNamesService);
        const descriptions = testBed.get(IDescriptionService);
        const workbook = {
            id: 'global',
            name: 'ScopeTotal',
            formulaOrRefString: 'Sheet1!$B$2:$B$3',
            localSheetId: SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
            hidden: workbookHidden,
        };
        const local = {
            id: 'local',
            name: 'scopeTotal',
            formulaOrRefString: 'Sheet1!$A$2:$A$3',
            localSheetId: 'sheet1',
            hidden: localHidden,
        };
        testBed.get(DefinedNameController);
        const suggestions = () => searchFormulaFunctions(descriptions, 'scope').map((entry) => entry.desc);
        names.registerDefinedName('test', workbook);
        expect(suggestions()).toEqual(workbookHidden ? [] : [workbook.formulaOrRefString]);
        names.registerDefinedName('test', local);
        expect(suggestions()).toEqual(localHidden ? [] : [local.formulaOrRefString]);
        expect(names.getValueByName('test', workbook.name, 'sheet1')).toEqual(local);

        // The snapshot order must not affect shadowing.
        names.registerDefinedNames('test', { local, global: workbook });
        expect(suggestions()).toEqual(localHidden ? [] : [local.formulaOrRefString]);
        names.removeDefinedName('test', local.id);
        expect(suggestions()).toEqual(workbookHidden ? [] : [workbook.formulaOrRefString]);
    });

    it('keeps a hidden local name out of suggestions when a namesake is inserted on another sheet', async () => {
        testBed = createControllerTestBed();
        const commands = testBed.get(ICommandService);
        const descriptions = testBed.get(IDescriptionService);
        commands.registerCommand(InsertDefinedNameCommand);
        commands.registerCommand(SetDefinedNameMutation);
        testBed.get(DefinedNameController);
        const item = { name: 'ScopeTotal', formulaOrRefString: 'Sheet1!$A$2' };
        testBed.get(IDefinedNamesService).registerDefinedName('test', { ...item, id: 'local', localSheetId: 'sheet1', hidden: true });
        await commands.executeCommand(InsertDefinedNameCommand.id, {
            ...item,
            id: 'other',
            unitId: 'test',
            localSheetId: 'sheet2',
        });
        expect(searchFormulaFunctions(descriptions, 'scope')).toEqual([]);
    });

    it('keeps same-name suggestions scoped to visible entries after sheet and snapshot changes', async () => {
        testBed = createControllerTestBed();
        const names = testBed.get(IDefinedNamesService);
        const descriptions = testBed.get(IDescriptionService);
        const commands = testBed.get(ICommandService);
        commands.registerCommand(SetWorksheetActiveOperation);
        testBed.get(DefinedNameController);
        const first = { id: 'first', name: '_xlnm._FilterDatabase', formulaOrRefString: 'Sheet1!$A$1:$A$5', localSheetId: 'sheet1' };
        const second = { ...first, id: 'second', formulaOrRefString: 'Sheet2!$C$1:$C$3', localSheetId: 'sheet2', hidden: true };
        names.registerDefinedNames('test', { first, second });
        expect(searchFormulaFunctions(descriptions, '_xlnm')).toMatchObject([{ name: first.name }]);
        names.removeDefinedName('test', second.id);
        expect(descriptions.hasDescription(first.name)).toBe(true);
        names.registerDefinedName('test', second);
        await commands.executeCommand(SetWorksheetActiveOperation.id, { unitId: 'test', subUnitId: 'sheet2' });
        expect(searchFormulaFunctions(descriptions, '_xlnm')).toEqual([]);
        names.registerDefinedNames('test', { second: { ...second, hidden: false } });
        expect(searchFormulaFunctions(descriptions, '_xlnm')).toMatchObject([{ desc: second.formulaOrRefString }]);
        names.registerDefinedNames('test', { second });
        expect(searchFormulaFunctions(descriptions, '_xlnm')).toEqual([]);
    });

    it.each([
        { scenario: 'a normal insert', context: {} },
        { scenario: 'an insert carrying extra sheet context', context: { subUnitId: 'sheet2' } },
    ])('only suggests a local name on its own sheet after $scenario', async ({ context }) => {
        testBed = createControllerTestBed();
        const commands = testBed.get(ICommandService);
        const descriptions = testBed.get(IDescriptionService);
        commands.registerCommand(InsertDefinedNameCommand);
        commands.registerCommand(SetDefinedNameMutation);
        commands.registerCommand(SetWorksheetActiveOperation);
        testBed.get(DefinedNameController);
        const item = {
            unitId: 'test',
            id: 'off-sheet',
            name: 'OffSheetTotal',
            formulaOrRefString: 'Sheet2!$C$4',
            localSheetId: 'sheet2',
        };
        const suggestions = () => searchFormulaFunctions(descriptions, 'OffSheet');
        expect(await commands.executeCommand(InsertDefinedNameCommand.id, { ...item, ...context })).toBe(true);
        expect(suggestions()).toEqual([]);

        await commands.executeCommand(SetWorksheetActiveOperation.id, { unitId: item.unitId, subUnitId: item.localSheetId });
        expect(suggestions()).toMatchObject([{ name: item.name, desc: item.formulaOrRefString }]);
        await commands.executeCommand(SetWorksheetActiveOperation.id, { unitId: item.unitId, subUnitId: 'sheet1' });
        expect(suggestions()).toEqual([]);
    });

    it('registers the active sheet description and removes it on delete', async () => {
        testBed = createControllerTestBed();

        const injector = testBed.injector;
        const commandService = injector.get(ICommandService);
        const descriptionService = injector.get(IDescriptionService);

        commandService.registerCommand(SetDefinedNameMutation);
        commandService.registerCommand(RemoveDefinedNameMutation);
        injector.get(DefinedNameController);

        await commandService.executeCommand(SetDefinedNameMutation.id, {
            unitId: 'test',
            id: 'active-sheet',
            name: 'ACTIVE_SHEET_NAME',
            formulaOrRefString: 'Sheet1!$B$2',
            comment: ' active comment',
            localSheetId: 'sheet1',
        });

        expect(descriptionService.getFunctionInfo('ACTIVE_SHEET_NAME')).toEqual({
            functionName: 'ACTIVE_SHEET_NAME',
            functionType: FunctionType.DefinedName,
            description: 'Sheet1!$B$2active comment',
            abstract: 'Sheet1!$B$2',
            functionParameter: [],
        });

        await commandService.executeCommand(RemoveDefinedNameMutation.id, {
            unitId: 'test',
            id: 'active-sheet',
            name: 'ACTIVE_SHEET_NAME',
            formulaOrRefString: 'Sheet1!$B$2',
            localSheetId: 'sheet1',
        });

        expect(descriptionService.hasDescription('ACTIVE_SHEET_NAME')).toBe(false);
    });
});
