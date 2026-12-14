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

import type { IDrawingParam } from '@univerjs/core';
import { DrawingTypeEnum, LocaleService, LocaleType, Univer } from '@univerjs/core';
import { DrawingManagerService, IDrawingManagerService } from '@univerjs/drawing';
import { IRenderManagerService } from '@univerjs/engine-render';
import { Subject } from 'rxjs';
import locale from '../../../locale/en-US';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const unitId = 'drawing-transform-unit';
export const subUnitId = 'drawing-transform-subunit';

interface ITransformObject {
    oKey: string;
    left?: number;
    top?: number;
    width?: number;
    height?: number;
    angle?: number;
}

class TestTransformer {
    readonly changeStart$ = new Subject<{ objects: Map<string, ITransformObject> }>();
    readonly changing$ = new Subject<{ objects: Map<string, ITransformObject> }>();
    readonly changeEnd$ = new Subject<{ objects: Map<string, ITransformObject> }>();
    keepRatio = true;
    refreshCount = 0;
    notificationCount = 0;

    refreshControls() {
        this.refreshCount += 1;

        return {
            changeNotification: () => {
                this.notificationCount += 1;
            },
        };
    }
}

class TestScene {
    ancestorLeft = 0;
    ancestorTop = 0;

    constructor(private readonly _transformer: TestTransformer) {}

    getEngine() {
        return {
            activeScene: {
                width: 500,
                height: 400,
            },
        };
    }

    getObject() {
        return undefined;
    }

    getTransformerByCreate() {
        return this._transformer;
    }
}

class TestRenderManagerService {
    readonly transformer = new TestTransformer();
    readonly scene = new TestScene(this.transformer);

    getRenderUnitById() {
        return {
            scene: this.scene,
        };
    }
}

export function createDrawing(drawingId: string): IDrawingParam {
    return {
        unitId,
        subUnitId,
        drawingId,
        drawingType: DrawingTypeEnum.DRAWING_IMAGE,
        transform: {
            left: 10,
            top: 20,
            width: 100,
            height: 50,
            angle: 0,
        },
    };
}

export function getNumberInput(container: HTMLElement, index: number): HTMLInputElement {
    return container.querySelectorAll<HTMLInputElement>('[data-u-comp="input"] input')[index];
}

export function createDrawingTransformTestBed() {
    const univer = new Univer();
    const injector = univer.__getInjector();
    injector.add([IDrawingManagerService, { useClass: DrawingManagerService }]);
    injector.add([IRenderManagerService, { useClass: TestRenderManagerService as never }]);

    const localeService = injector.get(LocaleService);
    localeService.load({ [LocaleType.EN_US]: locale });
    localeService.setLocale(LocaleType.EN_US);
    localeService.setDirection('ltr');

    return {
        univer,
        drawingManagerService: injector.get(IDrawingManagerService) as DrawingManagerService,
        renderManagerService: injector.get(IRenderManagerService) as unknown as TestRenderManagerService,
    };
}
