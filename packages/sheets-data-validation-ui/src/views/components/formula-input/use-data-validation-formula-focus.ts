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

import type { IFormulaEditorRef } from '@univerjs/sheets-formula-ui';
import { useDependency, useSidebarClick } from '@univerjs/ui';
import { useLayoutEffect, useRef, useState } from 'react';
import { DataValidationPanelService } from '../../../services/data-validation-panel.service';

export function useDataValidationFormulaFocus(subUnitId: string) {
    const panelService = useDependency(DataValidationPanelService);
    const formulaEditorRef = useRef<IFormulaEditorRef>(null);
    const [isFocusFormulaEditor, setIsFocusFormulaEditor] = useState(false);

    useSidebarClick((event) => {
        if (formulaEditorRef.current?.isClickOutSide(event)) {
            setIsFocusFormulaEditor(false);
        }
    });

    // Keep the source rule mounted while the user picks references in other worksheets.
    useLayoutEffect(() => {
        if (!isFocusFormulaEditor) return;

        panelService.setFocusFormulaEditorActiveRuleSubUnitId(subUnitId);
        return () => panelService.setFocusFormulaEditorActiveRuleSubUnitId(null);
    }, [isFocusFormulaEditor, panelService, subUnitId]);

    return { formulaEditorRef, isFocusFormulaEditor, setIsFocusFormulaEditor };
}
