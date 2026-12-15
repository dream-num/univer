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

export {
    AddSheetDataValidationCommand,
    ClearRangeDataValidationCommand,
    getDataValidationDiffMutations,
    RemoveSheetAllDataValidationCommand,
    RemoveSheetDataValidationCommand,
    UpdateSheetDataValidationOptionsCommand,
    UpdateSheetDataValidationRangeCommand,
    UpdateSheetDataValidationSettingCommand,
} from './commands/commands/data-validation.command';
export type {
    IAddSheetDataValidationCommandParams,
    IClearRangeDataValidationCommandParams,
    IRemoveSheetAllDataValidationCommandParams,
    IRemoveSheetDataValidationCommandParams,
    IUpdateSheetDataValidationOptionsCommandParams,
    IUpdateSheetDataValidationRangeCommandParams,
    IUpdateSheetDataValidationSettingCommandParams,
} from './commands/commands/data-validation.command';
export { DATA_VALIDATION_PLUGIN_NAME } from './common/const';
export type { IUniverSheetsDataValidationConfig } from './config/config';
export { DataValidationFormulaController } from './controllers/dv-formula.controller';
export { SheetDataValidationModel } from './models/sheet-data-validation-model';
export type { IValidStatusChange } from './models/sheet-data-validation-model';
export { UniverSheetsDataValidationPlugin } from './plugin';
export { DataValidationCacheService } from './services/dv-cache.service';
export { DataValidationCustomFormulaService } from './services/dv-custom-formula.service';
export { DataValidationFormulaService } from './services/dv-formula.service';
export { DataValidationListCacheService } from './services/dv-list-cache.service';
export type { IListCacheItem } from './services/dv-list-cache.service';
export { SheetsDataValidationValidatorService } from './services/dv-validator.service';
export {
    copyDataValidationRule,
    groupTransferredValidationFormulas,
    moveDataValidationRules,
    splitValidationRangesByReference,
} from './utils/copy-rule';
export { createDefaultNewRule } from './utils/create';
export { getFormulaCellData, getFormulaResult } from './utils/formula';
export { isLegalFormulaResult } from './utils/formula';
export { getCellValueOrigin } from './utils/get-cell-data-origin';
export { getRangesInWorksheet } from './utils/range';
export {
    CHECKBOX_FORMULA_1,
    CHECKBOX_FORMULA_2,
    CheckboxValidator,
    transformCheckboxValue,
} from './validators/checkbox-validator';
export { DateValidator } from './validators/date-validator';
export { getCellValueNumber } from './validators/decimal-validator';
export { ListMultipleValidator } from './validators/list-multiple-validator';
export { ListValidator } from './validators/list-validator';
export { getDataValidationCellValue } from './validators/util';
export { getTransformedFormula } from './validators/util';
export const CUSTOM_FORMULA_INPUT_NAME = 'sheets-data-validation.custom-formula-input';
export const BASE_FORMULA_INPUT_NAME = 'sheets-data-validation.formula-input';
export const LIST_FORMULA_INPUT_NAME = 'sheets-data-validation.list-formula-input';
export const CHECKBOX_FORMULA_INPUT_NAME = 'sheets-data-validation.checkbox-formula-input';
