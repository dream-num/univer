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

import type { FWorksheet } from '@univerjs/sheets/facade';
import { IUniverInstanceService, LocaleType, Univer, UniverInstanceType } from '@univerjs/core';
import { FUniver } from '@univerjs/core/facade';
import { UniverSheetsConditionalFormattingPlugin } from '../../plugin';
import '@univerjs/sheets/facade';
import '../../facade';

export function createHeadlessCfTestBed() {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
    univer.registerPlugin(UniverSheetsConditionalFormattingPlugin);
    univer.createUnit(UniverInstanceType.UNIVER_SHEET, {
        id: 'book',
        sheetOrder: ['active', 'other'],
        sheets: { active: { id: 'active', name: 'Active' }, other: { id: 'other', name: 'Other' } },
    });
    const injector = univer.__getInjector();
    injector.get(IUniverInstanceService).focusUnit('book');
    const api = FUniver.newAPI(univer);
    const workbook = api.getActiveWorkbook()!;
    return { univer, injector, api, workbook, active: workbook.getActiveSheet(), other: workbook.getSheetBySheetId('other')! };
}

export function addFormulaHighlight(sheet: FWorksheet, formula: string, ...ranges: string[]) {
    sheet.addConditionalFormattingRule(sheet.newConditionalFormattingRule()
        .whenFormulaSatisfied(formula)
        .setBackground('#00ff00')
        .setRanges(ranges.map((address) => sheet.getRange(address).getRange()))
        .build());
}

export function addHighlight(sheet: FWorksheet, range: string) {
    const rule = sheet.newConditionalFormattingRule()
        .whenNumberGreaterThan(0)
        .setBackground('#00ff00')
        .setRanges([sheet.getRange(range).getRange()])
        .build();
    sheet.addConditionalFormattingRule(rule);
}
