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

import type {
    DataValidationOperator,
    DataValidationType,
    IDataValidationRuleBase,
    IDataValidationRuleOptions,
    ISheetDataValidationRule,
    IUnitRange,
    Workbook,
} from '@univerjs/core';
import type { IFormulaValue } from '@univerjs/data-validation';
import type { IRemoveSheetMutationParams, ISetWorksheetHideMutationParams } from '@univerjs/sheets';
import type { IUpdateSheetDataValidationRangeCommandParams } from '@univerjs/sheets-data-validation';
import type { IRangeSelectorInstance } from '@univerjs/sheets-formula-ui';
import {
    debounce,
    ICommandService,
    isUnitRangesEqual,
    IUniverInstanceService,
    LocaleService,
    RedoCommand,
    shallowEqual,
    UndoCommand,
    UniverInstanceType,
    WorksheetHiddenState,
} from '@univerjs/core';
import {
    DataValidationModel,
    DataValidatorRegistryScope,
    DataValidatorRegistryService,
    getRuleOptions,
    getRuleSetting,
    TWO_FORMULA_OPERATOR_COUNT,
} from '@univerjs/data-validation';
import { ActionRow, Button, Checkbox, FormLayout, Select } from '@univerjs/design';
import { deserializeRangeWithSheet, serializeRange } from '@univerjs/engine-formula';
import { RemoveSheetMutation, SetWorksheetHideMutation, SheetsSelectionsService } from '@univerjs/sheets';
import {
    RemoveSheetDataValidationCommand,
    UpdateSheetDataValidationOptionsCommand,
    UpdateSheetDataValidationRangeCommand,
    UpdateSheetDataValidationSettingCommand,
} from '@univerjs/sheets-data-validation';
import { RangeSelector } from '@univerjs/sheets-formula-ui';
import { ComponentManager, useDependency, useEvent, useObservable } from '@univerjs/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import { DataValidationPanelService } from '../../services/data-validation-panel.service';
import { DataValidationOptions } from './DataValidationOptions';
import { useRestoreRuleSheet } from './formula-input/use-data-validation-formula-focus';

function getSheetIdByName(univerInstanceService: IUniverInstanceService, unitId: string, name: string) {
    if (unitId) {
        return univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetName(name)?.getSheetId() || '';
    }
    return univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)?.getSheetBySheetName(name)?.getSheetId() || '';
}

export function DataValidationDetail() {
    const dataValidationPanelService = useDependency(DataValidationPanelService);
    const activeRuleInfo = useObservable(dataValidationPanelService.activeRule$, dataValidationPanelService.activeRule)!;
    const { unitId, subUnitId, rule } = activeRuleInfo || {};
    if (!unitId || !subUnitId || !rule) {
        return null;
    }

    return <DataValidationDetailInner activeRuleInfo={{ unitId, subUnitId, rule }} />;
}

