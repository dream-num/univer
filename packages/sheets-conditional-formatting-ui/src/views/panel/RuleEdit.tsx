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

import type { IRange, Workbook } from '@univerjs/core';
import type { IDropdownProps, ISelectProps } from '@univerjs/design';
import type { ISetWorksheetActiveOperationParams } from '@univerjs/sheets';
import type {
    IAddCfCommandParams,
    IConditionFormattingRule,
    ISetCfCommandParams,
} from '@univerjs/sheets-conditional-formatting';
import type { ComponentType } from 'react';
import {
    ICommandService,
    InterceptorManager,
    IUniverInstanceService,
    LocaleService,
    UniverInstanceType,
    WorksheetHiddenState,
} from '@univerjs/core';
import { Button, Checkbox, Select } from '@univerjs/design';
import { deserializeRangeWithSheet, serializeRange } from '@univerjs/engine-formula';
import {
    RemoveSheetMutation,
    setEndForRange,
    SetWorksheetActiveOperation,
    SetWorksheetHideMutation,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import {
    AddCfCommand,
    CFRuleType,
    CFSubRuleType,
    ConditionalFormattingRuleModel,
    SetCfCommand,
} from '@univerjs/sheets-conditional-formatting';
import { FormulaEditor, RangeSelector } from '@univerjs/sheets-formula-ui';
import { useDependency, useEvent } from '@univerjs/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import type { IConditionalColorPickerProps } from '../ColorPicker';
import type { IStyleEditorProps } from './rule-edit/type';
import { ColorScaleStyleEditor } from './rule-edit/ColorScale';
import { DataBarStyleEditor } from './rule-edit/DataBar';
import { FormulaStyleEditor } from './rule-edit/Formula';
import { HighlightCellStyleEditor } from './rule-edit/HighlightCell';
import { IconSet } from './rule-edit/IconSet';
import { RankStyleEditor } from './rule-edit/Rank';
import { RuleFormulaContext } from './rule-edit/RuleFormulaInput';
import { beforeSubmit, submit } from './rule-edit/type';

export interface IRuleEditProps {
    rule?: IConditionFormattingRule;
    onCancel: () => void;
    SelectComponent?: ComponentType<ISelectProps>;
    DropdownComponent?: ComponentType<IDropdownProps>;
    ColorPickerComponent?: ComponentType<IConditionalColorPickerProps>;
    RangeSelectorComponent?: typeof RangeSelector;
    FormulaEditorComponent?: typeof FormulaEditor;
}

export const RuleEdit = (props: IRuleEditProps) => {
    const {
        onCancel,
        SelectComponent = Select,
        DropdownComponent,
        ColorPickerComponent,
        RangeSelectorComponent = RangeSelector,
        FormulaEditorComponent = FormulaEditor,
    } = props;
    const localeService = useDependency(LocaleService);
    const commandService = useDependency(ICommandService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const conditionalFormattingRuleModel = useDependency(ConditionalFormattingRuleModel);
    const selectionManagerService = useDependency(SheetsSelectionsService);
    // The active sheet may be a reference target while the rule still belongs to the original sheet.
    const [workbook] = useState(() => univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!);
    const [worksheet] = useState(() => workbook.getActiveSheet());
    const unitId = workbook.getUnitId();
    const subUnitId = worksheet.getSheetId();
    const isSourceSheetVisible = useEvent(
        () => workbook.getSheetBySheetId(subUnitId)?.getHiddenState() === WorksheetHiddenState.VISIBLE
    );
    const pickingFormulaRef = useRef(false);
    const restoreSourceSheet = useEvent(() => {
        if (!isSourceSheetVisible()) return false;
        if (workbook.getActiveSheet() === worksheet) return true;
        return commandService.syncExecuteCommand(SetWorksheetActiveOperation.id, { unitId, subUnitId });
    });
    const formulaContext = useMemo(() => ({
        worksheet,
        restoreSourceSheet,
        onPickingChange: (picking: boolean) => {
            pickingFormulaRef.current = picking;
        },
    }), [restoreSourceSheet, worksheet]);

    const [errorText, setErrorText] = useState<string | undefined>(undefined);
    const [stopIfTrue, setStopIfTrue] = useState(!!props.rule?.stopIfTrue);
    const rangeResult = useRef<IRange[]>(props.rule?.ranges ?? []);
    const rangeSelectorTouched = useRef(false);

    const rangeString = useMemo(() => {
        let ranges = props.rule?.ranges;
        if (!ranges?.length) {
            ranges = selectionManagerService.getCurrentSelections()?.map((s) => s.range) ?? [];
        }
        rangeResult.current = ranges;
        if (!ranges?.length) {
            return '';
        }
        return ranges.map((range) => {
            const v = serializeRange(range);
            return v === 'NaN' ? '' : v;
        }).filter((r) => !!r).join(',');
    }, [props.rule, selectionManagerService]);

    const options = [
        { label: localeService.t<LocaleKey>('sheets-conditional-formatting-ui.ruleType.highlightCell'), value: '1' },
        { label: localeService.t<LocaleKey>('sheets-conditional-formatting-ui.panel.rankAndAverage'), value: '2' },
        { label: localeService.t<LocaleKey>('sheets-conditional-formatting-ui.ruleType.dataBar'), value: '3' },
        { label: localeService.t<LocaleKey>('sheets-conditional-formatting-ui.ruleType.colorScale'), value: '4' },
        { label: localeService.t<LocaleKey>('sheets-conditional-formatting-ui.ruleType.formula'), value: '5' },
        { label: localeService.t<LocaleKey>('sheets-conditional-formatting-ui.ruleType.iconSet'), value: '6' },
    ];

    const [ruleType, setRuleType] = useState(() => {
        const type = props.rule?.rule.type;
        const defaultType = options[0].value;
        if (!type) {
            return defaultType;
        }
        switch (type) {
            case CFRuleType.highlightCell: {
                const subType = props.rule?.rule.subType;
                switch (subType) {
                    case CFSubRuleType.number:
                    case CFSubRuleType.text:
                    case CFSubRuleType.duplicateValues:
                    case CFSubRuleType.uniqueValues:
                    case CFSubRuleType.timePeriod: {
                        return '1';
                    }
                    case CFSubRuleType.average:
                    case CFSubRuleType.rank: {
                        return '2';
                    }
                    case CFSubRuleType.formula: {
                        return '5';
                    }
                }
                break;
            }
            case CFRuleType.dataBar: {
                return '3';
            }
            case CFRuleType.colorScale: {
                return '4';
            }
            case CFRuleType.iconSet: {
                return '6';
            }
        }
        return defaultType;
    });
    const result = useRef<Parameters<IStyleEditorProps['onChange']>>(undefined);
    const interceptorManager = useMemo(() => {
        const _interceptorManager = new InterceptorManager({ beforeSubmit, submit });
        return _interceptorManager;
    }, []);

    const StyleEditor = useMemo(() => {
        switch (ruleType) {
            case '1': {
                return HighlightCellStyleEditor;
            }
            case '2': {
                return RankStyleEditor;
            }
            case '3': {
                return DataBarStyleEditor;
            }
            case '4': {
                return ColorScaleStyleEditor;
            }
            case '5': {
                return FormulaStyleEditor;
            }
            case '6': {
                return IconSet;
            }
            default: {
                return HighlightCellStyleEditor;
            }
        }
    }, [ruleType]);
    const supportsStopIfTrue = StyleEditor === HighlightCellStyleEditor
        || StyleEditor === RankStyleEditor
        || StyleEditor === FormulaStyleEditor;

    useEffect(() => {
        const disposable = commandService.onCommandExecuted((commandInfo) => {
            if (commandInfo.id === RemoveSheetMutation.id || commandInfo.id === SetWorksheetHideMutation.id) {
                if (!isSourceSheetVisible()) {
                    onCancel();
                }
            }
            if (commandInfo.id === SetWorksheetActiveOperation.id) {
                const params = commandInfo.params as ISetWorksheetActiveOperationParams;
                if (params.unitId === unitId && (params.subUnitId === subUnitId || pickingFormulaRef.current)) {
                    return;
                }
                onCancel();
            }
        });
        return () => disposable.dispose();
    }, [commandService, isSourceSheetVisible, onCancel, subUnitId, unitId]);

    const onStyleChange = (config: unknown) => {
        result.current = config as Parameters<IStyleEditorProps['onChange']>;
    };

    const onRangeSelectorChange = (rangeString: string) => {
        if (!rangeSelectorTouched.current && rangeString.length < 1 && rangeResult.current.length > 0) {
            return;
        }

        rangeSelectorTouched.current = true;
        const result = rangeString.split(',').filter((e) => !!e).map(deserializeRangeWithSheet).map((item) => item.range);
        rangeResult.current = result;
    };

    const exitEditor = () => {
        if (restoreSourceSheet()) {
            onCancel();
        }
    };

    const handleSubmit = () => {
        if (!isSourceSheetVisible()) return;
        const ranges = rangeResult.current
            .map((range) => setEndForRange(range, worksheet.getRowCount(), worksheet.getColumnCount()))
            .filter((range) => !(Number.isNaN(range.startRow) || Number.isNaN(range.startColumn)));
        if (ranges.length < 1) {
            setErrorText(localeService.t<LocaleKey>('sheets-conditional-formatting-ui.errorMessage.rangeError'));
            return;
        }
        const beforeSubmitResult = interceptorManager.fetchThroughInterceptors(interceptorManager.getInterceptPoints().beforeSubmit)(true, null);
        if (beforeSubmitResult) {
            const result = interceptorManager.fetchThroughInterceptors(interceptorManager.getInterceptPoints().submit)(null, null);
            if (result) {
                const stop = result.type === CFRuleType.highlightCell && stopIfTrue;
                let saved: boolean;
                if (props.rule?.cfId) {
                    const rule = { ...props.rule, ranges, rule: result, stopIfTrue: stop };
                    saved = commandService.syncExecuteCommand<ISetCfCommandParams>(SetCfCommand.id, { unitId, subUnitId, rule });
                } else {
                    const cfId = conditionalFormattingRuleModel.createCfId(unitId, subUnitId);
                    const rule = { cfId, ranges, rule: result, stopIfTrue: stop };
                    saved = commandService.syncExecuteCommand<IAddCfCommandParams>(AddCfCommand.id, { unitId, subUnitId, rule });
                }
                if (saved) {
                    exitEditor();
                }
            }
        }
    };

    const handleVerify = (v: boolean, rangeText: string) => {
        if (!rangeSelectorTouched.current && !v && rangeText.length < 1) {
            setErrorText(undefined);
            return;
        }

        if (v) {
            if (rangeText.length < 1) {
                setErrorText(localeService.t<LocaleKey>('sheets-conditional-formatting-ui.errorMessage.rangeError'));
            } else {
                setErrorText(undefined);
            }
        } else {
            setErrorText(localeService.t<LocaleKey>('sheets-conditional-formatting-ui.errorMessage.rangeError'));
        }
    };
    return (
        <div>
            <div
                className={`
                  univer-mt-4 univer-text-sm univer-text-gray-600
                  dark:!univer-text-gray-200
                `}
            >
                {localeService.t<LocaleKey>('sheets-conditional-formatting-ui.panel.range')}
            </div>
            <div className="univer-mt-4">
                <RangeSelectorComponent
                    unitId={unitId}
                    subUnitId={subUnitId}
                    initialValue={rangeString}
                    onChange={(_, text) => onRangeSelectorChange(text)}
                    onVerify={handleVerify}
                />
                {errorText && <div className="univer-mt-1 univer-text-xs univer-text-red-500">{errorText}</div>}
            </div>
            <div
                className={`
                  univer-mt-4 univer-text-sm univer-text-gray-600
                  dark:!univer-text-gray-200
                `}
            >
                {localeService.t<LocaleKey>('sheets-conditional-formatting-ui.panel.styleType')}
            </div>
            <SelectComponent
                className="univer-mt-4 univer-w-full"
                value={ruleType}
                options={options}
                onChange={(e) => setRuleType(e)}
            />
            <RuleFormulaContext.Provider value={formulaContext}>
                <StyleEditor
                    interceptorManager={interceptorManager}
                    rule={props.rule?.rule as any}
                    onChange={onStyleChange}
                    SelectComponent={SelectComponent}
                    DropdownComponent={DropdownComponent}
                    ColorPickerComponent={ColorPickerComponent}
                    FormulaEditorComponent={FormulaEditorComponent}
                />
            </RuleFormulaContext.Provider>
            {supportsStopIfTrue && (
                <div className="univer-mt-4">
                    <Checkbox checked={stopIfTrue} onChange={(checked) => setStopIfTrue(!!checked)}>
                        {localeService.t<LocaleKey>('sheets-conditional-formatting-ui.panel.stopIfTrue')}
                    </Checkbox>
                </div>
            )}
            <div className="univer-mt-4 univer-flex univer-justify-end univer-gap-2">
                <Button onClick={exitEditor}>{localeService.t<LocaleKey>('sheets-conditional-formatting-ui.panel.cancel')}</Button>
                <Button variant="primary" onClick={handleSubmit}>
                    {localeService.t<LocaleKey>('sheets-conditional-formatting-ui.panel.submit')}
                </Button>
            </div>
        </div>
    );
};
