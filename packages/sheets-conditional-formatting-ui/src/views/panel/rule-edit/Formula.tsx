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
    IFormulaHighlightCell,
    IHighlightCell,
} from '@univerjs/sheets-conditional-formatting';
import { LocaleService } from '@univerjs/core';
import { LexerTreeBuilder, operatorToken } from '@univerjs/engine-formula';
import { CFRuleType, CFSubRuleType } from '@univerjs/sheets-conditional-formatting';
import { FormulaEditor } from '@univerjs/sheets-formula-ui';
import { useDependency } from '@univerjs/ui';
import { useEffect, useState } from 'react';
import type { LocaleKey } from '../../../locale/types';
import type { IStyleEditorProps } from './type';
import { ConditionalFormattingRulePreview } from '../../ConditionalFormattingRulePreview';
import { ConditionalStyleEditor } from '../../ConditionalStyleEditor';
import { RuleFormulaInput } from './RuleFormulaInput';
import { previewClassName } from './styles';

export const FormulaStyleEditor = (props: IStyleEditorProps) => {
    const { onChange, interceptorManager, ColorPickerComponent, FormulaEditorComponent = FormulaEditor } = props;
    const localeService = useDependency(LocaleService);
    const lexerTreeBuilder = useDependency(LexerTreeBuilder);

    const rule = props.rule?.type === CFRuleType.highlightCell ? props.rule : undefined;

    const [style, setStyle] = useState<IHighlightCell['style']>({});
    const [formula, setFormula] = useState(() => {
        if (rule?.subType === CFSubRuleType.formula) {
            return rule.value;
        }
        return operatorToken.EQUALS;
    });
    const [formulaError, setFormulaError] = useState<string | undefined>(undefined);

    const getResult = (config: {
        style: IHighlightCell['style'];
        formula: string;
    }): IFormulaHighlightCell => {
        return {
            style: config.style,
            value: formula,
            type: CFRuleType.highlightCell,
            subType: CFSubRuleType.formula,
        };
    };

    useEffect(() => {
        const dispose = interceptorManager.intercept(interceptorManager.getInterceptPoints().submit, {
            handler() {
                return getResult({ style, formula });
            },
        });
        return dispose as () => void;
    }, [style, formula, interceptorManager]);

    useEffect(() => {
        const dispose = interceptorManager.intercept(interceptorManager.getInterceptPoints().beforeSubmit, {
            handler: (v, _c, next) => {
                const isFormulaValid = formula.length > 1
                    && formula.startsWith(operatorToken.EQUALS)
                    && lexerTreeBuilder.checkIfAddBracket(formula) === 0;

                if (formulaError || !isFormulaValid) {
                    setFormulaError(localeService.t<LocaleKey>('sheets-conditional-formatting-ui.errorMessage.formulaError'));
                    return false;
                }
                return next(v);
            },
        });
        return dispose as () => void;
    }, [
        formulaError,
        formula,
        interceptorManager,
        lexerTreeBuilder,
        localeService,
    ]);

    const _onChange = (config: {
        formula: string;
        style: IHighlightCell['style'];
    }) => {
        onChange(getResult(config));
    };

    return (
        <div>
            <div
                className={`
                  univer-mt-4 univer-text-sm univer-text-gray-600
                  dark:!univer-text-gray-200
                `}
            >
                {localeService.t<LocaleKey>('sheets-conditional-formatting-ui.panel.styleRule')}
            </div>
            <div className="univer-mt-3">
                <RuleFormulaInput
                    FormulaEditorComponent={FormulaEditorComponent}
                    value={formula}
                    errorText={formulaError}
                    onChange={(formula) => {
                        setFormula(formula);
                        _onChange({ style, formula });
                    }}
                    onVerify={(result, formula) => {
                        if (!result || formula.length === 1) {
                            setFormulaError(localeService.t<LocaleKey>('sheets-conditional-formatting-ui.errorMessage.formulaError'));
                        } else {
                            setFormulaError(undefined);
                        }
                    }}
                />
            </div>

            <div className={previewClassName}>
                <ConditionalFormattingRulePreview
                    rule={getResult({
                        style,
                        formula,
                    })}
                />
            </div>
            <ConditionalStyleEditor
                ColorPickerComponent={ColorPickerComponent}
                style={rule?.style}
                className="univer-mt-3"
                onChange={(v) => {
                    setStyle(v);
                    _onChange({ style: v, formula });
                }}
            />
        </div>
    );
};
