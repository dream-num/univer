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

import type { Worksheet } from '@univerjs/core';
import type { ISelectionWithStyle } from '@univerjs/sheets';
import type { IValueOption, MobileDrawerSnap } from '@univerjs/ui';
import {
    DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY,
    EDITOR_ACTIVATED,
    FOCUSING_COMMON_DRAWINGS,
    FOCUSING_FX_BAR_EDITOR,
    ICommandService,
    IContextService,
    Injector,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    UniverInstanceType,
} from '@univerjs/core';
import { Button, clsx, resetButtonClassName, useMobileKeyboardViewportLayout } from '@univerjs/design';
import { IEditorService } from '@univerjs/docs-ui';
import { DeviceInputEventType, IRenderManagerService } from '@univerjs/engine-render';
import { CloseIcon, KeyboardIcon, MenuIcon, MoreLeftIcon } from '@univerjs/icons';
import {
    checkRangesEditablePermission,
    getPrimaryForRange,
    RangeProtectionRuleModel,
    SheetsSelectionsService,
    WorksheetSetCellValuePermission,
} from '@univerjs/sheets';
import {
    ContextMenuGroup,
    ContextMenuPosition,
    ILayoutService,
    IMenuManagerService,
    IRibbonService,
    MobileDrawer,
    MobileMenu,
    RibbonPosition,
    RibbonStartGroup,
    useConfigValue,
    useDependency,
    useObservable,
} from '@univerjs/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { map, merge, of, startWith } from 'rxjs';
import type { IUniverSheetsUIConfig } from '../../../config/config';
import type { LocaleKey } from '../../../locale/types';
import type { IMobileStyleCommand, MobileStyleView } from './MobileStylePanel';
import { ScrollCommand, SetScrollRelativeCommand } from '../../../commands/commands/set-scroll.command';
import { SetCellEditVisibleOperation } from '../../../commands/operations/cell-edit.operation';
import { SHEETS_UI_PLUGIN_CONFIG_KEY } from '../../../config/config';
import {
    MOBILE_FORMULA_OPERATOR_BAR_HEIGHT,
    MOBILE_FORMULA_OPERATORS_VISIBLE,
    MOBILE_KEYBOARD_VISIBLE,
} from '../../../consts/mobile-context';
import { IEditorBridgeService } from '../../../services/editor-bridge.service';
import { ISheetEmbedRuntimeFocusCoordinator } from '../../../services/sheet-embed-integration.service';
import { useActiveWorkbook } from '../../hook';
import { MobileStylePanel } from './MobileStylePanel';

type MobileSheetPanelTab = 'insert' | 'operation' | 'style';
type MobileMenuSource = 'insert' | 'data' | 'operation';

interface IMobileMenuNavigation {
    source: MobileMenuSource;
    title?: string;
    onBack: () => void;
}

interface IMobileSheetPanelTab {
    key: MobileSheetPanelTab;
    title: LocaleKey;
}

const MOBILE_SHEET_PANEL_TABS: IMobileSheetPanelTab[] = [
    { key: 'insert', title: 'sheets-ui.mobile.insert' },
    { key: 'operation', title: 'sheets-ui.mobile.operation' },
    { key: 'style', title: 'sheets-ui.mobile.style' },
];

const MOBILE_CELL_SAFE_PADDING = 48;

export function getMobileCellRevealOffset(cellTop: number, cellBottom: number, safeTop: number, safeBottom: number): number {
    if (cellTop < safeTop) return cellTop - safeTop;
    if (cellBottom > safeBottom) return cellBottom - safeBottom;
    return 0;
}

export function getMobileCellCenterOffset(cellTop: number, cellBottom: number, safeTop: number, safeBottom: number): number {
    return (cellTop + cellBottom - safeTop - safeBottom) / 2;
}

export function getMobileEditingMenuBottomOffset(formulaOperatorsVisible: boolean): number {
    return 72 + (formulaOperatorsVisible ? MOBILE_FORMULA_OPERATOR_BAR_HEIGHT : 0);
}

