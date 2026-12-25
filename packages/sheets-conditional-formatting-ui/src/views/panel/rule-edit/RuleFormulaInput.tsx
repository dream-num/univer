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

import type { Workbook, Worksheet } from '@univerjs/core';
import type { FormulaEditor, IFormulaEditorRef } from '@univerjs/sheets-formula-ui';
import type { ComponentProps } from 'react';
import { isFormulaString, IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { borderClassName, clsx } from '@univerjs/design';
import { operatorToken } from '@univerjs/engine-formula';
import { FormulaSelectingType } from '@univerjs/sheets-formula-ui';
import { useDependency, useSidebarClick } from '@univerjs/ui';
import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';

export const RuleFormulaContext = createContext<{
    worksheet: Worksheet;
    restoreSourceSheet: () => void;
    onPickingChange: (picking: boolean) => void;
} | null>(null);

interface IRuleFormulaInputProps extends Pick<ComponentProps<typeof FormulaEditor>, 'onChange' | 'onVerify' | 'errorText'> {
    FormulaEditorComponent: typeof FormulaEditor;
    value: string | number;
}

export function RuleFormulaInput(props: IRuleFormulaInputProps) {
    const { FormulaEditorComponent, value, ...editorProps } = props;
    const context = useContext(RuleFormulaContext);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const worksheet = context?.worksheet ?? univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!.getActiveSheet();
    const editorRef = useRef<IFormulaEditorRef>(null);
    const [isFocus, setIsFocus] = useState(false);
    const [isSelectingReference, setIsSelectingReference] = useState(false);

    useSidebarClick((event) => {
        if (!isFocus || !editorRef.current?.isClickOutSide(event)) return;
        setIsFocus(false);
        context?.restoreSourceSheet();
    });

    // An inactive threshold must not clear another input's reference selection.
    useLayoutEffect(() => {
        if (!context || !isFocus || !isSelectingReference) return;

        context.onPickingChange(true);
        return () => context.onPickingChange(false);
    }, [context, isFocus, isSelectingReference]);

    return (
        <FormulaEditorComponent
            {...editorProps}
            ref={editorRef}
            className={clsx(`
              univer-box-border univer-h-8 univer-w-full univer-cursor-pointer univer-items-center univer-rounded-lg
              univer-bg-gray-0 univer-pt-2 univer-transition-colors
              hover:univer-border-primary-600
              dark:!univer-bg-gray-700 dark:!univer-text-gray-0
              [&>div:first-child]:univer-px-2.5
              [&>div]:univer-h-5 [&>div]:univer-ring-transparent
            `, borderClassName)}
            initValue={isFormulaString(value) ? value as `=${string}` : operatorToken.EQUALS}
            unitId={worksheet.getUnitId()}
            subUnitId={worksheet.getSheetId()}
            isFocus={isFocus}
            isSupportAcrossSheet
            disableSelectionOnClick
            onFormulaSelectingChange={(mode) => setIsSelectingReference(mode !== FormulaSelectingType.NOT_SELECT)}
            onFocus={() => setIsFocus(true)}
        />
    );
}
