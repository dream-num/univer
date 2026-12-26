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

import type {
    HorizontalAlign,
    IAccessor,
    ICellData,
    IColorStyle,
    ICommand,
    IMutationInfo,
    IObjectMatrixPrimitiveType,
    IRange,
    IStyleData,
    ITextRotation,
    IUndoRedoCommandInfos,
    VerticalAlign,
    Worksheet,
} from '@univerjs/core';
import {
    BooleanNumber,
    CommandType,
    FontItalic,
    FontWeight,
    ICommandService,
    ILogService,
    IUndoRedoService,
    IUniverInstanceService,
    ObjectMatrix,
    sequenceExecute,
    Tools,
    WrapStrategy,
} from '@univerjs/core';
import type { IStyleMutations } from '../../services/sheet-interceptor/interceptor-const';
import type { ISetRangeValuesMutationParams } from '../mutations/set-range-values.mutation';
import type { ISheetCommandSharedParams } from '../utils/interface';
import type { IResult } from './utils/target-util';
import { SheetsSelectionsService } from '../../services/selections/selection.service';
import { INTERCEPTOR_POINT, RangeThemeInterceptorId } from '../../services/sheet-interceptor/interceptor-const';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import { SheetSkeletonService } from '../../skeleton/skeleton.service';
import { SetRangeValuesMutation, SetRangeValuesUndoMutationFactory } from '../mutations/set-range-values.mutation';
import { getRangesHeight, getSuitableRangesInView } from './util';
import { createRangeIteratorWithSkipFilteredRows } from './utils/selection-utils';
import { getSheetCommandTarget } from './utils/target-util';

export interface IStyleTypeValue<T> {
    type: keyof IStyleData;
    value: T | T[][];
}

interface ISetStyleCommonParams extends Partial<ISheetCommandSharedParams> {
    range?: IRange;
}

export interface ISetStyleCommandParams<T> extends ISetStyleCommonParams {
    style: IStyleTypeValue<T>;
}

export const AFFECT_LAYOUT_STYLES = ['ff', 'fs', 'stf', 'tr', 'tb'];

function createStyleCellValue<T>(worksheet: Worksheet, ranges: IRange[], style: IStyleTypeValue<T>): ObjectMatrix<ICellData> {
    const cellValue = new ObjectMatrix<ICellData>();
    const iterator = createRangeIteratorWithSkipFilteredRows(worksheet);

    if (Tools.isArray(style.value)) {
        for (let i = 0; i < ranges.length; i++) {
            iterator.forOperableEach(ranges[i], (r, c, range) => {
                cellValue.setValue(r, c, {
                    s: {
                        [style.type]: (style.value as T[][])[r - range.startRow][c - range.startColumn],
                    },
                });
            });
        }
    } else {
        const styleObj: ICellData = { s: { [style.type]: style.value } };
        for (let i = 0; i < ranges.length; i++) {
            iterator.forOperableEach(ranges[i], (r, c) => cellValue.setValue(r, c, styleObj));
        }
    }

    if (style.type === 'tb' || style.type === 'stf') {
        cellValue.forValue((row, column, cell) => {
            const cellStyle = cell.s as IStyleData;
            if (cellStyle.tb === WrapStrategy.WRAP) {
                cellStyle.stf = BooleanNumber.FALSE;
            } else if (cellStyle.stf === BooleanNumber.TRUE && worksheet.getComposedCellStyle(row, column)?.tb === WrapStrategy.WRAP) {
                cellValue.setValue(row, column, { s: { ...cellStyle, tb: WrapStrategy.UNSPECIFIED } });
            }
        });
    }

    return cellValue;
}

/** Range-style interceptors prepend one inverse for each appended mutation. */
function restoreRangeStyles(mutations: IStyleMutations, accessor: IAccessor, unitId: string, applied: number): void {
    const { redos, undos, hasChanged } = mutations;
    const commandService = accessor.get(ICommandService);
    const remaining: IUndoRedoCommandInfos = { redos: [], undos: [] };
    // Keep restoring earlier writes even when a listener rejects one inverse.
    for (let i = applied - 1; i >= 0; i--) {
        const inverse = undos[undos.length - 1 - i];
        const restored = sequenceExecute([inverse], commandService);
        if (restored.result) continue;
        const redo = redos[i];
        const changed = hasChanged?.get(redo)?.();
        if (changed === false) continue;
        accessor.get(ILogService).error('[Sheets] Failed to restore range style', inverse.id, restored.error);
        if (changed) {
            remaining.undos.push(inverse);
            remaining.redos.unshift(redo);
        }
    }
    if (remaining.undos.length) {
        accessor.get(IUndoRedoService).pushUndoRedo({ unitID: unitId, undoMutations: remaining.undos, redoMutations: remaining.redos });
    }
}

