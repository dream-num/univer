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

/* eslint-disable max-lines-per-function */

import type { IRange, Workbook } from '@univerjs/core';
import type { Editor } from '@univerjs/docs-ui';
import type { ISelectionWithCoord, ISetSelectionsOperationParams } from '@univerjs/sheets';
import type { MutableRefObject, RefObject } from 'react';
import {
    DisposableCollection,
    DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    FOCUSING_FX_BAR_EDITOR,
    ICommandService,
    IContextService,
    IUniverInstanceService,
    Quantity,
    Rectangle,
    ThemeService,
    UniverInstanceType,
} from '@univerjs/core';
import { DocSelectionManagerService } from '@univerjs/docs';
import { IEditorService } from '@univerjs/docs-ui';
import {
    deserializeRangeWithSheet,
    generateStringWithSequence,
    isFormulaReferenceAddingContext,
    isFormulaReferenceAddingTextContext,
    LexerTreeBuilder,
    sequenceNodeType,
    serializeRange,
    serializeRangeWithSheet,
    serializeRangeWithSpreadsheet,
} from '@univerjs/engine-formula';
import { IRenderManagerService } from '@univerjs/engine-render';
import { IRefSelectionsService, SetSelectionsOperation } from '@univerjs/sheets';
import { IEditorBridgeService, SetCellEditVisibleOperation, SheetSkeletonManagerService } from '@univerjs/sheets-ui';
import { useDependency, useEvent, useObservable } from '@univerjs/ui';
import { useEffect, useMemo } from 'react';
import { merge } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import type { FormulaReferenceExpressionResult } from '../../../services/formula-reference-expression.service';
import type { IFormulaReferenceExpressionState } from '../utils/formula-reference-expression';
import type { IRefSelection } from './use-highlight';
import { FormulaReferenceExpressionService } from '../../../services/formula-reference-expression.service';
import { RefSelectionsRenderService } from '../../../services/render-services/ref-selections.render.service';
import {
    findIndexFromSequenceNodes,
    findRefSequenceIndex,
} from '../../range-selector/utils/find-index-from-sequence-nodes';
import { getOffsetFromSequenceNodes } from '../../range-selector/utils/get-offset-from-sequence-nodes';
import { sequenceNodeToText } from '../../range-selector/utils/sequence-node-to-text';
import { unitRangesToText } from '../../range-selector/utils/unit-ranges-to-text';
import {
    getFormulaReferenceExpressionFragment,
    replaceFormulaReferenceExpression,
    waitForFormulaReferenceExpression,
} from '../utils/formula-reference-expression';
import { FormulaSelectingType, resolveFormulaSelectionWorkbook } from './use-formula-selection';
import { calcHighlightRanges } from './use-highlight';
import { isFormulaEditorInteractionOwner } from './use-left-and-right-arrow';
import { useStateRef } from './use-state-ref';

export const prepareSelectionChangeContext = (opts: { editor?: Editor; lexerTreeBuilder: LexerTreeBuilder }) => {
    const { editor, lexerTreeBuilder } = opts;
    const currentDocSelections = editor?.getSelectionRanges();
    const dataStream = (editor?.getDocumentData().body?.dataStream ?? '\r\n').slice(0, -2);
    const sequenceNodes = lexerTreeBuilder.sequenceNodesBuilder(dataStream.slice(1)) ?? [];
    let offset: number;

    if (currentDocSelections?.length === 1) {
        offset = currentDocSelections[0].startOffset - 1;
    } else if (dataStream.startsWith('=')) {
        offset = Math.max(dataStream.length - 1, 0);
    } else {
        return;
    }

    const nodeIndex = findIndexFromSequenceNodes(sequenceNodes, offset, false);
    const updatingRefIndex = findRefSequenceIndex(sequenceNodes, nodeIndex);
    return {
        nodeIndex,
        updatingRefIndex,
        formulaText: dataStream.slice(1),
        sequenceNodes,
        offset,
    };
};

export function insertFormulaReferenceText(formulaText: string, refText: string, offset: number): string {
    return `${formulaText.slice(0, offset)}${refText}${formulaText.slice(offset)}`;
}

export function shouldSkipFormulaReferenceUpdate(isAdd: boolean, selectionCount: number): boolean {
    return !isAdd && selectionCount === 0;
}

export function getSelectionsForFormulaRefUpdate(
    selections: IRange[],
    updatingRefIndex: number,
    isCtrlAddMode?: boolean
): { orderedSelections: IRange[]; insertedSelection?: IRange } {
    const orderedSelections = [...selections];
    if (updatingRefIndex === -1) {
        return { orderedSelections };
    }

    const insertedSelection = isCtrlAddMode ? orderedSelections.pop() : undefined;
    const activeSelection = orderedSelections.pop();
    if (activeSelection) {
        orderedSelections.splice(updatingRefIndex, 0, activeSelection);
    }

    return { orderedSelections, insertedSelection };
}

