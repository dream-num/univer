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

import type { ICellDataForSheetInterceptor } from '@univerjs/core';
import { Disposable, Inject, InterceptorEffectEnum } from '@univerjs/core';
import { ConditionalFormattingInterceptorId, INTERCEPTOR_POINT, SheetInterceptorService } from '@univerjs/sheets';
import type { IConditionalFormattingCellData } from '../render/type';
import { DEFAULT_PADDING, DEFAULT_WIDTH } from '../base/const';
import { ConditionalFormattingService } from '../services/conditional-formatting.service';

export class ConditionalFormattingCellContentController extends Disposable {
    constructor(
        @Inject(SheetInterceptorService) sheetInterceptorService: SheetInterceptorService,
        @Inject(ConditionalFormattingService) conditionalFormattingService: ConditionalFormattingService
    ) {
        super();

        this.disposeWithMe(sheetInterceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            id: ConditionalFormattingInterceptorId,
            effect: InterceptorEffectEnum.Style,
            handler: (cell, context, next) => {
                const result = conditionalFormattingService.composeStyle(context.unitId, context.subUnitId, context.row, context.col);
                if (!result) {
                    return next(cell);
                }
                const styleMap = context.workbook.getStyles();
                const defaultStyle = (typeof cell?.s === 'string' ? styleMap.get(cell?.s) : cell?.s) || {};
                const cloneCell = (cell === context.rawData ? { ...context.rawData } : cell) as IConditionalFormattingCellData & ICellDataForSheetInterceptor;
                if (result.style) {
                    const activeStyle = {
                        ...defaultStyle,
                        ...result.style,
                    };
                    Object.assign(cloneCell, { s: activeStyle });
                }

                if (!cloneCell.fontRenderExtension) {
                    cloneCell.fontRenderExtension = {};
                    if (result.isShowValue !== undefined) {
                        cloneCell.fontRenderExtension.isSkip = !result.isShowValue;
                    }
                }
                if (result.dataBar) {
                    cloneCell.dataBar = result.dataBar;
                }
                if (result.iconSet) {
                    cloneCell.iconSet = result.iconSet;
                    cloneCell.fontRenderExtension.leftOffset = DEFAULT_PADDING + DEFAULT_WIDTH;
                }

                return next(cloneCell);
            },
            priority: 10,
        }));
    }
}