/** Completed writes have inverses even when the provider has no change detector. */
export function restoreCompletedStyleEdit(
    mutations: IStyleMutations,
    accessor: IAccessor,
    unitId: string,
    extensionUndos: IMutationInfo[] = []
): void {
    // A completed extension supplies a group inverse, with no per-step pairing guarantee.
    const commandService = accessor.get(ICommandService);
    for (const inverse of extensionUndos) {
        const restored = sequenceExecute([inverse], commandService);
        if (!restored.result) {
            accessor.get(ILogService).error('[Sheets] Failed to restore style extension', inverse.id, restored.error);
        }
    }
    restoreRangeStyles(mutations, accessor, unitId, mutations.redos.length);
}

export function executeRangeStyleMutations(mutations: IStyleMutations, accessor: IAccessor, unitId: string): boolean {
    const { redos, undos } = mutations;
    if (redos.length !== undos.length) return false;
    const commandService = accessor.get(ICommandService);
    const result = sequenceExecute(redos, commandService);
    if (!result.result) {
        const applied = result.index + (mutations.hasChanged?.get(redos[result.index])?.() ? 1 : 0);
        restoreRangeStyles(mutations, accessor, unitId, applied);
    }
    return result.result;
}

/** Shared by style, border and clear-format commands. Only remaining cells enter worksheet history. */
export function getRangeStyleMutations(
    accessor: IAccessor,
    target: IResult,
    cellValue: IObjectMatrixPrimitiveType<ICellData>,
    ranges?: IRange[],
    checkSpans = false
): IStyleMutations | null {
    const { unitId, subUnitId, worksheet } = target;
    const edit = accessor.get(SheetInterceptorService).fetchThroughInterceptors(INTERCEPTOR_POINT.RANGE_STYLE)(
        { cellValue, redos: [], undos: [] },
        { worksheet, ranges }
    );
    if (!edit) return null;
    if (!edit.cellValue) return edit;
    if (checkSpans && worksheet.getSpanModel().getRuntimeSpanSource()?.hasRanges) {
        let blocked = false;
        new ObjectMatrix(edit.cellValue).forValue((row, column) => {
            if (worksheet.getSpanModel().hasRuntimeSpansInRange({ startRow: row, endRow: row, startColumn: column, endColumn: column })) {
                blocked = true;
                return false;
            }
        });
        if (blocked) return null;
    }
    const params: ISetRangeValuesMutationParams = { unitId, subUnitId, cellValue: edit.cellValue };
    const undo = SetRangeValuesUndoMutationFactory(accessor, params);
    const redo = { id: SetRangeValuesMutation.id, params };
    // Only a mixed edit with a virtual style provider needs to track the worksheet side.
    edit.hasChanged?.set(redo, () => {
        const current = SetRangeValuesUndoMutationFactory(accessor, params);
        let changed = false;
        new ObjectMatrix(undo.cellValue).forValue((row, col, cell) => {
            const now = current.cellValue?.[row]?.[col];
            if (!Tools.diffValue(cell?.s, now?.s) || !Tools.diffValue(cell?.p, now?.p)) {
                changed = true;
                return false;
            }
        });
        return changed;
    });
    return {
        hasChanged: edit.hasChanged,
        redos: [redo, ...edit.redos],
        undos: [...edit.undos, { id: SetRangeValuesMutation.id, params: undo }],
    };
}

/**
 * The command to set cell style.
 * Set style to a bunch of ranges.
 */