export function getLastFormulaSelection(selections: IRange[]): IRange | undefined {
    return selections[selections.length - 1];
}

/** After matching the reference's sheet, retain syntax for a range that the gesture did not change. */
export function getFormulaReferenceTextForSelection(
    reference: string,
    referenceRange: IRange,
    selection: IRange,
    serializeSelection: (range: IRange) => string
): string {
    return Rectangle.equals(referenceRange, selection) ? reference : serializeSelection(selection);
}

export interface ISelectionChangeDuplicateEndGuard<TSelection> {
    shouldSkip(selections: TSelection[], isEnd: boolean): boolean;
    reset(): void;
}

export function getFormulaSelectionIdentityKey(selection: unknown): string {
    const item = selection as Partial<IRange> & { range?: Partial<IRange>; rangeWithCoord?: Partial<IRange> };
    const range = item.rangeWithCoord ?? item.range ?? item;
    return [
        range.startRow ?? '',
        range.endRow ?? '',
        range.startColumn ?? '',
        range.endColumn ?? '',
    ].join(':');
}

export function isSameFormulaSelection(first: unknown, second: unknown): boolean {
    return getFormulaSelectionIdentityKey(first) === getFormulaSelectionIdentityKey(second);
}

const SHARED_SELECTION_CHANGE_DUPLICATE_END_GUARDS = new Map<string, ISelectionChangeDuplicateEndGuard<IRange>>();

export function getSharedSelectionChangeDuplicateEndGuard(key: string): ISelectionChangeDuplicateEndGuard<IRange> {
    let guard = SHARED_SELECTION_CHANGE_DUPLICATE_END_GUARDS.get(key);
    if (!guard) {
        guard = createSelectionChangeDuplicateEndGuard<IRange>();
        SHARED_SELECTION_CHANGE_DUPLICATE_END_GUARDS.set(key, guard);
    }

    return guard;
}

export function createSelectionChangeDuplicateEndGuard<TSelection>(): ISelectionChangeDuplicateEndGuard<TSelection> {
    let lastTransientSelectionsKey: string | undefined;
    const getSelectionsKey = (selections: TSelection[]) => selections.map(getFormulaSelectionIdentityKey).join('|');

    return {
        shouldSkip(selections, isEnd) {
            const selectionsKey = getSelectionsKey(selections);
            if (selectionsKey === lastTransientSelectionsKey) {
                return true;
            }

            if (isEnd) {
                lastTransientSelectionsKey = undefined;
                return false;
            }

            lastTransientSelectionsKey = selectionsKey;
            return false;
        },
        reset() {
            lastTransientSelectionsKey = undefined;
        },
    };
}

export function createSelectionChangeHandler<TSelection>(opts: {
    initialSelectionsCount: number;
    onSelectionsChange: (selections: TSelection[], isEnd: boolean, isCtrlAddMode?: boolean) => void;
    onDuplicateEnd?: (selections: TSelection[]) => void;
    duplicateEndGuard?: ISelectionChangeDuplicateEndGuard<TSelection>;
}) {
    let prevSelectionsCount = opts.initialSelectionsCount;
    let pendingCtrlAddCount = 0;
    const duplicateEndGuard = opts.duplicateEndGuard ?? createSelectionChangeDuplicateEndGuard<TSelection>();

    return (selections: TSelection[], isEnd: boolean, options?: { initial?: boolean; start?: boolean }) => {
        if (options?.initial) {
            // Ignore the BehaviorSubject replay when subscribing; real user selections arrive through later move events.
            return;
        }

        if (selections.length === 0) {
            return;
        }

        if (options?.start) {
            // A new gesture may intentionally select the same reference after an edit was cancelled or committed.
            duplicateEndGuard.reset();
        }

        const isCtrlAddMode = !options?.initial && prevSelectionsCount > 0 && selections.length > prevSelectionsCount;
        if (isCtrlAddMode && !isEnd) {
            pendingCtrlAddCount = selections.length;
            if (duplicateEndGuard.shouldSkip(selections, false)) {
                return;
            }
            opts.onSelectionsChange(selections, false, true);
            prevSelectionsCount = selections.length;
            pendingCtrlAddCount = 0;
            return;
        }
        const shouldApplyPendingCtrlAdd = isEnd && selections.length === pendingCtrlAddCount;
        if (duplicateEndGuard.shouldSkip(selections, isEnd)) {
            if (isEnd) {
                opts.onDuplicateEnd?.(selections);
            }
            prevSelectionsCount = selections.length;
            pendingCtrlAddCount = 0;
            return;
        }

        if (isEnd) {
            prevSelectionsCount = selections.length;
            pendingCtrlAddCount = 0;
        }

        opts.onSelectionsChange(selections, isEnd, isCtrlAddMode || shouldApplyPendingCtrlAdd);
    };
}

