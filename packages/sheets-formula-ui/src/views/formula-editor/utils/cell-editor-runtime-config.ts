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

import type { Injector, Workbook } from '@univerjs/core';
import type { IEditorRuntimeConfig } from '@univerjs/docs-ui';
import { getFontFormat, IUniverInstanceService, SHEET_EDITOR_UNITS, UniverInstanceType } from '@univerjs/core';
import { IEditorBridgeService } from '@univerjs/sheets-ui';

export function getCellEditorRuntimeConfig(editorId: string, injector: Injector): IEditorRuntimeConfig | undefined {
    if (!SHEET_EDITOR_UNITS.includes(editorId)) {
        return undefined;
    }

    return {
        getEmptyTextStyle() {
            const location = injector.get(IEditorBridgeService).getEditLocation();
            if (!location) {
                return {};
            }
            const { unitId, sheetId, row, column } = location;
            const workbook = injector.get(IUniverInstanceService).getUnit<Workbook>(unitId, UniverInstanceType.UNIVER_SHEET);
            const worksheet = workbook?.getSheetBySheetId(sheetId);
            // Display-only formats such as [Red] on a negative number must never become the font of new text.
            return getFontFormat(worksheet?.getComposedCellStyleByCellData(row, column, worksheet.getCellRaw(row, column)));
        },
    };
}
