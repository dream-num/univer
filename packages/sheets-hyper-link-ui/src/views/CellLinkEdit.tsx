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

import type { DocumentDataModel, Nullable, Workbook } from '@univerjs/core';
import {
    BuildTextUtils,
    cellToRange,
    ColorKit,
    CustomRangeType,
    DataStreamTreeTokenType,
    delayAnimationFrame,
    DisposableCollection,
    generateRandomId,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    RANGE_TYPE,
    ThemeService,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import { ActionRow, borderClassName, Button, clsx, FormLayout, Input, Select } from '@univerjs/design';
import { DocSelectionManagerService } from '@univerjs/docs';
import { DocSelectionRenderService } from '@univerjs/docs-ui';
import {
    deserializeRangeWithSheet,
    serializeRange,
    serializeRangeWithSheet,
} from '@univerjs/engine-formula';
import { IRenderManagerService } from '@univerjs/engine-render';
import { SelectRangeCommand } from '@univerjs/sheets';
import { RangeSelector } from '@univerjs/sheets-formula-ui';
import {
    AddHyperLinkCommand,
    AddRichHyperLinkCommand,
    SheetHyperLinkType,
    SheetsHyperLinkParserService,
    UpdateHyperLinkCommand,
    UpdateRichHyperLinkCommand,
} from '@univerjs/sheets-hyper-link';
import { IEditorBridgeService, IMarkSelectionService, ScrollToRangeOperation } from '@univerjs/sheets-ui';
import { KeyCode, useDependency, useEvent, useObservable } from '@univerjs/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LocaleKey } from '../locale/types';
import { CloseHyperLinkPopupOperation } from '../commands/operations/popup.operations';
import { isLegalLink, serializeUrl } from '../common/util';
import { ISheetsHyperLinkPopupService } from '../services/popup.service';
import { SheetsHyperLinkResolverService } from '../services/resolver.service';
import { SheetsHyperLinkSidePanelService } from '../services/side-panel.service';
import { HyperLinkEditSourceType } from '../types/enums/edit-source';
import { useDefinedNameLink } from './CellLinkEdit/use-defined-name-link';
import { isBlankInput, resolveRangePayload } from './CellLinkEdit/utils';

export const CellLinkEdit = () => {
    const [id, setId] = useState('');
    const [display, setDisplay] = useState('');
    const [tooltip, setTooltip] = useState('');
    const [showLabel, setShowLabel] = useState(true);
    const [type, setType] = useState<SheetHyperLinkType | string>(SheetHyperLinkType.URL);
    const [payload, setPayload] = useState('');

    const localeService = useDependency(LocaleService);
    const editorBridgeService = useDependency(IEditorBridgeService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const popupService = useDependency(ISheetsHyperLinkPopupService);
    const editing = useObservable(popupService.currentEditing$);
    const parserService = useDependency(SheetsHyperLinkParserService);
    const resolverService = useDependency(SheetsHyperLinkResolverService);
    const commandService = useDependency(ICommandService);
    const sidePanelService = useDependency(SheetsHyperLinkSidePanelService);
    const sidePanelOptions = useMemo(() => sidePanelService.getOptions(), [sidePanelService]);
    const renderManagerService = useDependency(IRenderManagerService);
    const markSelectionService = useDependency(IMarkSelectionService);
    const textSelectionService = useDependency(DocSelectionManagerService);
    const themeService = useDependency(ThemeService);
    const [selectorDialogVisible, setSelectorDialogVisible] = useState(false);

    const customHyperLinkSidePanel = useMemo(() => {
        if (sidePanelService.isBuiltInLinkType(type)) {
            return;
        }
        return sidePanelService.getCustomHyperLink(type);
    }, [sidePanelService, type]);

    const [showError, setShowError] = useState(false);

    const [isFocusRangeSelector, setIsFocusRangeSelector] = useState(false);

    const isDisplaySyncedWithPayloadRef = useRef(false);
    const getIsDisplaySyncedWithPayload = useEvent(() => isDisplaySyncedWithPayloadRef.current);
    const setDisplaySyncedWithPayload = useEvent((synced: boolean) => {
        isDisplaySyncedWithPayloadRef.current = synced;
    });

    const workbook = editing && univerInstanceService.getUnit<Workbook>(editing.unitId, UniverInstanceType.UNIVER_SHEET);
    const definedName = useDefinedNameLink(editing?.unitId, type === SheetHyperLinkType.DEFINE_NAME ? payload : '');
    const { setOriginalLink } = definedName;

    // to polyfill the display value on old version data
    // case split tag is no longer needed
    const setNormalizedDisplay = useCallback((value: string) => {
        setDisplay(value.replaceAll(DataStreamTreeTokenType.CUSTOM_RANGE_START, '').replaceAll(DataStreamTreeTokenType.CUSTOM_RANGE_END, ''));
    }, [setDisplay]);

    useEffect(() => {
        if (editing?.row !== undefined && editing.col !== undefined) {
            const { customRange, row, col } = editing;
            let { label } = editing;
            if (typeof label === 'number') {
                label = `${label}`;
            }

            let link;
            if (customRange) {
                link = {
                    id: customRange?.rangeId ?? '',
                    display: label ?? '',
                    payload: customRange?.properties?.url ?? '',
                    tooltip: customRange?.properties?.tooltip ?? customRange?.properties?._xlsxHyperlinkTooltip ?? '',
                    row,
                    column: col,
                };
            } else {
                if (editing.type === HyperLinkEditSourceType.VIEWING) {
                    const workbook = univerInstanceService.getUnit<Workbook>(editing.unitId);
                    const worksheet = workbook?.getSheetBySheetId(editing.subUnitId);
                    const cell = worksheet?.getCellRaw(editing.row, editing.col);
                    const range = cell?.p?.body?.customRanges?.find((range) => range.rangeType === CustomRangeType.HYPERLINK && range.properties?.url);
                    const cellValue = cell?.v;
                    if (cell && (!BuildTextUtils.transform.isEmptyDocument(cell.p?.body?.dataStream) || Tools.isDefine(cellValue))) {
                        setShowLabel(false);
                    }
                    link = {
                        id: '',
                        display: '',
                        payload: range?.properties?.url ?? '',
                        tooltip: range?.properties?.tooltip ?? range?.properties?._xlsxHyperlinkTooltip ?? '',
                        row,
                        column: col,
                    };
                } else {
                    const doc = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
                    const currentSelection = textSelectionService.getActiveTextRange();
                    const body = doc?.getBody();
                    const selection = currentSelection && body ? currentSelection : null;
                    const customRange = selection && BuildTextUtils.customRange.getCustomRangesInterestsWithSelection(selection, body?.customRanges ?? [])?.[0];

                    setShowLabel(false);
                    link = {
                        id: '',
                        display: label ?? '',
                        payload: customRange?.properties?.url ?? '',
                        tooltip: customRange?.properties?.tooltip ?? customRange?.properties?._xlsxHyperlinkTooltip ?? '',
                        row,
                        column: col,
                    };
                }
            }

            setId(link.id);
            setTooltip(link.tooltip);
            setOriginalLink(undefined);
            const customLink = sidePanelService.findCustomHyperLink(link);
            if (customLink) {
                const customLinkInfo = customLink.convert(link);
                setType(customLinkInfo.type);
                setPayload(customLinkInfo.payload);
                setNormalizedDisplay(customLinkInfo.display);
                return;
            }
            setNormalizedDisplay(link.display);
            const linkInfo = parserService.parseHyperLink(link.payload);
            setType(linkInfo.type === SheetHyperLinkType.INVALID ? SheetHyperLinkType.RANGE : linkInfo.type);
            switch (linkInfo.type) {
                case SheetHyperLinkType.URL: {
                    setPayload(linkInfo.url);
                    if (linkInfo.url === link.display) {
                        setDisplaySyncedWithPayload(true);
                    }
                    break;
                }
                case SheetHyperLinkType.RANGE: {
                    const params = linkInfo.searchObj!;
                    const sheetName = params.gid ?
                        univerInstanceService
                            .getUnit<Workbook>(editing.unitId)
                            ?.getSheetBySheetId(params.gid)
                            ?.getName()
                        ?? ''
                        : '';
                    const payload = (serializeRangeWithSheet(sheetName, deserializeRangeWithSheet(params.range!).range));
                    setPayload(payload);
                    if (payload === link.display) {
                        setDisplaySyncedWithPayload(true);
                    }
                    break;
                }
                case SheetHyperLinkType.SHEET: {
                    const params = linkInfo.searchObj!;
                    setPayload(params.gid!);
                    break;
                }
                case SheetHyperLinkType.DEFINE_NAME: {
                    const params = linkInfo.searchObj!;
                    setOriginalLink(linkInfo);
                    setPayload(params.rangeid!);
                    break;
                }
                default:
                    setPayload('');
                    break;
            }
        }
    }, [editing, resolverService, setOriginalLink, sidePanelService, textSelectionService, univerInstanceService]);

    useEffect(() => {
        let id: Nullable<string> = null;
        if (editing && !editing.customRangeId && editing.type === HyperLinkEditSourceType.VIEWING && Tools.isDefine(editing.row) && Tools.isDefine(editing.col)) {
            const workbook = univerInstanceService.getUnit<Workbook>(editing.unitId, UniverInstanceType.UNIVER_SHEET);
            const worksheet = workbook?.getSheetBySheetId(editing.subUnitId);
            const mergeInfo = worksheet?.getMergedCell(editing.row, editing.col);
            const color = new ColorKit(themeService.getColorFromTheme('primary.600')).toRgb();
            id = markSelectionService.addShape(
                {
                    range: mergeInfo ?? {
                        startColumn: editing.col,
                        endColumn: editing.col,
                        startRow: editing.row,
                        endRow: editing.row,
                    },
                    style: {
                        // hasAutoFill: false,
                        fill: `rgb(${color.r}, ${color.g}, ${color.b}, 0.12)`,
                        strokeWidth: 1,
                        stroke: '#FFBD37',
                        widgets: {},
                    },
                    primary: null,
                },
                [],
                -1
            );
        }
        return () => {
            if (id) {
                markSelectionService.removeShape(id);
            }
        };
    }, [editing, markSelectionService, themeService, univerInstanceService]);

    useEffect(() => {
        setIsFocusRangeSelector(type === SheetHyperLinkType.RANGE);
    }, [type]);

    useEffect(() => {
        const render = renderManagerService.getRenderUnitById(editorBridgeService.getCurrentEditorId());
        const disposeCollection = new DisposableCollection();

        if (render) {
            const selectionRenderService = render.with(DocSelectionRenderService);
            selectionRenderService.setReserveRangesStatus(true);
            disposeCollection.add(() => {
                selectionRenderService.setReserveRangesStatus(false);
            });
        }

        return () => {
            editorBridgeService.disableForceKeepVisible();
            disposeCollection.dispose();
        };
    }, [editorBridgeService, renderManagerService]);

    useEffect(() => {
        if (isFocusRangeSelector) {
            popupService.setIsKeepVisible(isFocusRangeSelector);
        }
        popupService.setIsKeepVisible(selectorDialogVisible);

        return () => {
            popupService.setIsKeepVisible(false);
        };
    }, [isFocusRangeSelector, selectorDialogVisible, popupService]);

    useEffect(() => {
        if (isFocusRangeSelector) {
            editorBridgeService.enableForceKeepVisible();

            return () => {
                editorBridgeService.disableForceKeepVisible();
            };
        }
    }, [isFocusRangeSelector, editorBridgeService]);

    const linkTypeOptions: Array<{
        label: string;
        value: SheetHyperLinkType | string;
    }> = [
        {
            label: localeService.t<LocaleKey>('sheets-hyper-link-ui.form.link'),
            value: SheetHyperLinkType.URL,
        },
        {
            label: localeService.t<LocaleKey>('sheets-hyper-link-ui.form.range'),
            value: SheetHyperLinkType.RANGE,
        },
        {
            label: localeService.t<LocaleKey>('sheets-hyper-link-ui.form.worksheet'),
            value: SheetHyperLinkType.SHEET,
        },
        {
            label: localeService.t<LocaleKey>('sheets-hyper-link-ui.form.definedName'),
            value: SheetHyperLinkType.DEFINE_NAME,
        },
        ...sidePanelOptions,
    ];

    const handleRangeChange = useEvent((rangeText: string) => {
        const sourceSheet = editing && workbook?.getSheetBySheetId(editing.subUnitId);
        if (!sourceSheet) return;
        const newPayload = resolveRangePayload(rangeText, sourceSheet.getName());
        if (!newPayload) {
            setPayload('');
            return;
        }

        setPayload(newPayload);

        if (getIsDisplaySyncedWithPayload() || !display) {
            setNormalizedDisplay(newPayload);
            setDisplaySyncedWithPayload(true);
        }
    });

    if (!workbook) {
        return;
    }

    const hiddens = workbook.getHiddenWorksheets();
    const sheetsOption = workbook.getSheets().map((sheet) => ({ label: sheet.getName(), value: sheet.getSheetId() })).filter((opt) => hiddens.indexOf(opt.value) === -1);

    const formatUrl = (type: SheetHyperLinkType | string, payload: string) => {
        if (type === SheetHyperLinkType.URL) {
            return serializeUrl(payload);
        }

        if (type === SheetHyperLinkType.DEFINE_NAME && definedName.originalUrl) {
            return definedName.originalUrl;
        }

        if (type === SheetHyperLinkType.RANGE) {
            const info = deserializeRangeWithSheet(payload);
            const worksheet = workbook.getSheetBySheetName(info.sheetName);
            if (worksheet) {
                return `#gid=${worksheet.getSheetId()}&range=${serializeRange(info.range)}`;
            }
        }

        return `#${type}=${payload}`;
    };

    const handleSubmit = async () => {
        if ((showLabel && isBlankInput(display)) || !payload
            || (type === SheetHyperLinkType.URL && !isLegalLink(payload))
            || (type === SheetHyperLinkType.DEFINE_NAME && !definedName.getTarget())) {
            setShowError(true);
            return;
        }

        if (editing) {
            if (id) {
                const commandId = editing.type === HyperLinkEditSourceType.EDITING ? UpdateRichHyperLinkCommand.id : UpdateHyperLinkCommand.id;
                await commandService.executeCommand(commandId, {
                    id,
                    unitId: editing.unitId,
                    subUnitId: editing.subUnitId,
                    payload: {
                        display: showLabel ? display : '',
                        tooltip,
                        payload: formatUrl(type, payload),
                    },
                    row: editing.row,
                    column: editing.col,
                    documentId: editorBridgeService.getCurrentEditorId(),
                });
            } else {
                const commandId = editing.type === HyperLinkEditSourceType.EDITING ? AddRichHyperLinkCommand.id : AddHyperLinkCommand.id;
                await commandService.executeCommand(commandId, {
                    unitId: editing.unitId,
                    subUnitId: editing.subUnitId,
                    link: {
                        id: generateRandomId(),
                        row: editing.row,
                        column: editing.col,
                        payload: formatUrl(type, payload),
                        display: showLabel ? display : '',
                        tooltip,
                    },
                    documentId: editorBridgeService.getCurrentEditorId(),
                });
            }
        }
        if (editing?.type === HyperLinkEditSourceType.VIEWING) {
            await resolverService.navigateToRange(editing.unitId, editing.subUnitId, {
                startRow: editing.row,
                endRow: editing.row,
                startColumn: editing.col,
                endColumn: editing.col,
            });
        }

        await commandService.executeCommand(CloseHyperLinkPopupOperation.id);
    };

    if (!editing) {
        return null;
    }

    const restoreEditingCell = async () => {
        const { unitId, subUnitId, row, col } = editing;
        const switchingSheets = workbook.getActiveSheet().getSheetId() !== subUnitId;
        const sheet = await resolverService.navigateToSheetById(unitId, subUnitId);
        if (!sheet) return;

        // The popup takes the first anchor per frame. Sheet activation already emitted one for the old viewport.
        if (switchingSheets) {
            await delayAnimationFrame();
            if (popupService.currentEditing !== editing || workbook.getActiveSheet() !== sheet) return;
        }

        const range = { ...(sheet.getMergedCell(row, col) ?? cellToRange(row, col)), rangeType: RANGE_TYPE.NORMAL };
        await commandService.executeCommand(ScrollToRangeOperation.id, { unitId, range, forceTop: true });
        await commandService.executeCommand(SelectRangeCommand.id, { unitId, subUnit: subUnitId, range });
    };

    return (
        <div
            className={clsx(
                `
                  univer-box-border univer-w-[296px] univer-rounded-xl univer-bg-gray-0 univer-p-3 univer-shadow
                  dark:!univer-bg-gray-900
                `,
                borderClassName
            )}
        >
            {showLabel
                ? (
                    <FormLayout
                        label={localeService.t<LocaleKey>('sheets-hyper-link-ui.form.label')}
                        error={showError && isBlankInput(display) ? localeService.t<LocaleKey>('sheets-hyper-link-ui.form.inputError') : ''}
                    >
                        <Input
                            value={display}
                            onChange={(v) => {
                                setNormalizedDisplay(v);
                                setDisplaySyncedWithPayload(false);
                            }}
                            placeholder={localeService.t<LocaleKey>('sheets-hyper-link-ui.form.labelPlaceholder')}
                            autoFocus
                            onKeyDown={(e) => {
                                if (e.keyCode === KeyCode.ENTER) {
                                    handleSubmit();
                                }
                            }}
                        />
                    </FormLayout>
                )
                : null}
            <FormLayout label={localeService.t<LocaleKey>('sheets-hyper-link-ui.form.tooltip')}>
                <Input value={tooltip} onChange={setTooltip} />
            </FormLayout>
            <FormLayout label={localeService.t<LocaleKey>('sheets-hyper-link-ui.form.type')}>
                <Select
                    className="univer-w-full"
                    options={linkTypeOptions}
                    value={type}
                    onChange={(newType) => {
                        setOriginalLink(undefined);
                        setType(newType as SheetHyperLinkType);
                        setPayload('');
                    }}
                />
            </FormLayout>
            {type === SheetHyperLinkType.URL && (
                <FormLayout
                    error={showError ? !payload ? localeService.t<LocaleKey>('sheets-hyper-link-ui.form.inputError') : !isLegalLink(payload) ? localeService.t<LocaleKey>('sheets-hyper-link-ui.form.linkError') : '' : ''}
                >
                    <Input
                        dir="ltr"
                        value={payload}
                        onChange={(newLink) => {
                            setPayload(newLink);
                            if (newLink && (getIsDisplaySyncedWithPayload() || !display || display === newLink)) {
                                setNormalizedDisplay(newLink);
                                setDisplaySyncedWithPayload(true);
                            }
                        }}
                        placeholder={localeService.t<LocaleKey>('sheets-hyper-link-ui.form.linkPlaceholder')}
                        autoFocus
                        onKeyDown={(e) => {
                            if (e.keyCode === KeyCode.ENTER) {
                                handleSubmit();
                            }
                        }}
                    />
                </FormLayout>
            )}
            {type === SheetHyperLinkType.RANGE && (
                <FormLayout error={showError && !payload ? localeService.t<LocaleKey>('sheets-hyper-link-ui.form.inputError') : ''}>
                    <RangeSelector
                        unitId={editing.unitId}
                        subUnitId={editing.subUnitId}
                        maxRangeCount={1}
                        supportAcrossSheet
                        keepSheetReference
                        initialValue={payload}
                        onChange={(_, text) => handleRangeChange(text)}
                        onRangeSelectorDialogVisibleChange={async (visible) => {
                            setSelectorDialogVisible(visible);
                            if (visible) {
                                if (editing.type !== HyperLinkEditSourceType.VIEWING) {
                                    editorBridgeService.enableForceKeepVisible();
                                }
                            } else {
                                await restoreEditingCell();
                                editorBridgeService.disableForceKeepVisible();
                            }
                        }}
                        onFocusChange={(focus) => setIsFocusRangeSelector(focus)}
                    />
                </FormLayout>
            )}
            {type === SheetHyperLinkType.SHEET && (
                <FormLayout error={showError && !payload ? localeService.t<LocaleKey>('sheets-hyper-link-ui.form.selectError') : ''}>
                    <Select
                        className="univer-w-full"
                        options={sheetsOption}
                        value={payload}
                        onChange={(newPayload) => {
                            setPayload(newPayload);
                            const label = sheetsOption.find((i) => i.value === newPayload)?.label;
                            const oldLabel = sheetsOption.find((i) => i.value === payload)?.label;
                            if (label && (getIsDisplaySyncedWithPayload() || !display || display === oldLabel)) {
                                setNormalizedDisplay(label);
                                setDisplaySyncedWithPayload(true);
                            }
                        }}
                    />
                </FormLayout>
            )}
            {type === SheetHyperLinkType.DEFINE_NAME && (
                <FormLayout error={showError && !definedName.name ? localeService.t<LocaleKey>('sheets-hyper-link-ui.form.selectError') : ''}>
                    <Select
                        className="univer-w-full"
                        options={definedName.options}
                        value={definedName.value}
                        placeholder={definedName.placeholder}
                        onChange={(newValue) => {
                            setOriginalLink(undefined);
                            setPayload(newValue);
                            const label = definedName.options.find((i) => i.value === newValue)?.label;
                            if (label && (getIsDisplaySyncedWithPayload() || !display || display === definedName.name)) {
                                setNormalizedDisplay(label);
                                setDisplaySyncedWithPayload(true);
                            }
                        }}
                    />
                </FormLayout>
            )}
            {customHyperLinkSidePanel?.Form && (
                <customHyperLinkSidePanel.Form
                    linkId={id}
                    payload={payload}
                    display={display}
                    showError={showError}
                    getIsDisplaySyncedWithPayload={getIsDisplaySyncedWithPayload}
                    setDisplaySyncedWithPayload={setDisplaySyncedWithPayload}
                    setDisplay={(newLink) => {
                        setNormalizedDisplay(newLink);
                        setDisplaySyncedWithPayload(true);
                    }}
                    setPayload={setPayload}
                />
            )}
            <ActionRow className="univer-flex univer-flex-row univer-justify-end univer-gap-2">
                <Button
                    onClick={async () => {
                        if (editing) {
                            await resolverService.navigateToRange(editing.unitId, editing.subUnitId, { startRow: editing.row, endRow: editing.row, startColumn: editing.col, endColumn: editing.col }, true);
                        }
                        await commandService.executeCommand(CloseHyperLinkPopupOperation.id);
                    }}
                >
                    {localeService.t<LocaleKey>('sheets-hyper-link-ui.form.cancel')}
                </Button>
                <Button
                    variant="primary"
                    onClick={handleSubmit}
                >
                    {localeService.t<LocaleKey>('sheets-hyper-link-ui.form.ok')}
                </Button>
            </ActionRow>
        </div>
    );
};

CellLinkEdit.componentKey = 'univer.sheet.cell-link-edit';
