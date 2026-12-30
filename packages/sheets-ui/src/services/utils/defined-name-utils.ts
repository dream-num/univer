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

import type { IUniverInstanceService, Workbook, Worksheet } from '@univerjs/core';
import type {
    IDefinedNamesService,
    IDefinedNamesServiceParam,
    IFunctionService,
    ISuperTableService,
    LexerTreeBuilder,
} from '@univerjs/engine-formula';
import type { ISelectionWithStyle } from '@univerjs/sheets';
import { AbsoluteRefType, isValidRange } from '@univerjs/core';
import {
    deserializeRangeWithSheet,
    isReferenceStringWithEffectiveColumn,
    serializeRangeWithSheet,
} from '@univerjs/engine-formula';
import { SCOPE_WORKBOOK_VALUE_DEFINED_NAME, validateDefinedName } from '@univerjs/sheets';

export enum DefinedNameBoxActionType {
    Noop = 'noop',
    FocusDefinedName = 'focusDefinedName',
    FocusSelection = 'focusSelection',
    CreateDefinedName = 'createDefinedName',
    Reset = 'reset',
}

interface IResolveDefinedNameBoxActionParams {
    inputValue: string;
    rangeString: string;
    unitId: string;
    formulaOrRefString: string;
    worksheet: Worksheet | null;
    scopedNames: ReadonlyMap<string, IDefinedNamesServiceParam>;
    univerInstanceService: IUniverInstanceService;
    definedNamesService: IDefinedNamesService;
    superTableService: ISuperTableService;
    functionService: IFunctionService;
}

type DefinedNameBoxAction =
    | { type: DefinedNameBoxActionType.Noop }
    | { type: DefinedNameBoxActionType.FocusDefinedName; definedName: IDefinedNamesServiceParam }
    | { type: DefinedNameBoxActionType.FocusSelection; refString: string }
    | { type: DefinedNameBoxActionType.CreateDefinedName; name: string }
    | { type: DefinedNameBoxActionType.Reset };

// Search and Enter use the same unqualified names. A visible local name shadows its workbook counterpart.
export function getScopedNameBoxNames(visibleNames: readonly IDefinedNamesServiceParam[], sheetId: string | undefined) {
    const names = new Map<string, IDefinedNamesServiceParam>();
    for (const item of visibleNames) {
        const key = item.name.toLowerCase();
        const workbookScope = item.localSheetId == null || item.localSheetId === SCOPE_WORKBOOK_VALUE_DEFINED_NAME;
        if (item.localSheetId === sheetId || (workbookScope && !names.has(key))) {
            names.set(key, item);
        }
    }
    return names;
}

export function resolveDefinedNameBoxAction(params: IResolveDefinedNameBoxActionParams): DefinedNameBoxAction {
    const {
        inputValue,
        rangeString,
        unitId,
        formulaOrRefString,
        worksheet,
        univerInstanceService,
        definedNamesService,
        superTableService,
        functionService,
    } = params;

    // A retyped workbook name can resolve to a different range on the current sheet.
    const definedName = params.scopedNames.get(inputValue.toLowerCase());
    if (definedName) {
        return { type: DefinedNameBoxActionType.FocusDefinedName, definedName };
    }
    // Hidden and out-of-scope names still reserve their spelling.
    if (definedNamesService.getValueByName(unitId, inputValue)) {
        return { type: DefinedNameBoxActionType.Reset };
    }

    if (inputValue === rangeString) {
        return { type: DefinedNameBoxActionType.Noop };
    }

    if (isReferenceStringWithEffectiveColumn(inputValue)) {
        const { range } = deserializeRangeWithSheet(inputValue);
        if (!worksheet || !isValidRange(range, worksheet)) {
            return { type: DefinedNameBoxActionType.Reset };
        }

        return {
            type: DefinedNameBoxActionType.FocusSelection,
            refString: inputValue,
        };
    }

    const validateResult = validateDefinedName(inputValue, {
        unitId,
        formulaOrRefString,
        univerInstanceService,
        definedNamesService,
        superTableService,
        functionService,
    });

    if (validateResult === true) {
        return {
            type: DefinedNameBoxActionType.CreateDefinedName,
            name: inputValue,
        };
    }

    return { type: DefinedNameBoxActionType.Reset };
}

export function getAbsoluteRefStringFromSelection(
    workbook: Workbook,
    selections: readonly ISelectionWithStyle[] | undefined,
    lexerTreeBuilder: LexerTreeBuilder
) {
    const sheetName = workbook.getActiveSheet()?.getName();
    if (!sheetName || selections == null || selections.length === 0) {
        return '';
    }

    const formulaOrRefs = selections.map((selection) => serializeRangeWithSheet(sheetName, selection.range)).join(',');

    return lexerTreeBuilder.convertRefersToAbsolute(formulaOrRefs, AbsoluteRefType.ALL, AbsoluteRefType.ALL, sheetName);
}
