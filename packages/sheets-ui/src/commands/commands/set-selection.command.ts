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

import type { IAccessor, ICommand, ICommandInfo, IMutationInfo, IRange, Worksheet } from '@univerjs/core';
import type { ISetSelectionsOperationParams } from '@univerjs/sheets';
import {
    cellToRange,
    CommandType,
    createInterceptorKey,
    Direction,
    ICommandService,
    IConfigService,
    Injector,
    IUniverInstanceService,
    RANGE_TYPE,
    Rectangle,
    sequenceExecute,
    Tools,
} from '@univerjs/core';
import { getFocusedRenderForUnit, IRenderManagerService } from '@univerjs/engine-render';
import {
    expandToContinuousRange,
    getCellAtRowCol,
    getSelectionsService,
    getSheetCommandTarget,
    SelectionMoveType,
    SetSelectionsOperation,
    SheetInterceptorService,
    SheetSkeletonService,
    SheetsSelectionsService,
} from '@univerjs/sheets';
import { KeyCode } from '@univerjs/ui';
import type { IUniverSheetsUIConfig } from '../../config/config';
import { SHEETS_UI_PLUGIN_CONFIG_KEY } from '../../config/config';
import { SelectAllService } from '../../services/select-all/select-all.service';
import { ISheetSelectionRenderService } from '../../services/selection/base-selection-render.service';
import { ShortcutExperienceService } from '../../services/shortcut-experience.service';
import {
    checkIfShrink,
    expandToNextCell,
    expandToNextGapRange,
    expandToWholeSheet,
    findNextGapRange,
    findNextRange,
    getStartRange,
    shrinkToNextCell,
    shrinkToNextGapRange,
} from './utils/selection-utils';

// TODO@DR-UNIVER: moveStepPage and moveStepEnd implement

export enum JumpOver {
    moveStopeOne,
    moveGap,
    moveStepPage,
    moveStepEnd,
}

export interface IMoveSelectionCommandParams {
    direction: Direction;
    jumpOver?: JumpOver;
    nextStep?: number;
    extra?: string;
    fromCurrentSelection?: boolean;
}

export interface IMoveSelectionEnterAndTabCommandParams {
    direction: Direction;
    keycode: KeyCode;
    /** Keyboard navigation may enter a region that supports appending a row. */
    navigateRegion?: boolean;
    extra?: string;
    fromCurrentSelection?: boolean;
}

function getDisplayContext(accessor: IAccessor, unitId: string, subUnitId: string) {
    const injector = accessor.get(Injector);
    const skeletons = injector.has(SheetSkeletonService) ? injector.get(SheetSkeletonService) : undefined;
    return {
        display: skeletons?.getDisplaySkeleton(unitId, subUnitId),
        pending: skeletons?.isDisplayProjectionPending(unitId, subUnitId) ?? false,
    };
}

/**
 * Move selection (Mainly by keyboard arrow keys, For Tab and Enter key, check @MoveSelectionEnterAndTabCommand)
 */
