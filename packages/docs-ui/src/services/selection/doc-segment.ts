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

import type { DocumentDataModel } from '@univerjs/core';
import type {
    DocSkeletonManagerService,
    IDocSegmentContext,
    IDocSegmentState,
    IResolvedDocSegment,
} from '@univerjs/docs';
import type { IRenderContext } from '@univerjs/engine-render';
import type { Observable } from 'rxjs';
import { Disposable } from '@univerjs/core';
import {
    DOC_BODY_SEGMENT_STATE,
    DocSegmentKind,
    resolveDocSegmentContext,
    resolveHeaderFooterTarget,
} from '@univerjs/docs';
import { DocumentEditArea } from '@univerjs/engine-render';
import { BehaviorSubject } from 'rxjs';

export interface ISwitchDocSegmentOptions {
    /** Whether to clear selected drawings/objects when segment or edit area changes. Defaults to `true`. */
    clearTransformer?: boolean;
}

/**
 * Public view of the currently committed active document segment on canvas
 * (body, header, footer, or note) owned by `DocSelectionRenderService`.
 *
 * Exposes immutable state, derived segment-kind flags, and validated switch operations while
 * intentionally omitting the internal `commitResolved` entry so external callers cannot bypass
 * selection geometry preflight.
 */
export interface IDocSegment {
    readonly state: IDocSegmentState;
    readonly state$: Observable<IDocSegmentState>;
    readonly id: string;
    readonly kind: DocSegmentKind;
    readonly page: number;
    readonly editArea: DocumentEditArea;
    readonly isBody: boolean;
    readonly isHeader: boolean;
    readonly isFooter: boolean;
    readonly isHeaderFooter: boolean;
    readonly isNote: boolean;
    switchToBody(options?: ISwitchDocSegmentOptions): IDocSegmentState;
    switchToSegment(segmentId: string, pageIndex?: number, options?: ISwitchDocSegmentOptions): IDocSegmentState;
    switchToEditArea(editArea: DocumentEditArea, pageIndex: number, options?: ISwitchDocSegmentOptions): IDocSegmentState;
}

export interface IDocSegmentCompatAdapter {
    getCompatContext(): IDocSegmentContext;
    syncCompatFields(state: IDocSegmentState): boolean;
    emitCompatContext(state: IDocSegmentState): void;
    invalidatePendingSelection?(): void;
}

/**
 * Owns the currently committed active canvas segment (`id`, `kind`, zero-based physical `page`,
 * and `editArea`) for a document render unit.
 *
 * Responsibilities and invariants:
 * - Acts as the single atomic writer that keeps `IDocSegmentState`, `DocumentViewModel.editArea`
 *   (layout/canvas dimming projection), `scene` drawing transformer selection cleanup, and the
 *   legacy `segmentContext$` channel in lockstep without intermediate torn frames.
 * - Distinct from `DocSelectionManagerService` (logical text selection / input target) and
 *   `DocSelectionRenderService`'s `pendingSelection` (deferred selection waiting for async layout):
 *   operations with explicit text ranges should commit through `replaceDocRanges` after geometry
 *   preflight rather than calling `switchTo*` directly; `switchTo*` is intended for pointer/drawing
 *   interactions and explicit body exits.
 * - Reads `context.unit.getSnapshot()` dynamically on each switch so reusable editors that swap
 *   document models never observe stale snapshots.
 */
export class DocSegment extends Disposable implements IDocSegment {
    private _state: IDocSegmentState = DOC_BODY_SEGMENT_STATE;
    private readonly _state$ = new BehaviorSubject<IDocSegmentState>(DOC_BODY_SEGMENT_STATE);
    readonly state$ = this._state$.asObservable();
    private _isDisposed = false;
    private _commitVersion = 0;

    constructor(
        private readonly _context: Pick<IRenderContext<DocumentDataModel>, 'unit' | 'scene'>,
        private readonly _skeletonProvider: Pick<DocSkeletonManagerService, 'getSkeleton' | 'getViewModel'>,
        private readonly _compatAdapter?: IDocSegmentCompatAdapter
    ) {
        super();
    }

    get state(): IDocSegmentState {
        return this._state;
    }

    get id(): string {
        return this._state.id;
    }

    get kind(): DocSegmentKind {
        return this._state.kind;
    }

    get page(): number {
        return this._state.page;
    }

    get editArea(): DocumentEditArea {
        return this._state.editArea;
    }

    get isBody(): boolean {
        return this._state.kind === DocSegmentKind.BODY;
    }

    get isHeader(): boolean {
        return this._state.kind === DocSegmentKind.HEADER;
    }

    get isFooter(): boolean {
        return this._state.kind === DocSegmentKind.FOOTER;
    }

    get isHeaderFooter(): boolean {
        return this._state.kind === DocSegmentKind.HEADER || this._state.kind === DocSegmentKind.FOOTER;
    }

    get isNote(): boolean {
        return this._state.kind === DocSegmentKind.NOTE;
    }

    switchToBody(options?: ISwitchDocSegmentOptions): IDocSegmentState {
        if (!this._isDisposed) {
            this._compatAdapter?.invalidatePendingSelection?.();
        }
        return this._commit(DOC_BODY_SEGMENT_STATE, options).state;
    }

