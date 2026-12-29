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

import type { CanvasIconName } from '@univerjs/icons-svg';
import { drawCanvasIcon } from '@univerjs/icons-svg';
import type { UniverRenderingContext } from '../context';
import type { IShapeProps } from './shape';
import { Shape } from './shape';

interface ICanvasIconShapeProps extends Omit<IShapeProps, 'width' | 'height'> {
    size: number;
}

export class CanvasIconShape extends Shape<IShapeProps> {
    constructor(key: string, private readonly _icon: CanvasIconName, { size, ...props }: ICanvasIconShapeProps) {
        super(key, { ...props, width: size, height: size });
    }

    protected override _draw(ctx: UniverRenderingContext): void {
        drawCanvasIcon(ctx, this._icon, 0, 0, this.width, this.fill ? { black: this.fill } : undefined);
    }
}
