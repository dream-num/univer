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

import type { Dependency, Workbook } from '@univerjs/core';
import type { IRemoteInstanceService } from '@univerjs/rpc';
import {
    IConfigService,
    Inject,
    Injector,
    IUniverInstanceService,
    merge,
    Plugin,
    touchDependencies,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { fromModule, IRPCChannelService, RemoteInstanceServiceName, toModule } from '@univerjs/rpc';
import { defer, from, switchMap } from 'rxjs';
import type { IUniverEngineFormulaConfig } from './config/config';
import pkg from '../package.json';
import { defaultPluginConfig, ENGINE_FORMULA_PLUGIN_CONFIG_KEY } from './config/config';
import { CalculateController } from './controllers/calculate.controller';
import { ComputingStatusReporterController } from './controllers/computing-status.controller';
import { ExternalReferenceDataProvidersController } from './controllers/external-reference-data-providers.controller';
import { ExternalReferenceRenameController } from './controllers/external-reference-rename.controller';
import { ExternalReferenceResourceController } from './controllers/external-reference-resource.controller';
import { FormulaCalculationSessionController } from './controllers/formula-calculation-session.controller';
import { FormulaCalculationTriggerController } from './controllers/formula-calculation-trigger.controller';
import { FormulaLastValuePersistenceController } from './controllers/formula-last-value-persistence.controller';
import {
    FORMULA_REFERENCE_DATA_RPC_CHANNEL,
    FormulaReferenceDataRpcController,
} from './controllers/formula-reference-data-rpc.controller';
import { FormulaController } from './controllers/formula.controller';
import {
    HostExternalReferenceActiveDirtyController,
} from './controllers/host-external-reference-active-dirty.controller';
import {
    HostExternalReferenceCalculationController,
} from './controllers/host-external-reference-calculation.controller';
import {
    HostExternalReferenceSourceDirtyController,
} from './controllers/host-external-reference-source-dirty.controller';
import { HostExternalReferenceController } from './controllers/host-external-reference.controller';
import { SetDependencyController } from './controllers/set-dependency.controller';
import { SetFeatureCalculationController } from './controllers/set-feature-calculation.controller';
import { SetOtherFormulaController } from './controllers/set-other-formula.controller';
import { SuperTableActiveDirtyController } from './controllers/super-table-active-dirty.controller';
import { Lexer } from './engine/analysis/lexer';
import { LexerTreeBuilder } from './engine/analysis/lexer-tree-builder';
import { AstTreeBuilder } from './engine/analysis/parser';
import { AstRootNodeFactory } from './engine/ast-node/ast-root-node';
import { FunctionNodeFactory } from './engine/ast-node/function-node';
import { LambdaNodeFactory } from './engine/ast-node/lambda-node';
import { LambdaParameterNodeFactory } from './engine/ast-node/lambda-parameter-node';
import { OperatorNodeFactory } from './engine/ast-node/operator-node';
import { PrefixNodeFactory } from './engine/ast-node/prefix-node';
import { ReferenceNodeFactory } from './engine/ast-node/reference-node';
import { SuffixNodeFactory } from './engine/ast-node/suffix-node';
import { UnionNodeFactory } from './engine/ast-node/union-node';
import { ValueNodeFactory } from './engine/ast-node/value-node';
import { FormulaDependencyGenerator, IFormulaDependencyGenerator } from './engine/dependency/formula-dependency';
import { Interpreter } from './engine/interpreter/interpreter';
import { ExternalReferenceOverlayModel } from './models/external-reference-overlay.model';
import { ExternalReferenceModel } from './models/external-reference.model';
import { FormulaDataModel } from './models/formula-data.model';
import { HostExternalReferenceModel } from './models/host-external-reference.model';
import { ActiveDirtyManagerService, IActiveDirtyManagerService } from './services/active-dirty-manager.service';
import { CalculateFormulaService, ICalculateFormulaService } from './services/calculate-formula.service';
import { FormulaCurrentConfigService, IFormulaCurrentConfigService } from './services/current-data.service';
import { DefinedNamesService, IDefinedNamesService } from './services/defined-names.service';
import { DependencyManagerService, IDependencyManagerService } from './services/dependency-manager.service';
import { ExternalCacheReferenceDataProvider } from './services/external-cache-reference-data.provider';
import { IFormulaExternalReferenceDataLoader } from './services/external-reference-data-loader.service';
import { ExternalFormulaUnitReferenceResolver } from './services/external-unit-reference-resolver.service';
import {
    FeatureCalculationManagerService,
    IFeatureCalculationManagerService,
} from './services/feature-calculation-manager.service';
import { FormulaCacheEligibilityService } from './services/formula-cache-eligibility.service';
import { FormulaCacheService } from './services/formula-cache.service';
import { FormulaCalculationTriggerService } from './services/formula-calculation-trigger.service';
import { FormulaLastValuePersistenceService } from './services/formula-last-value-persistence.service';
import { FormulaQueryScope, QueryRuntimeService } from './services/formula-query-scope';
import { FormulaQueryService } from './services/formula-query.service';
import {
    FormulaReferenceDataProviderRegistry,
    IFormulaReferenceDataProviderRegistry,
    IFormulaReferenceDataService,
} from './services/formula-reference-data.service';
import { FormulaResultService } from './services/formula-result.service';
import {
    FORMULA_VISIBILITY_RPC_CHANNEL,
    FormulaVisibilityCalculationService,
    IFormulaVisibilityCalculationService,
} from './services/formula-visibility-calculation.service';
import { DescriptionService, IDescriptionService } from './services/formula/description.service';
import { FormulaCalculationSessionService } from './services/formula/formula-calculation-session.service';
import { IRegisterFunctionService, RegisterFunctionService } from './services/formula/register-function.service';
import { FunctionService, IFunctionService } from './services/function.service';
import { GlobalComputingStatusService } from './services/global-computing-status.service';
import { HostExternalReferenceDataLoader } from './services/host-external-reference-data-loader.service';
import {
    HyperlinkEngineFormulaService,
    IHyperlinkEngineFormulaService,
} from './services/hyperlink-engine-formula.service';
import { MainFormulaReferenceDataService } from './services/main-formula-reference-data.service';
import { IOtherFormulaManagerService, OtherFormulaManagerService } from './services/other-formula-manager.service';
import { RegisterOtherFormulaService } from './services/register-other-formula.service';
import { FormulaRuntimeService, IFormulaRuntimeService } from './services/runtime.service';
import { ISheetRowFilteredService, SheetRowFilteredService } from './services/sheet-row-filtered.service';
import { ISuperTableService, SuperTableService } from './services/super-table.service';
import { IFormulaUnitReferenceResolver } from './services/unit-reference-resolver.service';
// import { SetSuperTableController } from './controllers/set-super-table.controller';

export class UniverFormulaEnginePlugin extends Plugin {
    static override pluginName = 'UNIVER_ENGINE_FORMULA_PLUGIN';
    static override packageName = pkg.name;
    static override version = pkg.version;

    constructor(
        protected readonly _config: Partial<IUniverEngineFormulaConfig> = defaultPluginConfig,
        @Inject(Injector) protected override _injector: Injector,
        @IConfigService protected readonly _configService: IConfigService
    ) {
        super();

        // Manage the plugin configuration.
        const { ...rest } = merge(
            {},
            defaultPluginConfig,
            this._config
        );
        this._configService.setConfig(ENGINE_FORMULA_PLUGIN_CONFIG_KEY, rest);
    }

    override onStarting(): void {
        this._initialize();
        this._initializeWithOverride();
    }

    private _createVisibilityCalculationService(): IFormulaVisibilityCalculationService {
        if (this._config.notExecuteFormula && this._injector.has(IRPCChannelService)) {
            const rpc = this._injector.get(IRPCChannelService);
            const calculator = toModule<IFormulaVisibilityCalculationService>(
                rpc.requestChannel(FORMULA_VISIBILITY_RPC_CHANNEL)
            );
            const worker = toModule<IRemoteInstanceService>(rpc.requestChannel(RemoteInstanceServiceName));
            let ready: Promise<true> | undefined;
            const whenReady = () => ready ??= worker.whenReady();
            return {
                // RPC transport readiness does not imply that formula channels have been registered.
                functionRegistrationsChanged$: () => defer(() => from(whenReady())).pipe(
                    switchMap(() => calculator.functionRegistrationsChanged$())
                ),
                calculate: async (request) => {
                    await whenReady();
                    return calculator.calculate(request);
                },
            };
        }
        return new FormulaVisibilityCalculationService((locale) => {
            const functionRegistry = this._injector.get(IFunctionService).getFunctionRegistrations();
            const univer = new Univer({ locale });
            try {
                univer.registerPlugin(DetachedFormulaPlugin, { notExecuteFormula: false, functionRegistry });
                return univer;
            } catch (error) {
                univer.dispose();
                throw error;
            }
        }, this._injector.get(IFunctionService), this._injector.get(IUniverInstanceService));
    }

    override onReady(): void {
        touchDependencies(this._injector, [
            [FormulaController],
            [FormulaCalculationSessionController],
            [FormulaCalculationTriggerController],
            [SuperTableActiveDirtyController],
            // [SetSuperTableController],
        ]);

        if (!this._config?.notExecuteFormula) {
            touchDependencies(this._injector, [
                [SetOtherFormulaController],
                [SetFeatureCalculationController],
                [SetDependencyController],
                [CalculateController],
            ]);
        }
        touchDependencies(this._injector, [
            [ExternalReferenceResourceController],
            [ExternalReferenceRenameController],
            [HostExternalReferenceController],
            [HostExternalReferenceCalculationController],
            [HostExternalReferenceActiveDirtyController],
            [HostExternalReferenceSourceDirtyController],
            [FormulaLastValuePersistenceController],
        ]);
        touchDependencies(this._injector, [[ExternalReferenceDataProvidersController]]);
        if (!this._injector.has(IRPCChannelService)) {
            return;
        }
        if (this._config.notExecuteFormula === true) {
            this._injector.add([FormulaReferenceDataRpcController]);
            touchDependencies(this._injector, [[FormulaReferenceDataRpcController]]);
        } else {
            this._injector.get(IRPCChannelService).registerChannel(
                FORMULA_VISIBILITY_RPC_CHANNEL,
                fromModule(this._injector.get(IFormulaVisibilityCalculationService))
            );
        }
    }

    override onRendered(): void {
        if (!this._config?.notExecuteFormula) {
            touchDependencies(this._injector, [
                [ICalculateFormulaService],
                [IFormulaDependencyGenerator],
            ]);
        }
    }

    private _initialize() {
        this._injector.add([FormulaCacheService]);
        const cacheService = this._injector.get(FormulaCacheService);
        cacheService.disposeWithMe(this._injector.get(IUniverInstanceService)
            .getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET)
            .subscribe((workbook) => cacheService.clearUnit(workbook.getUnitId())));
        const shouldPerformComputing = !this._config.notExecuteFormula;
        // worker and main thread
        const evaluationDependencies: Dependency[] = [
            // Calculation engine
            [Interpreter],
            [AstTreeBuilder],
            [Lexer],
            // AstNode factory
            [AstRootNodeFactory],
            [FunctionNodeFactory],
            [LambdaNodeFactory],
            [LambdaParameterNodeFactory],
            [OperatorNodeFactory],
            [PrefixNodeFactory],
            [ReferenceNodeFactory],
            [SuffixNodeFactory],
            [UnionNodeFactory],
            [ValueNodeFactory],
        ];
        const dependencies: Dependency[] = [
            // Services
            [IFunctionService, { useClass: FunctionService }],
            [IDefinedNamesService, { useClass: DefinedNamesService }],
            [IActiveDirtyManagerService, { useClass: ActiveDirtyManagerService }],
            [IDescriptionService, { useClass: DescriptionService }],
            [IRegisterFunctionService, { useClass: RegisterFunctionService }],
            [FormulaCalculationSessionService],
            [FormulaQueryService],
            [FormulaCalculationTriggerService],
            [RegisterOtherFormulaService],
            [IHyperlinkEngineFormulaService, { useClass: HyperlinkEngineFormulaService }],
            [ISheetRowFilteredService, { useClass: SheetRowFilteredService }],
            [ISuperTableService, { useClass: SuperTableService }],
            [GlobalComputingStatusService],
            // Models
            [FormulaDataModel],
            //Controllers
            [FormulaController],
            [FormulaCalculationSessionController],
            [FormulaCalculationTriggerController],
            [SuperTableActiveDirtyController],
            // [SetSuperTableController],
            [ComputingStatusReporterController],
        ];

        if (shouldPerformComputing) {
            dependencies.push(
                // Services
                [FormulaResultService],
                [IOtherFormulaManagerService, { useClass: OtherFormulaManagerService }],
                [IFormulaRuntimeService, { useClass: FormulaRuntimeService }],
                [IFormulaCurrentConfigService, { useClass: FormulaCurrentConfigService }],
                [IFeatureCalculationManagerService, { useClass: FeatureCalculationManagerService }],
                //Controller
                [CalculateController],
                [SetOtherFormulaController],
                [SetDependencyController],
                [SetFeatureCalculationController],
                ...evaluationDependencies,
                [FormulaQueryScope, { useFactory: () => new FormulaQueryScope(() => {
                    const scope = this._injector.createChild([
                        ...evaluationDependencies,
                        [FormulaCacheService],
                        [IFormulaCurrentConfigService, { useClass: FormulaCurrentConfigService }],
                        [IFormulaRuntimeService, { useClass: QueryRuntimeService }],
                        [IFormulaUnitReferenceResolver, { useClass: ExternalFormulaUnitReferenceResolver }],
                        [CalculateFormulaService],
                    ]);
                    const functions = this._injector.get(IFunctionService);
                    if (functions instanceof FunctionService) {
                        scope.add([IFunctionService, { useFactory: () => functions.createQueryScope(scope) }]);
                    }
                    return scope;
                }) }]
            );
        }

        dependencies.forEach((dependency) => this._injector.add(dependency));
    }

    /**
     * Allows execution backends to replace individual formula services before
     * they are registered. Keeping one registration pass avoids duplicate DI
     * bindings when a backend only swaps the calculator.
     */
    protected _extendFormulaExecutionDependencies(_dependencies: Dependency[]): void {}

    protected _initializeWithOverride() {
        this._injector.add([LexerTreeBuilder, { useClass: LexerTreeBuilder }]);
        this._injector.add([ExternalReferenceModel]);
        this._injector.add([HostExternalReferenceModel]);
        this._injector.add([ExternalReferenceOverlayModel]);
        this._injector.add([ExternalReferenceResourceController]);
        this._injector.add([HostExternalReferenceController]);
        this._injector.add([HostExternalReferenceCalculationController]);
        this._injector.add([HostExternalReferenceActiveDirtyController]);
        this._injector.add([HostExternalReferenceSourceDirtyController]);
        this._injector.add([FormulaLastValuePersistenceService]);
        this._injector.add([FormulaCacheEligibilityService]);
        this._injector.add([FormulaLastValuePersistenceController]);
        this._injector.add([ExternalReferenceRenameController]);
        this._injector.add([IFormulaReferenceDataProviderRegistry, { useClass: FormulaReferenceDataProviderRegistry }]);
        this._injector.add([ExternalCacheReferenceDataProvider]);
        this._injector.add([ExternalReferenceDataProvidersController]);
        this._injector.add([MainFormulaReferenceDataService]);
        const createVisibilityCalculationService = () => this._createVisibilityCalculationService();
        this._injector.add([IFormulaVisibilityCalculationService, { useFactory: createVisibilityCalculationService }]);
        if (this._config.notExecuteFormula === true) {
            this._injector.add([IFormulaReferenceDataService, { useClass: MainFormulaReferenceDataService }]);
        } else {
            const createFormulaReferenceDataService = () => {
                try {
                    return toModule<IFormulaReferenceDataService>(
                        this._injector
                            .get<IRPCChannelService>(IRPCChannelService)
                            .requestChannel(FORMULA_REFERENCE_DATA_RPC_CHANNEL)
                    );
                } catch {
                    return this._injector.get(MainFormulaReferenceDataService);
                }
            };
            this._injector.add([IFormulaReferenceDataService, {
                useFactory: createFormulaReferenceDataService,
            }]);
        }
        if (!this._config?.notExecuteFormula) {
            // only worker
            const dependencies: Dependency[] = [
                [ICalculateFormulaService, { useClass: CalculateFormulaService }],
                [IDependencyManagerService, { useClass: DependencyManagerService }],
                [IFormulaDependencyGenerator, { useClass: FormulaDependencyGenerator }],
                [IFormulaUnitReferenceResolver, { useClass: ExternalFormulaUnitReferenceResolver }],
                [IFormulaExternalReferenceDataLoader, { useClass: HostExternalReferenceDataLoader }],
            ];

            this._extendFormulaExecutionDependencies(dependencies);
            dependencies.forEach((dependency) => this._injector.add(dependency));
        }
    }
}

class DetachedFormulaPlugin extends UniverFormulaEnginePlugin {
    override onReady(): void {
        // Register the calculator without wiring its results to the workbook command bus.
        this._config.notExecuteFormula = true;
        super.onReady();
        this._injector.get(FormulaCalculationTriggerService).dispose();
    }
}
