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

import type { SpreadsheetSkeleton } from '@univerjs/engine-render';
import { JSON1, Tools, UniverError, UniverErrorCode } from '@univerjs/core';
import type { ISetDrawingApplyMutationParams } from '../commands/mutations/set-drawing-apply.mutation';
import type { ISheetDrawing } from './sheet-drawing.service';
import {
    getLegacySheetDrawingPosition,
    isCellAnchoredSheetDrawing,
    normalizeSheetDrawing,
    refreshSheetDrawingPlacement,
} from './sheet-drawing-placement';

function isLegacyDrawing(value: JSON1.Doc | undefined): boolean {
    return value !== undefined && value !== null && typeof value === 'object' && 'sheetTransform' in value;
}

function hasLegacyDrawingInInsert(value: JSON1.Doc, path: JSON1.Path): boolean {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    if (path.length === 4) return path[2] === 'data' && isLegacyDrawing(value);
    if (path.length === 3) return path[2] === 'data' && Object.values(value).some(isLegacyDrawing);
    if (path.length === 2) {
        return value.data !== undefined && hasLegacyDrawingInInsert(value.data, [...path, 'data']);
    }
    return Object.entries(value).some(([key, child]) => hasLegacyDrawingInInsert(child, [...path, key]));
}

/** Only snapshot replay may apply updates authored against the old drawing format. */
export function assertCurrentSheetDrawingEdit({ op, reference }: Pick<ISetDrawingApplyMutationParams, 'op' | 'reference'>): void {
    if (reference?.legacyPositionDrawingIds !== undefined) {
        throw new UniverError(UniverErrorCode.INVALID_DRAWING, 'Live sheet drawing edits require the current anchor format.');
    }
    const cursor = JSON1.type.readCursor(op);
    cursor.traverse(null, (component) => {
        const path = cursor.getPath();
        if ((path[2] === 'data' && path[4] === 'sheetTransform')
            || (path.length <= 4 && component.i !== undefined && hasLegacyDrawingInInsert(component.i, path))) {
            throw new UniverError(UniverErrorCode.INVALID_DRAWING, 'Live sheet drawing edits require the current anchor format.');
        }
    });
}

/** One component of a drawing's edit; `path` is relative to the drawing, so `path[0]` is the field. */
type DrawingEditEntry = [path: JSON1.Path, component: JSON1.JSONOpComponent];
type DrawingEdit = DrawingEditEntry[];

/** Read only from `transform` in the current model; old clients also wrote them on the position fields. */
const ORIENTATION_FIELDS: ReadonlySet<string> = new Set(['angle', 'flipX', 'flipY', 'skewX', 'skewY']);

const isInsertOnly = (component: JSON1.JSONOpComponent) => component.i !== undefined && component.r === undefined;
const isRemoveOnly = (component: JSON1.JSONOpComponent) => component.r !== undefined && component.i === undefined;
const asReplace = (component: JSON1.JSONOpComponent): JSON1.JSONOpComponent => ({ ...component, r: true });

/** The whole `field`, e.g. `['axisAlignSheetTransform']`. */
const isWholeField = (path: JSON1.Path, field: string) => path.length === 1 && path[0] === field;
/** `field.angle`, `field.flipX`, ... */
const isOrientationOn = (path: JSON1.Path, field: string) =>
    path.length === 2 && path[0] === field && ORIENTATION_FIELDS.has(path[1] as string);
const editsField = (edit: DrawingEdit, field: string) => edit.some(([path]) => path[0] === field);
const isGroupingDrawingEdit = (edit: DrawingEdit) =>
    edit.some(([path, component]) => path[0] === 'groupId' && component.i !== undefined);

type ReconcileAction = 'keep' | 'replace' | 'drop';

/**
 * Shared keep/replace/drop decision for values snapshot loading fills in
 * (`reconcileWithLoadedValues`), reused by the fast-path scan so both paths
 * cannot drift.
 */
function getReconcileAction(
    path: JSON1.Path,
    component: JSON1.JSONOpComponent,
    getCurrent: () => ISheetDrawing | undefined,
    preserveWholeAxisRemoval = false
): ReconcileAction {
    const wholeAxisAlign = isWholeField(path, 'axisAlignSheetTransform');
    if (!wholeAxisAlign && !isOrientationOn(path, 'transform')) return 'keep';
    if (isInsertOnly(component)) return valueAt(getCurrent(), path) !== undefined ? 'replace' : 'keep';
    if (isRemoveOnly(component)) {
        return (!preserveWholeAxisRemoval && wholeAxisAlign) || valueAt(getCurrent(), path) === undefined ? 'drop' : 'keep';
    }
    return 'keep';
}

