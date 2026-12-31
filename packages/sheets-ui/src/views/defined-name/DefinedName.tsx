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

import type { Workbook, Worksheet } from '@univerjs/core';
import type { IDefinedNamesServiceParam } from '@univerjs/engine-formula';
import type { ChangeEvent, KeyboardEvent } from 'react';
import {
    debounce,
    generateRandomId,
    ICommandService,
    IUniverInstanceService,
    SheetTypes,
    ThemeService,
    UniverInstanceType,
} from '@univerjs/core';
import { borderRightClassName, clsx, Dropdown } from '@univerjs/design';
import {
    deserializeRangeWithSheet,
    IDefinedNamesService,
    IFunctionService,
    ISuperTableService,
    LexerTreeBuilder,
} from '@univerjs/engine-formula';
import { MoreDownIcon } from '@univerjs/icons';
import {
    getPrimaryForRange,
    InsertDefinedNameCommand,
    SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
    SetSelectionsOperation,
    SetWorksheetShowCommand,
    SheetPermissionCheckController,
    SheetsSelectionsService,
    WorkbookEditablePermission,
} from '@univerjs/sheets';
import { ILayoutService, useDependency } from '@univerjs/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IScrollToCellCommandParams } from '../../commands/commands/set-scroll.command';
import { ScrollToCellCommand } from '../../commands/commands/set-scroll.command';
import { genNormalSelectionStyle } from '../../services/selection/const';
import {
    DefinedNameBoxActionType,
    getAbsoluteRefStringFromSelection,
    getScopedNameBoxNames,
    resolveDefinedNameBoxAction,
} from '../../services/utils/defined-name-utils';
import { useActiveWorkbook, useActiveWorksheet, useVisibleDefinedNames } from '../hook';
import { DefinedNameOverlay } from './DefinedNameOverlay';

interface INameBoxSelection {
    absoluteRef: string;
    address: string;
    preferredDefinedNameId?: string;
}