export const MoveSelectionCommand: ICommand<IMoveSelectionCommandParams> = {
    id: 'sheet.command.move-selection',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) {
            return false;
        }

        const { workbook, worksheet, unitId, subUnitId } = target;
        const selection = getSelectionsService(accessor, params.fromCurrentSelection).getCurrentLastSelection();
        if (!selection) {
            return false;
        }

        const { direction, jumpOver, extra } = params;
        let { range, primary } = selection;

        if (extra === 'formula-editor') {
            // When in formula editor, if the current cell is a merged cell, expand the selection to the merged cell range for calculation.
            if (range.startRow === range.endRow && range.startColumn === range.endColumn) {
                const mergedCell = worksheet.getMergedCell(range.startRow, range.startColumn);
                if (mergedCell) {
                    range = {
                        ...range,
                        ...mergedCell,
                    };
                }
            }

            // When in formula editor, try to use the last primary cell in ref selections as the primary cell for calculation.
            if (!primary) {
                const lastSelectionPrimary = getSelectionsService(accessor, params.fromCurrentSelection).getCurrentLastSelectionPrimaryCell();
                if (lastSelectionPrimary && Rectangle.contains(range, lastSelectionPrimary)) {
                    primary = lastSelectionPrimary;
                }
            }
        }

        const startRange = getStartRange(range, primary, direction);
        const config = accessor.get(IConfigService).getConfig<IUniverSheetsUIConfig>(SHEETS_UI_PLUGIN_CONFIG_KEY);
        const allowWrap = config?.allowArrowKeyWrapOnSheetBoundary ?? true;
        const { display, pending } = getDisplayContext(accessor, unitId, subUnitId);
        if (pending) {
            return false;
        }

        // the start range is from the primary selection range
        const next =
            jumpOver === JumpOver.moveGap
                ? findNextGapRange(startRange, direction, worksheet, display)
                : findNextRange(startRange, direction, worksheet, undefined, true, 1, allowWrap, display);
        const destRange = getCellAtRowCol(next.startRow, next.startColumn, worksheet);

        if (Rectangle.equals(destRange, startRange)) {
            return false;
        }
        // If there are changes to the selection, clear the start position saved by the tab.
        // This function works in conjunction with the enter and tab shortcuts.
        accessor.get(ShortcutExperienceService).remove({
            unitId,
            sheetId: worksheet.getSheetId(),
            keycode: KeyCode.TAB,
        });

        const selections = [
            {
                range: Rectangle.clone(destRange),
                primary: {
                    startRow: destRange.startRow,
                    startColumn: destRange.startColumn,
                    endRow: destRange.endRow,
                    endColumn: destRange.endColumn,
                    actualRow: next.startRow,
                    actualColumn: next.startColumn,
                    isMerged: destRange.isMerged,
                    isMergedMainCell:
                        destRange.startRow === next.startRow && destRange.startColumn === next.startColumn,
                },
            },
        ];
        const rs = accessor.get(ICommandService).executeCommand(SetSelectionsOperation.id, {
            unitId: workbook.getUnitId(),
            subUnitId: worksheet.getSheetId(),
            selections,
            type: SelectionMoveType.MOVE_END,
            extra,
            fromCurrentSelection: params.fromCurrentSelection,
            reveal: true,
        } as ISetSelectionsOperationParams);
        return rs;
    },
};

interface ITabContext {
    unitId: string;
    subUnitId: string;
    origin: IRange;
    /** Omitted when checking whether the edited cell is in a region before submitting. */
    direction?: Direction;
    defaultTarget?: IRange;
    visibility?: Pick<Worksheet, 'getRowVisible'>;
}

interface ITabNavigation {
    target: IRange;
    enterColumn?: number;
    /** Optional synchronous command that also selects the destination. */
    command?: ICommandInfo;
}

/**
 * Lets a region handle Tab and Shift+Tab for a single cell.
 *
 * Before submitting an edit, the editor omits `direction` to check membership. Return
 * `{ target: origin }` if the cell already belongs to the region. This probe must have no side effects.
 *
 * During navigation, use `direction` and the sheet's `defaultTarget` to resolve the destination.
 * Keyboard shortcuts can enter this phase directly. Return a target and, if needed, a synchronous
 * command that also selects it. Call `next(value)` in either phase to defer to the next handler.
 */
export const TAB_NAVIGATION = createInterceptorKey<ITabNavigation, ITabContext>('tabNavigation');

/**
 * Move selection for enter and tab.
 */