    switchToSegment(segmentId: string, pageIndex?: number, options?: ISwitchDocSegmentOptions): IDocSegmentState {
        if (!segmentId) {
            return this.switchToBody(options);
        }

        const snapshot = this._context.unit?.getSnapshot();
        if (snapshot == null) {
            return this._state;
        }
        if (!this._isDisposed) {
            this._compatAdapter?.invalidatePendingSelection?.();
        }
        const skeleton = typeof this._skeletonProvider.getSkeleton === 'function'
            ? this._skeletonProvider.getSkeleton()
            : null;
        const current = this._compatAdapter?.getCompatContext() ?? {
            segmentId: this._state.id,
            segmentPage: this._state.page,
        };
        const resolved = resolveDocSegmentContext(snapshot, skeleton, current, {
            segmentId,
            segmentPage: pageIndex,
        });
        return this._commitResolved(resolved, options).state;
    }

    switchToEditArea(editArea: DocumentEditArea, pageIndex: number, options?: ISwitchDocSegmentOptions): IDocSegmentState {
        if (editArea === DocumentEditArea.BODY) {
            return this.switchToBody(options);
        }

        const snapshot = this._context.unit?.getSnapshot();
        if (snapshot == null) {
            return this._state;
        }
        const skeleton = typeof this._skeletonProvider.getSkeleton === 'function'
            ? this._skeletonProvider.getSkeleton()
            : null;
        const pages = typeof skeleton?.getSkeletonData === 'function' ? skeleton.getSkeletonData()?.pages : undefined;
        const page = pages != null && pageIndex >= 0 && pageIndex < pages.length ? pages[pageIndex] : undefined;
        const { headerFooterId } = resolveHeaderFooterTarget(snapshot, editArea, pageIndex, page);
        if (!headerFooterId) {
            return this._state;
        }

        return this.switchToSegment(headerFooterId, pageIndex, options);
    }

    /**
     * Internal commit entry used exclusively by `DocSelectionRenderService.replaceDocRanges`
     * after geometry preflight succeeds. Intentionally omitted from the public `IDocSegment` interface.
     * Returns `false` when disposed or superseded by a synchronous re-entrant segment transition.
     */
    commitResolved(resolved: IResolvedDocSegment, options?: ISwitchDocSegmentOptions): boolean {
        return this._commitResolved(resolved, options).committed;
    }

    private _commitResolved(
        resolved: IResolvedDocSegment,
        options?: ISwitchDocSegmentOptions
    ): { state: IDocSegmentState; committed: boolean } {
        if (!resolved.segmentId) {
            return this._commit(DOC_BODY_SEGMENT_STATE, options);
        }

        return this._commit({
            id: resolved.segmentId,
            kind: resolved.kind,
            page: resolved.segmentPage,
            editArea: resolved.editArea,
        }, options);
    }

    // eslint-disable-next-line complexity -- cohesive atomic segment commit across state, viewModel, transformer, and compat observables
    private _commit(
        next: IDocSegmentState,
        options?: ISwitchDocSegmentOptions
    ): { state: IDocSegmentState; committed: boolean } {
        if (this._isDisposed) {
            return { state: this._state, committed: false };
        }

        const prev = this._state;
        const viewModel = typeof this._skeletonProvider.getViewModel === 'function'
            ? this._skeletonProvider.getViewModel()
            : undefined;
        const viewModelEditAreaChanged = viewModel != null && viewModel.getEditArea() !== next.editArea;
        const stateChanged = prev.id !== next.id ||
            prev.kind !== next.kind ||
            prev.page !== next.page ||
            prev.editArea !== next.editArea;
        const compat = this._compatAdapter?.getCompatContext();
        const compatDiverged = compat != null && (compat.segmentId !== next.id || compat.segmentPage !== next.page);

        if (!stateChanged && !viewModelEditAreaChanged && !compatDiverged) {
            return { state: prev, committed: true };
        }

        const nextState = stateChanged
            ? (next === DOC_BODY_SEGMENT_STATE ? DOC_BODY_SEGMENT_STATE : Object.freeze({ ...next }))
            : prev;
        const segmentChanged = prev.id !== nextState.id || (compat != null && compat.segmentId !== nextState.id);
        const editAreaChanged = prev.editArea !== nextState.editArea || viewModelEditAreaChanged;

        const version = ++this._commitVersion;

        // Update state and compat coordinates before side effects so every subscriber sees a consistent frame.
        this._state = nextState;
        const compatChanged = this._compatAdapter?.syncCompatFields(nextState) ?? false;

        if ((segmentChanged || editAreaChanged) && options?.clearTransformer !== false) {
            this._context.scene?.getTransformer?.()?.clearSelectedObjects?.();
            if (this._isDisposed || this._commitVersion !== version) {
                return { state: this._state, committed: false };
            }
        }
        if (viewModelEditAreaChanged) {
            viewModel.setEditArea(nextState.editArea);
            if (this._isDisposed || this._commitVersion !== version) {
                return { state: this._state, committed: false };
            }
        }
        if (compatChanged) {
            this._compatAdapter?.emitCompatContext(nextState);
            if (this._isDisposed || this._commitVersion !== version) {
                return { state: this._state, committed: false };
            }
        }
        if (stateChanged) {
            this._state$.next(nextState);
            if (this._isDisposed || this._commitVersion !== version) {
                return { state: this._state, committed: false };
            }
        }

        return { state: this._state, committed: true };
    }

    override dispose(): void {
        if (this._isDisposed) {
            return;
        }
        this._isDisposed = true;
        super.dispose();
        this._state$.complete();
    }
}