export const SetStyleCommand: ICommand<ISetStyleCommandParams<unknown>> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-style',

    handler: <T>(accessor: IAccessor, params: ISetStyleCommandParams<T>) => {
        const univerInstanceService = accessor.get(IUniverInstanceService);

        const target = getSheetCommandTarget(univerInstanceService, params);
        if (!target) return false;

        const { unitId, subUnitId, worksheet } = target;
        const { range, style } = params;
        const commandService = accessor.get(ICommandService);
        const undoRedoService = accessor.get(IUndoRedoService);
        const selectionManagerService = accessor.get(SheetsSelectionsService);

        const ranges = range ? [range] : selectionManagerService.getCurrentSelections()?.map((s) => s.range);
        if (!ranges?.length) return false;

        const mutations = getRangeStyleMutations(accessor, target, createStyleCellValue(worksheet, ranges, style).getMatrix(), ranges, true);
        if (!mutations) return false;
        if (!mutations.redos.length) return true;
        const skeleton = accessor.get(SheetSkeletonService).getSkeleton(unitId, subUnitId);

        let autoHeightContext = null;
        if (AFFECT_LAYOUT_STYLES.includes(params?.style.type)) {
            const { suitableRanges, remainingRanges } = getSuitableRangesInView(ranges, skeleton);
            const cellHeights = getRangesHeight(suitableRanges, worksheet);
            autoHeightContext = {
                suitableRanges,
                remainingRanges,
                cellHeights,
            };
        }

        if (!executeRangeStyleMutations(mutations, accessor, unitId)) return false;

        let height: IUndoRedoCommandInfos = { redos: [], undos: [] };
        let extensions: IUndoRedoCommandInfos;
        try {
            const interceptor = accessor.get(SheetInterceptorService);
            if (autoHeightContext) {
                const { suitableRanges, remainingRanges, cellHeights } = autoHeightContext;
                height = interceptor.generateMutationsOfAutoHeight({
                    unitId,
                    subUnitId,
                    ranges: suitableRanges,
                    autoHeightRanges: suitableRanges,
                    lazyAutoHeightRanges: remainingRanges,
                    cellHeights,
                });
            }
            extensions = interceptor.onCommandExecute({
                id: SetStyleCommand.id,
                params,
            });
        } catch (error) {
            restoreCompletedStyleEdit(mutations, accessor, unitId);
            throw error;
        }

        const { undos, redos } = extensions;
        const result = sequenceExecute([...redos, ...height.redos], commandService);
        if (!result.result) {
            restoreCompletedStyleEdit(mutations, accessor, unitId, result.index >= redos.length ? undos : []);
            return false;
        }

        undoRedoService.pushUndoRedo({
            unitID: unitId,
            undoMutations: [...mutations.undos, ...undos, ...height.undos],
            redoMutations: [...mutations.redos, ...redos, ...height.redos],
        });

        return true;
    },
};

/** Read editable text styles for both the command and its toolbar button. */
export function isCellTextStyleEnabled(worksheet: Worksheet, row: number, column: number, key: 'bl' | 'it' | 'ul' | 'st' | 'ol'): boolean {
    // Virtual cells supply their own direct style. Display overlays such as conditional formatting must not toggle it.
    const cell = worksheet.getCellWithFilteredInterceptors(
        row,
        column,
        'sheet.interceptor.text-style-toggle',
        (interceptor) => interceptor.id === RangeThemeInterceptorId
    );
    if (key !== 'ol' && cell?.p?.body?.textRuns?.length) {
        const range = worksheet.getRange(row, column);
        if (key === 'bl') return range.getFontWeight() === FontWeight.BOLD;
        if (key === 'it') return range.getFontStyle() === FontItalic.ITALIC;
        if (key === 'ul') return range.getUnderline()?.s === BooleanNumber.TRUE;
        return range.getStrikeThrough()?.s === BooleanNumber.TRUE;
    }
    const style = typeof cell?.s === 'string' ? worksheet.getStyleDataByHash(cell.s) : cell?.s;
    return (key === 'bl' || key === 'it' ? style?.[key] : style?.[key]?.s) === BooleanNumber.TRUE;
}

/**
 * Set bold font style to currently selected ranges.
 * If the cell is already bold then it will cancel the bold style.
 */
