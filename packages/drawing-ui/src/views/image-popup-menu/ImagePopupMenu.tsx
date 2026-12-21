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

import type { DocumentDataModel, IDocDrawingBase, IDocumentData } from '@univerjs/core';
import type { IValueOption } from '@univerjs/ui';
import type { ReactNode } from 'react';
import {
    BooleanNumber,
    ICommandService,
    Injector,
    IUniverInstanceService,
    LocaleService,
    PositionedObjectLayoutType,
    UniverInstanceType,
} from '@univerjs/core';
import { borderClassName, clsx, Dropdown, DropdownMenu, Separator, Tooltip } from '@univerjs/design';
import { IDrawingManagerService } from '@univerjs/drawing';
import {
    AutofillDoubleIcon,
    ChartIcon,
    MoreDownIcon,
    TextWrapShapeIcon,
    WrapBehindTextIcon,
    WrapInFrontOfTextIcon,
    WrapInlineIcon,
    WrapSquareIcon,
    WrapTopBottomIcon,
} from '@univerjs/icons';
import { IconManager, useDependency } from '@univerjs/ui';
import { useEffect, useRef, useState } from 'react';
import type { LocaleKey } from '../../locale/types';

export interface IImagePopupMenuItem {
    label: string;
    index: number;
    commandId: string;
    commandParams?: object;
    disable: boolean;
    type?: 'button' | 'select';
    value?: string;
    options?: Array<{ icon?: string; label: IValueOption['label']; value: string }>;
    commandParamsFactory?: (value: string) => object;
    hideOnClick?: boolean;
    icon?: string;
}

export interface IImagePopupMenuExtraProps {
    menuItems: IImagePopupMenuItem[];
    icon?: string;
    variant?: 'doc-floating-toolbar' | 'doc-chart-floating-toolbar';
    unitId?: string;
    subUnitId?: string;
    drawingId?: string;
}

export interface IImagePopupMenuProps {
    popup: {
        extraProps?: IImagePopupMenuExtraProps;
    };
}

export function ImagePopupMenu(props: IImagePopupMenuProps) {
    const { popup } = props;

    const menuItems = popup?.extraProps?.menuItems;
    const commandService = useDependency(ICommandService);
    const localeService = useDependency(LocaleService);
    const iconManager = useDependency(IconManager);
    const [visible, setVisible] = useState(false);
    const [isHovered, setIsHovered] = useState(false);

    if (!menuItems) {
        return null;
    }

    if (
        popup.extraProps?.variant === 'doc-floating-toolbar' &&
        popup.extraProps.unitId &&
        popup.extraProps.subUnitId &&
        popup.extraProps.drawingId
    ) {
        return (
            <DocImageFloatingToolbar
                menuItems={menuItems}
                unitId={popup.extraProps.unitId}
                subUnitId={popup.extraProps.subUnitId}
                drawingId={popup.extraProps.drawingId}
            />
        );
    }

    if (popup.extraProps?.variant === 'doc-chart-floating-toolbar') {
        return <DocChartFloatingToolbar menuItems={menuItems} />;
    }

    const handleMouseEnter = () => {
        setIsHovered(true);
    };

    const handleMouseLeave = () => {
        setIsHovered(false);
    };

    const onVisibleChange = (visible: boolean) => {
        setVisible(visible);
    };

    const handleClick = (item: IImagePopupMenuItem) => {
        commandService.executeCommand(item.commandId, item.commandParams);
        setVisible(false);
    };

    const showMore = visible || isHovered;
    const Icon = popup.extraProps?.icon ? iconManager.get(popup.extraProps.icon) : AutofillDoubleIcon;

    return (
        <div
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            <DropdownMenu
                align="start"
                items={menuItems.map((item) => {
                    const { icon } = item;
                    const Icon = icon && iconManager.has(icon) ? iconManager.get(icon) : null;
                    return {
                        type: 'item',
                        children: (
                            <>
                                {Icon && <Icon className="univer-size-4" />}
                                {localeService.t(item.label as LocaleKey)}
                            </>
                        ),
                        disabled: item.disable,
                        onSelect: () => handleClick(item),
                    };
                })}
                open={visible}
                onOpenChange={onVisibleChange}
            >
                <div
                    className={clsx(`
                      univer-flex univer-items-center univer-gap-2 univer-rounded univer-p-1 univer-text-gray-900
                      hover:univer-bg-gray-100
                      dark:hover:!univer-bg-gray-800
                    `, borderClassName, {
                        'univer-bg-gray-100 dark:!univer-bg-gray-800': visible,
                        'univer-bg-gray-0 dark:!univer-bg-gray-900': !visible,
                    })}
                >
                    <Icon
                        className={`
                          univer-fill-primary-600 univer-text-gray-900
                          dark:!univer-text-gray-0
                        `}
                    />
                    {showMore && <MoreDownIcon className="dark:!univer-text-gray-0" />}
                </div>
            </DropdownMenu>
        </div>
    );
};

