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
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { IAutoFillService } from '@univerjs/sheets';
import enUS from '../../locale/en-US';
import { SheetDataValidationModel } from '../../models/sheet-data-validation-model';
import { UniverSheetsDataValidationPlugin } from '../../plugin';
import '@univerjs/sheets/facade';
import '@univerjs/sheets-formula/facade';
import '../../facade';

export function createHeadlessDvTestBed() {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: enUS }, direction: 'ltr' });
    univer.registerPlugin(UniverSheetsDataValidationPlugin);
    const unitId = 'book';
    const subUnitId = 'active';
    univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
        id: unitId,
        sheetOrder: [subUnitId, 'other'],
        sheets: {
            active: { id: subUnitId, name: 'Active', rowCount: 20, columnCount: 10 },
            other: { id: 'other', name: 'Other', rowCount: 20, columnCount: 10 },
        },
    });
    const injector = univer.__getInjector();
    const locale = injector.get(LocaleService);
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    injector.get(IUniverInstanceService).focusUnit(unitId);
    const api = FUniver.newAPI(univer);
    const workbook = api.getActiveWorkbook()!;
    return {
        univer,
        injector,
        unitId,
        subUnitId,
        api,
        workbook,
        active: workbook.getActiveSheet(),
        other: workbook.getSheetBySheetId('other')!,
        commandService: injector.get(ICommandService),
        autoFillService: injector.get(IAutoFillService),
        dataValidationModel: injector.get(SheetDataValidationModel),
    };
}
