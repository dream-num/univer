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

import type { JSONXActions, Nullable } from '@univerjs/core';
import type { ITextRangeWithStyle } from '@univerjs/engine-render';
import { RxDisposable } from '@univerjs/core';
import { BehaviorSubject, Subject } from 'rxjs';

export type HistoryCreatedSdtLock = 'sdtLocked' | 'sdtContentLocked';

export interface IHistoryCreatedSdtLock {
    segmentId: string;
    rangeId: string;
    lock: HistoryCreatedSdtLock;
}

interface IDocChangeState {
    layoutState?: unknown;
    /** Local undo provenance for wrapper-locked SDTs introduced by this edit; never emitted to collaboration. */
    createdLockedSdts?: IHistoryCreatedSdtLock[];
    actions: JSONXActions;
    textRanges: Nullable<ITextRangeWithStyle[]>;
    options?: { [key: string]: boolean };
    isEditing?: boolean;
    noNeedSetTextRange?: boolean;
}

export interface IDocStateChangeParams {
    commandId: string;
    unitId: string;
    trigger: Nullable<string>;
    redoState: IDocChangeState;
    undoState: IDocChangeState;
    /**
     * Tri-state segment ownership carried into history grouping and replay:
     * `''` = main body, non-empty string = header/footer/note, `undefined` = document-level or multi-segment edit.
     * Must stay `undefined` (never normalized to `''`) so undo/redo payloads and debounce boundaries stay accurate.
     */
    segmentId?: string;
    noHistory?: boolean;
    skipHistory?: boolean;
    debounce?: boolean;
}

export interface IDocStateChangeInfo extends IDocStateChangeParams {
    isCompositionEnd?: boolean;
    isSync?: boolean;
    syncer?: string;
}

export class DocStateEmitService extends RxDisposable {
    private readonly _docStateChangeParams$ = new BehaviorSubject<Nullable<IDocStateChangeInfo>>(null);
    readonly docStateChangeParams$ = this._docStateChangeParams$.asObservable();

    private readonly _selectionUpdate$ = new Subject<{
        unitId: string;
        textRanges: ITextRangeWithStyle[];
        isEditing: boolean;
        options?: Record<string, boolean>;
    }>();

    readonly selectionUpdate$ = this._selectionUpdate$.asObservable();

    constructor() {
        super();
    }

    emitStateChangeInfo(params: IDocStateChangeInfo) {
        this._docStateChangeParams$.next(params);
    }

    // Selection events carry transient options and are independent of history-only IME finalization.
    emitSelectionUpdate(unitId: string, textRanges: ITextRangeWithStyle[], isEditing: boolean, options?: Record<string, boolean>) {
        this._selectionUpdate$.next({ unitId, textRanges, isEditing, options });
    }

    override dispose(): void {
        super.dispose();

        this._selectionUpdate$.complete();
        this._docStateChangeParams$.complete();
    }
}