function DataValidationDetailInner(props: { activeRuleInfo: { unitId: string; subUnitId: string; rule: ISheetDataValidationRule } }) {
    const [key, setKey] = useState(0);
    const dataValidationPanelService = useDependency(DataValidationPanelService);
    const { unitId, subUnitId, rule } = props.activeRuleInfo;
    const ruleId = rule.uid;
    const validatorService = useDependency(DataValidatorRegistryService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const componentManager = useDependency(ComponentManager);
    const commandService = useDependency(ICommandService);
    const dataValidationModel = useDependency(DataValidationModel);
    const localeService = useDependency(LocaleService);
    const [localRule, setLocalRule] = useState<ISheetDataValidationRule>(() =>
        dataValidationModel.getRuleById(unitId, subUnitId, ruleId) ?? rule
    );
    const validator = validatorService.getValidatorItem(localRule.type);
    const [showError, setShowError] = useState(false);
    const validators = validatorService.getValidatorsByScope(DataValidatorRegistryScope.SHEET);
    const [localRanges, setLocalRanges] = useState<IUnitRange[]>(() => localRule.ranges.map((i) => ({ unitId: '', sheetId: '', range: i })));
    const pendingCommandRef = useRef<string | undefined>(undefined);
    const executeUpdate = useMemo(() => debounce((id: string, params: object) => {
        pendingCommandRef.current = undefined;
        return commandService.syncExecuteCommand(id, params);
    }, 1000), [commandService]);
    const [isRangeError, setIsRangeError] = useState(false);
    const [isFocusRangeSelector, setIsFocusRangeSelector] = useState(false);
    const rangeSelectorRef = useRef<IRangeSelectorInstance>(null);
    const sheetSelectionService = useDependency(SheetsSelectionsService);
    const restoreRuleSheet = useRestoreRuleSheet();

    useEffect(() => {
        return () => {
            const currentSelection = sheetSelectionService.getCurrentLastSelection();
            if (currentSelection) {
                sheetSelectionService.setSelections([currentSelection]);
            }
        };
    }, [sheetSelectionService]);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const disposable = commandService.onCommandExecuted((commandInfo) => {
            if (commandInfo.id === RemoveSheetMutation.id) {
                const params = commandInfo.params as IRemoveSheetMutationParams;
                if (params.unitId === unitId && params.subUnitId === subUnitId) {
                    // Unmount normally flushes pending edits, but their sheet no longer exists.
                    executeUpdate.cancel();
                    pendingCommandRef.current = undefined;
                    dataValidationPanelService.setActiveRule(null);
                }
            }
            if (commandInfo.id === SetWorksheetHideMutation.id) {
                const params = commandInfo.params as ISetWorksheetHideMutationParams;
                if (params.unitId === unitId && params.subUnitId === subUnitId && params.hidden !== WorksheetHiddenState.VISIBLE) {
                    dataValidationPanelService.setActiveRule(null);
                }
            }
            if (commandInfo.id === UndoCommand.id || commandInfo.id === RedoCommand.id) {
                executeUpdate.cancel();
                pendingCommandRef.current = undefined;
                if (timer !== undefined) {
                    clearTimeout(timer);
                }
                timer = setTimeout(() => {
                    const activeRule = dataValidationModel.getRuleById(unitId, subUnitId, ruleId) as ISheetDataValidationRule;
                    setKey((k) => k + 1);
                    if (activeRule) {
                        setLocalRule(activeRule);
                        setLocalRanges(activeRule.ranges.map((i) => ({ unitId: '', sheetId: '', range: i })));
                    }
                }, 20);
            }
        });

        return () => {
            disposable.dispose();
            executeUpdate.flush();
            if (timer !== undefined) {
                clearTimeout(timer);
            }
        };
    }, [commandService, dataValidationModel, dataValidationPanelService, executeUpdate, ruleId, subUnitId, unitId]);

    function scheduleUpdate(id: string, params: object) {
        // Only coalesce edits of the same kind. Date normalization reads the saved show-time option.
        if (pendingCommandRef.current && pendingCommandRef.current !== id) {
            executeUpdate.flush();
        }
        pendingCommandRef.current = id;
        executeUpdate(id, params);
    }

    const handleUpdateRuleRanges = useEvent((rangeText: string) => {
        const unitRanges = rangeText.split(',').filter(Boolean).map(deserializeRangeWithSheet).map((unitRange) => {
            const sheetName = unitRange.sheetName;
            if (sheetName) {
                const sheetId = getSheetIdByName(univerInstanceService, unitRange.unitId, sheetName);
                return { ...unitRange, sheetId };
            }
            return {
                ...unitRange,
                sheetId: '',
            };
        });
        if (isUnitRangesEqual(unitRanges, localRanges)) {
            return;
        }
        setLocalRanges(unitRanges);
        const ranges = unitRanges.filter((i) => (!i.unitId || i.unitId === unitId) && (!i.sheetId || i.sheetId === subUnitId)).map((i) => i.range);
        setLocalRule({
            ...localRule,
            ranges,
        });

        if (ranges.length === 0) {
            return;
        }

        const params: IUpdateSheetDataValidationRangeCommandParams = {
            unitId,
            subUnitId,
            ruleId,
            ranges,
        };

        scheduleUpdate(UpdateSheetDataValidationRangeCommand.id, params);
    });
    const [initialRange] = useState(() => localRanges.map((i) => serializeRange(i.range)).join(','));

    if (!validator) {
        return null;
    }

    const operators = validator.operators;
    const operatorNames = validator.operatorNames;
    const isTwoFormula = localRule.operator ? TWO_FORMULA_OPERATOR_COUNT.includes(localRule.operator) : false;

    const handleOk = () => {
        if (rangeSelectorRef.current?.editor?.isFocus()) {
            handleUpdateRuleRanges(rangeSelectorRef.current?.getValue());
        }
        if (!localRule.ranges.length || isRangeError) {
            return;
        }

        const valid = validator.validatorFormula(localRule, unitId, subUnitId).success;
        if (!valid || (pendingCommandRef.current && !executeUpdate.flush())) {
            setShowError(true);
        } else {
            dataValidationPanelService.setActiveRule(null);
        }

        restoreRuleSheet(props.activeRuleInfo);
    };

    const handleUpdateRuleSetting = (setting: IDataValidationRuleBase) => {
        if (shallowEqual(setting, getRuleSetting(localRule))) {
            return;
        }

        setLocalRule({
            ...localRule,
            ...setting,
        });
        const params = {
            unitId,
            subUnitId,
            ruleId,
            setting,
        };

        scheduleUpdate(UpdateSheetDataValidationSettingCommand.id, params);
    };

    const handleDelete = async () => {
        executeUpdate.cancel();
        pendingCommandRef.current = undefined;
        const removed = await commandService.executeCommand(RemoveSheetDataValidationCommand.id, {
            ruleId,
            unitId,
            subUnitId,
        });
        if (!removed) return;
        dataValidationPanelService.setActiveRule(null);
        restoreRuleSheet(props.activeRuleInfo);
    };

    const baseRule = {
        type: localRule.type,
        operator: localRule.operator,
        formula1: localRule.formula1,
        formula2: localRule.formula2,
        allowBlank: localRule.allowBlank,
    };

    const handleChangeType = (newType: string) => {
        const validator = validatorService.getValidatorItem(newType);
        if (!validator) {
            return;
        }

        executeUpdate.flush();
        const operators = validator.operators;
        const rule = dataValidationModel.getRuleById(unitId, subUnitId, ruleId);
        const newRule = (newType === rule?.type || (newType.includes('list') && rule?.type.includes('list')))
            ? {
                ...rule,
                type: newType as DataValidationType,
            }
            : {
                ...localRule,
                type: newType as DataValidationType,
                operator: operators[0],
                formula1: undefined,
                formula2: undefined,
            };
        // A newly selected type can still require values, such as the two bounds of a date range.
        if (validator.validatorFormula(newRule, unitId, subUnitId).success) {
            const updated = commandService.syncExecuteCommand(UpdateSheetDataValidationSettingCommand.id, {
                unitId,
                subUnitId,
                ruleId,
                setting: getRuleSetting(newRule),
            });
            if (!updated) return;
        }
        setLocalRule(newRule);
    };

    const FormulaInput = componentManager.get(validator.formulaInput!);

    const options: IDataValidationRuleOptions = getRuleOptions(localRule);

    const handleUpdateRuleOptions = (newOptions: IDataValidationRuleOptions) => {
        if (shallowEqual(newOptions, getRuleOptions(localRule))) {
            return;
        }
        setLocalRule({
            ...localRule,
            ...newOptions,
        });

        scheduleUpdate(
            UpdateSheetDataValidationOptionsCommand.id,
            {
                unitId,
                subUnitId,
                ruleId,
                options: newOptions,
            }
        );
    };

    const shouldHideFormula = operators.length && !localRule.operator;

    return (
        <div data-u-comp="data-validation-detail" className="univer-py-2">
            <FormLayout
                label={localeService.t<LocaleKey>('sheets-data-validation-ui.panel.range')}
                error={(!localRule.ranges.length || isRangeError) ? localeService.t<LocaleKey>('sheets-data-validation-ui.panel.rangeError') : ''}
            >
                <RangeSelector
                    selectorRef={rangeSelectorRef}
                    unitId={unitId}
                    subUnitId={subUnitId}
                    initialValue={initialRange}
                    onChange={(doc, str) => {
                        if (!isFocusRangeSelector && rangeSelectorRef.current?.verify()) {
                            handleUpdateRuleRanges(str);
                        }
                    }}
                    onFocusChange={(focusing, str) => {
                        setIsFocusRangeSelector(focusing);
                        if (!focusing && str && rangeSelectorRef.current?.verify()) {
                            handleUpdateRuleRanges(str);
                        }
                    }}
                    onVerify={(isValid) => setIsRangeError(!isValid)}
                />
            </FormLayout>
            <FormLayout label={localeService.t<LocaleKey>('sheets-data-validation-ui.panel.type')}>
                <Select
                    className="univer-w-full"
                    value={localRule.type}
                    options={validators?.sort((a, b) => a.order - b.order)?.map((validator) => ({
                        label: localeService.t(validator.title),
                        value: validator.id,
                    }))}
                    onChange={handleChangeType}
                />
            </FormLayout>
            {operators?.length
                ? (
                    <FormLayout label={localeService.t<LocaleKey>('sheets-data-validation-ui.panel.operator')}>
                        <Select
                            className="univer-w-full"
                            value={`${localRule.operator}`}
                            options={[
                                {
                                    value: '',
                                    label: localeService.t<LocaleKey>('sheets-data-validation-ui.operators.legal'),
                                },
                                ...operators.map((op, i) => ({
                                    value: `${op}`,
                                    label: operatorNames[i],
                                })),
                            ]}
                            onChange={(operator) => {
                                handleUpdateRuleSetting({
                                    ...baseRule,
                                    operator: operator as DataValidationOperator,
                                });
                            }}
                        />
                    </FormLayout>
                )
                : null}
            {FormulaInput && !shouldHideFormula
                ? (
                    <FormulaInput
                        key={key + localRule.type}
                        isTwoFormula={isTwoFormula}
                        showTime={localRule.bizInfo?.showTime}
                        normalizedValue={validator.normalizeFormula(localRule, unitId, subUnitId)}
                        value={{
                            formula1: localRule.formula1,
                            formula2: localRule.formula2,
                        }}
                        onChange={(value?: IFormulaValue) => {
                            handleUpdateRuleSetting({
                                ...baseRule,
                                ...value,
                            });
                        }}
                        showError={showError}
                        validResult={validator.validatorFormula(localRule, unitId, subUnitId)}
                        unitId={unitId}
                        subUnitId={subUnitId}
                        ruleId={ruleId}
                    />
                )
                : null}
            <FormLayout>
                <Checkbox
                    checked={(localRule.allowBlank ?? true)}
                    onChange={() => handleUpdateRuleSetting({
                        ...baseRule,
                        allowBlank: !(localRule.allowBlank ?? true),
                    })}
                >
                    {localeService.t<LocaleKey>('sheets-data-validation-ui.panel.allowBlank')}
                </Checkbox>
            </FormLayout>
            <DataValidationOptions value={options} onChange={handleUpdateRuleOptions} extraComponent={validator.optionsInput} />
            <ActionRow className="univer-mt-5 univer-flex univer-flex-row univer-justify-end">
                <Button className="univer-ml-3" onClick={handleDelete}>
                    {localeService.t<LocaleKey>('sheets-data-validation-ui.panel.removeRule')}
                </Button>
                <Button className="univer-ml-3" variant="primary" onClick={handleOk}>
                    {localeService.t<LocaleKey>('sheets-data-validation-ui.panel.done')}
                </Button>
            </ActionRow>
        </div>
    );
}
