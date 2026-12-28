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

import type { IDisposable } from '@univerjs/core';
import type { OleConversionStage } from '@univerjs/drawing';
import type { INotificationService } from '@univerjs/ui';
import { LocaleService } from '@univerjs/core';
import { useDependency, useObservable } from '@univerjs/ui';
import { createElement } from 'react';
import { BehaviorSubject } from 'rxjs';
import type { LocaleKey } from '../../locale/types';

const STAGE_KEYS: Record<OleConversionStage, LocaleKey> = {
    reading: 'drawing-ui.ole.progressReading',
    uploading: 'drawing-ui.ole.progressUploading',
    converting: 'drawing-ui.ole.converting',
    creating: 'drawing-ui.ole.progressCreating',
    saving: 'drawing-ui.ole.progressSaving',
};

function OleConversionProgress({ stage$, name }: {
    stage$: BehaviorSubject<OleConversionStage>;
    name: string;
}) {
    const localeService = useDependency(LocaleService);
    const stage = useObservable(stage$) ?? 'reading';
    const stageLabel = localeService.t<LocaleKey>(STAGE_KEYS[stage]);
    return (
        <div className="univer-flex univer-w-60 univer-min-w-0 univer-flex-col univer-gap-2" role="status">
            <span className="univer-truncate">{name}</span>
            <span>{stageLabel}</span>
            <progress className="univer-h-1 univer-w-full" aria-label={stageLabel} />
        </div>
    );
}

/** Keep progress on the source page even when the drawing menu closes. */
export function createOleConversionProgress(
    notifications: INotificationService,
    name: string
): IDisposable & { update: (stage: OleConversionStage) => void } {
    const stage$ = new BehaviorSubject<OleConversionStage>('reading');
    const notification = notifications.show({
        title: createElement(OleConversionProgress, { stage$, name }),
        position: 'bottom-right',
        duration: Infinity,
        closable: false,
        dismissible: false,
    });
    let disposed = false;
    const update = (stage: OleConversionStage): void => {
        if (disposed) return;
        stage$.next(stage);
    };
    update('reading');
    return { update, dispose: () => {
        if (disposed) return;
        disposed = true;
        notification.dispose();
        stage$.complete();
    } };
}
