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

import type { DocumentDataModel, IDocumentData } from '@univerjs/core';
import type { RenderUnit } from '@univerjs/engine-render';
import {
    DocumentFlavor,
    IUniverInstanceService,
    LocaleService,
    LocaleType,
    Univer,
    UniverInstanceType,
} from '@univerjs/core';
import { DocLayoutExecutorService, DocSelectionManagerService, DocSkeletonManagerService } from '@univerjs/docs';
import {
    CanvasColorService,
    ICanvasColorService,
    IRenderManagerService,
    RenderManagerService,
} from '@univerjs/engine-render';
import {
    DesktopLayoutService,
    DesktopRibbonService,
    ILayoutService,
    IMenuManagerService,
    IRibbonService,
    MenuManagerPosition,
    MenuManagerService,
    RibbonPosition,
} from '@univerjs/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import enUS from '../../locale/en-US';
import { headerFooterRibbonSchema } from '../../menu/header-footer-ribbon';
import { DocSelectionRenderService } from '../../services/selection/doc-selection-render.service';
import { DOC_HEADER_FOOTER_RIBBON_TAB } from '../../views/header-footer/panel/component-name';
import { DocHeaderFooterRibbonController } from '../doc-header-footer-ribbon.controller';

const cleanups: Array<() => void> = [];
afterEach(() => {
    cleanups.splice(0).reverse().forEach((dispose) => dispose());
    vi.useRealTimers();
});

function createTestBed(exitBeforeRibbon = false) {
    vi.useFakeTimers();
    const univer = new Univer();
    cleanups.push(() => univer.dispose());
    const injector = univer.__getInjector();
    injector.add([IRenderManagerService, { useClass: RenderManagerService }]);
    injector.add([IMenuManagerService, { useClass: MenuManagerService }]);
    injector.add([IRibbonService, { useClass: DesktopRibbonService }]);
    injector.add([ILayoutService, { useClass: DesktopLayoutService }]);
    injector.add([ICanvasColorService, { useClass: CanvasColorService }]);
    injector.add([DocLayoutExecutorService]);
    injector.add([DocSelectionManagerService]);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: enUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    const menus = injector.get(IMenuManagerService);
    menus.mergeMenu(headerFooterRibbonSchema);
    for (const tab of [RibbonPosition.START, RibbonPosition.INSERT]) {
        menus.mergeMenu({ [MenuManagerPosition.RIBBON]: { [tab]: { group: { item: { menuItemFactory: () => ({ id: tab, type: 0 }) } } } } });
    }
    const model = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
        id: 'ribbon-doc',
        body: { dataStream: 'A\r\n', paragraphs: [{ paragraphId: 'ribbon-paragraph', startIndex: 1 }] },
        headers: { 'ribbon-header': { headerId: 'ribbon-header', body: { dataStream: 'H\r\n', paragraphs: [{ paragraphId: 'rh-p', startIndex: 1 }] } } },
        footers: { 'ribbon-footer': { footerId: 'ribbon-footer', body: { dataStream: 'F\r\n', paragraphs: [{ paragraphId: 'rf-p', startIndex: 1 }] } } },
        documentStyle: {
            documentFlavor: DocumentFlavor.TRADITIONAL,
            pageSize: { width: 300, height: 400 },
            defaultHeaderId: 'ribbon-header',
            defaultFooterId: 'ribbon-footer',
        },
    });
    const instances = injector.get(IUniverInstanceService);
    const render = injector.get(IRenderManagerService).createRender(model.getUnitId()) as RenderUnit;
    render.deactivate();
    render.addRenderDependencies([[DocSkeletonManagerService], [DocSelectionRenderService]]);
    const currentSegment = render.with(DocSelectionRenderService).currentSegment;
    if (exitBeforeRibbon) {
        const subscription = currentSegment.state$.subscribe(() => {
            if (currentSegment.isHeader) {
                currentSegment.switchToBody();
            }
        });
        cleanups.push(() => subscription.unsubscribe());
    }
    render.addRenderDependencies([[DocHeaderFooterRibbonController]]);
    const controller = render.with(DocHeaderFooterRibbonController);
    const ribbon = injector.get(IRibbonService);
    const state = { active: '', tabs: [] as string[] };
    const active = ribbon.activatedTab$.subscribe((tab) => state.active = tab);
    const visible = ribbon.ribbon$.subscribe((tabs) => state.tabs = tabs.map((tab) => tab.key));
    cleanups.push(() => {
        active.unsubscribe();
        visible.unsubscribe();
    });
    instances.focusUnit(model.getUnitId());
    return { univer, injector, instances, currentSegment, ribbon, state, controller };
}

describe('DocHeaderFooterRibbonController', () => {
    it('keeps the tab hidden when an earlier subscriber exits the header synchronously', () => {
        const { currentSegment, state } = createTestBed(true);
        currentSegment.switchToSegment('ribbon-header', 0);
        expect(currentSegment.isBody).toBe(true);
        expect(state.tabs).not.toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
        expect(state.active).not.toBe(DOC_HEADER_FOOTER_RIBBON_TAB);
    });

    it('keeps the tab visible when focus moves between editing documents in either registration order', () => {
        const { univer, injector, instances, currentSegment, state } = createTestBed();
        const second = univer.createUnit<IDocumentData, DocumentDataModel>(UniverInstanceType.UNIVER_DOC, {
            id: 'second-ribbon-doc',
            body: { dataStream: 'B\r\n', paragraphs: [{ paragraphId: 'second-paragraph', startIndex: 1 }] },
            footers: { 'second-footer': { footerId: 'second-footer', body: { dataStream: 'F\r\n', paragraphs: [{ paragraphId: 'sf-p', startIndex: 1 }] } } },
            documentStyle: { documentFlavor: DocumentFlavor.TRADITIONAL, defaultFooterId: 'second-footer' },
        });
        const render = injector.get(IRenderManagerService).createRender(second.getUnitId()) as RenderUnit;
        render.deactivate();
        render.addRenderDependencies([[DocSkeletonManagerService], [DocSelectionRenderService], [DocHeaderFooterRibbonController]]);
        render.with(DocHeaderFooterRibbonController);
        const secondSegment = render.with(DocSelectionRenderService).currentSegment;
        currentSegment.switchToSegment('ribbon-header', 0);
        secondSegment.switchToSegment('second-footer', 0);
        instances.focusUnit(second.getUnitId());
        expect(state.tabs).toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
        instances.focusUnit('ribbon-doc');
        expect(state.tabs).toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
        expect(state.active).toBe(DOC_HEADER_FOOTER_RIBBON_TAB);
        secondSegment.switchToBody();
        instances.focusUnit(second.getUnitId());
        expect(state.tabs).not.toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
    });

    it('activates on entry, preserves a manual tab while editing and restores it on exit', () => {
        const { currentSegment, ribbon, state, controller } = createTestBed();
        ribbon.setActivatedTab(RibbonPosition.INSERT);
        currentSegment.switchToSegment('ribbon-header', 0);
        expect(state.active).toBe(DOC_HEADER_FOOTER_RIBBON_TAB);
        expect(state.tabs).toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
        ribbon.setActivatedTab(RibbonPosition.START);
        currentSegment.switchToSegment('ribbon-footer', 0);
        expect(state.active).toBe(RibbonPosition.START);
        currentSegment.switchToBody();
        expect(state.tabs).not.toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
        currentSegment.switchToSegment('ribbon-header', 0);
        controller.dispose();
        expect(state.tabs).not.toContain(DOC_HEADER_FOOTER_RIBBON_TAB);
        expect(state.active).toBe(RibbonPosition.START);
    });
});
