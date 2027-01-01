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
import { LifecycleService, LifecycleStages, LocaleType, Univer, UniverInstanceType } from '@univerjs/core';
import { DocSelectionManagerService, UniverDocsPlugin } from '@univerjs/docs';
import { IRenderManagerService, UniverRenderEnginePlugin } from '@univerjs/engine-render';
import { KeyCode, UniverMobileUIPlugin, UniverUIPlugin } from '@univerjs/ui';
import { UniverDocsMobileUIPlugin } from '../mobile-plugin';
import { UniverDocsUIPlugin } from '../plugin';
import { DocSelectionRenderService } from '../services/selection/doc-selection-render.service';

const KEY_CODES = {
    ArrowLeft: KeyCode.ARROW_LEFT,
    Backspace: KeyCode.BACKSPACE,
    Delete: KeyCode.DELETE,
    Enter: KeyCode.ENTER,
    b: KeyCode.B,
};

/** Opens "hello" in the real editor of a platform, with the caret at the end of the text. */
export async function createDocsEditorTestBed(platform: 'desktop' | 'mobile') {
    const univer = new Univer({ locale: LocaleType.EN_US, locales: { [LocaleType.EN_US]: {} } });
    const container = document.createElement('div');
    document.body.appendChild(container);
    univer.registerPlugin(UniverRenderEnginePlugin);
    if (platform === 'mobile') {
        univer.registerPlugin(UniverMobileUIPlugin, { container });
        univer.registerPlugin(UniverDocsPlugin);
        univer.registerPlugin(UniverDocsMobileUIPlugin);
    } else {
        univer.registerPlugin(UniverUIPlugin, { container });
        univer.registerPlugin(UniverDocsPlugin);
        univer.registerPlugin(UniverDocsUIPlugin);
    }
    const doc = univer.createUnit<object, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: 'doc',
        documentStyle: {},
        body: { dataStream: 'hello\r\n', paragraphs: [{ startIndex: 5, paragraphId: 'p' }] },
    });
    const injector = univer.__getInjector();
    await injector.get(LifecycleService).onStage(LifecycleStages.Steady);
    const selectionRenderService = injector.get(IRenderManagerService).getRenderUnitById('doc')!.with(DocSelectionRenderService);
    const selectionManagerService = injector.get(DocSelectionManagerService);
    selectionManagerService.replaceDocRanges([{ startOffset: 5, endOffset: 5 }], undefined, true);
    selectionRenderService.focus();

    return {
        selectionRenderService,
        getBody: () => doc.getBody()!,
        getSelection: () => selectionManagerService.getTextRanges()!.map(({ startOffset, endOffset }) => [startOffset, endOffset]),
        press: async (key: keyof typeof KEY_CODES, init: KeyboardEventInit = {}) => {
            document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { ...init, key, keyCode: KEY_CODES[key], bubbles: true, cancelable: true }));
            // Commands run asynchronously.
            await new Promise((resolve) => setTimeout(resolve));
        },
        dispose: () => {
            univer.dispose();
            container.remove();
        },
    };
}
