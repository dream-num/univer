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

import type { DocumentDataModel } from '@univerjs/core';
import { IUniverInstanceService, LocaleService, UniverInstanceType } from '@univerjs/core';
import { DocSegmentKind } from '@univerjs/docs';
import { IRenderManagerService } from '@univerjs/engine-render';
import { useDependency, useObservable } from '@univerjs/ui';
import { map } from 'rxjs';
import type { LocaleKey } from '../../../locale/types';
import type { IDocHeaderFooterOptionsProps } from './DocHeaderFooterOptions';
import { DocSelectionRenderService } from '../../../services/selection/doc-selection-render.service';
import { DocHeaderFooterOptions } from './DocHeaderFooterOptions';

export const DocHeaderFooterPanel = (props: Pick<IDocHeaderFooterOptionsProps, 'ContentComponent'>) => {
    const localeService = useDependency(LocaleService);
    const renderManagerService = useDependency(IRenderManagerService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const documentDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC)!;
    const unitId = documentDataModel.getUnitId()!;
    const docSelectionRenderService = renderManagerService.getRenderUnitById(unitId)?.with(DocSelectionRenderService);

    const isEditHeaderFooter = useObservable(
        () => docSelectionRenderService!.currentSegment.state$.pipe(
            map((state) => state.kind === DocSegmentKind.HEADER || state.kind === DocSegmentKind.FOOTER)
        ),
        docSelectionRenderService!.currentSegment.isHeaderFooter,
        false,
        [docSelectionRenderService]
    );

    return (
        <div className="univer-text-sm">
            {isEditHeaderFooter
                ? <DocHeaderFooterOptions {...props} unitId={unitId} />
                : <div className="univer-text-gray-400">{localeService.t<LocaleKey>('docs-ui.headerFooter.disableText')}</div>}
        </div>
    );
};