export const SetBoldCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-bold',
    handler: (accessor) => {
        const selection = accessor.get(SheetsSelectionsService).getCurrentLastSelection();
        if (!selection) return false;

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) return false;

        const { worksheet } = target;
        const { actualRow, actualColumn } = selection.primary;
        const currentlyBold = isCellTextStyleEnabled(worksheet, actualRow, actualColumn, 'bl');

        const setStyleParams: ISetStyleCommandParams<BooleanNumber> = {
            style: {
                type: 'bl',
                value: currentlyBold ? BooleanNumber.FALSE : BooleanNumber.TRUE,
            },
        };

        return accessor.get(ICommandService).syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

/**
 * Set italic font style to currently selected ranges.
 * If the cell is already italic then it will cancel the italic style.
 */
export const SetItalicCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-italic',
    handler: (accessor) => {
        const selection = accessor.get(SheetsSelectionsService).getCurrentLastSelection();
        if (!selection) return false;

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) return false;

        const { worksheet } = target;
        let currentlyItalic = true;

        if (selection.primary) {
            const { startRow, startColumn } = selection.primary;

            currentlyItalic = isCellTextStyleEnabled(worksheet, startRow, startColumn, 'it');
        }

        const setStyleParams: ISetStyleCommandParams<BooleanNumber> = {
            style: {
                type: 'it',
                value: currentlyItalic ? BooleanNumber.FALSE : BooleanNumber.TRUE,
            },
        };

        return accessor.get(ICommandService).syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

/**
 * Set underline font style to currently selected ranges. If the cell is already underline then it will cancel the underline style.
 */
export const SetUnderlineCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-underline',
    handler: (accessor) => {
        const selection = accessor.get(SheetsSelectionsService).getCurrentLastSelection();
        if (!selection) return false;

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) return false;

        const { worksheet } = target;

        let currentlyUnderline = true;
        if (selection.primary) {
            const { startRow, startColumn } = selection.primary;
            currentlyUnderline = isCellTextStyleEnabled(worksheet, startRow, startColumn, 'ul');
        }

        const setStyleParams: ISetStyleCommandParams<{ s: number }> = {
            style: {
                type: 'ul',
                value: {
                    s: currentlyUnderline ? BooleanNumber.FALSE : BooleanNumber.TRUE,
                },
            },
        };

        return accessor.get(ICommandService).syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

/**
 * Set strike through font style to currently selected ranges. If the cell is already stroke then it will cancel the stroke style.
 */
export const SetStrikeThroughCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-stroke',
    handler: (accessor) => {
        const selection = accessor.get(SheetsSelectionsService).getCurrentLastSelection();
        if (!selection) return false;

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) return false;

        const { worksheet } = target;

        let currentlyStrokeThrough = true;
        if (selection.primary) {
            const { actualRow, actualColumn } = selection.primary;
            currentlyStrokeThrough = isCellTextStyleEnabled(worksheet, actualRow, actualColumn, 'st');
        }

        const setStyleParams: ISetStyleCommandParams<{ s: number }> = {
            style: {
                type: 'st',
                value: { s: currentlyStrokeThrough ? BooleanNumber.FALSE : BooleanNumber.TRUE },
            },
        };

        return accessor.get(ICommandService).syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

/**
 * Set overline font style to currently selected ranges. If the cell is already overline then it will cancel the overline style.
 */