export function normalizeMobileSelectionPrimary(
    selections: Readonly<ISelectionWithStyle[]>,
    worksheet: Pick<Worksheet, 'getMergedCell'>
): ISelectionWithStyle[] | null {
    const lastIndex = selections.length - 1;
    if (lastIndex < 0 || selections[lastIndex].primary) return null;

    return selections.map((selection, index) => ({
        range: { ...selection.range },
        primary: index === lastIndex
            ? getPrimaryForRange(selection.range, worksheet)
            : selection.primary ? { ...selection.primary } : null,
        style: selection.style ? { ...selection.style } : selection.style,
    }));
}

export function getMobileMenuCommand(params: IValueOption | IMobileStyleCommand): {
    commandId: string;
    commandParams?: Record<string, unknown>;
} | null {
    const commandId = ('commandId' in params ? params.commandId : undefined) ?? params.id;
    if (typeof commandId !== 'string') {
        return null;
    }

    if (!('params' in params)) {
        return {
            commandId,
            commandParams: typeof params.value === 'undefined' ? undefined : { value: params.value },
        };
    }

    const fallbackParams = typeof params.params === 'function'
        ? params.params(typeof params.value === 'string' || typeof params.value === 'number' ? params.value : undefined)
        : params.params;
    const commandParams = typeof params.value === 'undefined' ? fallbackParams : { value: params.value };

    return {
        commandId,
        commandParams,
    };
}

export function MobileSheetActionPanel() {
    const instances = useDependency(IUniverInstanceService);
    const injector = useDependency(Injector);
    const localeService = useDependency(LocaleService);
    const focusCoordinator = injector.has(ISheetEmbedRuntimeFocusCoordinator)
        ? injector.get(ISheetEmbedRuntimeFocusCoordinator)
        : undefined;
    const resolveChildOwnsTools = () => {
        const scope = focusCoordinator?.resolveActiveChildSessionRuntimeScope();
        return scope != null && scope.hostUnitId === instances.getCurrentUnitOfType(UniverInstanceType.UNIVER_SHEET)?.getUnitId() && scope.childType !== UniverInstanceType.UNIVER_SHEET;
    };
    const childOwnsTools = useObservable(
        () => focusCoordinator?.runtimeSessionChanged$.pipe(startWith(undefined), map(resolveChildOwnsTools)) ?? of(false),
        resolveChildOwnsTools(),
        false,
        [focusCoordinator, instances]
    );
    const contextService = useDependency(IContextService);
    const focusingDrawing = useObservable(
        () => contextService.subscribeContextValue$(FOCUSING_COMMON_DRAWINGS).pipe(map(Boolean)),
        Boolean(contextService.getContextValue(FOCUSING_COMMON_DRAWINGS)),
        false,
        [contextService]
    );

    function exitDrawingSelection() {
        const workbook = instances.getCurrentUnitOfType(UniverInstanceType.UNIVER_SHEET);
        const transformer = workbook
            ? injector.get(IRenderManagerService).getRenderUnitById(workbook.getUnitId())?.scene.getTransformer()
            : undefined;
        transformer?.finishTransform();
        transformer?.clearSelectedObjects();
        contextService.setContextValue(FOCUSING_COMMON_DRAWINGS, false);
    }

    if (childOwnsTools) {
        return null;
    }

    if (focusingDrawing) {
        return (
            <Button
                type="button"
                variant="primary"
                size="large"
                className="
                  univer-pointer-events-auto univer-absolute univer-bottom-14 univer-right-4 univer-z-50 univer-h-12
                  univer-rounded-full univer-px-4 univer-shadow-lg
                "
                style={{ marginBottom: 'env(safe-area-inset-bottom, 0px)' }}
                onClick={exitDrawingSelection}
            >
                <MoreLeftIcon />
                {localeService.t<LocaleKey>('sheets-ui.mobile.back')}
            </Button>
        );
    }

    return <MobileSheetActionPanelContent />;
}

