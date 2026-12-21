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

import type { IDisposable, IDocDrawingBase } from '@univerjs/core';
import { Disposable, toDisposable } from '@univerjs/core';

export interface IDocDrawingGestureFlush {
    unitId: string;
    updateDrawingIds: ReadonlySet<string>;
    layoutDrawingIds: ReadonlySet<string>;
    forceRecreateMultiDrawings: boolean;
}

interface IDocDrawingUnitGestureState {
    epoch: number;
    activeDrawingIds: Set<string>;
    deferredUpdateIds: Set<string>;
    deferredLayoutIds: Set<string>;
    deferredForceRecreate: boolean;
    reconcilers: Set<(flush: IDocDrawingGestureFlush) => void>;
}

/**
 * Coordinates Docs drawing canvas sync paths while an interactive Transformer gesture
 * owns live scene geometry, buffering non-invalidating updates until gesture end.
 */
export class DocDrawingGestureCoordinator extends Disposable {
    private readonly _units = new Map<string, IDocDrawingUnitGestureState>();

    private _getOrCreateUnit(unitId: string): IDocDrawingUnitGestureState {
        let state = this._units.get(unitId);
        if (!state) {
            state = {
                epoch: 0,
                activeDrawingIds: new Set(),
                deferredUpdateIds: new Set(),
                deferredLayoutIds: new Set(),
                deferredForceRecreate: false,
                reconcilers: new Set(),
            };
            this._units.set(unitId, state);
        }
        return state;
    }

    beginGesture(unitId: string): void {
        if (this._disposed) {
            return;
        }
        const state = this._getOrCreateUnit(unitId);
        state.epoch++;
        state.activeDrawingIds.clear();
    }

    markDrawingActive(unitId: string, drawingId: string): void {
        if (this._disposed) {
            return;
        }
        this._getOrCreateUnit(unitId).activeDrawingIds.add(drawingId);
    }

    isGestureActive(unitId: string): boolean {
        const state = this._units.get(unitId);
        return state != null && state.activeDrawingIds.size > 0;
    }

    isDrawingActive(
        unitId: string,
        drawingId: string,
        drawings?: Record<string, Pick<IDocDrawingBase, 'groupId'>>
    ): boolean {
        const state = this._units.get(unitId);
        if (!state || state.activeDrawingIds.size === 0) {
            return false;
        }
        if (state.activeDrawingIds.has(drawingId)) {
            return true;
        }
        if (!drawings) {
            return false;
        }
        const visited = new Set<string>([drawingId]);
        let groupId = drawings[drawingId]?.groupId;
        while (groupId && !visited.has(groupId)) {
            if (state.activeDrawingIds.has(groupId)) {
                return true;
            }
            visited.add(groupId);
            groupId = drawings[groupId]?.groupId;
        }
        return false;
    }

    deferUpdate(unitId: string, drawingId: string): void {
        if (this._disposed) {
            return;
        }
        this._getOrCreateUnit(unitId).deferredUpdateIds.add(drawingId);
    }

    clearDeferredUpdate(unitId: string, drawingId: string): void {
        this._units.get(unitId)?.deferredUpdateIds.delete(drawingId);
    }

    deferLayout(unitId: string, drawingId: string, forceRecreate = false): void {
        if (this._disposed) {
            return;
        }
        const state = this._getOrCreateUnit(unitId);
        state.deferredLayoutIds.add(drawingId);
        if (forceRecreate) {
            state.deferredForceRecreate = true;
        }
    }

    clearDeferredLayout(unitId: string, drawingId: string): void {
        const state = this._units.get(unitId);
        if (!state) {
            return;
        }
        state.deferredLayoutIds.delete(drawingId);
        if (state.deferredLayoutIds.size === 0) {
            state.deferredForceRecreate = false;
        }
    }

    invalidateDrawings(unitId: string, drawingIds: Iterable<string>): void {
        const state = this._units.get(unitId);
        if (!state) {
            return;
        }
        for (const drawingId of drawingIds) {
            state.activeDrawingIds.delete(drawingId);
            state.deferredUpdateIds.delete(drawingId);
            state.deferredLayoutIds.delete(drawingId);
        }
        if (state.deferredLayoutIds.size === 0) {
            state.deferredForceRecreate = false;
        }
    }

    registerReconciler(unitId: string, reconciler: (flush: IDocDrawingGestureFlush) => void): IDisposable {
        const state = this._getOrCreateUnit(unitId);
        state.reconcilers.add(reconciler);
        return toDisposable(() => {
            state.reconcilers.delete(reconciler);
        });
    }

    endGesture(unitId: string): void {
        const state = this._units.get(unitId);
        if (!state) {
            return;
        }
        const flushEpoch = ++state.epoch;
        state.activeDrawingIds.clear();
        if (state.deferredUpdateIds.size === 0 && state.deferredLayoutIds.size === 0) {
            return;
        }
        queueMicrotask(() => {
            if (this._disposed) {
                return;
            }
            const current = this._units.get(unitId);
            if (!current || current.epoch !== flushEpoch || current.activeDrawingIds.size > 0) {
                return;
            }
            if (current.deferredUpdateIds.size === 0 && current.deferredLayoutIds.size === 0) {
                return;
            }
            const flush: IDocDrawingGestureFlush = {
                unitId,
                updateDrawingIds: new Set(current.deferredUpdateIds),
                layoutDrawingIds: new Set(current.deferredLayoutIds),
                forceRecreateMultiDrawings: current.deferredForceRecreate,
            };
            current.deferredUpdateIds.clear();
            current.deferredLayoutIds.clear();
            current.deferredForceRecreate = false;
            for (const reconciler of [...current.reconcilers]) {
                reconciler(flush);
            }
        });
    }

    clearUnit(unitId: string): void {
        const state = this._units.get(unitId);
        if (!state) {
            return;
        }
        state.epoch++;
        state.activeDrawingIds.clear();
        state.deferredUpdateIds.clear();
        state.deferredLayoutIds.clear();
        state.deferredForceRecreate = false;
        state.reconcilers.clear();
        this._units.delete(unitId);
    }

    override dispose(): void {
        for (const unitId of [...this._units.keys()]) {
            this.clearUnit(unitId);
        }
        super.dispose();
    }
}
