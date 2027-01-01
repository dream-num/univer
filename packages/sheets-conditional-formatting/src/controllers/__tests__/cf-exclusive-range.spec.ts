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

// @vitest-environment node

import { CellValueType, InterceptorEffectEnum } from '@univerjs/core';
import { IExclusiveRangeService, INTERCEPTOR_POINT, SheetInterceptorService } from '@univerjs/sheets';
import { describe, expect, it, vi } from 'vitest';
import { CFValueType } from '../../base/const';
import { createHeadlessCfTestBed } from './create-headless-cf-test-bed';

describe('Conditional formatting over exclusive-range virtual cell values', () => {
    it('evaluates colorScale over virtual CELL_CONTENT values in an exclusive range and invalidates on exclusiveRangesChange$', async () => {
        const { univer, injector, workbook, active } = createHeadlessCfTestBed();
        try {
            const unitId = workbook.getId();
            const subUnitId = active.getSheetId();
            const exclusiveRangeService = injector.get(IExclusiveRangeService);
            const sheetInterceptorService = injector.get(SheetInterceptorService);

            // Simulate an orthogonal virtual-layer feature (e.g. PivotTable):
            // cellData stays empty, values are served via Value-effect CELL_CONTENT interceptor.
            let virtualRowValues: Record<number, number> = { 0: 10, 1: 100 };
            sheetInterceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
                priority: 200,
                effect: InterceptorEffectEnum.Value | InterceptorEffectEnum.Style,
                handler: (cell, context, next) => {
                    if (context.row === 0 && virtualRowValues[context.col] !== undefined) {
                        return next({ ...cell, v: virtualRowValues[context.col], t: CellValueType.NUMBER });
                    }
                    return next(cell);
                },
            });

            const exRange = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
            exclusiveRangeService.addExclusiveRange(unitId, subUnitId, 'virtual-feature', [
                { groupId: 'g1', range: exRange },
            ]);

            const rule = active
                .newConditionalFormattingRule()
                .setColorScale([
                    { index: 0, color: '#00FF00', value: { type: CFValueType.min } },
                    { index: 1, color: '#FF0000', value: { type: CFValueType.max } },
                ])
                .setRanges([exRange])
                .build();
            active.addConditionalFormattingRule(rule);

            // A1 (10 = min) -> green; B1 (100 = max) -> red
            await vi.waitFor(() => {
                expect(active.getRange('A1').getBackground()).toBe('rgb(0,255,0)');
                expect(active.getRange('B1').getBackground()).toBe('rgb(255,0,0)');
            });

            // Swap virtual values and emit exclusiveRangesChange$ via addExclusiveRange
            virtualRowValues = { 0: 200, 1: 5 };
            exclusiveRangeService.clearExclusiveRangesByGroupId(unitId, subUnitId, 'virtual-feature', 'g1');
            exclusiveRangeService.addExclusiveRange(unitId, subUnitId, 'virtual-feature', [
                { groupId: 'g1', range: exRange },
            ]);

            // A1 (200 = max) -> red; B1 (5 = min) -> green
            await vi.waitFor(() => {
                expect(active.getRange('A1').getBackground()).toBe('rgb(255,0,0)');
                expect(active.getRange('B1').getBackground()).toBe('rgb(0,255,0)');
            });
        } finally {
            univer.dispose();
        }
    });

    it('keeps O(1) getCellRaw fast path without calling filtered interceptors when no exclusive range exists', async () => {
        const { univer, active } = createHeadlessCfTestBed();
        try {
            const ws = active.getSheet();
            const spy = vi.spyOn(ws, 'getCellWithFilteredInterceptors');
            active.getRange('A1:B1').setValues([[1, 10]]);

            const rule = active
                .newConditionalFormattingRule()
                .setColorScale([
                    { index: 0, color: '#00FF00', value: { type: CFValueType.min } },
                    { index: 1, color: '#FF0000', value: { type: CFValueType.max } },
                ])
                .setRanges([{ startRow: 0, endRow: 0, startColumn: 0, endColumn: 2 }])
                .build();
            active.addConditionalFormattingRule(rule);

            await vi.waitFor(() => {
                expect(active.getRange('A1').getBackground()).toBe('rgb(0,255,0)');
                expect(active.getRange('B1').getBackground()).toBe('rgb(255,0,0)');
            });
            // Even with empty cell C1 in the rule range, virtual interceptors are never invoked on ordinary sheets.
            expect(spy).not.toHaveBeenCalled();
        } finally {
            univer.dispose();
        }
    });

    it('skips displayOnly interceptors (such as numfmt formatting) so numeric colorScale evaluates semantic values', async () => {
        const { univer, injector, workbook, active } = createHeadlessCfTestBed();
        try {
            const unitId = workbook.getId();
            const subUnitId = active.getSheetId();
            const exclusiveRangeService = injector.get(IExclusiveRangeService);
            const sheetInterceptorService = injector.get(SheetInterceptorService);

            const virtualRowValues: Record<number, number> = { 0: 10, 1: 1234.5 };
            sheetInterceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
                priority: 200,
                effect: InterceptorEffectEnum.Value | InterceptorEffectEnum.Style,
                handler: (cell, context, next) => {
                    if (context.row === 0 && virtualRowValues[context.col] !== undefined) {
                        return next({ ...cell, v: virtualRowValues[context.col], t: CellValueType.NUMBER });
                    }
                    return next(cell);
                },
            });

            // Simulate @univerjs/sheets-numfmt displayOnly interceptor converting numbers into formatted strings.
            sheetInterceptorService.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
                priority: 100,
                displayOnly: true,
                effect: InterceptorEffectEnum.Value | InterceptorEffectEnum.Style,
                handler: (cell, _context, next) => {
                    if (cell && typeof cell.v === 'number') {
                        return next({ ...cell, v: cell.v.toLocaleString('en-US', { minimumFractionDigits: 2 }) });
                    }
                    return next(cell);
                },
            });

            const exRange = { startRow: 0, endRow: 0, startColumn: 0, endColumn: 1 };
            exclusiveRangeService.addExclusiveRange(unitId, subUnitId, 'virtual-feature', [
                { groupId: 'g1', range: exRange },
            ]);

            const rule = active
                .newConditionalFormattingRule()
                .setColorScale([
                    { index: 0, color: '#00FF00', value: { type: CFValueType.min } },
                    { index: 1, color: '#FF0000', value: { type: CFValueType.max } },
                ])
                .setRanges([exRange])
                .build();
            active.addConditionalFormattingRule(rule);

            // Without displayOnly filtering, "1,234.50" would become NaN and break colorScale.
            await vi.waitFor(() => {
                expect(active.getRange('A1').getBackground()).toBe('rgb(0,255,0)');
                expect(active.getRange('B1').getBackground()).toBe('rgb(255,0,0)');
            });
        } finally {
            univer.dispose();
        }
    });
});