const UPDATE_DOC_DRAWING_WRAPPING_STYLE_COMMAND_ID = 'doc.command.update-doc-drawing-wrapping-style';

enum TextWrappingStyle {
    INLINE = 'inline',
    BEHIND_TEXT = 'behindText',
    IN_FRONT_OF_TEXT = 'inFrontOfText',
    WRAP_SQUARE = 'wrapSquare',
    WRAP_TOP_AND_BOTTOM = 'wrapTopAndBottom',
}

type ReadonlyTextWrappingStyle = 'wrapTight' | 'wrapThrough' | 'wrapPolygon';
type DisplayWrappingStyle = TextWrappingStyle | ReadonlyTextWrappingStyle;

const READONLY_WRAPPING_STYLE_LABELS: Record<ReadonlyTextWrappingStyle, LocaleKey> = {
    wrapTight: 'drawing-ui.image-text-wrap.tight',
    wrapThrough: 'drawing-ui.image-text-wrap.through',
    wrapPolygon: 'drawing-ui.image-text-wrap.polygon',
};

interface IDocImageFloatingToolbarProps {
    menuItems: IImagePopupMenuItem[];
    unitId: string;
    subUnitId: string;
    drawingId: string;
}

interface IToolbarDropdownOption<T extends string | number> {
    label: string;
    value: T;
    icon: ReactNode;
}

function findDocumentDrawing(snapshot: IDocumentData | undefined, drawingId: string): IDocDrawingBase | undefined {
    const topLevel = snapshot?.drawings?.[drawingId];
    if (topLevel) {
        return topLevel;
    }

    for (const note of Object.values(snapshot?.notes ?? {})) {
        const noteDrawing = note.drawings?.[drawingId];
        if (noteDrawing) {
            return noteDrawing;
        }
    }

    return undefined;
}

function getDisplayWrappingStyle(
    drawing: Partial<Pick<IDocDrawingBase, 'layoutType' | 'behindDoc'>> | undefined
): DisplayWrappingStyle | undefined {
    if (!drawing) {
        return undefined;
    }

    switch (drawing.layoutType) {
        case PositionedObjectLayoutType.INLINE:
            return TextWrappingStyle.INLINE;
        case PositionedObjectLayoutType.WRAP_NONE:
            return drawing.behindDoc === BooleanNumber.TRUE
                ? TextWrappingStyle.BEHIND_TEXT
                : TextWrappingStyle.IN_FRONT_OF_TEXT;
        case PositionedObjectLayoutType.WRAP_SQUARE:
            return TextWrappingStyle.WRAP_SQUARE;
        case PositionedObjectLayoutType.WRAP_TOP_AND_BOTTOM:
            return TextWrappingStyle.WRAP_TOP_AND_BOTTOM;
        case PositionedObjectLayoutType.WRAP_TIGHT:
            return 'wrapTight';
        case PositionedObjectLayoutType.WRAP_THROUGH:
            return 'wrapThrough';
        case PositionedObjectLayoutType.WRAP_POLYGON:
            return 'wrapPolygon';
        default:
            return undefined;
    }
}

function isReadonlyWrappingStyle(style: DisplayWrappingStyle | undefined): style is ReadonlyTextWrappingStyle {
    return style === 'wrapTight' || style === 'wrapThrough' || style === 'wrapPolygon';
}

