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

import { DrawingTypeEnum, ICommandService, IPermissionService, LocaleService, LocaleType } from '@univerjs/core';
import { setDocumentPermissionValue } from '@univerjs/docs';
import { IDrawingManagerService } from '@univerjs/drawing';
import { UnitAction } from '@univerjs/protocol';
import { ContextMenuHostService, DesktopSidebarService, IContextMenuHostService, ISidebarService } from '@univerjs/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocDrawingTestBed } from '../../../__tests__/create-doc-drawing-test-bed';
import enUS from '../../../locale/en-US';
import { EditDocDrawingOperation } from '../edit-doc-drawing.operation';
import { SidebarDocDrawingOperation } from '../open-drawing-panel.operation';

describe('EditDocDrawingOperation', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it.each([
        { name: 'missing target', missing: true, allowed: false },
        { name: 'editable image', allowed: true },
        { name: 'vector text', type: DrawingTypeEnum.DRAWING_VECTOR_TEXT, allowed: false },
        { name: 'transform-locked image', locked: true, allowed: false },
        { name: 'read-only document', readOnly: true, allowed: false },
    ])('checks focus and the image sidebar for $name', async ({ missing, type, locked, readOnly, allowed }) => {
        const unitId = 'edit-drawing';
        const { univer, model } = createDocDrawingTestBed(unitId);
        try {
            const injector = univer.__getInjector();
            injector.add([IContextMenuHostService, { useClass: ContextMenuHostService }]);
            injector.add([ISidebarService, { useClass: DesktopSidebarService }]);
            const locale = injector.get(LocaleService);
            locale.load({ [LocaleType.EN_US]: enUS });
            locale.setLocale(LocaleType.EN_US);
            locale.setDirection('ltr');
            const commands = injector.get(ICommandService);
            commands.registerCommand(EditDocDrawingOperation);
            commands.registerCommand(SidebarDocDrawingOperation);
            const drawings = injector.get(IDrawingManagerService);
            const sidebar = injector.get(ISidebarService);
            const drawing = model.getDrawings()!.a;
            drawing.drawingType = type ?? DrawingTypeEnum.DRAWING_IMAGE;
            drawing.allowTransform = !locked;
            setDocumentPermissionValue(injector.get(IPermissionService), unitId, unitId, UnitAction.Edit, !readOnly);
            const target = { unitId, subUnitId: unitId, drawingId: 'a' };
            expect(await commands.executeCommand(EditDocDrawingOperation.id, missing ? undefined : target)).toBe(allowed);
            expect(drawings.getFocusDrawings().map((item) => item.drawingId)).toEqual(allowed ? ['a'] : []);
            expect(sidebar.visible).toBe(allowed);
        } finally {
            univer.dispose();
        }
    });
});
