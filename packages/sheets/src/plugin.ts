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

import type { Dependency } from '@univerjs/core';
import {
    AUTO_HEIGHT_FOR_MERGED_CELLS,
    DependentOn,
    IConfigService,
    Inject,
    Injector,
    IS_ROW_STYLE_PRECEDE_COLUMN_STYLE,
    merge,
    mergeOverrideWithDependencies,
    Plugin,
    registerDependencies,
    SHEET_TEXT_LINE_GAP,
    touchDependencies,
    UniverInstanceType,
} from '@univerjs/core';
import { UniverFormulaEnginePlugin } from '@univerjs/engine-formula';
import type { IUniverSheetsConfig } from './config/config';
import pkg from '../package.json';
import { defaultPluginConfig, SHEETS_PLUGIN_CONFIG_KEY } from './config/config';
import { ActiveWorksheetController } from './controllers/active-worksheet.controller';
import { AutoFillController } from './controllers/auto-fill.controller';
import { BasicWorksheetController } from './controllers/basic-worksheet.controller';
import { CalculateResultApplyController } from './controllers/calculate-result-apply.controller';
import { ONLY_REGISTER_FORMULA_RELATED_MUTATIONS_KEY } from './controllers/config';
import { DefinedNameDataController } from './controllers/defined-name-data.controller';
import { SheetsFreezeSyncController } from './controllers/freeze-sync.controller';
import { MergeCellController } from './controllers/merge-cell.controller';
import { NumberCellDisplayController } from './controllers/number-cell.controller';
import { SheetPermissionCheckController } from './controllers/permission/sheet-permission-check.controller';
import { SheetPermissionInitController } from './controllers/permission/sheet-permission-init.controller';
import { SheetPermissionViewModelController } from './controllers/permission/sheet-permission-view-model.controller';
import { ZebraCrossingCacheController } from './controllers/zebar-crossing.controller';
import { RangeProtectionRenderModel } from './models/range-protection-render.model';
import { RangeProtectionRuleModel } from './models/range-protection-rule.model';
import { RangeProtectionCache } from './models/range-protection.cache';
import { SheetRangeThemeModel } from './models/range-theme-model';
import { AutoFillService, IAutoFillService } from './services/auto-fill/auto-fill.service';
import { BorderStyleManagerService } from './services/border-style-manager.service';
import { ExclusiveRangeService, IExclusiveRangeService } from './services/exclusive-range/exclusive-range.service';
import { SheetLazyExecuteScheduleService } from './services/lazy-execute-schedule.service';
import { NumfmtService } from './services/numfmt/numfmt.service';
import { INumfmtService } from './services/numfmt/type';
import { RangeProtectionRefRangeService } from './services/permission/range-permission/range-protection.ref-range';
import { RangeProtectionService } from './services/permission/range-permission/range-protection.service';
import { WorkbookPermissionService } from './services/permission/workbook-permission/workbook-permission.service';
import {
    WorksheetProtectionPointModel,
} from './services/permission/worksheet-permission/worksheet-permission-point.model';
import {
    WorksheetProtectionRuleModel,
} from './services/permission/worksheet-permission/worksheet-permission-rule.model';
import { WorksheetPermissionService } from './services/permission/worksheet-permission/worksheet-permission.service';
import { SheetRangeThemeService } from './services/range-theme.service';
import { RefRangeService } from './services/ref-range/ref-range.service';
import { RuntimeSpanService } from './services/runtime-span/runtime-span.service';
import { SheetsSelectionsService } from './services/selections/selection.service';
import { SheetInterceptorService } from './services/sheet-interceptor/sheet-interceptor.service';
import { SheetSkeletonService } from './skeleton/skeleton.service';

@DependentOn(UniverFormulaEnginePlugin)
export class UniverSheetsPlugin extends Plugin {
    static override pluginName = 'SHEET_PLUGIN';
    static override packageName = pkg.name;
    static override version = pkg.version;
    static override type = UniverInstanceType.UNIVER_SHEET;

