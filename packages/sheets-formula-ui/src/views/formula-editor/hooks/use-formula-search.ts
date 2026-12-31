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

import type { Workbook } from '@univerjs/core';
import type { Editor } from '@univerjs/docs-ui';
import type { ISearchItemWithType } from '@univerjs/engine-formula';
import { IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import {
    FunctionType,
    getFormulaReplaceResult,
    IDefinedNamesService,
    IDescriptionService,
    searchFormulaFunctions,
    sequenceNodeType,
} from '@univerjs/engine-formula';
import { useDependency, useEvent } from '@univerjs/ui';
import { useEffect, useRef, useState } from 'react';
import { asapScheduler, auditTime, debounceTime, filter } from 'rxjs';
import type { INode } from './use-formula-token';
import { findIndexFromSequenceNodes } from '../../range-selector/utils/find-index-from-sequence-nodes';
import { useStateRef } from './use-state-ref';

export const useFormulaSearch = (isNeed: boolean, nodes: INode[] = [], editor?: Editor) => {
    const descriptionService = useDependency(IDescriptionService);
    const namesService = useDependency(IDefinedNamesService);
    const instanceService = useDependency(IUniverInstanceService);

    const [active, setActive] = useState(0);
    const [searchList, setSearchList] = useState<ISearchItemWithType[]>([]);
    const [searchText, setSearchText] = useState<string>('');
    const indexRef = useRef(-1);
    const stateRef = useStateRef({ nodes });

    const reset = useEvent(() => {
        indexRef.current = -1;
        setActive(0);
        setSearchText('');
        setSearchList((previous) => previous.length ? [] : previous);
    });

    const refreshNames = useEvent(() => {
        if (indexRef.current === -1 || !searchText) return;
        const next = searchFormulaFunctions(descriptionService, searchText);
        const selected = searchList[active];
        const nextIndex = next.findIndex((item) => item.name === selected?.name && item.functionType === selected?.functionType);
        setActive(Math.max(0, nextIndex));
        setSearchList(next);
    });

    useEffect(() => {
        if (!editor || !isNeed) return;

        const subscription = editor.input$.pipe(debounceTime(300)).subscribe(() => {
            const selections = editor.getSelectionRanges();
            if (selections.length !== 1 || !selections[0].collapsed) {
                reset();
                return;
            }
            // The initial '=' counts towards the caret offset but is absent from the tokens.
            const { nodes } = stateRef.current;
            const index = findIndexFromSequenceNodes(nodes, selections[0].startOffset - 1, false);
            const node = nodes[index];
            if (!node || typeof node === 'string' || node.nodeType !== sequenceNodeType.FUNCTION) {
                reset();
                return;
            }
            indexRef.current = index;
            setActive(0);
            setSearchText(node.token);
            setSearchList(searchFormulaFunctions(descriptionService, node.token));
        });

        subscription.add(namesService.update$.pipe(
            filter(({ unitId }) => indexRef.current !== -1
                && unitId === instanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)?.getUnitId()),
            // Let the description registry finish a synchronous remove/add pair before searching.
            auditTime(0, asapScheduler)
        ).subscribe(refreshNames));
        return () => subscription.unsubscribe();
    }, [descriptionService, editor, instanceService, isNeed, namesService, refreshNames, reset, stateRef]);

    useEffect(() => {
        if (!isNeed) reset();
    }, [isNeed, reset]);

    const handlerFormulaReplace = (formulaName: string, functionType: FunctionType) => {
        // A keyboard or pointer selection can arrive before the refreshed list is rendered.
        if (functionType === FunctionType.DefinedName && !descriptionService.hasDefinedNameDescription(formulaName)) {
            return;
        }
        return getFormulaReplaceResult(stateRef.current.nodes, indexRef.current, formulaName, functionType);
    };
    return {
        active,
        setActive,
        searchList,
        searchText,
        handlerFormulaReplace,
        reset,
    };
};
