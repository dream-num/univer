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

import type { DependencyOverride } from '@univerjs/core';

export const SHEETS_PLUGIN_CONFIG_KEY = 'sheets.config';

export const configSymbol = Symbol(SHEETS_PLUGIN_CONFIG_KEY);

export interface ILargeSheetOperationConfig {
    /**
     * The minimum number of cells that defines a "large sheet".
     * When a sheet has more cells than this threshold:
     * - Copy sheet: the mutation will be split into multiple batches
     * - Remove sheet: undo/redo will not be supported
     * @default 6000
     */
    largeSheetCellCountThreshold?: number;

    /**
     * The maximum number of cells per batch when splitting mutations for large sheets.
     * @default 3000
     */
    batchSize?: number;
}

export interface IUniverSheetsConfig {
    notExecuteFormula?: boolean;
    override?: DependencyOverride;
    /**
     * Skip workbook and protection permission initialization and automatic grant refreshes.
     * Enable this when the host loads permissions per request, such as on a collaboration server.
     * @default false
     */
    disablePermissionInit?: boolean;
    /**
     * Only register the mutations related to the formula calculation. Especially useful for the
     * web worker environment or server-side-calculation.
     */
    onlyRegisterFormulaRelatedMutations?: true;
     /**
      * If the row style and column style be set both, and the row style should precede the column style or not.
      */
    isRowStylePrecedeColumnStyle?: boolean;

    /**
     * default false, auto height works for merged cells
     */
    autoHeightForMergedCells?: boolean;

    /**
     * Extra space in pixels between lines of cell text, including rich text and cell editors.
     * Applies at initialization to all workbooks in this Univer instance. Existing row heights
     * are unchanged until auto-resized; fixed-height cells may clip additional text.
     * Must be finite and non-negative.
     * @default 0
     */
    textLineGap?: number;

    /**
     * Whether synchronize the frozen state to other users in real-time collaboration.
     * @default true
     */
    freezeSync?: boolean;

    /**
     * Configuration for large sheet operations.
     * When a sheet has more cells than the threshold:
     * - Copy sheet: the mutation will be split into multiple batches
     * - Remove sheet: undo/redo will not be supported
     */
    largeSheetOperation?: ILargeSheetOperationConfig;
}

export const defaultLargeSheetOperationConfig: Required<ILargeSheetOperationConfig> = {
    largeSheetCellCountThreshold: 6_000,
    batchSize: 3_000,
};

export const defaultPluginConfig: IUniverSheetsConfig = {};