    constructor(
        private readonly _config: Partial<IUniverSheetsConfig> = defaultPluginConfig,
        @Inject(Injector) override readonly _injector: Injector,
        @IConfigService private readonly _configService: IConfigService
    ) {
        super();

        // Manage the plugin configuration.
        const { ...rest } = merge(
            {},
            defaultPluginConfig,
            this._config
        );
        this._configService.setConfig(SHEETS_PLUGIN_CONFIG_KEY, rest);

        this._initConfig();
        this._initDependencies();
    }

    private _initConfig(): void {
        const textLineGap = this._config.textLineGap ?? 0;
        if (!Number.isFinite(textLineGap) || textLineGap < 0) {
            throw new RangeError('textLineGap must be a finite, non-negative number.');
        }
        this._configService.setConfig(SHEET_TEXT_LINE_GAP, textLineGap);

        if (this._config?.onlyRegisterFormulaRelatedMutations) {
            this._configService.setConfig(ONLY_REGISTER_FORMULA_RELATED_MUTATIONS_KEY, true);
        }
        if (this._config?.isRowStylePrecedeColumnStyle) {
            this._configService.setConfig(IS_ROW_STYLE_PRECEDE_COLUMN_STYLE, true);
        }
        if (this._config?.autoHeightForMergedCells) {
            this._configService.setConfig(AUTO_HEIGHT_FOR_MERGED_CELLS, true);
        }
    }

    private _initDependencies(): void {
        const dependencies: Dependency[] = [
            // services
            [BorderStyleManagerService],
            [SheetLazyExecuteScheduleService],
            [SheetsSelectionsService],
            [RefRangeService],
            [WorkbookPermissionService],
            [INumfmtService, { useClass: NumfmtService }],
            [SheetInterceptorService],
            [SheetRangeThemeService],
            [SheetSkeletonService],
            [RuntimeSpanService],

            // controllers
            [BasicWorksheetController],
            [MergeCellController],
            [NumberCellDisplayController],
            [DefinedNameDataController],
            [ZebraCrossingCacheController],
            [SheetsFreezeSyncController],

            // permission
            [WorksheetPermissionService],
            [WorksheetProtectionRuleModel],
            [WorksheetProtectionPointModel],
            [SheetPermissionViewModelController],
            [SheetPermissionInitController],
            [SheetPermissionCheckController],

            // range theme
            [SheetRangeThemeModel],

            // range protection
            [RangeProtectionRenderModel],
            [RangeProtectionRuleModel],
            [RangeProtectionCache],
            [RangeProtectionRefRangeService],
            [RangeProtectionService],
            [IExclusiveRangeService, {
                useClass: ExclusiveRangeService,
                deps: [SheetsSelectionsService],
            }],
            [IAutoFillService, { useClass: AutoFillService }],
            [AutoFillController],
        ];

        if (!this._config?.notExecuteFormula) {
            dependencies.push([CalculateResultApplyController]);
        }

        registerDependencies(this._injector, mergeOverrideWithDependencies(dependencies, this._config.override));

        touchDependencies(this._injector, [
            [SheetInterceptorService],
            [RangeProtectionService],
            [IExclusiveRangeService],
            [SheetPermissionInitController],
            [SheetsFreezeSyncController],
        ]);
    }

    override onStarting(): void {
        touchDependencies(this._injector, [
            [BasicWorksheetController],
            [MergeCellController],
            [WorkbookPermissionService],
            [WorksheetPermissionService],
            [SheetPermissionViewModelController],
            [SheetSkeletonService],
            [AutoFillController],
        ]);

        if (!this._config?.onlyRegisterFormulaRelatedMutations) {
            this._injector.add([ActiveWorksheetController]);
        }
    }

    override onRendered(): void {
        touchDependencies(this._injector, [
            [INumfmtService],
        ]);
    }

    override onReady(): void {
        touchDependencies(this._injector, [
            [ActiveWorksheetController],
            [CalculateResultApplyController],
            [DefinedNameDataController],
            [ZebraCrossingCacheController],
            [SheetRangeThemeModel],
            [NumberCellDisplayController],
            [RangeProtectionRenderModel],
            [RangeProtectionRefRangeService],
            [RefRangeService],
            [SheetPermissionCheckController],
        ]);
        if (!this._config.onlyRegisterFormulaRelatedMutations) {
            this._injector.get(SheetPermissionInitController).initProtection();
        }
    }
}
