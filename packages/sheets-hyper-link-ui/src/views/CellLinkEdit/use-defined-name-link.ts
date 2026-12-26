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

import type { ISheetHyperLinkInfo } from '@univerjs/sheets-hyper-link';
import { IDefinedNamesService } from '@univerjs/engine-formula';
import { isDefinedNameVisible } from '@univerjs/sheets';
import { useVisibleDefinedNames } from '@univerjs/sheets-ui';
import { useDependency } from '@univerjs/ui';
import { useState } from 'react';

export function useDefinedNameLink(unitId: string | undefined, targetId: string) {
    const service = useDependency(IDefinedNamesService);
    const visibleNames = useVisibleDefinedNames(unitId);
    const [originalLink, setOriginalLink] = useState<ISheetHyperLinkInfo>();
    const original = originalLink?.searchObj?.rangeid === targetId ? originalLink : undefined;
    const targetUnitId = original?.searchObj?.unitid || unitId;

    // An existing link can keep its hidden target, but it must never become a selectable option.
    function getTarget() {
        if (!targetUnitId || !targetId) return;
        const target = service.getValueById(targetUnitId, targetId);
        return target && (original || isDefinedNameVisible(target)) ? target : undefined;
    }

    const target = getTarget();
    const selectable = target && targetUnitId === unitId && isDefinedNameVisible(target);
    return {
        options: visibleNames.map(({ name, id }) => ({ label: name, value: id })),
        value: selectable ? targetId : '',
        placeholder: selectable ? undefined : target?.name,
        name: target?.name,
        originalUrl: original?.url,
        setOriginalLink,
        getTarget,
    };
}