export const MoveSelectionEnterAndTabCommand: ICommand<IMoveSelectionEnterAndTabCommandParams> = {
    id: 'sheet.command.move-selection-enter-tab',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) {
            return false;
        }

        const { workbook, worksheet } = target;
        const selectionsService = getSelectionsService(accessor, params.fromCurrentSelection);
        const { direction, keycode } = params;
        const isReverse = direction === Direction.LEFT || direction === Direction.UP;

        let selections = selectionsService.getCurrentSelections().concat();
        const currentSelectionIndex = selections.findIndex((s) => s.primary);
        const selection = selections[currentSelectionIndex];
        if (!selection) {
            return false;
        }
        // for shift tab or shift enter, the direction should be reversed. so we need find the previous selection.
        const delta = isReverse ? -1 : 1;
        const nextSelectionIndex = (currentSelectionIndex + delta + selections.length) % selections.length;
        const nextSelection = selections[nextSelectionIndex];

        const unitId = workbook.getUnitId();
        const sheetId = worksheet.getSheetId();
        const { display, pending } = getDisplayContext(accessor, unitId, sheetId);
        if (pending) return false;

        const { range } = selection;
        const primary = selection.primary!;
        let startRange = getStartRange(range, primary, direction);
        const shortcutExperienceService = accessor.get(ShortcutExperienceService);

        const tabKey = { unitId, sheetId, keycode: KeyCode.TAB };
        let shortcutExperienceParam = shortcutExperienceService.getCurrentBySearch(tabKey);
        // A render refresh can rebuild the selection while keeping its destination unchanged.
        if (shortcutExperienceParam?.tabDestination && !Rectangle.equals(shortcutExperienceParam.tabDestination, range)) {
            shortcutExperienceService.remove(tabKey);
            shortcutExperienceParam = null;
        }

        const refresh = () => getFocusedRenderForUnit(accessor.get(IRenderManagerService), unitId)
            ?.with(ISheetSelectionRenderService)
            ?.refreshSelectionMoveEnd();
        let resultRange;
        const { startRow, endRow, startColumn, endColumn } = range;

        // for the last cell in the selection, the next cell should be the next selection's start cell.
        const isLastCell = isReverse ? primary.startRow === startRow && primary.startColumn === startColumn : primary.endRow === endRow && primary.endColumn === endColumn;
        // not single cell should be handled by the move-selection active cell
        if (!Rectangle.equals(range, primary)) {
            // Handle the situation of moving the active cell within the selection area.
            shortcutExperienceService.remove(tabKey);

            const newPrimary = Tools.deepClone(primary);

            const next = isLastCell
                ? nextSelection.range :
                findNextRange(
                    {
                        startRow: newPrimary.startRow,
                        startColumn: newPrimary.startColumn,
                        endRow: newPrimary.endRow,
                        endColumn: newPrimary.endColumn,
                    },
                    direction,
                    worksheet,
                    {
                        startRow,
                        endRow,
                        startColumn,
                        endColumn,
                    },
                    true,
                    1,
                    true,
                    display
                );

            const useLeftTopAsDest = isLastCell && isReverse;
            const destRange = useLeftTopAsDest ? getCellAtRowCol(next.endRow, next.endColumn, worksheet) : getCellAtRowCol(next.startRow, next.startColumn, worksheet);

            resultRange = {
                range: isLastCell ? nextSelection.range : Rectangle.clone(range),
                primary: {
                    startRow: destRange.startRow,
                    startColumn: destRange.startColumn,
                    endRow: destRange.endRow,
                    endColumn: destRange.endColumn,
                    actualRow: useLeftTopAsDest ? destRange.startRow : next.startRow,
                    actualColumn: useLeftTopAsDest ? destRange.startColumn : next.startColumn,
                    isMerged: destRange.isMerged,
                    isMergedMainCell:
                        destRange.startRow === next.startRow && destRange.startColumn === next.startColumn,
                },
                style: isLastCell ? nextSelection.style : selection.style,
            };
        } else {
            const anchor = shortcutExperienceParam?.selection;
            if (keycode !== KeyCode.TAB) {
                if (anchor) startRange = getStartRange(anchor.range, anchor.primary, direction);
                shortcutExperienceService.remove(tabKey);
            }

            let next = findNextRange(startRange, direction, worksheet, undefined, true, 1, false, display);
            if (keycode === KeyCode.TAB) {
                const canNavigate = params.navigateRegion && selections.length === 1 && !primary.isMerged
                    && (range.rangeType == null || range.rangeType === RANGE_TYPE.NORMAL)
                    && startRow === endRow && startColumn === endColumn
                    && (direction === Direction.LEFT || direction === Direction.RIGHT)
                    && selectionsService === accessor.get(SheetsSelectionsService);
                const navigation = canNavigate && accessor.get(SheetInterceptorService).fetchThroughInterceptors(TAB_NAVIGATION)(null, {
                    unitId,
                    subUnitId: sheetId,
                    origin: range,
                    direction,
                    visibility: display,
                    defaultTarget: next,
                });
                if (navigation) {
                    const { command, target: destination } = navigation;
                    if (Rectangle.equals(destination, range)) return false;
                    if (command && !accessor.get(ICommandService).syncExecuteCommand(command.id, command.params)) return false;

                    // Enter keeps the first Tab column but follows the row reached after wrapping.
                    const column = navigation.enterColumn ?? anchor?.range.startColumn;
                    if (!isReverse || column != null) {
                        shortcutExperienceService.addOrUpdate({
                            ...tabKey,
                            selection: { range: cellToRange(destination.startRow, column ?? startColumn), primary: null },
                            tabDestination: destination,
                        });
                    }
                    if (command) {
                        refresh();
                        return true;
                    }
                    next = destination;
                } else if (direction === Direction.RIGHT && !anchor) {
                    shortcutExperienceService.addOrUpdate({ ...tabKey, selection });
                }
            }
            const destRange = getCellAtRowCol(next.startRow, next.startColumn, worksheet);

            if (Rectangle.equals(destRange, startRange)) {
                return false;
            }

            resultRange = {
                range: Rectangle.clone(destRange),
                primary: {
                    startRow: destRange.startRow,
                    startColumn: destRange.startColumn,
                    endRow: destRange.endRow,
                    endColumn: destRange.endColumn,
                    actualRow: next.startRow,
                    actualColumn: next.startColumn,
                    isMerged: destRange.isMerged,
                    isMergedMainCell:
                        destRange.startRow === next.startRow && destRange.startColumn === next.startColumn,
                },
            };
        }

        if (isLastCell) {
            // Keep the selection stored for redo intact.
            selections[currentSelectionIndex] = { ...selection, primary: null };
            selections[nextSelectionIndex] = resultRange;
            // Keep the active range last for editing and permissions without changing the navigation cycle.
            selections = selections.slice(nextSelectionIndex + 1).concat(selections.slice(0, nextSelectionIndex + 1));
            selectionsService.setSelections(unitId, sheetId, [], SelectionMoveType.MOVE_END);
        } else {
            selections[currentSelectionIndex] = resultRange;
        }

        const rs = accessor.get(ICommandService).executeCommand(SetSelectionsOperation.id, {
            unitId,
            subUnitId: sheetId,
            type: SelectionMoveType.MOVE_END,
            selections,
            reveal: true,
            extra: params.extra,
            fromCurrentSelection: params.fromCurrentSelection,
        });
        refresh();
        return rs;
    },
};

