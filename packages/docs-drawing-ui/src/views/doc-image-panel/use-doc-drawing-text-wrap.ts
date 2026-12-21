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

import type { DocumentDataModel, ICommandInfo, IDrawingParam, Nullable } from '@univerjs/core';
import {
    BooleanNumber,
    ICommandService,
    IUniverInstanceService,
    LocaleService,
    PositionedObjectLayoutType,
    UniverInstanceType,
    WrapTextType,
} from '@univerjs/core';
import { RichTextEditingMutation } from '@univerjs/docs';
import { findDocDrawing, TextWrappingStyle, UpdateDocDrawingWrappingStyleCommand } from '@univerjs/docs-drawing';
import { IDrawingManagerService } from '@univerjs/drawing';
import { useDependency } from '@univerjs/ui';
import { useEffect, useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import type { DocDrawingWrapDistanceKey } from '../../utils/doc-drawing-text-wrap';
import type { IDocDrawingTextWrapProps } from './DocDrawingTextWrap';
import {
    UpdateDocDrawingDistanceCommand,
    UpdateDocDrawingWrapTextCommand,
} from '../../commands/commands/update-doc-drawing.command';
import { getDocDrawingTextWrapCapabilities } from '../../utils/doc-drawing-text-wrap';

const MIN_MARGIN = 0;
const MAX_MARGIN = 100;

export type IDistToText = Record<DocDrawingWrapDistanceKey, number | null>;

export type ReadonlyDocDrawingWrappingStyle = 'wrapTight' | 'wrapThrough' | 'wrapPolygon';
export type DocDrawingWrappingStyleValue = TextWrappingStyle | ReadonlyDocDrawingWrappingStyle;

const READONLY_WRAPPING_STYLE_LABELS: Record<ReadonlyDocDrawingWrappingStyle, LocaleKey> = {
    wrapTight: 'docs-drawing-ui.image-text-wrap.tight',
    wrapThrough: 'docs-drawing-ui.image-text-wrap.through',
    wrapPolygon: 'docs-drawing-ui.image-text-wrap.polygon',
};

function getWrappingStyleValue(
    layoutType: PositionedObjectLayoutType | undefined,
    behindDoc: BooleanNumber | undefined
): DocDrawingWrappingStyleValue | undefined {
    switch (layoutType) {
        case PositionedObjectLayoutType.INLINE:
            return TextWrappingStyle.INLINE;
        case PositionedObjectLayoutType.WRAP_NONE:
            return behindDoc === BooleanNumber.TRUE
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

export function isReadonlyDocDrawingWrappingStyle(
    style: DocDrawingWrappingStyleValue | undefined
): style is ReadonlyDocDrawingWrappingStyle {
    return style === 'wrapTight' || style === 'wrapThrough' || style === 'wrapPolygon';
}

export function useDocDrawingTextWrap(props: IDocDrawingTextWrapProps) {
    const commandService = useDependency(ICommandService);
    const localeService = useDependency(LocaleService);
    const drawingManagerService = useDependency(IDrawingManagerService);
    const univerInstanceService = useDependency(IUniverInstanceService);

    const { drawings } = props;

    const drawingParam = drawings[0];

    const { unitId } = drawingParam;

    const [disableWrapText, setDisableWrapText] = useState(true);
    const [disableDistTB, setDisableDistTB] = useState(true);
    const [disableDistLR, setDisableDistLR] = useState(true);
    const [wrappingStyle, setWrappingStyle] = useState<DocDrawingWrappingStyleValue | undefined>(undefined);
    const [wrapText, setWrapText] = useState<WrapTextType | undefined>(WrapTextType.BOTH_SIDES);
    const [distToText, setDistToText] = useState<IDistToText>({
        distT: 0,
        distL: 0,
        distB: 0,
        distR: 0,
    });
    const [showPanel, setShowPanel] = useState(true);

    const readonlyWrappingStyleLabelKey = isReadonlyDocDrawingWrappingStyle(wrappingStyle)
        ? READONLY_WRAPPING_STYLE_LABELS[wrappingStyle]
        : null;

    function getTargetDrawingSources(targetParams: readonly IDrawingParam[]) {
        return targetParams
            .map((targetParam) => {
                const targetModel = univerInstanceService.getUnit<DocumentDataModel>(
                    targetParam.unitId,
                    UniverInstanceType.UNIVER_DOC
                );
                const snapshot = targetModel?.getSnapshot();
                return snapshot ? findDocDrawing(snapshot, targetParam.drawingId) : undefined;
            })
            .filter((source): source is NonNullable<typeof source> => source != null);
    }

    function handleWrappingStyleChange(value: number | string | boolean) {
        const style = Object.values(TextWrappingStyle).find((item) => item === value);
        if (style == null) {
            return;
        }

        const focusDrawings = drawingManagerService.getFocusDrawings();
        if (focusDrawings.length === 0) {
            return;
        }

        const targetSources = getTargetDrawingSources(focusDrawings);
        if (
            targetSources.length === focusDrawings.length &&
            targetSources.every(({ drawing }) =>
                getWrappingStyleValue(
                    drawing.layoutType ?? PositionedObjectLayoutType.INLINE,
                    drawing.behindDoc ?? BooleanNumber.FALSE
                ) === style
            )
        ) {
            return;
        }

        const { unitId: focusUnitId, subUnitId } = focusDrawings[0];

        const targetDrawings = focusDrawings.map(({ unitId: itemUnitId, subUnitId: itemSubUnitId, drawingId }) => ({
            unitId: itemUnitId,
            subUnitId: itemSubUnitId,
            drawingId,
        }));

        commandService.executeCommand(UpdateDocDrawingWrappingStyleCommand.id, {
            unitId: focusUnitId,
            subUnitId,
            drawings: targetDrawings,
            wrappingStyle: style,
        }).catch(() => undefined);
    }

    function handleWrapTextChange(value: number | string | boolean) {
        const nextWrapText = [WrapTextType.BOTH_SIDES, WrapTextType.LEFT, WrapTextType.RIGHT].find((side) => String(side) === String(value));
        if (nextWrapText == null) {
            return;
        }

        const focusDrawings = drawingManagerService.getFocusDrawings();
        if (focusDrawings.length === 0) {
            return;
        }

        const targetDrawings = focusDrawings.map((drawing) => ({
            unitId: drawing.unitId,
            subUnitId: drawing.subUnitId,
            drawingId: drawing.drawingId,
        }));

        commandService.executeCommand(UpdateDocDrawingWrapTextCommand.id, {
            unitId: focusDrawings[0].unitId,
            subUnitId: focusDrawings[0].subUnitId,
            drawings: targetDrawings,
            wrapText: nextWrapText,
        }).catch(() => undefined);
    }

    function handleDistToTextChange(value: Nullable<number>, direction: keyof IDistToText) {
        if (value == null) {
            return;
        }

        const focusDrawings = drawingManagerService.getFocusDrawings();
        if (focusDrawings.length === 0) {
            return;
        }

        const targetDrawings = focusDrawings.map((drawing) => ({
            unitId: drawing.unitId,
            subUnitId: drawing.subUnitId,
            drawingId: drawing.drawingId,
        }));

        commandService.executeCommand(UpdateDocDrawingDistanceCommand.id, {
            unitId: focusDrawings[0].unitId,
            subUnitId: focusDrawings[0].subUnitId,
            drawings: targetDrawings,
            dist: {
                [direction]: value,
            },
        }).catch(() => undefined);
    }

    useEffect(() => {
        function updateState(targetParams: readonly IDrawingParam[]) {
            const sources = targetParams.map((targetParam) => {
                const targetModel = univerInstanceService.getUnit<DocumentDataModel>(
                    targetParam.unitId,
                    UniverInstanceType.UNIVER_DOC
                );
                const snapshot = targetModel?.getSnapshot();
                return snapshot ? findDocDrawing(snapshot, targetParam.drawingId) : undefined;
            });
            if (sources.length === 0 || sources.some((source) => source == null)) {
                setWrappingStyle(undefined);
                setWrapText(undefined);
                setDisableWrapText(true);
                setDisableDistTB(true);
                setDisableDistLR(true);
                return;
            }

            const targetSources = sources as Array<NonNullable<(typeof sources)[number]>>;
            const styles = targetSources.map(({ drawing }) =>
                getWrappingStyleValue(
                    drawing.layoutType ?? PositionedObjectLayoutType.INLINE,
                    drawing.behindDoc ?? BooleanNumber.FALSE
                )
            );
            const unifiedStyle = styles.every((style) => style === styles[0]) ? styles[0] : undefined;

            const wrapTexts = targetSources.map(({ drawing }) => drawing.wrapText ?? WrapTextType.BOTH_SIDES);
            const unifiedWrapText = wrapTexts.every((value) => value === wrapTexts[0]) ? wrapTexts[0] : undefined;

            const unifyDistance = (key: DocDrawingWrapDistanceKey): number | null => {
                const values = targetSources.map(({ drawing }) => drawing[key] ?? 0);
                return values.every((value) => value === values[0]) ? values[0] : null;
            };

            const capabilities = targetSources.map(({ drawing, segmentId }) =>
                getDocDrawingTextWrapCapabilities(drawing, Boolean(segmentId))
            );

            setDistToText({
                distT: unifyDistance('distT'),
                distL: unifyDistance('distL'),
                distB: unifyDistance('distB'),
                distR: unifyDistance('distR'),
            });
            setWrapText(unifiedWrapText);
            setDisableWrapText(!capabilities.every((item) => item.canEditWrapText));
            setDisableDistTB(!capabilities.every((item) => item.canEditDistTB));
            setDisableDistLR(!capabilities.every((item) => item.canEditDistLR));
            setWrappingStyle(unifiedStyle);
        }

        function updateFocusDrawingState() {
            const focusDrawings = drawingManagerService.getFocusDrawings();
            if (focusDrawings.length === 0) {
                return;
            }

            updateState(focusDrawings);
        }

        updateFocusDrawingState();

        const subscription = drawingManagerService.focus$.subscribe((drawingParams) => {
            if (drawingParams.length === 0) {
                setShowPanel(false);
                return;
            }

            setShowPanel(true);
            updateState(drawingParams);
        });

        // Need to update focus drawing position when focus drawing wrap style changed or other edit which will affect the position.
        const mutationListener = commandService.onCommandExecuted((command: ICommandInfo) => {
            if (command.id === RichTextEditingMutation.id) {
                updateFocusDrawingState();
            }
        });

        return () => {
            subscription.unsubscribe();
            mutationListener.dispose();
        };
    }, [commandService, drawingManagerService, unitId, univerInstanceService]);

    return {
        localeService,
        showPanel,
        wrappingStyle,
        readonlyWrappingStyleLabelKey,
        wrapText,
        distToText,
        disableWrapText,
        disableDistTB,
        disableDistLR,
        handleWrappingStyleChange,
        handleWrapTextChange,
        handleDistToTextChange,
        MIN_MARGIN,
        MAX_MARGIN,
    };
}