export function replaceFormulaControlSelection(
    selections: IRange[],
    index: number,
    newRange: IRange
): IRange[] | undefined {
    const current = selections[index];
    if (!current) {
        return undefined;
    }

    const nextRange = {
        ...newRange,
        sheetId: current.sheetId,
        unitId: current.unitId,
    };
    const nextSelections = [...selections];
    nextSelections[index] = nextRange;
    return nextSelections;
}

export function getInitialFormulaReferenceSelectionCount(renderSelectionCount: number, formulaReferenceCount: number, selectingType?: FormulaSelectingType): number {
    return Math.max(renderSelectionCount, formulaReferenceCount);
}

export const useSheetSelectionChange = (
    isNeed: boolean,
    isFocus: boolean,
    isSelectingRef: RefObject<FormulaSelectingType>,
    unitId: string,
    subUnitId: string,
    getRefSelections: () => IRefSelection[],
    isSupportAcrossSheet: boolean,
    listenSelectionSet: boolean,
    editor?: Editor,
    handleRangeChange: ((refString: string, offset: number, isEnd: boolean, isModify?: boolean) => void) = () => {},
    allowMissingEditorFocus = false,
    expressionStateRef?: MutableRefObject<IFormulaReferenceExpressionState>
) => {
    const renderManagerService = useDependency(IRenderManagerService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const commandService = useDependency(ICommandService);
    const contextService = useDependency(IContextService);
    const docSelectionManagerService = useDependency(DocSelectionManagerService);
    const editorService = useDependency(IEditorService);
    const themeService = useDependency(ThemeService);
    const lexerTreeBuilder = useDependency(LexerTreeBuilder);
    const expressionService = useDependency(FormulaReferenceExpressionService, Quantity.OPTIONAL);
    const editorBridge = useDependency(IEditorBridgeService, Quantity.OPTIONAL);

    useEffect(() => {
        if (!isFocus && expressionStateRef) expressionStateRef.current.fragment = undefined;
    }, [expressionStateRef, isFocus]);

    const workbook = univerInstanceService.getUnit<Workbook>(unitId);
    const getSheetNameById = useEvent((unitId: string, sheetId: string) => univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(sheetId)?.getName() ?? '');
    const activeSheet = useObservable(workbook?.activeSheet$);
    const contextRef = useStateRef({ activeSheet });
    const currentUnit = useObservable(useMemo(() => univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET), [univerInstanceService]));
    const activeWorkbook = resolveFormulaSelectionWorkbook(currentUnit, workbook);
    const render = renderManagerService.getRenderUnitById(activeWorkbook?.getUnitId() ?? unitId);
    const refSelectionsRenderService = render?.with(RefSelectionsRenderService);
    const sheetSkeletonManagerService = render?.with(SheetSkeletonManagerService);
    const refSelectionsService = useDependency(IRefSelectionsService);
    const duplicateEndGuard = useMemo(() => getSharedSelectionChangeDuplicateEndGuard(`${unitId}:${subUnitId}`), [subUnitId, unitId]);
    // eslint-disable-next-line complexity
    const onSelectionsChange = useEvent((selections: IRange[], isEnd: boolean, isCtrlAddMode?: boolean, isControlEdit = false) => {
        if (!editor || !isFormulaEditorInteractionOwner(editorService.getFocusId(), editor.getEditorId(), {
            fxBarFocused: contextService.getContextValue(FOCUSING_FX_BAR_EDITOR),
            allowMissingFocus: allowMissingEditorFocus,
        })) {
            return;
        }

        const ctx = prepareSelectionChangeContext({ editor, lexerTreeBuilder });
        if (!ctx) return;
        // Renaming keeps the sheet ID and editor alive, so resolve its name for this input.
        const sheetName = getSheetNameById(unitId, subUnitId);
        const { nodeIndex, updatingRefIndex, formulaText, sequenceNodes, offset } = ctx;
        // Reference handles edit an actual lexer reference, even at the end of a generated function.
        if (isControlEdit && expressionStateRef) expressionStateRef.current.fragment = undefined;
        const fragment = getFormulaReferenceExpressionFragment(expressionStateRef?.current, formulaText, offset);
        if (fragment) {
            const range = getLastFormulaSelection(selections);
            if (!range) return;
            const targetUnitId = range.unitId ?? activeWorkbook!.getUnitId();
            const targetSheetId = range.sheetId ?? activeWorkbook!.getActiveSheet().getSheetId();
            const across = targetUnitId !== unitId || targetSheetId !== subUnitId;
            const reference = unitRangesToText([{ range, unitId: targetUnitId, sheetName: getSheetNameById(targetUnitId, targetSheetId) }], isSupportAcrossSheet && across, sheetName, targetUnitId !== unitId)[0];
            const additive = isCtrlAddMode || refSelectionsRenderService?.getPointerSelectionModifiers()?.additive;
            const replacement = replaceFormulaReferenceExpression(formulaText, fragment.start, fragment.end, reference, additive);
            if (expressionStateRef) expressionStateRef.current.fragment = undefined;
            handleRangeChange(replacement.text, replacement.end, isEnd);
            return;
        }
        const isAddingReference = !isControlEdit && (isSelectingRef.current === FormulaSelectingType.NEED_ADD ||
            isFormulaReferenceAddingContext(sequenceNodes, offset) ||
            isFormulaReferenceAddingTextContext(formulaText, offset));
        if (isAddingReference) {
            if (offset !== 0) {
                if (nodeIndex === -1 && sequenceNodes.length) {
                    return;
                }
                const range = getLastFormulaSelection(selections);
                if (!range) {
                    return;
                }
                const lastNodes = sequenceNodes.splice(nodeIndex + 1);
                const rangeSheetId = range.sheetId ?? subUnitId;
                const unitRangeName = {
                    range,
                    unitId: range.unitId ?? activeWorkbook!.getUnitId(),
                    sheetName: getSheetNameById(range.unitId ?? activeWorkbook!.getUnitId(), rangeSheetId),
                };
                const isAcrossSheet = rangeSheetId !== subUnitId;
                const isAcrossWorkbook = activeWorkbook?.getUnitId() !== unitId;
                const refRanges = unitRangesToText([unitRangeName], isSupportAcrossSheet && (isAcrossSheet || isAcrossWorkbook), sheetName, isAcrossWorkbook);
                if (isFormulaReferenceAddingTextContext(formulaText, offset)) {
                    const result = insertFormulaReferenceText(formulaText, refRanges[0], offset);
                    handleRangeChange(result, offset + refRanges[0].length, isEnd);
                    return;
                }
                sequenceNodes.push({ token: refRanges[0], nodeType: sequenceNodeType.REFERENCE } as any);
                const newSequenceNodes = [...sequenceNodes, ...lastNodes];
                const result = sequenceNodeToText(newSequenceNodes);
                handleRangeChange(result, getOffsetFromSequenceNodes(sequenceNodes), isEnd);
            } else {
                const range = getLastFormulaSelection(selections);
                if (!range) {
                    return;
                }
                const rangeSheetId = range.sheetId ?? subUnitId;
                const unitRangeName = {
                    range,
                    unitId: range.unitId ?? activeWorkbook!.getUnitId(),
                    sheetName: getSheetNameById(range.unitId ?? activeWorkbook!.getUnitId(), rangeSheetId),
                };
                const isAcrossSheet = rangeSheetId !== subUnitId;
                const isAcrossWorkbook = activeWorkbook?.getUnitId() !== unitId;
                const refRanges = unitRangesToText([unitRangeName], isSupportAcrossSheet && (isAcrossSheet || isAcrossWorkbook), sheetName, isAcrossWorkbook);
                sequenceNodes.unshift({ token: refRanges[0], nodeType: sequenceNodeType.REFERENCE } as any);
                const result = sequenceNodeToText(sequenceNodes);
                handleRangeChange(result, refRanges[0].length, isEnd);
            }
        } else if (isSelectingRef.current === FormulaSelectingType.EDIT_OTHER_SHEET_REFERENCE || isSelectingRef.current === FormulaSelectingType.EDIT_OTHER_WORKBOOK_REFERENCE) {
            const last = selections.pop();
            if (!last) return;
            const node = sequenceNodes[nodeIndex];
            if (typeof node === 'object' && node.nodeType === sequenceNodeType.REFERENCE) {
                const oldToken = node.token;
                const isAcrossWorkbook = activeWorkbook?.getUnitId() !== unitId;
                if (isAcrossWorkbook) {
                    node.token = serializeRangeWithSpreadsheet(activeWorkbook?.getUnitId() ?? '', sheetName, last);
                } else {
                    node.token = sheetName === activeSheet?.getName() ? serializeRange(last) : serializeRangeWithSheet(activeSheet!.getName(), last);
                }
                const newOffset = offset + (node.token.length - oldToken.length);
                handleRangeChange(generateStringWithSequence(sequenceNodes), newOffset, isEnd);
            }
        } else {
            const { orderedSelections, insertedSelection } = getSelectionsForFormulaRefUpdate(selections, updatingRefIndex, isCtrlAddMode);
            const getRefRangeText = (range: IRange) => {
                const rangeSheetId = range.sheetId ?? subUnitId;
                const unitRangeName = {
                    range,
                    unitId: range.unitId ?? activeWorkbook!.getUnitId(),
                    sheetName: getSheetNameById(range.unitId ?? activeWorkbook!.getUnitId(), rangeSheetId),
                };
                const isAcrossWorkbook = activeWorkbook?.getUnitId() !== unitId;
                const isAcrossSheet = rangeSheetId !== subUnitId;
                const refRanges = unitRangesToText([unitRangeName], isSupportAcrossSheet && (isAcrossSheet || isAcrossWorkbook), sheetName, isAcrossWorkbook);
                return refRanges[0];
            };
            // Update all ref Selections
            let currentRefIndex = 0;
            const newTokens = sequenceNodes.map((item) => {
                if (typeof item === 'string') {
                    return item;
                }
                if (item.nodeType === sequenceNodeType.REFERENCE) {
                    const nodeRange = deserializeRangeWithSheet(item.token);
                    if (!nodeRange.sheetName) {
                        nodeRange.sheetName = sheetName;
                    }

                    if (((nodeRange.unitId || unitId) !== activeWorkbook?.getUnitId())) {
                        return item.token;
                    }

                    if (isSupportAcrossSheet) {
                        // Directly skip nodes that are not in the current sheet
                        if (contextRef.current.activeSheet?.getName() !== nodeRange.sheetName) {
                            return item.token;
                        }
                    }
                    const refIndex = currentRefIndex;
                    const selection = orderedSelections[currentRefIndex];
                    currentRefIndex++;
                    if (!selection) {
                        return '';
                    }
                    const refRangeText = getFormulaReferenceTextForSelection(item.token, nodeRange.range, selection, getRefRangeText);
                    if (insertedSelection && refIndex === updatingRefIndex) {
                        return `${refRangeText},${getRefRangeText(insertedSelection)}`;
                    }

                    return refRangeText;
                }
                return item.token;
            });

            let currentText = '';
            let newOffset;
            newTokens.forEach((item, index) => {
                currentText += item;
                if (index === nodeIndex) {
                    newOffset = currentText.length;
                }
            });
            const theLastList: string[] = [];
            for (let index = currentRefIndex; index <= orderedSelections.length - 1; index++) {
                const selection = orderedSelections[index];
                theLastList.push(getRefRangeText(selection));
            }
            const preNode = sequenceNodes[sequenceNodes.length - 1];
            const isPreNodeRef = preNode && (typeof preNode === 'string' ? false : preNode.nodeType === sequenceNodeType.REFERENCE);
            const result = `${currentText}${theLastList.length && isPreNodeRef ? ',' : ''}${theLastList.join(',')}`;
            handleRangeChange(result, !theLastList.length && newOffset ? newOffset : result.length, isEnd);
        }
    });

    useEffect(() => {
        if (refSelectionsRenderService && isNeed && editor) {
            const isInteractionOwner = () => Boolean(editor && isFormulaEditorInteractionOwner(
                editorService.getFocusId(),
                editor.getEditorId(),
                {
                    fxBarFocused: contextService.getContextValue(FOCUSING_FX_BAR_EDITOR),
                    allowMissingFocus: allowMissingEditorFocus,
                }
            ));
            const initialSelectionsCount = getInitialFormulaReferenceSelectionCount(
                refSelectionsRenderService.getSelectionDataWithStyle().length,
                getRefSelections().length,
                isSelectingRef.current
            );
            const handleSelectionsChange = createSelectionChangeHandler<ISelectionWithCoord>({
                initialSelectionsCount,
                duplicateEndGuard: {
                    shouldSkip: (selections, isEnd) => duplicateEndGuard.shouldSkip(selections.map((i) => i.rangeWithCoord), isEnd),
                    reset: duplicateEndGuard.reset,
                },
                onSelectionsChange: (selections, isEnd, isCtrlAddMode) => {
                    onSelectionsChange(selections.map((i) => i.rangeWithCoord), isEnd, isCtrlAddMode);
                },
                onDuplicateEnd: () => {
                    const ctx = prepareSelectionChangeContext({ editor, lexerTreeBuilder });
                    if (!ctx) {
                        return;
                    }
                    handleRangeChange(ctx.formulaText, ctx.offset, true);
                },
            });
            let isInitialMoveEnd = true;

            const disposableCollection = new DisposableCollection();
            interface IExpressionGesture {
                range: IRange;
                text: string;
                offset: number;
                start: number;
                end: number;
                applied: boolean;
                request?: ReturnType<typeof waitForFormulaReferenceExpression>;
                sourceOwner: unknown;
                targetOwner: unknown;
                targetSheetOwner: unknown;
                targetSheetName: string | undefined;
                documentOwner: unknown;
                sourceSheetOwner: unknown;
                editOwner: unknown;
                selectionEnd: number | undefined;
            }
            let expressionGesture: IExpressionGesture | undefined;
            let disposed = false;
            const cancelExpression = () => {
                expressionGesture?.request?.cancel();
                expressionGesture = undefined;
            };
            if (expressionService) {
                disposableCollection.add(expressionService.invalidated$.subscribe(() => {
                    // Consume this pointer gesture without falling back to an ordinary reference.
                    expressionGesture?.request?.cancel();
                }));
            }
            const applyExpression = (gesture: IExpressionGesture, result: FormulaReferenceExpressionResult | undefined) => {
                if (disposed || expressionGesture !== gesture || gesture.applied) return;
                gesture.applied = true;
                const current = prepareSelectionChangeContext({ editor, lexerTreeBuilder });
                const targetSheet = univerInstanceService.getUnit<Workbook>(gesture.range.unitId!)?.getSheetBySheetId(gesture.range.sheetId!);
                if (!isInteractionOwner() || current?.formulaText !== gesture.text || current.offset !== gesture.offset
                    || univerInstanceService.getUnit(unitId) !== gesture.sourceOwner
                    || univerInstanceService.getUnit(gesture.range.unitId!) !== gesture.targetOwner
                    || targetSheet !== gesture.targetSheetOwner || targetSheet?.getName() !== gesture.targetSheetName
                    || univerInstanceService.getUnit(editor.getEditorId()) !== gesture.documentOwner
                    || univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId) !== gesture.sourceSheetOwner
                    || editorBridge?.getEditLocation() !== gesture.editOwner
                    || editor.getSelectionRanges()?.[0]?.endOffset !== gesture.selectionEnd) {
                    return;
                }
                if (result?.status === 'generated') {
                    const expression = result.expression;
                    const fragment = replaceFormulaReferenceExpression(gesture.text, gesture.start, gesture.end, expression);
                    if (expressionStateRef) expressionStateRef.current.fragment = fragment;
                    handleRangeChange(fragment.text, fragment.end, true);
                } else if (!result) {
                    // A feature can decline a structural cell after fetching its semantic metadata.
                    onSelectionsChange([{ ...gesture.range }], true);
                }
            };
            const handleExpression = (selections: ISelectionWithCoord[], isEnd: boolean, start = false): boolean => {
                if (start) {
                    cancelExpression();
                    const editorId = editor.getEditorId();
                    // Mobile and custom callers without fragment ownership keep ordinary references.
                    if (!expressionStateRef || !expressionService?.hasProviders || (editorId !== DOCS_NORMAL_EDITOR_UNIT_ID_KEY && editorId !== DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY)) return false;
                    const modifiers = refSelectionsRenderService.getPointerSelectionModifiers();
                    if (!modifiers || modifiers.additive || modifiers.extend || modifiers.button !== 0) return false;
                    const ctx = prepareSelectionChangeContext({ editor, lexerTreeBuilder });
                    if (!ctx) return false;
                    const fragment = getFormulaReferenceExpressionFragment(expressionStateRef?.current, ctx.formulaText, ctx.offset);
                    if (!fragment && ctx.offset !== 0 && !isFormulaReferenceAddingTextContext(ctx.formulaText, ctx.offset)) return false;
                    const probe = `${ctx.formulaText.slice(0, ctx.offset)}A${ctx.formulaText.slice(ctx.offset)}`;
                    const parameter = lexerTreeBuilder.getFunctionAndParameter(probe, ctx.offset);
                    const last = selections[selections.length - 1];
                    if (!last) return false;
                    const range = {
                        ...last.rangeWithCoord,
                        unitId: last.rangeWithCoord.unitId ?? activeWorkbook!.getUnitId(),
                        sheetId: last.rangeWithCoord.sheetId ?? activeWorkbook!.getActiveSheet().getSheetId(),
                    };
                    const targetSheet = univerInstanceService.getUnit<Workbook>(range.unitId)?.getSheetBySheetId(range.sheetId);
                    const targetSheetName = targetSheet?.getName();
                    let result: ReturnType<FormulaReferenceExpressionService['resolve']>;
                    try {
                        result = expressionService.resolve({
                            sourceUnitId: unitId,
                            sourceSheetId: subUnitId,
                            unitId: range.unitId,
                            sheetId: range.sheetId,
                            range,
                            functionName: parameter?.functionName,
                            argumentIndex: parameter?.paramIndex,
                        });
                    } catch {
                        result = { status: 'unavailable' };
                    }
                    if (!result) return false;
                    const gesture: IExpressionGesture = {
                        range,
                        text: ctx.formulaText,
                        offset: ctx.offset,
                        start: fragment?.start ?? ctx.offset,
                        end: fragment?.end ?? ctx.offset,
                        applied: false,
                        sourceOwner: univerInstanceService.getUnit(unitId),
                        targetOwner: univerInstanceService.getUnit(range.unitId),
                        targetSheetOwner: targetSheet,
                        targetSheetName,
                        documentOwner: univerInstanceService.getUnit(editorId),
                        sourceSheetOwner: univerInstanceService.getUnit<Workbook>(unitId)?.getSheetBySheetId(subUnitId),
                        editOwner: editorBridge?.getEditLocation(),
                        selectionEnd: editor.getSelectionRanges()?.[0]?.endOffset,
                    };
                    expressionGesture = gesture;
                    gesture.request = waitForFormulaReferenceExpression(result, (value) => applyExpression(gesture, value));
                }
                const gesture = expressionGesture;
                if (!gesture) return false;
                const range = selections[selections.length - 1]?.rangeWithCoord;
                if (!range || !Rectangle.equals(range, gesture.range)
                    || (range.unitId ?? activeWorkbook!.getUnitId()) !== gesture.range.unitId
                    || (range.sheetId ?? activeWorkbook!.getActiveSheet().getSheetId()) !== gesture.range.sheetId) {
                    cancelExpression();
                    return false;
                }
                if (isEnd) gesture.request?.finish();
                return true;
            };
            disposableCollection.add(editor.input$.subscribe(() => {
                cancelExpression();
                if (expressionStateRef) expressionStateRef.current.fragment = undefined;
            }));
            disposableCollection.add(docSelectionManagerService.textSelection$.subscribe((event) => {
                if (event.unitId !== editor.getEditorId() || (!expressionGesture && !expressionStateRef?.current.fragment)) return;
                const current = prepareSelectionChangeContext({ editor, lexerTreeBuilder });
                if (expressionStateRef?.current.fragment && (!current || !getFormulaReferenceExpressionFragment(expressionStateRef.current, current.formulaText, current.offset))) expressionStateRef.current.fragment = undefined;
                if (expressionGesture && !expressionGesture.applied && (current?.formulaText !== expressionGesture.text || current.offset !== expressionGesture.offset || editor.getSelectionRanges()?.[0]?.endOffset !== expressionGesture.selectionEnd)) cancelExpression();
            }));
            disposableCollection.add(commandService.onCommandExecuted((command) => {
                const params = command.params as { unitId?: string; visible?: boolean } | undefined;
                if (command.id === SetCellEditVisibleOperation.id && params?.unitId === unitId && params.visible === false) {
                    cancelExpression();
                    if (expressionStateRef) expressionStateRef.current.fragment = undefined;
                }
            }));
            disposableCollection.add(refSelectionsRenderService.selectionMoveStart$.subscribe((selections) => {
                if (!isInteractionOwner()) return;
                if (!handleExpression(selections, false, true)) handleSelectionsChange(selections, false, { start: true });
            }));
            disposableCollection.add(refSelectionsRenderService.selectionMoving$.subscribe((selections) => {
                if (!isInteractionOwner()) return;
                if (!handleExpression(selections, false)) handleSelectionsChange(selections, false);
            }));
            disposableCollection.add(refSelectionsRenderService.selectionMoveEnd$.subscribe((selections) => {
                if (!isInteractionOwner()) return;
                if (!isInitialMoveEnd && handleExpression(selections, true)) return;
                handleSelectionsChange(selections, true, { initial: isInitialMoveEnd });
                isInitialMoveEnd = false;
            }));
            return () => {
                disposed = true;
                cancelExpression();
                disposableCollection.dispose();
            };
        }
    }, [activeWorkbook, allowMissingEditorFocus, commandService, contextService, docSelectionManagerService, editor, editorBridge, editorService, expressionService, expressionStateRef, getRefSelections, handleRangeChange, isNeed, lexerTreeBuilder, onSelectionsChange, refSelectionsRenderService, refSelectionsService, subUnitId, unitId, univerInstanceService]);

    useEffect(() => {
        if (isFocus && refSelectionsRenderService && editor) {
            const disposableCollection = new DisposableCollection();

            const reListen = () => {
                disposableCollection.dispose();
                const controls = refSelectionsRenderService.getSelectionControls();
                controls.forEach((control, index) => {
                    disposableCollection.add(
                        control.selectionScaling$
                            .subscribe((newRange) => {
                                const selections = refSelectionsRenderService.getSelectionDataWithStyle().map((i) => i.rangeWithCoord);
                                const nextSelections = replaceFormulaControlSelection(selections, index, newRange);
                                if (nextSelections) {
                                    onSelectionsChange(nextSelections, false, undefined, true);
                                }
                            })
                    );

                    disposableCollection.add(
                        control.selectionMoving$
                            .subscribe((newRange) => {
                                const selections = refSelectionsRenderService.getSelectionDataWithStyle().map((i) => i.rangeWithCoord);
                                const nextSelections = replaceFormulaControlSelection(selections, index, newRange);
                                if (nextSelections) {
                                    onSelectionsChange(nextSelections, true, undefined, true);
                                }
                            })
                    );
                });
            };
            const dispose = merge(
                editor.input$,
                refSelectionsService.selectionSet$,
                refSelectionsRenderService.selectionMoveEnd$
            ).pipe(debounceTime(50)
            ).subscribe(() => {
                reListen();
            });

            return () => {
                dispose.unsubscribe();
                disposableCollection.dispose();
            };
        }
    }, [editor, isFocus, onSelectionsChange, refSelectionsRenderService, refSelectionsService.selectionSet$]);

    refSelectionsRenderService?.getSelectionDataWithStyle();

    useEffect(() => {
        if (listenSelectionSet) {
            // selection changed by keyborad
            const d = commandService.onCommandExecuted((commandInfo) => {
                if (commandInfo.id !== SetSelectionsOperation.id) {
                    return;
                }
                if (!editor || !isFormulaEditorInteractionOwner(editorService.getFocusId(), editor.getEditorId(), {
                    fxBarFocused: contextService.getContextValue(FOCUSING_FX_BAR_EDITOR),
                    allowMissingFocus: allowMissingEditorFocus,
                })) {
                    return;
                }

                const params = commandInfo.params as ISetSelectionsOperationParams;
                if (params.extra !== 'formula-editor') {
                    return;
                }
                if (params.selections.length) {
                    const last = params.selections[params.selections.length - 1];
                    if (last) {
                        const { range, primary } = last;
                        // When in formula editor, if the current cell is a merged cell, only set the main cell of the merged cell as the selection.
                        if ((primary?.isMergedMainCell || primary?.isMerged) && Rectangle.contains(primary, range)) {
                            range.startRow = primary.startRow;
                            range.endRow = primary.startRow;
                            range.startColumn = primary.startColumn;
                            range.endColumn = primary.startColumn;
                        }
                        range.unitId = params.unitId;
                        range.sheetId = params.subUnitId;

                        const ctx = prepareSelectionChangeContext({ editor, lexerTreeBuilder });
                        const isAdd = isSelectingRef.current === FormulaSelectingType.NEED_ADD ||
                            Boolean(ctx && (
                                isFormulaReferenceAddingContext(ctx.sequenceNodes, ctx.offset) ||
                                isFormulaReferenceAddingTextContext(ctx.formulaText, ctx.offset)
                            ));
                        const selections: IRange[] = (refSelectionsRenderService?.getSelectionDataWithStyle() ?? []).map((i) => i.rangeWithCoord);
                        if (isAdd) {
                            if (selections.length > 0 && isSameFormulaSelection(selections[selections.length - 1], range)) {
                                return;
                            }
                            selections.push(range);
                        } else {
                            if (shouldSkipFormulaReferenceUpdate(isAdd, selections.length)) {
                                return;
                            }
                            selections[selections.length - 1] = range;
                        }
                        if (duplicateEndGuard.shouldSkip(selections, true)) {
                            return;
                        }
                        onSelectionsChange(selections, true);
                    }
                }
            });

            return () => {
                d.dispose();
            };
        }
    }, [commandService, contextService, duplicateEndGuard, editor, editorService, isSelectingRef, lexerTreeBuilder, listenSelectionSet, onSelectionsChange, refSelectionsRenderService]);

    useEffect(() => {
        if (!editor) {
            return;
        }
        const sub = docSelectionManagerService.textSelection$.subscribe((e) => {
            if (e.unitId !== editor.getEditorId()) {
                return;
            }

            calcHighlightRanges({
                unitId,
                subUnitId,
                refSelections: getRefSelections(),
                editor,
                refSelectionsService,
                refSelectionsRenderService,
                sheetSkeletonManagerService,
                themeService,
                univerInstanceService,
                currentWorkbook: activeWorkbook!,
            });
        });

        return () => sub.unsubscribe();
    }, [docSelectionManagerService.textSelection$, editor, getRefSelections, refSelectionsRenderService, refSelectionsService, sheetSkeletonManagerService, subUnitId, themeService, unitId, univerInstanceService]);
};