function ToolbarGroup(props: { children: ReactNode }) {
    return (
        <div className="univer-flex univer-h-7 univer-items-center univer-gap-1 univer-px-1">
            {props.children}
        </div>
    );
}

function ToolbarButton(props: {
    title: string;
    active?: boolean;
    disabled?: boolean;
    children: ReactNode;
    onClick: () => void;
}) {
    const [tooltipVisible, setTooltipVisible] = useState(false);

    return (
        <Tooltip
            className="univer-fill-mode-backwards univer-pointer-events-none univer-delay-100"
            title={props.title}
            placement="bottom"
            visible={tooltipVisible}
            onVisibleChange={setTooltipVisible}
        >
            <button
                type="button"
                disabled={props.disabled}
                onClick={() => {
                    setTooltipVisible(false);
                    props.onClick();
                }}
                className={clsx(`
                  univer-flex univer-h-6 univer-w-6 univer-items-center univer-justify-center univer-rounded-md
                  univer-border-none univer-bg-transparent univer-p-0 univer-text-sm univer-text-gray-700
                  univer-transition-colors
                  hover:univer-bg-gray-100
                  disabled:univer-cursor-not-allowed disabled:univer-opacity-40
                  dark:!univer-text-gray-100
                  dark:hover:!univer-bg-gray-700
                `, {
                    'univer-bg-gray-100 univer-text-primary-600 dark:!univer-bg-gray-700 dark:!univer-text-primary-300': props.active,
                })}
            >
                {props.children}
            </button>
        </Tooltip>
    );
}

function ToolbarDropdownButton<T extends string | number>(props: {
    title: string;
    value: T | undefined;
    options: Array<IToolbarDropdownOption<T>>;
    fallbackIcon?: ReactNode;
    readonlyCurrentOption?: { icon: ReactNode; label: string };
    onChange: (value: T) => void;
}) {
    const [open, setOpen] = useState(false);
    const [tooltipVisible, setTooltipVisible] = useState(false);
    const activeOption = props.value == null
        ? undefined
        : props.options.find((option) => option.value === props.value);
    const triggerIcon = activeOption?.icon ?? props.readonlyCurrentOption?.icon ?? props.fallbackIcon ?? props.options[0]?.icon;

    return (
        <Dropdown
            open={open}
            onOpenChange={(open) => {
                setOpen(open);
                if (open) {
                    setTooltipVisible(false);
                }
            }}
            overlay={(
                <div
                    className="
                      univer-min-w-32 univer-p-1
                      dark:!univer-bg-gray-900
                    "
                >
                    {props.readonlyCurrentOption && (
                        <div
                            aria-current="true"
                            className="
                              univer-mb-1 univer-flex univer-h-8 univer-w-full univer-items-center univer-gap-2
                              univer-rounded-md univer-bg-primary-50 univer-px-2 univer-text-left univer-text-sm
                              univer-text-primary-600
                              dark:!univer-bg-gray-800 dark:!univer-text-primary-300
                            "
                        >
                            <span className="univer-flex univer-size-4 univer-items-center univer-justify-center">
                                {props.readonlyCurrentOption.icon}
                            </span>
                            <span className="univer-flex-1">{props.readonlyCurrentOption.label}</span>
                        </div>
                    )}
                    {props.options.map((option) => {
                        const isActive = option.value === props.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                aria-pressed={isActive}
                                onClick={() => {
                                    if (!isActive) {
                                        props.onChange(option.value);
                                    }
                                    setOpen(false);
                                }}
                                className={clsx(`
                                  univer-flex univer-h-8 univer-w-full univer-items-center univer-gap-2
                                  univer-rounded-md univer-border-none univer-bg-transparent univer-px-2
                                  univer-text-left univer-text-sm univer-text-gray-700 univer-transition-colors
                                  hover:univer-bg-gray-100
                                  dark:!univer-text-gray-100
                                  dark:hover:!univer-bg-gray-800
                                `, {
                                    'univer-bg-primary-50 univer-text-primary-600 dark:!univer-bg-gray-800 dark:!univer-text-primary-300': isActive,
                                })}
                            >
                                <span className="univer-flex univer-size-4 univer-items-center univer-justify-center">{option.icon}</span>
                                <span className="univer-flex-1">{option.label}</span>
                            </button>
                        );
                    })}
                </div>
            )}
        >
            <span>
                <Tooltip
                    className="univer-fill-mode-backwards univer-pointer-events-none univer-delay-100"
                    title={props.title}
                    placement="bottom"
                    visible={tooltipVisible && !open}
                    onVisibleChange={(visible) => setTooltipVisible(visible && !open)}
                >
                    <button
                        type="button"
                        aria-label={props.title}
                        className={clsx(`
                          univer-flex univer-h-6 univer-min-w-9 univer-items-center univer-justify-center univer-gap-1
                          univer-rounded-md univer-border-none univer-bg-transparent univer-px-1.5 univer-text-sm
                          univer-text-gray-700 univer-transition-colors
                          hover:univer-bg-gray-100
                          dark:!univer-text-gray-100
                          dark:hover:!univer-bg-gray-700
                        `, {
                            'univer-bg-gray-100 univer-text-primary-600 dark:!univer-bg-gray-700 dark:!univer-text-primary-300': open,
                        })}
                    >
                        {triggerIcon}
                        <MoreDownIcon className="univer-text-xs" />
                    </button>
                </Tooltip>
            </span>
        </Dropdown>
    );
}

