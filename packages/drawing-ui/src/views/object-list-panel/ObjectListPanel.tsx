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

import type { ComponentType } from 'react';
import { LocaleService } from '@univerjs/core';
import { useDependency, useObservable } from '@univerjs/ui';
import type { LocaleKey } from '../../locale/types';
import type { IObjectListPanelBaseProps, IObjectListPanelLabels } from './ObjectListPanelBase';
import { ObjectListPanelBase } from './ObjectListPanelBase';

interface IObjectListPanelProps extends Omit<IObjectListPanelBaseProps, 'labels'> {
    PanelComponent?: ComponentType<IObjectListPanelBaseProps>;
}

export function ObjectListPanel({ PanelComponent = ObjectListPanelBase, ...props }: IObjectListPanelProps) {
    const localeService = useDependency(LocaleService);
    useObservable(localeService.currentLocale$);
    const labels: IObjectListPanelLabels = {
        title: localeService.t<LocaleKey>('drawing-ui.objectListPanel.title'),
        empty: localeService.t<LocaleKey>('drawing-ui.objectListPanel.empty'),
        showAll: localeService.t<LocaleKey>('drawing-ui.objectListPanel.showAll'),
        hideAll: localeService.t<LocaleKey>('drawing-ui.objectListPanel.hideAll'),
        lockAll: localeService.t<LocaleKey>('drawing-ui.objectListPanel.lockAll'),
        unlockAll: localeService.t<LocaleKey>('drawing-ui.objectListPanel.unlockAll'),
        moveForward: localeService.t<LocaleKey>('drawing-ui.objectListPanel.moveForward'),
        moveBackward: localeService.t<LocaleKey>('drawing-ui.objectListPanel.moveBackward'),
        close: localeService.t<LocaleKey>('drawing-ui.objectListPanel.close'),
        show: localeService.t<LocaleKey>('drawing-ui.objectListPanel.show'),
        hide: localeService.t<LocaleKey>('drawing-ui.objectListPanel.hide'),
        lock: localeService.t<LocaleKey>('drawing-ui.objectListPanel.lock'),
        unlock: localeService.t<LocaleKey>('drawing-ui.objectListPanel.unlock'),
        lockHint: localeService.t<LocaleKey>('drawing-ui.objectListPanel.lockHint'),
        unlockHint: localeService.t<LocaleKey>('drawing-ui.objectListPanel.unlockHint'),
        name: localeService.t<LocaleKey>('drawing-ui.objectListPanel.name'),
        nameInput: localeService.t<LocaleKey>('drawing-ui.objectListPanel.nameInput'),
        description: localeService.t<LocaleKey>('drawing-ui.objectListPanel.description'),
        descriptionPlaceholder: localeService.t<LocaleKey>('drawing-ui.objectListPanel.descriptionPlaceholder'),
        details: localeService.t<LocaleKey>('drawing-ui.objectListPanel.details'),
        noSelection: localeService.t<LocaleKey>('drawing-ui.objectListPanel.noSelection'),
        locate: localeService.t<LocaleKey>('drawing-ui.objectListPanel.locate'),
        expand: localeService.t<LocaleKey>('drawing-ui.objectListPanel.expand'),
        collapse: localeService.t<LocaleKey>('drawing-ui.objectListPanel.collapse'),
        dragToReorder: localeService.t<LocaleKey>('drawing-ui.objectListPanel.dragToReorder'),
        search: localeService.t<LocaleKey>('drawing-ui.objectListPanel.search'),
        filterAll: localeService.t<LocaleKey>('drawing-ui.objectListPanel.filterAll'),
        filterHidden: localeService.t<LocaleKey>('drawing-ui.objectListPanel.filterHidden'),
        filterLocked: localeService.t<LocaleKey>('drawing-ui.objectListPanel.filterLocked'),
        sectionCanvas: localeService.t<LocaleKey>('drawing-ui.objectListPanel.sectionCanvas'),
        sectionFloating: localeService.t<LocaleKey>('drawing-ui.objectListPanel.sectionFloating'),
    };
    return <PanelComponent {...props} labels={labels} />;
}