export const SetOverlineCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-overline',
    handler: (accessor) => {
        const selection = accessor.get(SheetsSelectionsService).getCurrentLastSelection();
        if (!selection) return false;

        const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
        if (!target) return false;

        const { worksheet } = target;
        let currentlyOverline = true;
        if (selection.primary) {
            currentlyOverline = isCellTextStyleEnabled(worksheet, selection.primary.startRow, selection.primary.startColumn, 'ol');
        }

        const setStyleParams: ISetStyleCommandParams<{ s: number }> = {
            style: {
                type: 'ol',
                value: {
                    s: currentlyOverline ? BooleanNumber.FALSE : BooleanNumber.TRUE,
                },
            },
        };

        return accessor.get(ICommandService).syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export interface ISetFontFamilyCommandParams {
    value: string;
}

export const SetFontFamilyCommand: ICommand<ISetFontFamilyCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-font-family',
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<string> = {
            style: {
                type: 'ff',
                value: params.value,
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export interface ISetFontSizeCommandParams {
    value: number;
}

export const SetFontSizeCommand: ICommand<ISetFontSizeCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-font-size',
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<number> = {
            style: {
                type: 'fs',
                value: params.value,
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export interface ISetColorCommandParams {
    value: string | null;
}

export const SetTextColorCommand: ICommand<ISetColorCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-text-color',
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<IColorStyle> = {
            style: {
                type: 'cl',
                value: {
                    rgb: params.value,
                },
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export const ResetTextColorCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.reset-text-color',
    handler: (accessor) => {
        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<IColorStyle> = {
            style: {
                type: 'cl',
                value: {
                    rgb: null, // use null to reset text color
                },
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export const SetBackgroundColorCommand: ICommand<ISetColorCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-background-color',
    handler: (accessor, params) => {
        if (!params || !params.value) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<IColorStyle> = {
            style: {
                type: 'bg',
                value: {
                    rgb: params.value,
                },
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export const ResetBackgroundColorCommand: ICommand = {
    type: CommandType.COMMAND,
    id: 'sheet.command.reset-background-color',
    handler: (accessor) => {
        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<IColorStyle> = {
            style: {
                type: 'bg',
                value: {
                    rgb: null, // use null to reset background color
                },
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export interface ISetVerticalTextAlignCommandParams extends ISetStyleCommonParams {
    value: VerticalAlign;
}

export const SetVerticalTextAlignCommand: ICommand<ISetVerticalTextAlignCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-vertical-text-align',
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<VerticalAlign> = {
            unitId: params.unitId,
            subUnitId: params.subUnitId,
            range: params.range,
            style: {
                type: 'vt',
                value: params.value,
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export interface ISetHorizontalTextAlignCommandParams extends ISetStyleCommonParams {
    value: HorizontalAlign;
}

export const SetHorizontalTextAlignCommand: ICommand<ISetHorizontalTextAlignCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-horizontal-text-align',
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<HorizontalAlign> = {
            unitId: params.unitId,
            subUnitId: params.subUnitId,
            range: params.range,
            style: {
                type: 'ht',
                value: params.value,
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export interface ISetTextWrapCommandParams extends ISetStyleCommonParams {
    value: WrapStrategy;
}

export const SetTextWrapCommand: ICommand<ISetTextWrapCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-text-wrap',
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<WrapStrategy> = {
            unitId: params.unitId,
            subUnitId: params.subUnitId,
            range: params.range,
            style: {
                type: 'tb',
                value: params.value,
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};

export interface ISetShrinkToFitCommandParams extends ISetStyleCommonParams {
    value?: BooleanNumber;
}

export const SetShrinkToFitCommand: ICommand<ISetShrinkToFitCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-shrink-to-fit',
    handler: (accessor, params) => {
        let value = params?.value;
        if (value === undefined) {
            const selection = accessor.get(SheetsSelectionsService).getCurrentLastSelection();
            const target = getSheetCommandTarget(accessor.get(IUniverInstanceService));
            if (!selection?.primary || !target) {
                return false;
            }

            const { actualRow, actualColumn } = selection.primary;
            value = target.worksheet.getComposedCellStyle(actualRow, actualColumn)?.stf === BooleanNumber.TRUE
                ? BooleanNumber.FALSE
                : BooleanNumber.TRUE;
        }

        return accessor.get(ICommandService).syncExecuteCommand(SetStyleCommand.id, {
            unitId: params?.unitId,
            subUnitId: params?.subUnitId,
            range: params?.range,
            style: {
                type: 'stf',
                value,
            },
        } as ISetStyleCommandParams<BooleanNumber>);
    },
};

export interface ISetTextRotationCommandParams extends ISetStyleCommonParams {
    value: number | string;
}

export const SetTextRotationCommand: ICommand<ISetTextRotationCommandParams> = {
    type: CommandType.COMMAND,
    id: 'sheet.command.set-text-rotation',
    handler: (accessor, params) => {
        if (!params) {
            return false;
        }

        const value = typeof params.value === 'number' ? { a: params.value } : { a: 0, v: BooleanNumber.TRUE };

        const commandService = accessor.get(ICommandService);
        const setStyleParams: ISetStyleCommandParams<ITextRotation> = {
            unitId: params.unitId,
            subUnitId: params.subUnitId,
            range: params.range,
            style: {
                type: 'tr',
                value,
            },
        };

        return commandService.syncExecuteCommand(SetStyleCommand.id, setStyleParams);
    },
};