export function DefinedName({ disable }: { disable: boolean }) {
    const definedNamesService = useDependency(IDefinedNamesService);
    const commandService = useDependency(ICommandService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const selectionManagerService = useDependency(SheetsSelectionsService);
    const lexerTreeBuilder = useDependency(LexerTreeBuilder);
    const superTableService = useDependency(ISuperTableService);
    const functionService = useDependency(IFunctionService);
    const layoutService = useDependency(ILayoutService);
    const sheetPermissionCheckController = useDependency(SheetPermissionCheckController);

    const workbook = useActiveWorkbook()!;
    const worksheet = useActiveWorksheet(workbook);
    const isGridSheet = !!worksheet && (worksheet.getConfig().type ?? SheetTypes.GRID) === SheetTypes.GRID;
    const disabled = disable || !isGridSheet;
    const unitId = workbook?.getUnitId();
    const sheetId = worksheet?.getSheetId();
    const themeService = useDependency(ThemeService);
    const definedNames = useVisibleDefinedNames(unitId);
    const scopedNames = useMemo(() => getScopedNameBoxNames(definedNames, sheetId), [definedNames, sheetId]);

    const readCurrentRange = useCallback((): INameBoxSelection | undefined => {
        const currentWorkbook = univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
        const currentSheet = currentWorkbook?.getActiveSheet();
        const currentRange = definedNamesService.getCurrentRange();
        if (!currentWorkbook || !currentSheet
            || currentRange.unitId !== currentWorkbook.getUnitId() || currentRange.sheetId !== currentSheet.getSheetId()) {
            return;
        }

        const selections = selectionManagerService.getCurrentSelections();
        const absoluteRef = getAbsoluteRefStringFromSelection(currentWorkbook, selections, lexerTreeBuilder);
        return { absoluteRef, address: definedNamesService.getCurrentRangeForString() };
    }, [definedNamesService, lexerTreeBuilder, selectionManagerService, univerInstanceService]);

    // The non-replaying range event may precede mounting the name box.
    const [selection, setSelection] = useState(readCurrentRange);
    const rangeString = useMemo(() => {
        if (!selection) return '';
        if (selection.preferredDefinedNameId) {
            const preferred = definedNames.find((item) => item.id === selection.preferredDefinedNameId);
            if (preferred?.formulaOrRefString === selection.absoluteRef) return preferred.name;
        }
        return definedNames.find((item) => item.formulaOrRefString === selection.absoluteRef)?.name ?? selection.address;
    }, [definedNames, selection]);
    const [draft, setDraft] = useState<string>();
    const inputValue = draft ?? rangeString;
    const [popup, setPopup] = useState<'search' | 'all' | null>(null);
    const rows = useMemo(() => {
        if (popup !== 'search') return definedNames;
        const query = draft?.toLowerCase();
        if (!query) return [];
        const matches: IDefinedNamesServiceParam[] = [];
        for (const [name, item] of scopedNames) {
            if (name.includes(query)) matches.push(item);
        }
        return matches;
    }, [definedNames, scopedNames, popup, draft]);
    const open = popup === 'all' || (popup === 'search' && rows.length > 0);
    const showSearch = useMemo(() => debounce(() => setPopup('search'), 100), []);
    const nameBoxRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const focusDefinedName = async (definedName: IDefinedNamesServiceParam) => {
        // The worksheet may be hidden, so we need to show it first
        const { formulaOrRefString, id } = definedName;
        const worksheet = definedNamesService.getWorksheetByRef(unitId, formulaOrRefString);
        if (!worksheet) {
            return;
        }

        const isHidden = worksheet.isSheetHidden();
        if (isHidden) {
            await commandService.executeCommand(SetWorksheetShowCommand.id, { unitId, subUnitId: worksheet.getSheetId() });
        }

        definedNamesService.focusRange(unitId, id);
    };

    const focusSelection = (refString: string) => {
        const worksheet = workbook.getActiveSheet();
        const subUnitId = worksheet.getSheetId();

        getSelections(worksheet, refString).then((selections) => {
            if (!selections) {
                return;
            }

            commandService.executeCommand(SetSelectionsOperation.id, {
                unitId,
                subUnitId,
                selections,
            });

            commandService.executeCommand(
                ScrollToCellCommand.id,
                { range: selections[0].range } as IScrollToCellCommandParams
            );
        });
    };

    useEffect(() => {
        const subscription = definedNamesService.currentRange$.subscribe(() => {
            const range = readCurrentRange();
            if (range) {
                setSelection(range);
                setDraft(undefined);
            }
        });
        // eslint-disable-next-line react/set-state-in-effect -- Cover a change between render and the subscription.
        setSelection(readCurrentRange());

        return () => {
            subscription.unsubscribe();
        };
    }, [definedNamesService, readCurrentRange, unitId, sheetId, workbook]);

    useEffect(() => () => showSearch.cancel(), [showSearch, disabled]);

    useEffect(() => {
        const subscription = workbook?.activeSheet$.subscribe(() => {
            showSearch.cancel();
            setPopup(null);
            setDraft(undefined);
        });
        return () => subscription?.unsubscribe();
    }, [workbook, showSearch]);

    function handleOpenChange(nextOpen: boolean) {
        showSearch.cancel();
        setPopup(nextOpen ? 'all' : null);
    }

    function handleChangeSelection(e: ChangeEvent<HTMLInputElement>) {
        if (disabled) {
            return;
        }
        const value = e.target.value.trim();
        setDraft(value);
        if (!value) {
            handleOpenChange(false);
        } else if (popup) {
            setPopup('search');
        } else {
            showSearch();
        }
    }

    function confirm() {
        if (disabled) {
            return false;
        }
        if (draft === undefined) {
            return true;
        }

        const formulaOrRefString = getAbsoluteRefStringFromSelection(workbook, selectionManagerService.getCurrentSelections(), lexerTreeBuilder);
        const action = resolveDefinedNameBoxAction({
            inputValue: draft,
            rangeString,
            unitId,
            formulaOrRefString,
            worksheet: workbook.getActiveSheet(),
            scopedNames,
            univerInstanceService,
            definedNamesService,
            superTableService,
            functionService,
        });

        switch (action.type) {
            case DefinedNameBoxActionType.Noop:
                return true;
            case DefinedNameBoxActionType.FocusDefinedName:
                focusDefinedName(action.definedName);
                return true;
            case DefinedNameBoxActionType.FocusSelection:
                focusSelection(action.refString);
                return true;
            case DefinedNameBoxActionType.CreateDefinedName: {
                if (
                    !formulaOrRefString ||
                    !sheetPermissionCheckController.permissionCheckWithoutRange(
                        {
                            workbookTypes: [WorkbookEditablePermission],
                        },
                        unitId
                    )
                ) {
                    return false;
                }

                const id = generateRandomId(10);
                const result = commandService.syncExecuteCommand(InsertDefinedNameCommand.id, {
                    id,
                    unitId,
                    name: action.name,
                    formulaOrRefString,
                    localSheetId: SCOPE_WORKBOOK_VALUE_DEFINED_NAME,
                });

                if (result) {
                    // Only this selection prefers the new name over earlier names for the same range.
                    setSelection((current) => current?.absoluteRef === formulaOrRefString
                        ? { ...current, preferredDefinedNameId: id }
                        : current);
                }
                return !!result;
            }
            case DefinedNameBoxActionType.Reset:
                return false;
        }
    }

    function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
        if (disabled) {
            return;
        }

        if (e.key === 'Enter') {
            const handled = confirm();
            setDraft(undefined);
            handleOpenChange(false);
            if (handled) {
                layoutService.focus();
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            handleOpenChange(false);
            setDraft(undefined);
        }
    }

    async function getSelections(worksheet: Worksheet, formulaOrRefString: string) {
        if (!worksheet) {
            return;
        }

        const unitRange = deserializeRangeWithSheet(formulaOrRefString.trim());

        const range = unitRange.range;
        const { startRow, startColumn, endRow, endColumn } = range;
        const primary = getPrimaryForRange({
            startRow,
            startColumn,
            endRow,
            endColumn,
        }, worksheet);

        const selections = [];
        selections.push({
            range: unitRange.range,
            style: genNormalSelectionStyle(themeService),
            primary,
        });

        return selections;
    }

    return (
        <div
            ref={nameBoxRef}
            data-u-comp="defined-name"
            onMouseDown={(e) => {
                if (disabled) {
                    e.preventDefault();
                }
            }}
            className={`
              univer-relative univer-box-border univer-flex univer-h-full univer-w-24 univer-border-r-gray-200
              univer-py-1.5 univer-transition-all
            `}
        >
            <input
                ref={inputRef}
                className={clsx(`
                  univer-box-border univer-size-full univer-appearance-none univer-bg-transparent univer-pl-1.5
                  univer-pr-5 univer-text-gray-900
                  focus:univer-outline-none
                  dark:!univer-border-r-gray-700 dark:!univer-text-gray-0
                `, borderRightClassName, {
                    'univer-cursor-not-allowed': disabled,
                })}
                type="text"
                disabled={disabled}
                value={isGridSheet ? inputValue : ''}
                onChange={handleChangeSelection}
                onKeyDown={handleKeyDown}
                onBlur={() => {
                    // A result click blurs the input before mouseup. Keep its filtered row in place.
                    showSearch.cancel();
                    if (!open) setPopup(null);
                }}
            />

            <Dropdown
                align="start"
                anchorRef={nameBoxRef}
                overlay={(
                    <div className="univer-z-[1001]">
                        <DefinedNameOverlay definedNames={rows} onClose={() => handleOpenChange(false)} />
                    </div>
                )}
                disabled={disabled}
                open={!disabled && open}
                onOpenChange={handleOpenChange}
                onOpenAutoFocus={(e) => e.preventDefault()}
            >
                <a
                    className={clsx(`
                      univer-absolute univer-right-0 univer-top-0 univer-flex univer-h-full univer-cursor-pointer
                      univer-items-center univer-justify-center univer-px-1 univer-transition-colors univer-duration-200
                      hover:univer-bg-gray-100
                      dark:!univer-text-gray-0
                      dark:hover:!univer-bg-gray-800
                    `, {
                        'univer-cursor-not-allowed univer-text-gray-300 hover:univer-bg-transparent dark:!univer-text-gray-700': disabled,
                    })}
                >
                    <MoreDownIcon />
                </a>
            </Dropdown>
        </div>
    );
}