export interface IExpandSelectionCommandParams {
    direction: Direction;
    jumpOver?: JumpOver;
    nextStep?: number;
    extra?: string;
    /** Use the normal selection's primary cell to start a formula reference. */
    fromCurrentSelection?: boolean;
}

// Though the command's name is "expand-selection", it actually does not expand but shrink the selection.
// That depends on the position of currentCell and the whole selection.
export const ExpandSelectionCommand: ICommand<IExpandSelectionCommandParams> = {
    id: 'sheet.command.expand-selection',
    type: CommandType.COMMAND,
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) {
            return false;
        }

        const { worksheet, unitId, subUnitId } = target;
        const { display, pending } = getDisplayContext(accessor, unitId, subUnitId);
        if (pending) {
            return false;
        }

        const selectionsService = getSelectionsService(accessor, params.fromCurrentSelection);
        const selection = selectionsService.getCurrentLastSelection();
        if (!selection) {
            return false;
        }

        const { jumpOver, direction, extra } = params;
        let { range: startRange, primary } = selection;

        if (extra === 'formula-editor') {
            if (params.fromCurrentSelection && primary) {
                startRange = {
                    startRow: primary.startRow,
                    endRow: primary.endRow,
                    startColumn: primary.startColumn,
                    endColumn: primary.endColumn,
                    rangeType: RANGE_TYPE.NORMAL,
                };
            }

            // When in formula editor, if the current cell is a merged cell, expand the selection to the merged cell range for calculation.
            if (startRange.startRow === startRange.endRow && startRange.startColumn === startRange.endColumn) {
                const mergedCell = worksheet.getMergedCell(startRange.startRow, startRange.startColumn);
                if (mergedCell) {
                    startRange = {
                        ...startRange,
                        ...mergedCell,
                    };
                }
            }

            // When in formula editor, try to use the last primary cell in ref selections as the primary cell for calculation.
            // Ref selections are rebuilt from the formula text after every step, so they usually carry no primary cell.
            // The sheet selection still holds the cell the reference started from, and that cell is the anchor the
            // reference should be extended from.
            if (!primary) {
                const lastSelectionPrimary = selectionsService.getCurrentLastSelectionPrimaryCell() ??
                    accessor.get(SheetsSelectionsService).getCurrentLastSelectionPrimaryCell();
                if (lastSelectionPrimary && Rectangle.contains(startRange, lastSelectionPrimary)) {
                    primary = lastSelectionPrimary;
                }
            }
        }

        const isShrink = checkIfShrink({ range: startRange, primary }, direction, worksheet);
        let destRange: IRange;
        if (isShrink) {
            destRange = jumpOver === JumpOver.moveGap
                ? shrinkToNextGapRange(
                    startRange,
                    { ...Rectangle.clone(primary), rangeType: RANGE_TYPE.NORMAL },
                    direction,
                    worksheet,
                    display
                )
                : shrinkToNextCell(startRange, direction, worksheet, display);
        } else {
            destRange = jumpOver === JumpOver.moveGap
                ? expandToNextGapRange(startRange, direction, worksheet, display)
                : expandToNextCell(startRange, direction, worksheet, display);
        }
        destRange.rangeType = startRange.rangeType;

        if (Rectangle.equals(destRange, startRange)) {
            return false;
        }

        return accessor.get(ICommandService).syncExecuteCommand(SetSelectionsOperation.id, {
            unitId,
            subUnitId,
            type: SelectionMoveType.MOVE_END,
            selections: [
                {
                    range: destRange,
                    primary, // this remains unchanged
                },
            ],
            extra,
            reveal: true,
        });
    },
};

