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

import { DefinedNamesService, IDefinedNamesService } from '@univerjs/engine-formula';
import { expect, it, onTestFinished } from 'vitest';
import { createCommandTestBed } from '../../commands/commands/__tests__/create-command-test-bed';
import { hasDefinedNameConflict, SCOPE_WORKBOOK_VALUE_DEFINED_NAME } from '../defined-name-utils';

class WorkbookOnlyUnqualifiedLookup extends DefinedNamesService {
    override getValueByName(unitId: string, name: string, sheetId?: string) {
        const match = super.getValueByName(unitId, name, sheetId);
        if (!sheetId && match?.localSheetId && match.localSheetId !== SCOPE_WORKBOOK_VALUE_DEFINED_NAME) {
            return null;
        }
        return match;
    }
}

it('detects local duplicates with a provider that limits unqualified lookups to workbook names', () => {
    const bed = createCommandTestBed(undefined, [[IDefinedNamesService, { useClass: WorkbookOnlyUnqualifiedLookup }]]);
    onTestFinished(() => bed.univer.dispose());
    const service = bed.get(IDefinedNamesService);
    const unitId = bed.sheet.getUnitId();
    service.registerDefinedName(unitId, { id: 'local', name: 'Revenue', localSheetId: 'sheet1', formulaOrRefString: 'A1' });

    const candidate = { unitId, name: 'revenue' };
    expect(hasDefinedNameConflict(service, { ...candidate, localSheetId: 'sheet1' })).toBe(true);
    expect(hasDefinedNameConflict(service, candidate)).toBe(false);
    service.registerDefinedName(unitId, { id: 'global', name: 'Revenue', formulaOrRefString: 'B2' });
    expect(hasDefinedNameConflict(service, candidate)).toBe(true);
});
