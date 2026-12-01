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

import type { IUnitRange } from '@univerjs/core';
import { Injector } from '@univerjs/core';
import { describe, expect, it, onTestFinished } from 'vitest';
import { FormulaDependencyTree } from '../../engine/dependency/dependency-tree';
import {
    DependencyManagerBaseService,
    DependencyManagerService,
    IDependencyManagerService,
} from '../dependency-manager.service';

function createService(): IDependencyManagerService {
    const injector = new Injector([
        [IDependencyManagerService, { useClass: DependencyManagerService }],
    ]);
    onTestFinished(() => injector.dispose());
    return injector.get(IDependencyManagerService);
}

function createTree(range: IUnitRange): FormulaDependencyTree {
    const tree = new FormulaDependencyTree(0);
    tree.unitId = 'book';
    tree.subUnitId = 'source';
    tree.row = 0;
    tree.column = 0;
    tree.rangeList = [range];
    return tree;
}

describe('DependencyManagerService', () => {
    it('preserves the public base-service inheritance contract', () => {
        const injector = new Injector([
            [DependencyManagerBaseService, { useClass: DependencyManagerService }],
        ]);
        onTestFinished(() => injector.dispose());

        const service = injector.get(DependencyManagerBaseService);

        expect(service).toBeInstanceOf(DependencyManagerBaseService);
        expect(service).toBeInstanceOf(DependencyManagerService);
    });

    it('tracks and removes a formula through its referenced range', () => {
        const service = createService();
        const source: IUnitRange = {
            unitId: 'book',
            sheetId: 'source',
            range: {
                startRow: 0,
                endRow: 0,
                startColumn: 0,
                endColumn: 0,
            },
        };
        const index = service.addFormulaDependency('book', 'formula', 2, 3, createTree(source));

        expect(service.getFormulaDependency('book', 'formula', 2, 3)).toBe(index);
        expect(service.searchDependency([source])).toEqual(new Set([index]));

        service.removeFormulaDependency('book', 'formula', 2, 3);

        expect(service.getFormulaDependency('book', 'formula', 2, 3)).toBeUndefined();
        expect(service.searchDependency([source])).toEqual(new Set());
    });

    it('preserves other-formula offsets and clears only the requested sheet', () => {
        const service = createService();
        const source: IUnitRange = {
            unitId: 'book',
            sheetId: 'source',
            range: {
                startRow: 0,
                endRow: 1,
                startColumn: 0,
                endColumn: 1,
            },
        };
        const first = createTree(source);
        first.refOffsetX = 3;
        first.refOffsetY = 4;
        const firstIndex = service.addOtherFormulaDependency('book', 'sheet-1', 'formula-1', first);
        const secondIndex = service.addOtherFormulaDependency('book', 'sheet-2', 'formula-2', createTree(source));

        expect(service.getOtherFormulaDependency('book', 'sheet-1', 'formula-1')?.getValue(3, 4)).toBe(firstIndex);
        expect(service.getOtherFormulaDependencyAtOffset('book', 'sheet-1', 'formula-1', 3, 4)).toBe(firstIndex);

        service.clearOtherFormulaDependency('book', 'sheet-1');

        expect(service.getOtherFormulaDependency('book', 'sheet-1', 'formula-1')).toBeUndefined();
        expect(service.getOtherFormulaDependency('book', 'sheet-2', 'formula-2')?.getValue(0, 0)).toBe(secondIndex);
    });

    it('tracks feature dependencies and clears them by owner', () => {
        const service = createService();
        const source: IUnitRange = {
            unitId: 'book',
            sheetId: 'source',
            range: {
                startRow: 1,
                endRow: 2,
                startColumn: 1,
                endColumn: 2,
            },
        };
        const firstIndex = service.addFeatureFormulaDependency('book', 'sheet-1', 'feature-1', createTree(source));
        const secondIndex = service.addFeatureFormulaDependency('book', 'sheet-2', 'feature-2', createTree(source));

        expect(service.getFeatureFormulaDependency('book', 'sheet-1', 'feature-1')).toBe(firstIndex);
        expect(service.getFeatureFormulaDependency('book', 'sheet-2', 'feature-2')).toBe(secondIndex);

        service.clearFeatureFormulaDependency('book', 'sheet-1');

        expect(service.getFeatureFormulaDependency('book', 'sheet-1', 'feature-1')).toBeUndefined();
        expect(service.getFeatureFormulaDependency('book', 'sheet-2', 'feature-2')).toBe(secondIndex);
    });

    it('resets allocated ids and registered dependencies', () => {
        const service = createService();
        const source: IUnitRange = {
            unitId: 'book',
            sheetId: 'source',
            range: {
                startRow: 0,
                endRow: 0,
                startColumn: 0,
                endColumn: 0,
            },
        };

        expect(service.getLastTreeId()).toBe(0);
        expect(service.getLastTreeId()).toBe(1);
        service.addFormulaDependency('book', 'formula', 0, 0, createTree(source));

        service.reset();

        expect(service.getLastTreeId()).toBe(0);
        expect(service.getFormulaDependency('book', 'formula', 0, 0)).toBeUndefined();
    });
});