export interface ISelectAllCommandParams {
    expandToGapFirst?: boolean;
    loop?: boolean;
}

/**
 * This command expand selection to all neighbor ranges. If there are no neighbor ranges. Select the whole sheet.
 */
export const SelectAllCommand: ICommand<ISelectAllCommandParams> = {
    id: 'sheet.command.select-all',
    type: CommandType.COMMAND,
    // eslint-disable-next-line max-lines-per-function
    handler: async (accessor, params = { expandToGapFirst: true, loop: false }) => {
        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) return false;
        const selection = getSelectionsService(accessor).getCurrentLastSelection();
        if (!selection) return false;

        const selectAllService = accessor.get(SelectAllService);

        const { worksheet, unitId, subUnitId } = target;
        const id = `${unitId}|${subUnitId}`;
        if (id !== selectAllService.selectedRangeWorksheet) {
            selectAllService.rangesStack = [];
            selectAllService.selectedRangeWorksheet = id;
        }

        const maxRow = worksheet.getMaxRows();
        const maxCol = worksheet.getMaxColumns();
        const { expandToGapFirst, loop } = params;
        const { range, primary } = selection;
        const isWholeSheetSelected =
            range.endColumn === maxCol - 1 &&
            range.endRow === maxRow - 1 &&
            range.startRow === 0 &&
            range.startColumn === 0;

        if (!selectAllService.rangesStack.some((s) => Rectangle.equals(s, range))) {
            selectAllService.rangesStack = [];
            selectAllService.rangesStack.push(range);
        }

        let destRange: IRange;

        // determined what kind of adjustment it should get
        if (isWholeSheetSelected) {
            if (loop) {
                const currentSelectionIndex = selectAllService.rangesStack.findIndex((s) => Rectangle.equals(s, range));
                if (currentSelectionIndex !== selectAllService.rangesStack.length - 1) {
                    return false;
                }

                destRange = selectAllService.rangesStack[0];
            } else {
                return false;
            }
        } else if (expandToGapFirst) {
            destRange = expandToContinuousRange(range, { left: true, right: true, up: true, down: true }, worksheet);
            if (Rectangle.equals(destRange, range)) {
                // already to gaps
                destRange = expandToWholeSheet(worksheet);
            }
        } else {
            destRange = expandToWholeSheet(worksheet);
        }

        if (!selectAllService.rangesStack.some((s) => Rectangle.equals(s, destRange))) {
            selectAllService.rangesStack.push(destRange);
        }

        const redos: IMutationInfo[] = [];

        redos.push({
            id: SetSelectionsOperation.id,
            params: {
                unitId,
                subUnitId,
                reveal: true,
                selections: [
                    {
                        range: destRange,
                        primary, // this remains unchanged
                    },
                ],
            },
        });

        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const interceptor = sheetInterceptorService.onCommandExecute({
            id: SelectAllCommand.id,
            params: { range },
        });

        if (interceptor.redos.length) {
            redos.push(...interceptor.redos);
        }

        const commandService = accessor.get(ICommandService);
        const result = sequenceExecute(redos, commandService);

        return result.result;
    },
};
