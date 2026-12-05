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

/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
    ICommandService,
    IContextService,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    Univer,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import {
    IExclusiveRangeService,
    RangeProtectionRuleModel,
    SelectionMoveType,
    SetWorksheetActiveOperation,
    SheetsSelectionsService,
    UniverSheetsPlugin,
    WorksheetEditPermission,
    WorksheetProtectionRuleModel,
} from '@univerjs/sheets';
import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { getCurrentExclusiveRangeInterest$, getCurrentRangeDisable$ } from '../menu-util';

describe('getCurrentExclusiveRangeInterest$', () => {
    it('keeps writable tables enabled and protects report output across selection and sheet changes', () => {
        const univer = new Univer();
        try {
            univer.registerPlugin(UniverSheetsPlugin);
            univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'book', sheetOrder: ['sheet', 'other'], sheets: {
                sheet: { id: 'sheet', name: 'Sheet', rowCount: 20, columnCount: 20 },
                other: { id: 'other', name: 'Other', rowCount: 20, columnCount: 20 },
            } });
            const injector = univer.__getInjector();
            injector.get(LocaleService).setDirection('ltr');
            injector.get(IUniverInstanceService).focusUnit('book');
            const registry = injector.get(IExclusiveRangeService);
            const table = { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 };
            const report = { ...table, startColumn: 3, endColumn: 4 };
            registry.addExclusiveRange('book', 'sheet', 'table', [{ groupId: 'table', range: table }]);
            registry.addExclusiveRange('book', 'sheet', 'report', [{ groupId: 'report', range: report, readOnly: true }]);
            const selections = injector.get(SheetsSelectionsService);
            const select = (range: typeof table, subUnitId = 'sheet') => selections.setSelections('book', subUnitId, [{ range: { ...range, unitId: 'book', sheetId: subUnitId }, primary: null, style: null }], SelectionMoveType.MOVE_END);
            select(table);
            let blocked = false;
            let reserved = false;
            const readOnly = injector.invoke((accessor) => getCurrentExclusiveRangeInterest$(accessor, undefined, true)).subscribe((state) => {
                blocked = state;
            });
            const all = injector.invoke((accessor) => getCurrentExclusiveRangeInterest$(accessor)).subscribe((state) => {
                reserved = state;
            });
            try {
                expect(blocked).toBe(false);
                expect(reserved).toBe(true);
                select(report);
                expect(blocked).toBe(true);
                expect(injector.get(ICommandService).syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId: 'book', subUnitId: 'other' })).toBe(true);
                select(report, 'other');
                expect(blocked).toBe(false);
                expect(reserved).toBe(false);
            } finally {
                readOnly.unsubscribe();
                all.unsubscribe();
            }
        } finally {
            univer.dispose();
        }
    });
});

describe('getCurrentRangeDisable$', () => {
    it('drops a removed active worksheet instead of composing permissions for it', () => {
        const worksheet = { getSheetId: () => 'sheet-1', getConfig: () => ({}) };
        const workbook = {
            getUnitId: () => 'unit-1',
            activeSheet$: new BehaviorSubject(worksheet),
            sheetDisposed$: new Subject(),
            // The worksheet is no longer part of the workbook: its permission points were deleted on disposal.
            getSheetBySheetId: () => undefined,
        };
        const permissionService = {
            permissionPointUpdate$: new Subject(),
            composePermission$: vi.fn(() => {
                throw new Error('composePermission$ must not run for a removed worksheet');
            }),
        };
        const services = new Map<unknown, unknown>([
            [IUniverInstanceService, { getCurrentTypeOfUnit$: () => new BehaviorSubject(workbook) }],
            [UserManagerService, { currentUser$: new BehaviorSubject(null) }],
            [IContextService, { subscribeContextValue$: () => new BehaviorSubject(false) }],
            [RangeProtectionRuleModel, { getSubunitRuleList: () => [] }],
            [WorksheetProtectionRuleModel, { getRule: () => null }],
            [SheetsSelectionsService, {
                selectionChanged$: new BehaviorSubject([]),
                getWorkbookSelections: () => ({ getSelectionsOfWorksheet: () => [] }),
            }],
            [IPermissionService, permissionService],
        ]);
        const accessor = {
            get: (token: unknown) => services.get(token),
            has: (token: unknown) => services.has(token),
        } as never;

        const states: boolean[] = [];
        const subscription = getCurrentRangeDisable$(accessor, { worksheetTypes: [WorksheetEditPermission] })
            .subscribe((state) => states.push(state));

        expect(states[states.length - 1]).toBe(true);
        expect(permissionService.composePermission$).not.toHaveBeenCalled();
        subscription.unsubscribe();
    });
});
