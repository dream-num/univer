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

import type { IUniverInstanceService, Workbook } from '@univerjs/core';
import type { IDefinedNamesService, IFunctionService, ISuperTableService } from '@univerjs/engine-formula';
import { Tools, UniverInstanceType } from '@univerjs/core';
import { isReferenceStringWithEffectiveColumn } from '@univerjs/engine-formula';
import { cjk } from '@univerjs/engine-render';

export const SCOPE_WORKBOOK_VALUE_DEFINED_NAME = 'AllDefaultWorkbook';

interface IDefinedNameCandidate {
    unitId: string;
    name: string;
    id?: string;
    localSheetId?: string;
}

interface IValidateDefinedNameOptions extends Omit<IDefinedNameCandidate, 'name'> {
    formulaOrRefString: string;
    univerInstanceService: IUniverInstanceService;
    definedNamesService: IDefinedNamesService;
    superTableService: ISuperTableService;
    functionService: IFunctionService;
}

export function hasDefinedNameConflict(
    definedNamesService: IDefinedNamesService,
    { unitId, name, localSheetId, id }: IDefinedNameCandidate
): boolean {
    const scope = localSheetId ?? SCOPE_WORKBOOK_VALUE_DEFINED_NAME;
    const sheetId = scope === SCOPE_WORKBOOK_VALUE_DEFINED_NAME ? undefined : scope;
    const trimmedName = name.trim();
    const match = definedNamesService.getValueByName(unitId, trimmedName, sheetId);
    if (!match) {
        return false;
    }

    if ((match.localSheetId ?? SCOPE_WORKBOOK_VALUE_DEFINED_NAME) === scope && match.id !== id) {
        return true;
    }

    // A lookup can fall back to another scope or return the record being edited.
    const names = definedNamesService.getDefinedNameMap(unitId);
    const normalizedName = trimmedName.toLowerCase();
    for (const key in names) {
        const item = names[key];
        if (
            item.id !== id &&
            (item.localSheetId ?? SCOPE_WORKBOOK_VALUE_DEFINED_NAME) === scope &&
            item.name.toLowerCase() === normalizedName
        ) {
            return true;
        }
    }
    return false;
}

export function validateDefinedName(name: string, options: IValidateDefinedNameOptions): true | string {
    if (name.length === 0) {
        return 'sheets.definedName.nameEmpty';
    }

    const { unitId, localSheetId, id, definedNamesService } = options;
    if (hasDefinedNameConflict(definedNamesService, { unitId, name, localSheetId, id })) {
        return 'sheets.definedName.nameDuplicate';
    }

    const { formulaOrRefString, univerInstanceService, superTableService, functionService } = options;

    // The defined name can't be duplicate with existing table names.
    if (superTableService.hasTable(unitId, name)) {
        return 'sheets.definedName.nameDuplicate';
    }

    // The defined name can't be a reference string with effective column, which will cause confusion.
    if (
        !Tools.isValidParameter(name) ||
        isReferenceStringWithEffectiveColumn(name) ||
        (!Tools.isStartValidPosition(name) && !cjk.hasCJKText(name.substring(0, 1)))
    ) {
        return 'sheets.definedName.nameInvalid';
    }

    const workbook = univerInstanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
    if (!workbook) {
        throw new Error(`Workbook not found for unitId: ${unitId}`);
    }

    const worksheets = workbook.getSheets();

    // The defined name can't be duplicate with existing sheet names.
    if (worksheets.some((sheet) => sheet.getName() === name)) {
        return 'sheets.definedName.nameSheetConflict';
    }

    if (formulaOrRefString.length === 0) {
        return 'sheets.definedName.formulaOrRefStringEmpty';
    }

    // The defined name can't be duplicate with existing function names.
    if (functionService.hasExecutor(name.toUpperCase())) {
        return 'sheets.definedName.nameConflict';
    }

    return true;
}
