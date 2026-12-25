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

import type { Workbook } from '@univerjs/core';
import type { ISetWorksheetActiveOperationParams } from '@univerjs/sheets';
import type { IFormulaEditorRef } from '@univerjs/sheets-formula-ui';
import { ICommandService, IUniverInstanceService, UniverInstanceType, WorksheetHiddenState } from '@univerjs/core';
import { SetWorksheetActiveOperation } from '@univerjs/sheets';
import { FormulaSelectingType } from '@univerjs/sheets-formula-ui';
import { useDependency, useSidebarClick } from '@univerjs/ui';
import { useLayoutEffect, useRef, useState } from 'react';
import { DataValidationPanelService } from '../../../services/data-validation-panel.service';

export function useRestoreRuleSheet() {
    const instanceService = useDependency(IUniverInstanceService);
    const commandService = useDependency(ICommandService);
    return ({ unitId, subUnitId }: ISetWorksheetActiveOperationParams) => {
        const workbook = instanceService.getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
        const sourceSheet = workbook?.getSheetBySheetId(subUnitId);
        if (sourceSheet?.getHiddenState() === WorksheetHiddenState.VISIBLE && workbook?.getActiveSheet() !== sourceSheet) {
            commandService.syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId, subUnitId });
        }
    };
}

export function useDataValidationFormulaFocus(subUnitId: string) {
    const panelService = useDependency(DataValidationPanelService);
    const restoreRuleSheet = useRestoreRuleSheet();
    const formulaEditorRef = useRef<IFormulaEditorRef>(null);
    const [isFocusFormulaEditor, setIsFocusFormulaEditor] = useState(false);
    const [isSelectingReference, setIsSelectingReference] = useState(false);
    const onFormulaSelectingChange = (mode: FormulaSelectingType) => {
        setIsSelectingReference(mode !== FormulaSelectingType.NOT_SELECT);
    };

    useSidebarClick((event) => {
        if (!isFocusFormulaEditor || !formulaEditorRef.current?.isClickOutSide(event)) return;
        setIsFocusFormulaEditor(false);
        const rule = panelService.activeRule;
        if (rule?.subUnitId === subUnitId) {
            restoreRuleSheet(rule);
        }
    });

    // Keep the rule open across sheet switches only while the caret accepts a reference.
    useLayoutEffect(() => {
        if (!isFocusFormulaEditor || !isSelectingReference) return;

        panelService.setFocusFormulaEditorActiveRuleSubUnitId(subUnitId);
        return () => panelService.setFocusFormulaEditorActiveRuleSubUnitId(null);
    }, [isFocusFormulaEditor, isSelectingReference, panelService, subUnitId]);

    return { formulaEditorRef, isFocusFormulaEditor, setIsFocusFormulaEditor, onFormulaSelectingChange };
}
