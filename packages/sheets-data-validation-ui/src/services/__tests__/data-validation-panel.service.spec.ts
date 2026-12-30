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

import type { IDataValidationRule, Nullable } from '@univerjs/core';
import { IUniverInstanceService, Univer, UniverInstanceType } from '@univerjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataValidationPanelService } from '../data-validation-panel.service';

describe('DataValidationPanelService', () => {
    let univer: Univer;

    beforeEach(() => {
        univer = new Univer();
        univer.__getInjector().add([DataValidationPanelService]);
    });

    afterEach(() => {
        univer.dispose();
    });

    it('tracks open state, active rules, and runs close disposables exactly once', () => {
        const service = univer.__getInjector().get(DataValidationPanelService);
        const openStates: boolean[] = [];
        const activeRules: Array<Nullable<{ unitId: string; subUnitId: string; rule: IDataValidationRule }>> = [];
        const disposeSpy = vi.fn();

        const openSub = service.open$.subscribe((value) => openStates.push(value));
        const activeSub = service.activeRule$.subscribe((value) => activeRules.push(value));

        service.setCloseDisposable({ dispose: disposeSpy });
        service.open();
        service.setActiveRule({
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            rule: { uid: 'rule-1' } as IDataValidationRule,
        });
        service.close();
        service.close();

        expect(service.isOpen).toBe(false);
        expect(service.activeRule).toEqual({
            unitId: 'unit-1',
            subUnitId: 'sheet-1',
            rule: { uid: 'rule-1' },
        });
        expect(openStates).toEqual([false, true, false]);
        expect(activeRules).toEqual([
            undefined,
            {
                unitId: 'unit-1',
                subUnitId: 'sheet-1',
                rule: { uid: 'rule-1' },
            },
        ]);
        expect(disposeSpy).toHaveBeenCalledTimes(1);

        openSub.unsubscribe();
        activeSub.unsubscribe();
    });

    it('closes automatically when the current sheet disappears', () => {
        const service = univer.__getInjector().get(DataValidationPanelService);

        const workbook = univer.createUnit(UniverInstanceType.UNIVER_SHEET, { id: 'book-1' });
        service.open();
        univer.__getInjector().get(IUniverInstanceService).disposeUnit(workbook.getUnitId());

        expect(service.isOpen).toBe(false);
    });
});