function readDocWrappingStyle(
    univerInstanceService: IUniverInstanceService,
    drawingManagerService: IDrawingManagerService | null,
    unitId: string,
    subUnitId: string,
    drawingId: string
): DisplayWrappingStyle | undefined {
    const documentDataModel = univerInstanceService.getUnit<DocumentDataModel>(
        unitId,
        UniverInstanceType.UNIVER_DOC
    ) ?? undefined;
    if (documentDataModel) {
        return getDisplayWrappingStyle(findDocumentDrawing(documentDataModel.getSnapshot(), drawingId));
    }
    const runtimeDrawing = drawingManagerService?.getDrawingByParam({
        unitId,
        subUnitId,
        drawingId,
    }) as Partial<Pick<IDocDrawingBase, 'layoutType' | 'behindDoc'>> | undefined;
    return getDisplayWrappingStyle(runtimeDrawing);
}

function DocImageFloatingToolbar(props: IDocImageFloatingToolbarProps) {
    const commandService = useDependency(ICommandService);
    const iconManager = useDependency(IconManager);
    const injector = useDependency(Injector);
    const localeService = useDependency(LocaleService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const drawingManagerService = injector.has(IDrawingManagerService)
        ? injector.get(IDrawingManagerService)
        : null;

    const [wrappingStyle, setWrappingStyle] = useState<DisplayWrappingStyle | undefined>(() =>
        readDocWrappingStyle(univerInstanceService, drawingManagerService, props.unitId, props.subUnitId, props.drawingId)
    );
    const [hidden, setHidden] = useState(false);
    const mountedRef = useRef(true);
    const requestIdRef = useRef(0);

    useEffect(() => {
        mountedRef.current = true;
        requestIdRef.current += 1;
        setHidden(false);
        setWrappingStyle(
            readDocWrappingStyle(univerInstanceService, drawingManagerService, props.unitId, props.subUnitId, props.drawingId)
        );

        const syncStyle = () => {
            if (mountedRef.current) {
                setWrappingStyle(
                    readDocWrappingStyle(univerInstanceService, drawingManagerService, props.unitId, props.subUnitId, props.drawingId)
                );
            }
        };

        const commandDisposable = commandService.onCommandExecuted((command) => {
            if (command.id !== UPDATE_DOC_DRAWING_WRAPPING_STYLE_COMMAND_ID) {
                return;
            }
            const params = command.params as { unitId?: string } | undefined;
            if (params?.unitId == null || params.unitId === props.unitId) {
                syncStyle();
            }
        });

        const matchesTarget = (items: ReadonlyArray<{ unitId: string; subUnitId: string; drawingId: string }>) =>
            items.some((item) =>
                item.unitId === props.unitId &&
                item.subUnitId === props.subUnitId &&
                item.drawingId === props.drawingId
            );
        const addSub = drawingManagerService?.add$.subscribe((items) => {
            if (matchesTarget(items)) {
                syncStyle();
            }
        });
        const updateSub = drawingManagerService?.update$.subscribe((items) => {
            if (matchesTarget(items)) {
                syncStyle();
            }
        });
        const refreshSub = drawingManagerService?.refreshTransform$.subscribe((items) => {
            if (matchesTarget(items)) {
                syncStyle();
            }
        });
        const removeSub = drawingManagerService?.remove$.subscribe((items) => {
            if (matchesTarget(items)) {
                syncStyle();
            }
        });

        return () => {
            mountedRef.current = false;
            requestIdRef.current += 1;
            commandDisposable.dispose();
            addSub?.unsubscribe();
            updateSub?.unsubscribe();
            refreshSub?.unsubscribe();
            removeSub?.unsubscribe();
        };
    }, [commandService, drawingManagerService, props.drawingId, props.subUnitId, props.unitId, univerInstanceService]);

    const actionItems = props.menuItems
        .filter((item) => item.type !== 'select' && item.icon)
        .sort((a, b) => a.index - b.index);
    const wrappingStyleOptions = [
        {
            label: localeService.t<LocaleKey>('drawing-ui.image-text-wrap.inline'),
            value: TextWrappingStyle.INLINE,
            icon: <WrapInlineIcon />,
        },
        {
            label: localeService.t<LocaleKey>('drawing-ui.image-text-wrap.square'),
            value: TextWrappingStyle.WRAP_SQUARE,
            icon: <WrapSquareIcon />,
        },
        {
            label: localeService.t<LocaleKey>('drawing-ui.image-text-wrap.topAndBottom'),
            value: TextWrappingStyle.WRAP_TOP_AND_BOTTOM,
            icon: <WrapTopBottomIcon />,
        },
        {
            label: localeService.t<LocaleKey>('drawing-ui.image-text-wrap.behindText'),
            value: TextWrappingStyle.BEHIND_TEXT,
            icon: <WrapBehindTextIcon />,
        },
        {
            label: localeService.t<LocaleKey>('drawing-ui.image-text-wrap.inFrontText'),
            value: TextWrappingStyle.IN_FRONT_OF_TEXT,
            icon: <WrapInFrontOfTextIcon />,
        },
    ];

    const readonlyCurrentOption = isReadonlyWrappingStyle(wrappingStyle)
        ? {
            label: localeService.t<LocaleKey>(READONLY_WRAPPING_STYLE_LABELS[wrappingStyle]),
            icon: <TextWrapShapeIcon />,
        }
        : undefined;
    const dropdownTitle = readonlyCurrentOption?.label ??
        wrappingStyleOptions.find((option) => option.value === wrappingStyle)?.label ??
        localeService.t<LocaleKey>('drawing-ui.image-text-wrap.title');

    const executeMenuItem = (item: IImagePopupMenuItem | undefined) => {
        if (!item || item.disable) {
            return;
        }
        if (item.hideOnClick) {
            setHidden(true);
        }
        commandService.executeCommand(item.commandId, item.commandParams).catch(() => undefined);
    };

    const updateWrappingStyle = async (value: TextWrappingStyle) => {
        if (value === wrappingStyle) {
            return;
        }
        const requestId = ++requestIdRef.current;
        try {
            await commandService.executeCommand(UPDATE_DOC_DRAWING_WRAPPING_STYLE_COMMAND_ID, {
                unitId: props.unitId,
                subUnitId: props.subUnitId,
                drawings: [{ unitId: props.unitId, subUnitId: props.subUnitId, drawingId: props.drawingId }],
                wrappingStyle: value,
            });
        } catch {
            // Re-read authoritative document state below so failed commands never leave stale UI state.
        }
        if (mountedRef.current && requestIdRef.current === requestId) {
            setWrappingStyle(
                readDocWrappingStyle(univerInstanceService, drawingManagerService, props.unitId, props.subUnitId, props.drawingId)
            );
        }
    };

    if (hidden) {
        return null;
    }

    return (
        <div
            data-u-comp="doc-image-floating-toolbar"
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => {
                event.stopPropagation();
                event.preventDefault();
            }}
            className={clsx(`
              univer-box-border univer-flex univer-items-center univer-rounded univer-bg-gray-0 univer-px-1 univer-py-1
              univer-shadow-sm
              dark:!univer-border-gray-700 dark:!univer-bg-gray-900
            `, borderClassName)}
        >
            <ToolbarGroup>
                <ToolbarDropdownButton
                    title={dropdownTitle}
                    value={isReadonlyWrappingStyle(wrappingStyle) ? undefined : wrappingStyle}
                    options={wrappingStyleOptions}
                    fallbackIcon={<TextWrapShapeIcon />}
                    readonlyCurrentOption={readonlyCurrentOption}
                    onChange={(value) => {
                        updateWrappingStyle(value).catch(() => undefined);
                    }}
                />
            </ToolbarGroup>
            {actionItems.length > 0 && (
                <>
                    <Separator orientation="vertical" />
                    <ToolbarGroup>
                        {actionItems.map((item) => {
                            const Icon = iconManager.get(item.icon!);
                            return (
                                <ToolbarButton
                                    key={`${item.commandId}-${item.index}`}
                                    title={localeService.t(item.label as LocaleKey)}
                                    disabled={item.disable}
                                    onClick={() => executeMenuItem(item)}
                                >
                                    <Icon />
                                </ToolbarButton>
                            );
                        })}
                    </ToolbarGroup>
                </>
            )}
        </div>
    );
}

