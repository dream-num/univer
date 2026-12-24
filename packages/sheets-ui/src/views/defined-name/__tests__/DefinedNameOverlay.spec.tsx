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

import { LocaleService, LocaleType, SheetTypes } from '@univerjs/core';
import { DefinedNamesService, IDefinedNamesService } from '@univerjs/engine-formula';
import { ScrollToCellOperation, SetWorksheetActivateCommand, SheetsSelectionsService } from '@univerjs/sheets';
import {
    ContextMenuHostService,
    DesktopSidebarService,
    IContextMenuHostService,
    ISidebarService,
    RediContext,
} from '@univerjs/ui';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ScrollCommand } from '../../../commands/commands/set-scroll.command';
import { SetScrollOperation } from '../../../commands/operations/scroll.operation';
import { SheetsDefinedNameController } from '../../../controllers/defined-name/defined-name.controller';
import { createChartRenderTestBed } from '../../../controllers/render-controllers/__tests__/chart-render-test-bed';
import { SheetsScrollRenderController } from '../../../controllers/render-controllers/scroll.render-controller';
import { SheetSkeletonRenderController } from '../../../controllers/render-controllers/skeleton.render-controller';
import sheetsUiEnUS from '../../../locale/en-US';
import { SheetScrollManagerService } from '../../../services/scroll-manager.service';
import { DefinedNameOverlay } from '../DefinedNameOverlay';

it('opens the first sheet of a named union from the dropdown and reveals its first area', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const grid = {
        type: SheetTypes.GRID,
        rowCount: 500,
        columnCount: 40,
        zoomRatio: 1,
        freeze: { startRow: 0, startColumn: 0, xSplit: 0, ySplit: 0 },
    };
    const { injector, commands, manager, workbook, render } = createChartRenderTestBed([
        [SheetSkeletonRenderController],
        [SheetScrollManagerService],
        [SheetsScrollRenderController],
    ], false, { ...grid, name: 'Sheet1' }, { ...grid, name: 'East,West' });
    injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
    injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
    injector.add([IDefinedNamesService, { useClass: DefinedNamesService }]);
    injector.add([SheetsDefinedNameController]);
    const locale = injector.get(LocaleService);
    locale.load({ [LocaleType.EN_US]: sheetsUiEnUS });
    locale.setLocale(LocaleType.EN_US);
    locale.setDirection('ltr');
    for (const command of [SetWorksheetActivateCommand, ScrollToCellOperation, ScrollCommand, SetScrollOperation]) {
        commands.registerCommand(command);
    }
    render.with(SheetSkeletonRenderController);
    render.with(SheetsScrollRenderController);
    injector.get(SheetsDefinedNameController);
    const names = injector.get(IDefinedNamesService);
    const unitId = workbook.getUnitId();
    names.registerDefinedName(unitId, { id: 'internal', name: 'Internal', formulaOrRefString: 'Sheet1!A1', hidden: true });
    names.registerDefinedName(unitId, {
        id: 'regions',
        name: 'Regions',
        formulaOrRefString: "='East,West'!B150,Sheet1!A1,'East,West'!D250",
    });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
        await act(async () => {
            root.render(
                <RediContext.Provider value={{ injector }}>
                    <DefinedNameOverlay search="" isInputEvent={false} onClose={() => {}} />
                </RediContext.Provider>
            );
        });
        // jsdom has no layout. Give the virtualized list a viewport, then update its visible rows.
        const list = container.querySelector('[data-u-comp="defined-name-overlay"] > div')!;
        Object.defineProperty(list, 'clientHeight', { value: 180 });
        act(() => list.dispatchEvent(new Event('scroll')));
        const entry = container.querySelector<HTMLElement>('[data-u-comp="defined-name-overlay-name"]');
        expect(entry?.textContent).toBe('Regions');
        expect(list.textContent).not.toContain('Internal');
        expect(render.scene.getMainViewport().viewportScrollY).toBe(0);
        await act(async () => {
            entry!.click();
            await vi.advanceTimersByTimeAsync(100);
        });

        expect(workbook.getActiveSheet().getName()).toBe('East,West');
        expect(injector.get(SheetsSelectionsService).getCurrentSelections()).toMatchObject([
            { range: { startRow: 149, startColumn: 1 }, primary: null },
            { range: { startRow: 249, startColumn: 3 }, primary: { actualRow: 249, actualColumn: 3 } },
        ]);
        const currentViewport = render.scene.getMainViewport();
        const visible = manager.getCurrentSkeleton()!.getRangeByViewBound(currentViewport.calcViewportInfo().viewBound);
        expect(visible.startRow).toBeLessThanOrEqual(149);
        expect(visible.endRow).toBeGreaterThanOrEqual(149);
        expect(visible.endRow).toBeLessThan(249);
    } finally {
        act(() => root.unmount());
        container.remove();
        vi.unstubAllGlobals();
    }
});
