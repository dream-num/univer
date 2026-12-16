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

import { Injector } from '@univerjs/core';
import { ExclusiveRangeService, IExclusiveRangeService } from '@univerjs/sheets';
import { describe, expect, it, onTestFinished } from 'vitest';
import type { FormulaReferenceExpressionResult } from '../formula-reference-expression.service';
import { waitForFormulaReferenceExpression } from '../../views/formula-editor/utils/formula-reference-expression';
import { FormulaReferenceExpressionService } from '../formula-reference-expression.service';

const point = {
    sourceUnitId: 'book',
    sourceSheetId: 'input',
    unitId: 'book',
    sheetId: 'report',
    range: { startRow: 4, endRow: 4, startColumn: 3, endColumn: 3 },
};

function createService() {
    const injector = new Injector();
    onTestFinished(() => injector.dispose());
    injector.add([IExclusiveRangeService, { useClass: ExclusiveRangeService }]);
    injector.add([FormulaReferenceExpressionService]);
    const ranges = injector.get(IExclusiveRangeService);
    ranges.addExclusiveRange('book', 'report', 'feature', [{ groupId: 'pivot', range: point.range }]);
    return { service: injector.get(FormulaReferenceExpressionService), ranges };
}

describe('optional formula expression producers', () => {
    it.each(['unregister', 'dispose'])('cannot insert a ready expression after %s before pointer-up', (action) => {
        const { service } = createService();
        let draft = '=';
        const registration = service.register('feature', () => ({ status: 'generated', expression: 'READ($A$1)' }));
        const request = waitForFormulaReferenceExpression(service.resolve(point), (result) => {
            if (result?.status === 'generated') draft += result.expression;
        });
        const subscription = service.invalidated$.subscribe(() => request.cancel());
        try {
            if (action === 'dispose') {
                service.dispose();
            } else {
                registration.dispose();
                service.register('feature', () => ({ status: 'generated', expression: 'READ($B$2)' }));
            }
            request.finish();
            expect(draft).toBe('=');
        } finally { subscription.unsubscribe(); }
    });

    it('keeps ordinary references when disabled, outside the feature, in a range, or on a declined header', () => {
        const { service } = createService();
        expect(service.resolve(point)).toBeUndefined();
        const registration = service.register('feature', (_, id) => ({ status: 'generated', expression: `READ("${id}",$A$1)` }));
        expect(service.resolve(point)).toEqual({ status: 'generated', expression: 'READ("pivot",$A$1)' });
        expect(service.resolve({ ...point, sheetId: 'input' })).toBeUndefined();
        expect(service.resolve({ ...point, range: { ...point.range, endRow: 5 } })).toBeUndefined();
        registration.dispose();
        service.register('feature', () => undefined);
        expect(service.resolve(point)).toBeUndefined();
    });

    it('does not silently fall back after failed metadata or ambiguous report ownership', async () => {
        const { service, ranges } = createService();
        const registration = service.register('feature', () => {
            throw new Error('unavailable');
        });
        expect(service.resolve(point)).toEqual({ status: 'unavailable' });
        registration.dispose();
        const asyncRegistration = service.register('feature', () => Promise.reject(new Error('transport')));
        await expect(service.resolve(point)).resolves.toEqual({ status: 'unavailable' });
        asyncRegistration.dispose();
        service.register('feature', () => ({ status: 'generated', expression: 'READ($A$1)' }));
        ranges.addExclusiveRange('book', 'report', 'feature', [{ groupId: 'other-pivot', range: point.range }]);
        expect(service.resolve(point)).toEqual({ status: 'unavailable' });
    });

    it.each(['=READ($A$1)', 'READ(\n$A$1)', ''])('rejects a malformed provider fragment: %s', (expression) => {
        const { service } = createService();
        service.register('feature', () => ({ status: 'generated', expression }));
        expect(service.resolve(point)).toEqual({ status: 'unavailable' });
    });

    it.each(['unregister', 'dispose'])('cannot apply a pending response after %s, even if the callback is registered again', async (action) => {
        const { service } = createService();
        let complete!: (result: FormulaReferenceExpressionResult) => void;
        const callback = () => new Promise<FormulaReferenceExpressionResult>((resolve) => {
            complete = resolve;
        });
        const registration = service.register('feature', callback);
        const response = service.resolve(point);
        if (action === 'dispose') {
            service.dispose();
        } else {
            registration.dispose();
            service.register('feature', callback);
        }
        complete({ status: 'generated', expression: 'READ($A$1)' });
        await expect(response).resolves.toEqual({ status: 'unavailable' });
    });
});
