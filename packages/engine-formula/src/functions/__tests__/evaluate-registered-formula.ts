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

import type { IWorksheetData } from '@univerjs/core';
import { createIndexedFormulaTestBed, getWorkbookData } from '../../services/__tests__/create-indexed-formula-test-bed';
import { ICalculateFormulaService } from '../../services/calculate-formula.service';

export async function evaluateRegisteredFormula(formula: string, cells: IWorksheetData['cellData'] = {}) {
    const workbook = getWorkbookData();
    workbook.sheets[workbook.sheetOrder[0]]!.cellData = cells;
    const { univer, get, unitId, sheetId } = createIndexedFormulaTestBed(workbook);
    try {
        const results = await get(ICalculateFormulaService).executeFormulas({
            [unitId]: { [sheetId]: { 0: { 0: [formula] } } },
        });
        return results[unitId]![sheetId]![0]![0]![0].value;
    } finally {
        univer.dispose();
    }
}