/**
 * Exact predicate matching every edit component that `translateHistoricalDrawingEdit`
 * would drop, rewrite, or reject. Modern edits (leaf anchor updates, orientation
 * replacements, inserts/removes, order moves) return false so the caller skips
 * allocating cursors and rebuilding the JSON1 tree.
 */
function entryNeedsHistoricalNormalization(
    path: JSON1.Path,
    component: JSON1.JSONOpComponent,
    unitId: string,
    subUnitId: string,
    getDrawing: (drawingId: string) => ISheetDrawing | undefined
): boolean {
    if (path.length <= 4) {
        return component.i !== undefined && hasLegacyDrawingInInsert(component.i, path);
    }

    const drawingId = getDrawingId(path, unitId, subUnitId);
    if (drawingId === undefined) return false;

    const field = path[4];
    if (field === 'sheetTransform') return true;
    if (field === 'axisAlignSheetTransform' && path.length === 6 && ORIENTATION_FIELDS.has(path[5] as string)) return true;
    if (field !== 'axisAlignSheetTransform' && field !== 'transform') return false;
    if (path.length > 6 || (!isInsertOnly(component) && !isRemoveOnly(component))) return false;

    return getReconcileAction(path.slice(4), component, () => getDrawing(drawingId)) !== 'keep';
}

function hasComponentNeedingNormalization(
    cursor: JSON1.ReadCursor,
    unitId: string,
    subUnitId: string,
    getDrawing: (drawingId: string) => ISheetDrawing | undefined
): boolean {
    const component = cursor.getComponent();
    if (component && entryNeedsHistoricalNormalization(cursor.getPath(), component, unitId, subUnitId, getDrawing)) {
        return true;
    }
    if (!cursor.descendFirst()) return false;
    do {
        if (hasComponentNeedingNormalization(cursor, unitId, subUnitId, getDrawing)) {
            cursor.ascend();
            return true;
        }
    } while (cursor.nextSibling());
    cursor.ascend();
    return false;
}

/**
 * Translate drawing edits in persisted history or legacy live mutations written by older clients.
 * Ops where no component matches `entryNeedsHistoricalNormalization` are returned
 * unchanged without rebuilding the op tree; see `translateHistoricalDrawingEdit` for the rest.
 */
export function normalizeHistoricalSheetDrawingEdit(
    op: JSON1.JSONOp,
    unitId: string,
    subUnitId: string,
    getDrawing: (drawingId: string) => ISheetDrawing | undefined,
    getSkeleton: () => SpreadsheetSkeleton | undefined
): JSON1.JSONOp {
    if (op === null) return op;
    JSON1.type.checkValidOp(op);

    if (!hasComponentNeedingNormalization(JSON1.type.readCursor(op), unitId, subUnitId, getDrawing)) return op;

    const result = JSON1.type.writeCursor();
    const edits = new Map<string, DrawingEdit>();
    const cursor = JSON1.type.readCursor(op);
    cursor.traverse(null, (component) => {
        const path = cursor.getPath();
        const nextComponent = path.length <= 4 && component.i !== undefined && hasLegacyDrawingInInsert(component.i, path)
            ? { ...component, i: Tools.deepClone(component.i) }
            : component;
        const drawingId = getDrawingId(path, unitId, subUnitId);
        if (drawingId === undefined) {
            result.mergeTree([...path, nextComponent]);
            return;
        }
        const edit = edits.get(drawingId) ?? [];
        edit.push([path.slice(4), nextComponent]);
        edits.set(drawingId, edit);
    });

    for (const [drawingId, edit] of edits) {
        for (const [path, component] of translateHistoricalDrawingEdit(edit, getDrawing(drawingId), getSkeleton)) {
            result.mergeTree([unitId, subUnitId, 'data', drawingId, ...path, component]);
        }
    }
    return result.get();
}

/**
 * 1. Drop `angle/flipX/flipY/skewX/skewY` on the position fields.
 * 2. Reconcile the edit with values loading filled in (`reconcileWithLoadedValues`).
 * 3. Pick the position field the edit was authored against:
 *    - `axisAlignSheetTransform` (clients from v0.15.5): it is authoritative,
 *      and `sheetTransform` is dropped.
 *    - `sheetTransform` only (clients up to v0.15.4): apply the edit to a view
 *      of the current drawing and replace the drawing with the result.
 *    - Neither: apply the edit as it is.
 */
