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

import type { IMutationInfo, IRange, Nullable } from '@univerjs/core';
import { Inject, RANGE_TYPE } from '@univerjs/core';
import type { ITableLayout } from './table-range-state';
import { TableManager } from '../models/table-manager';
import { applyLayoutStep, bindTableReference, captureTableLayout, projectTableReferenceEdits } from './table-range-state';

export const TABLE_RANGE_EDIT_INTERCEPT_ID = 'sheet.interceptor.table-range-edit';

export interface ITableRangeReference {
    tableId: string;
    subUnitId: string;
    range: IRange;
    headerVisible: boolean;
    hasHeader: boolean;
    dataEndRow: number;
    isFullWidth: boolean;
}

export interface ITableRangeChange {
    before: Nullable<IRange>;
    after: Nullable<IRange>;
    subUnitId: string;
    hasHeader?: boolean;
    previousHasHeader?: boolean;
    isFullWidth?: boolean;
    rowIndex?: number;
    columnIndex?: number;
}

export type ITableRangeEditStep =
    | { kind: 'insert' | 'remove'; axis: 'row' | 'column'; index: number; count: number }
    | { kind: 'resize'; newRange: IRange }
    | { kind: 'visibility'; showHeader?: boolean; showFooter?: boolean }
    | { kind: 'move'; toSubUnitId: string; toRange: IRange };

export interface ITableRangeCellMove {
    unitId: string;
    subUnitId: string;
    fromRange: IRange;
    toRange: IRange;
}

export interface ITableRangeEditEvent {
    tableId: string;
    /** Edit ID of the forward table mutation (reuses expansion.editId for auto-expansions). */
    editId?: string;
    /** Edit ID of the inverse table mutation when distinct from editId (omitted for auto-expansions). */
    undoEditId?: string;
    edits: readonly ITableRangeEditStep[];
}

export interface ITableRangeEditMutationGroup {
    editId?: string;
    redos: IMutationInfo[];
    undos: IMutationInfo[];
}

export interface ITableRangeEditBatch {
    unitId: string;
    subUnitId: string;
    events: readonly ITableRangeEditEvent[];
    /** Present only when the same Table command emits an effective MoveRangeMutation. */
    cellMove?: ITableRangeCellMove;
    /**
     * Ephemeral plan-time callback for multi-step commands (e.g. AutoFill) to interleave
     * consumer mutations per atomic editId without duplicating flat return values.
     * Consumers that emit via collectGroup must not also include those mutations in their flat return.
     */
    collectGroup?: (group: ITableRangeEditMutationGroup) => void;
}

export interface ITableRangeProjection {
    before: IRange;
    after: Nullable<IRange>;
    subUnitId: string;
    change: ITableRangeChange;
}

export interface ITableRangeTarget {
    unitId: string;
    subUnitId: string;
    range: IRange;
}

export interface ITableRangeMatch {
    event: ITableRangeEditEvent;
    projection: ITableRangeProjection;
}

export interface ITableRangeBatchStepProjection {
    events: readonly ITableRangeEditEvent[];
    cellMove?: ITableRangeCellMove;
    /** Indexed 1:1 with input references; undefined when that reference is not bound to an edited Table in this step. */
    matches: readonly (ITableRangeMatch | undefined)[];
}

export class TableRangeService {
    private readonly _excludedMoveTableCounts = new Map<string, number>();

    constructor(
        @Inject(TableManager) private readonly _tableManager: TableManager
    ) {}

    getTableRange(unitId: string, subUnitId: string, range: IRange): ITableRangeReference | undefined {
        const tables = this._tableManager.getTablesBySubunitId(unitId, subUnitId);
        for (const table of tables) {
            if (!table.hasDataRows()) continue;
            const matched = bindTableReference(captureTableLayout(table), table.getId(), range);
            if (matched) {
                return matched.reference;
            }
        }
        return undefined;
    }

    projectTableEdits(
        unitId: string,
        subUnitId: string,
        range: IRange,
        event: ITableRangeEditEvent
    ): ITableRangeProjection | undefined {
        const table = this._tableManager.getTableById(unitId, event.tableId);
        if (!table || table.getSubunitId() !== subUnitId || !table.hasDataRows()) {
            return undefined;
        }
        return projectTableReferenceEdits(captureTableLayout(table), event.tableId, range, event.edits);
    }

