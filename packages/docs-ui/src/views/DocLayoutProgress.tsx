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

import { LocaleService } from '@univerjs/core';
import { useDependency, useObservable } from '@univerjs/ui';
import type { LocaleKey } from '../locale/types';
import type { IDocLayoutProgressState } from '../services/doc-layout-progress.service';
import { DocLayoutProgressService } from '../services/doc-layout-progress.service';

const PROGRESS_LABELS: Record<IDocLayoutProgressState['phase'], LocaleKey> = {
    initial: 'docs-ui.layout.progress',
    edit: 'docs-ui.layout.editedProgress',
    resolving: 'docs-ui.layout.resolvingPagination',
    publishing: 'docs-ui.layout.updatingPages',
};

export function DocLayoutProgress() {
    const localeService = useDependency(LocaleService);
    const progressState = useObservable(useDependency(DocLayoutProgressService).currentProgress$, null);
    if (progressState == null) {
        return null;
    }

    const { progress, phase } = progressState;
    const labelKey: LocaleKey = progress == null && phase === 'edit'
        ? 'docs-ui.layout.updating'
        : PROGRESS_LABELS[phase];
    const label = localeService.t<LocaleKey>(labelKey);

    return (
        <div
            className="
              univer-pointer-events-none univer-absolute univer-left-1/2 univer-top-1/2 univer-flex
              -univer-translate-x-1/2 -univer-translate-y-1/2 univer-items-center univer-gap-2 univer-text-xs
              univer-text-gray-600
              dark:univer-text-gray-300
            "
        >
            <span className="univer-whitespace-nowrap">{label}</span>
            <div
                aria-label={label}
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={progress ?? undefined}
                className="
                  univer-h-1 univer-w-32 univer-overflow-hidden univer-rounded-full univer-bg-gray-200
                  dark:univer-bg-gray-700
                "
                role="progressbar"
            >
                {progress == null
                    ? (
                        <div
                            className="
                              univer-h-full univer-animate-pulse univer-bg-primary-400
                              motion-reduce:univer-animate-none
                            "
                        />
                    )
                    : (
                        <div
                            className="
                              univer-h-full univer-rounded-full univer-bg-primary-600 univer-transition-[width]
                            "
                            style={{ width: `${progress}%` }}
                        />
                    )}
            </div>
            {progress != null && (
                <span className="univer-w-8 univer-tabular-nums">
                    {progress}
                    %
                </span>
            )}
        </div>
    );
}