function translateHistoricalDrawingEdit(
    edit: DrawingEdit,
    current: ISheetDrawing | undefined,
    getSkeleton: () => SpreadsheetSkeleton | undefined
): DrawingEdit {
    const preserveWholeAxisRemoval = isGroupingDrawingEdit(edit);
    const cleaned = edit
        .filter(([path]) => !isOrientationOn(path, 'sheetTransform') && !isOrientationOn(path, 'axisAlignSheetTransform'))
        .flatMap((entry) => reconcileWithLoadedValues(entry, current, preserveWholeAxisRemoval));

    if (editsField(cleaned, 'axisAlignSheetTransform')) {
        return cleaned.filter(([path]) => path[0] !== 'sheetTransform');
    }
    if (editsField(cleaned, 'sheetTransform')) {
        if (!current) throw new UniverError(UniverErrorCode.INVALID_DRAWING, 'Missing drawing for legacy placement edit.');
        return [[[], { r: true, i: applySheetTransformEdit(current, cleaned, getSkeleton()) as unknown as JSON1.Doc }]];
    }
    return cleaned;
}

/**
 * Loading a drawing fills in values old clients never had:
 * `axisAlignSheetTransform` is derived for drawings created before v0.15.5,
 * and `angle/flipX/flipY/skewX/skewY` are copied from the position fields into
 * `transform` (`getSheetDrawingTransformWithOrientation`), as for images
 * imported from XLSX. Old edits therefore insert those values without `r`, or
 * remove them where loading never filled them in:
 *
 * | Target                        | Insert only, value loaded | Remove only                    |
 * | ----------------------------- | ------------------------- | ------------------------------ |
 * | whole axisAlignSheetTransform | replace                   | drop                           |
 * | angle/flipX/... on transform  | replace                   | drop when the value is missing |
 *
 * The whole-field cases come from clients up to v1.0.0-alpha.2, which replaced
 * whole fields: the first edit of a pre-v0.15.5 drawing inserts
 * `axisAlignSheetTransform`, and its undo from `invertWithDoc` removes it while
 * restoring `sheetTransform`, from which the anchor is derived again.
 */
function reconcileWithLoadedValues(
    entry: DrawingEditEntry,
    current: ISheetDrawing | undefined,
    preserveWholeAxisRemoval: boolean
): DrawingEdit {
    const [path, component] = entry;
    const action = getReconcileAction(path, component, () => current, preserveWholeAxisRemoval);
    if (action === 'replace') return [[path, asReplace(component)]];
    if (action === 'drop') return [];
    return [entry];
}

/** Apply an edit authored against `sheetTransform` only, and derive `axisAlignSheetTransform` from it. */
function applySheetTransformEdit(current: ISheetDrawing, edit: DrawingEdit, skeleton: SpreadsheetSkeleton | undefined): ISheetDrawing {
    const view = { ...current };
    // Leaf edits and replacements need the old value; the current model no longer stores it.
    const readsOldValue = edit.some(([path, component]) => path[0] === 'sheetTransform' && (path.length > 1 || component.r !== undefined));
    if (!view.sheetTransform && readsOldValue && skeleton) {
        view.sheetTransform = getLegacySheetDrawingPosition(current, skeleton);
    }
    const writer = JSON1.type.writeCursor();
    for (const [path, component] of edit) writer.mergeTree([...path, component]);
    const updated = { ...JSON1.type.apply(view as unknown as JSON1.Doc, writer.get()) as unknown as ISheetDrawing };
    if (updated.sheetTransform) {
        // The old axisAlignSheetTransform no longer matches the edited rectangle.
        Reflect.deleteProperty(updated, 'axisAlignSheetTransform');
    }
    const normalized = skeleton && isCellAnchoredSheetDrawing(updated)
        ? refreshSheetDrawingPlacement(updated, skeleton)
        : normalizeSheetDrawing(updated);
    const { sheetTransform: _legacy, ...drawing } = normalized;
    return drawing as ISheetDrawing;
}

function valueAt(drawing: ISheetDrawing | undefined, path: JSON1.Path): unknown {
    return path.reduce<unknown>((node, key) => (node === null || typeof node !== 'object' ? undefined : (node as Record<string | number, unknown>)[key]), drawing);
}

function getDrawingId(path: JSON1.Path, unitId: string, subUnitId: string): string | undefined {
    const [unit, sheet, root, id] = path;
    return unit === unitId && sheet === subUnitId && root === 'data' && typeof id === 'string' ? id : undefined;
}