    projectBatchSteps(
        references: readonly ITableRangeTarget[],
        batch: ITableRangeEditBatch,
        mapNextReference?: (index: number, current: ITableRangeTarget, match: ITableRangeMatch) => ITableRangeTarget
    ): ITableRangeBatchStepProjection[] {
        if (!batch.events.length || !references.length) {
            return [];
        }

        const hasSequentialSameTable = batch.events.length > 1
            && new Set(batch.events.map((event) => event.tableId)).size < batch.events.length;
        if (!hasSequentialSameTable) {
            const matches = references.map((ref): ITableRangeMatch | undefined => {
                if (ref.unitId !== batch.unitId || ref.subUnitId !== batch.subUnitId) {
                    return undefined;
                }
                for (const event of batch.events) {
                    const projection = this.projectTableEdits(ref.unitId, ref.subUnitId, ref.range, event);
                    if (projection) {
                        return { event, projection };
                    }
                }
                return undefined;
            });
            return [{
                events: batch.events,
                ...(batch.cellMove ? { cellMove: batch.cellMove } : {}),
                matches,
            }];
        }

        return this._projectSequentialBatchSteps(references, batch, mapNextReference);
    }

    private _projectSequentialBatchSteps(
        references: readonly ITableRangeTarget[],
        batch: ITableRangeEditBatch,
        mapNextReference?: (index: number, current: ITableRangeTarget, match: ITableRangeMatch) => ITableRangeTarget
    ): ITableRangeBatchStepProjection[] {
        const layouts = new Map<string, ITableLayout | null>();
        const getLayout = (tableId: string): ITableLayout | null => {
            if (layouts.has(tableId)) {
                return layouts.get(tableId)!;
            }
            const table = this._tableManager.getTableById(batch.unitId, tableId);
            const layout = table && table.getSubunitId() === batch.subUnitId && table.hasDataRows()
                ? captureTableLayout(table)
                : null;
            layouts.set(tableId, layout);
            return layout;
        };

        const currentRefs = references.map((ref) => ({ ...ref, range: { ...ref.range } }));
        const invalidated = new Set<number>();
        const results: ITableRangeBatchStepProjection[] = [];

        for (const event of batch.events) {
            const layout = getLayout(event.tableId);
            const matches = currentRefs.map((ref, index): ITableRangeMatch | undefined => {
                if (invalidated.has(index) || !layout || ref.unitId !== batch.unitId || ref.subUnitId !== layout.subUnitId) {
                    return undefined;
                }
                const projection = projectTableReferenceEdits(layout, event.tableId, ref.range, event.edits);
                return projection ? { event, projection } : undefined;
            });
            results.push({
                events: [event],
                ...(batch.cellMove ? { cellMove: batch.cellMove } : {}),
                matches,
            });

            matches.forEach((match, index) => {
                if (!match) return;
                if (!match.projection.after) {
                    invalidated.add(index);
                    return;
                }
                currentRefs[index] = mapNextReference
                    ? mapNextReference(index, currentRefs[index], match)
                    : {
                        unitId: currentRefs[index].unitId,
                        subUnitId: match.projection.subUnitId,
                        range: { ...match.projection.after },
                    };
            });

            if (layout) {
                let nextLayout = layout;
                for (const step of event.edits) {
                    nextLayout = applyLayoutStep(nextLayout, step);
                }
                layouts.set(event.tableId, nextLayout);
            }
        }

        return results;
    }

    isAnyRangeExcludedFromMove(references: readonly ITableRangeTarget[]): boolean {
        if (!this._excludedMoveTableCounts.size) {
            return false;
        }
        for (const { unitId, subUnitId, range } of references) {
            if ((range.rangeType ?? RANGE_TYPE.NORMAL) !== RANGE_TYPE.NORMAL || range.startRow < 0 || range.startColumn < 0) {
                continue;
            }
            const tableRef = this.getTableRange(unitId, subUnitId, range);
            if (tableRef && this.isExcludedFromMove(tableRef.tableId)) {
                return true;
            }
        }
        return false;
    }

    withExcludedMoveTable<T>(tableId: string, fn: () => T): T {
        const previous = this._excludedMoveTableCounts.get(tableId) ?? 0;
        this._excludedMoveTableCounts.set(tableId, previous + 1);
        try {
            return fn();
        } finally {
            if (previous === 0) {
                this._excludedMoveTableCounts.delete(tableId);
            } else {
                this._excludedMoveTableCounts.set(tableId, previous);
            }
        }
    }

    isExcludedFromMove(tableId: string): boolean {
        return (this._excludedMoveTableCounts.get(tableId) ?? 0) > 0;
    }
}