function DocChartFloatingToolbar(props: Pick<IDocImageFloatingToolbarProps, 'menuItems'>) {
    const commandService = useDependency(ICommandService);
    const iconManager = useDependency(IconManager);
    const localeService = useDependency(LocaleService);
    const [hidden, setHidden] = useState(false);
    const chartTypeItem = props.menuItems.find((item) => item.type === 'select');
    const actionItems = props.menuItems
        .filter((item) => item.type !== 'select' && item.icon)
        .sort((a, b) => a.index - b.index);
    const chartTypeOptions = (chartTypeItem?.options ?? []).map((option) => {
        const { icon } = option;
        const Icon = icon ? iconManager.get(icon) : ChartIcon;

        return {
            label: String(option.label),
            value: option.value,
            icon: <Icon />,
        };
    });

    const executeMenuItem = (item: IImagePopupMenuItem | undefined) => {
        if (!item || item.disable) {
            return;
        }
        if (item.hideOnClick) {
            setHidden(true);
        }
        commandService.executeCommand(item.commandId, item.commandParams);
    };

    if (hidden) {
        return null;
    }

    return (
        <div
            data-u-comp="doc-chart-floating-toolbar"
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => {
                event.stopPropagation();
                event.preventDefault();
            }}
            className={clsx(`
              univer-box-border univer-flex univer-items-center univer-rounded univer-bg-gray-0 univer-px-1 univer-py-1
              univer-shadow-sm
              dark:!univer-border-gray-700 dark:!univer-bg-gray-900
            `, borderClassName)}
        >
            {chartTypeItem && (
                <>
                    <ToolbarGroup>
                        <ToolbarDropdownButton
                            title={localeService.t(chartTypeItem.label as LocaleKey)}
                            value={chartTypeItem.value ?? chartTypeOptions[0]?.value ?? ''}
                            options={chartTypeOptions}
                            onChange={(value) => {
                                if (!chartTypeItem.disable) {
                                    commandService.executeCommand(chartTypeItem.commandId, chartTypeItem.commandParamsFactory?.(value));
                                }
                            }}
                        />
                    </ToolbarGroup>
                    {actionItems.length > 0 && <Separator orientation="vertical" />}
                </>
            )}
            {actionItems.length > 0 && (
                <ToolbarGroup>
                    {actionItems.map((item) => {
                        const Icon = iconManager.get(item.icon!);
                        return (
                            <ToolbarButton
                                key={`${item.commandId}-${item.index}`}
                                title={localeService.t(item.label as LocaleKey)}
                                disabled={item.disable}
                                onClick={() => executeMenuItem(item)}
                            >
                                <Icon />
                            </ToolbarButton>
                        );
                    })}
                </ToolbarGroup>
            )}
        </div>
    );
}