function MobileSheetActionPanelContent() {
    const workbook = useActiveWorkbook();
    const commandService = useDependency(ICommandService);
    const contextService = useDependency(IContextService);
    const editorBridgeService = useDependency(IEditorBridgeService);
    const editorService = useDependency(IEditorService);
    const layoutService = useDependency(ILayoutService);
    const localeService = useDependency(LocaleService);
    const menuManagerService = useDependency(IMenuManagerService);
    const ribbonService = useDependency(IRibbonService);
    const selectionManagerService = useDependency(SheetsSelectionsService);
    const injector = useDependency(Injector);
    const permissionService = useDependency(IPermissionService);
    const rangeProtectionRuleModel = useDependency(RangeProtectionRuleModel);
    const config = useConfigValue<IUniverSheetsUIConfig>(SHEETS_UI_PLUGIN_CONFIG_KEY);
    const editingDisabled = useObservable(
        () => merge(
            workbook?.activeSheet$ ?? [],
            selectionManagerService.selectionMoveEnd$,
            selectionManagerService.selectionSet$,
            permissionService.permissionPointUpdate$,
            rangeProtectionRuleModel.ruleChange$
        ).pipe(startWith(null), map(() => !canEditCell())),
        true,
        false,
        [workbook, selectionManagerService, permissionService, rangeProtectionRuleModel, injector, config?.disableEdit]
    );
    const ribbon = useObservable(ribbonService.ribbon$, []);
    const operationSchemas = useObservable(
        () => menuManagerService.menuChanged$.pipe(
            startWith(undefined),
            map(() => menuManagerService.getMenuByPositionKey(ContextMenuPosition.MAIN_AREA).filter((schema) =>
                schema.key === ContextMenuGroup.QUICK ||
                schema.key === ContextMenuGroup.LAYOUT
            ))
        ),
        [],
        false,
        [menuManagerService]
    );
    const editing = useObservable(
        () => editorBridgeService.visible$.pipe(map((state) => state.visible)),
        false,
        false,
        [editorBridgeService]
    );
    const keyboardVisible = useObservable(
        () => contextService.subscribeContextValue$(MOBILE_KEYBOARD_VISIBLE).pipe(map(Boolean)),
        Boolean(contextService.getContextValue(MOBILE_KEYBOARD_VISIBLE)),
        false,
        [contextService]
    );
    const formulaOperatorsVisible = useObservable(
        () => contextService.subscribeContextValue$(MOBILE_FORMULA_OPERATORS_VISIBLE).pipe(map(Boolean)),
        Boolean(contextService.getContextValue(MOBILE_FORMULA_OPERATORS_VISIBLE)),
        false,
        [contextService]
    );
    const [activeTab, setActiveTab] = useState<MobileSheetPanelTab>('insert');
    const [toolsOpen, setToolsOpen] = useState(false);
    const [drawerSnap, setDrawerSnap] = useState<MobileDrawerSnap>('compact');
    const [styleViewStack, setStyleViewStack] = useState<MobileStyleView[]>([]);
    const [menuNavigation, setMenuNavigation] = useState<IMobileMenuNavigation | null>(null);
    const [recentColors, setRecentColors] = useState<string[]>([]);
    const editingMenuRef = useRef<HTMLButtonElement>(null);
    const launcherRef = useRef<HTMLButtonElement>(null);
    const restoreLauncherFocusRef = useRef(false);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const backButtonRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);
    const keyboardLayout = useMobileKeyboardViewportLayout(editingMenuRef);
    const currentStyleView = styleViewStack[styleViewStack.length - 1] ?? null;
    const nestedTitle = currentStyleView?.title ?? menuNavigation?.title;

    const insertSchemas = useMemo(
        () => ribbon.find((group) => group.key === RibbonPosition.INSERT)?.children?.flatMap((group) => group.children ?? []) ?? [],
        [ribbon]
    );
    const dataSchemas = useMemo(
        () => ribbon.find((group) => group.key === RibbonPosition.DATA)?.children?.flatMap((group) => group.children ?? []) ?? [],
        [ribbon]
    );
    const styleGroups = useMemo(() => {
        const startGroups = ribbon.find((group) => group.key === RibbonPosition.START)?.children ?? [];
        return startGroups.filter((group) =>
            group.key === RibbonStartGroup.FORMAT ||
            group.key === RibbonStartGroup.LAYOUT ||
            group.key === RibbonStartGroup.NUMBER
        );
    }, [ribbon]);
    const createNavigationHandler = useCallback((source: MobileMenuSource) => (
        navigation: { title?: string; onBack: () => void } | null
    ) => {
        setMenuNavigation((current) => navigation
            ? { ...navigation, source }
            : current?.source === source ? null : current);
    }, []);
    const handleInsertNavigation = useMemo(() => createNavigationHandler('insert'), [createNavigationHandler]);
    const handleDataNavigation = useMemo(() => createNavigationHandler('data'), [createNavigationHandler]);
    const handleOperationNavigation = useMemo(() => createNavigationHandler('operation'), [createNavigationHandler]);

    const ensureActiveCellVisible = useCallback(async (safeBottom: number, center = false) => {
        editorBridgeService.refreshEditCellPosition(false);
        const state = editorBridgeService.getEditCellState();
        const selectionRange = selectionManagerService.getCurrentLastSelection()?.range;
        if (!state && !selectionRange) return;

        if (state) {
            const cellTop = state.canvasOffset.top + state.position.startY;
            const cellBottom = state.canvasOffset.top + state.position.endY;
            const safeTop = state.canvasOffset.top + MOBILE_CELL_SAFE_PADDING;
            const targetBottom = safeBottom - MOBILE_CELL_SAFE_PADDING;
            const offsetY = center
                ? getMobileCellCenterOffset(cellTop, cellBottom, safeTop, targetBottom)
                : getMobileCellRevealOffset(cellTop, cellBottom, safeTop, targetBottom);
            if (offsetY === 0) return;

            await commandService.executeCommand(SetScrollRelativeCommand.id, { offsetY });
            editorBridgeService.refreshEditCellPosition(false);
            return;
        }

        const workbookModel = workbook;
        const sheet = workbookModel?.getActiveSheet();
        if (!workbookModel || !sheet || !selectionRange) return;
        const { ySplit } = sheet.getFreeze();
        await commandService.executeCommand(ScrollCommand.id, {
            unitId: workbookModel.getUnitId(),
            sheetId: sheet.getSheetId(),
            sheetViewStartRow: Math.max(0, selectionRange.startRow - ySplit),
            offsetY: 0,
        });
        editorBridgeService.refreshEditCellPosition(false);
    }, [commandService, editorBridgeService, selectionManagerService, workbook]);

    useEffect(() => {
        if (!editing) return undefined;

        const visualViewport = window.visualViewport;
        let frame = 0;
        const revealEditingCell = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const visibleBottom = visualViewport
                    ? visualViewport.offsetTop + visualViewport.height
                    : window.innerHeight;
                ensureActiveCellVisible(visibleBottom - 48, keyboardVisible).catch(() => undefined);
            });
        };
        revealEditingCell();
        visualViewport?.addEventListener('resize', revealEditingCell);
        const selectionSubscription = selectionManagerService.selectionMoveEnd$.subscribe(revealEditingCell);

        return () => {
            cancelAnimationFrame(frame);
            visualViewport?.removeEventListener('resize', revealEditingCell);
            selectionSubscription.unsubscribe();
        };
    }, [editing, ensureActiveCellVisible, keyboardVisible, selectionManagerService]);

    useEffect(() => {
        if (!toolsOpen || drawerSnap === 'expanded') return undefined;

        const frame = requestAnimationFrame(() => {
            const panelTop = panelRef.current?.getBoundingClientRect().top;
            if (panelTop != null) {
                ensureActiveCellVisible(panelTop).catch(() => undefined);
            }
        });
        return () => cancelAnimationFrame(frame);
    }, [drawerSnap, ensureActiveCellVisible, toolsOpen]);

    useEffect(() => {
        if (contentRef.current) contentRef.current.scrollTop = 0;
    }, [activeTab, menuNavigation?.title, styleViewStack.length]);

    // The launcher unmounts when the panel opens, so hand keyboard focus to the panel. Otherwise
    // focus falls back to the document body and Escape never reaches the panel.
    useEffect(() => {
        if (!toolsOpen) return;

        const panel = panelRef.current;
        const target = panel?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? closeButtonRef.current;
        target?.focus({ preventScroll: true });
    }, [toolsOpen]);

    // Switching tabs or entering/leaving a nested view (for example Style, then More formats) removes the
    // focused control. Keep focus in the panel so Escape still reaches it, but never steal it from a control
    // that still owns focus.
    useEffect(() => {
        if (!toolsOpen) return;

        const panel = panelRef.current;
        const focused = panel?.ownerDocument.activeElement;
        if (!panel || (focused && focused !== panel.ownerDocument.body)) return;

        const target = backButtonRef.current
            ?? panel.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
            ?? closeButtonRef.current;
        target?.focus({ preventScroll: true });
    }, [toolsOpen, activeTab, currentStyleView, menuNavigation]);

    useEffect(() => {
        if (toolsOpen || !restoreLauncherFocusRef.current) return;

        restoreLauncherFocusRef.current = false;
        const launcher = launcherRef.current;
        // Only reclaim focus when the dismissed panel left it nowhere; another control may own it already.
        const focused = launcher?.ownerDocument.activeElement;
        if (launcher && (!focused || focused === launcher.ownerDocument.body)) {
            launcher.focus({ preventScroll: true });
        }
    }, [toolsOpen]);

    if (!workbook) {
        return null;
    }

    function closeTools() {
        setToolsOpen(false);
        setDrawerSnap('compact');
        setStyleViewStack([]);
        setMenuNavigation(null);
    }

    // Explicit dismissal (close button, Escape, swipe down) hands focus back to the launcher.
    function dismissTools() {
        restoreLauncherFocusRef.current = true;
        closeTools();
    }

    async function openTools() {
        restoreLauncherFocusRef.current = false;
        if (editing) {
            await commandService.executeCommand(SetCellEditVisibleOperation.id, {
                visible: false,
                eventType: DeviceInputEventType.PointerDown,
                unitId: workbook!.getUnitId(),
            });
        }
        contextService.setContextValue(EDITOR_ACTIVATED, false);
        contextService.setContextValue(FOCUSING_FX_BAR_EDITOR, false);
        ensureSelectionPrimary();
        setDrawerSnap('compact');
        setToolsOpen(true);
    }

    function ensureSelectionPrimary() {
        const selections = selectionManagerService.getCurrentSelections();
        const normalized = normalizeMobileSelectionPrimary(selections, workbook!.getActiveSheet());
        if (normalized) selectionManagerService.setSelections(normalized);
    }

    function openKeyboard() {
        if (!canEditCell()) {
            return;
        }

        closeTools();
        layoutService.focus();

        if (editing) {
            contextService.setContextValue(FOCUSING_FX_BAR_EDITOR, true);
            editorService.focus(DOCS_FORMULA_BAR_EDITOR_UNIT_ID_KEY);
            return;
        }

        commandService.executeCommand(SetCellEditVisibleOperation.id, {
            visible: true,
            eventType: DeviceInputEventType.Dblclick,
            unitId: workbook!.getUnitId(),
        }).catch(() => undefined);
    }

    function canEditCell() {
        const worksheet = workbook?.getActiveSheet();
        const primary = selectionManagerService.getCurrentLastSelection()?.primary;
        if (config?.disableEdit || !workbook || !worksheet || !primary) {
            return false;
        }

        const unitId = workbook.getUnitId();
        const subUnitId = worksheet.getSheetId();
        return permissionService.getPermissionPoint(new WorksheetSetCellValuePermission(unitId, subUnitId).id)?.value === true
            && checkRangesEditablePermission(injector, unitId, subUnitId, [{
                startRow: primary.actualRow,
                endRow: primary.actualRow,
                startColumn: primary.actualColumn,
                endColumn: primary.actualColumn,
            }]);
    }

    function executeMenuItem(params: IValueOption | IMobileStyleCommand): boolean {
        const command = getMobileMenuCommand(params);
        if (!command) {
            return false;
        }

        ensureSelectionPrimary();
        commandService.executeCommand(command.commandId, command.commandParams).catch(() => undefined);
        return true;
    }

    function executeMenuItemAndClose(params: IValueOption | IMobileStyleCommand) {
        if (executeMenuItem(params)) {
            closeTools();
        }
    }

    if (editing) {
        return (
            <button
                ref={editingMenuRef}
                type="button"
                aria-label={localeService.t<LocaleKey>('sheets-ui.mobile.openTools')}
                className={clsx(resetButtonClassName, `
                  univer-pointer-events-auto univer-absolute univer-right-4 univer-z-30 univer-flex univer-size-12
                  univer-items-center univer-justify-center univer-rounded-full univer-bg-primary-600 univer-text-xl
                  univer-text-gray-0 univer-shadow-lg univer-transition-[bottom] univer-duration-150
                  active:univer-bg-primary-700
                `)}
                style={{
                    bottom: (keyboardLayout?.bottom ?? 0) + getMobileEditingMenuBottomOffset(formulaOperatorsVisible),
                }}
                onClick={() => openTools().catch(() => undefined)}
            >
                <MenuIcon />
            </button>
        );
    }

    if (!toolsOpen) {
        return (
            <div
                className="
                  univer-pointer-events-none univer-absolute univer-bottom-14 univer-right-4 univer-z-20 univer-flex
                  univer-gap-2
                "
                style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
            >
                <button
                    type="button"
                    aria-label={localeService.t<LocaleKey>('sheets-ui.shortcut.sheet.start-editing')}
                    disabled={editingDisabled}
                    className={clsx(resetButtonClassName, `
                      univer-pointer-events-auto univer-flex univer-size-12 univer-items-center univer-justify-center
                      univer-rounded-full univer-bg-gray-0 univer-text-xl univer-text-primary-600 univer-shadow-lg
                      active:univer-bg-gray-100
                      disabled:univer-cursor-not-allowed disabled:univer-opacity-40
                      dark:!univer-bg-gray-800 dark:!univer-text-primary-400
                      dark:active:!univer-bg-gray-700
                    `)}
                    onClick={openKeyboard}
                >
                    <KeyboardIcon />
                </button>
                <button
                    ref={launcherRef}
                    type="button"
                    aria-label={localeService.t<LocaleKey>('sheets-ui.mobile.openTools')}
                    className={clsx(resetButtonClassName, `
                      univer-pointer-events-auto univer-flex univer-size-12 univer-items-center univer-justify-center
                      univer-rounded-full univer-bg-primary-600 univer-text-xl univer-text-gray-0 univer-shadow-lg
                      active:univer-bg-primary-700
                    `)}
                    onClick={() => openTools().catch(() => undefined)}
                >
                    <MenuIcon />
                </button>
            </div>
        );
    }

    const closeButton = (
        <button
            ref={closeButtonRef}
            type="button"
            aria-label={localeService.t<LocaleKey>('sheets-ui.mobile.closeTools')}
            className={clsx(resetButtonClassName, `
              univer-flex univer-size-10 univer-shrink-0 univer-items-center univer-justify-center univer-rounded-full
              univer-text-gray-700
              active:univer-bg-gray-100
              dark:!univer-text-gray-300
              dark:active:!univer-bg-gray-700
              [&>svg]:univer-size-5
            `)}
            onClick={dismissTools}
        >
            <CloseIcon />
        </button>
    );

    return (
        <MobileDrawer
            panelRef={panelRef}
            contentRef={contentRef}
            componentName="mobile-sheet-action-panel"
            snap={drawerSnap}
            expandLabel={localeService.t<LocaleKey>('sheets-ui.mobile.expandTools')}
            collapseLabel={localeService.t<LocaleKey>('sheets-ui.mobile.collapseTools')}
            onSnapChange={setDrawerSnap}
            onClose={dismissTools}
            closeOnEscape
            floatingActions={(
                <button
                    type="button"
                    aria-label={localeService.t<LocaleKey>('sheets-ui.shortcut.sheet.start-editing')}
                    disabled={editingDisabled}
                    className={clsx(resetButtonClassName, `
                      univer-pointer-events-auto univer-flex univer-size-12 univer-items-center univer-justify-center
                      univer-rounded-full univer-bg-gray-0 univer-text-xl univer-text-primary-600 univer-shadow-lg
                      active:univer-bg-gray-100
                      disabled:univer-cursor-not-allowed disabled:univer-opacity-40
                      dark:!univer-bg-gray-800 dark:!univer-text-primary-400
                      dark:active:!univer-bg-gray-700
                    `)}
                    onClick={openKeyboard}
                >
                    <KeyboardIcon />
                </button>
            )}
            header={nestedTitle
                ? (
                    <div
                        className="
                          univer-grid univer-h-12 univer-flex-1 univer-grid-cols-[56px_minmax(0,1fr)_56px]
                          univer-items-center univer-px-2
                        "
                    >
                        <button
                            ref={backButtonRef}
                            type="button"
                            aria-label={localeService.t<LocaleKey>('sheets-ui.mobile.back')}
                            className={clsx(resetButtonClassName, `
                              univer-flex univer-size-12 univer-items-center univer-justify-center univer-rounded-full
                              univer-text-gray-700
                              active:univer-bg-gray-100
                              dark:!univer-text-gray-300
                              dark:active:!univer-bg-gray-700
                              [&>svg]:univer-size-6
                            `)}
                            onClick={() => currentStyleView
                                ? setStyleViewStack((stack) => stack.slice(0, -1))
                                : menuNavigation?.onBack()}
                        >
                            <MoreLeftIcon />
                        </button>
                        <div
                            className="
                              univer-truncate univer-text-center univer-text-sm univer-font-semibold
                              univer-text-gray-900
                              dark:!univer-text-gray-100
                            "
                        >
                            {nestedTitle}
                        </div>
                        <div className="univer-flex univer-justify-end">{closeButton}</div>
                    </div>
                )
                : (
                    <>
                        <div className="univer-grid univer-h-10 univer-flex-1 univer-grid-cols-3">
                            {MOBILE_SHEET_PANEL_TABS.map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === tab.key}
                                    className={clsx(resetButtonClassName, `
                                      univer-relative univer-flex univer-min-h-10 univer-items-center
                                      univer-justify-center univer-text-base univer-font-semibold univer-text-gray-900
                                      dark:!univer-text-gray-100
                                    `, {
                                        'univer-text-primary-600 dark:!univer-text-primary-400': activeTab === tab.key,
                                    })}
                                    onClick={() => {
                                        setActiveTab(tab.key);
                                        setStyleViewStack([]);
                                        setMenuNavigation(null);
                                    }}
                                >
                                    {localeService.t<LocaleKey>(tab.title)}
                                    {activeTab === tab.key && (
                                        <span
                                            className="
                                              univer-absolute univer-bottom-0 univer-h-0.5 univer-w-8
                                              univer-rounded-full univer-bg-primary-600
                                            "
                                        />
                                    )}
                                </button>
                            ))}
                        </div>
                        {closeButton}
                    </>
                )}
        >
            {activeTab === 'insert' && (
                <MobileMenu
                    schemas={insertSchemas}
                    menuManagerService={menuManagerService}
                    showHeader={false}
                    onNavigationChange={handleInsertNavigation}
                    onOptionSelect={executeMenuItemAndClose}
                />
            )}
            {activeTab === 'style' && (
                <MobileStylePanel
                    groups={styleGroups}
                    currentView={currentStyleView}
                    recentColors={recentColors}
                    onOpenView={(view) => {
                        setMenuNavigation(null);
                        setStyleViewStack((stack) => [...stack, view]);
                    }}
                    onBack={() => setStyleViewStack((stack) => stack.slice(0, -1))}
                    onExecute={currentStyleView?.kind === 'number-format' ||
                        currentStyleView?.kind === 'custom-number-format'
                        ? executeMenuItemAndClose
                        : executeMenuItem}
                    onUseColor={(color) => setRecentColors((colors) => [
                        color,
                        ...colors.filter((item) => item.toUpperCase() !== color.toUpperCase()),
                    ].slice(0, 8))}
                />
            )}
            {activeTab === 'operation' && (
                <div className="univer-grid univer-gap-3">
                    {dataSchemas.length > 0 && (!menuNavigation || menuNavigation.source === 'data') && (
                        <MobileMenu
                            schemas={dataSchemas}
                            menuManagerService={menuManagerService}
                            showHeader={false}
                            onNavigationChange={handleDataNavigation}
                            onOptionSelect={executeMenuItemAndClose}
                        />
                    )}
                    {(!menuNavigation || menuNavigation.source === 'operation') && (
                        <MobileMenu
                            schemas={operationSchemas}
                            menuManagerService={menuManagerService}
                            showHeader={false}
                            onNavigationChange={handleOperationNavigation}
                            onOptionSelect={executeMenuItemAndClose}
                        />
                    )}
                </div>
            )}
        </MobileDrawer>
    );
}
