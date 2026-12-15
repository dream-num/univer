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
    DocumentDataModel,
    ICommand,
    IDocumentBody,
    IMutationInfo,
    IStyleBase,
    ITextDecoration,
    ITextRun,
    ITextStyle,
    Nullable,
} from '@univerjs/core';
import type { IRichTextEditingMutationParams } from '@univerjs/docs';
import type { ITextRangeWithStyle } from '@univerjs/engine-render';
import {
    BaselineOffset,
    BooleanNumber,
    CommandType,
    DOC_RANGE_TYPE,
    getRichTextEditPath,
    getTextRunSlice,
    ICommandService,
    isInternalEditorID,
    IUniverInstanceService,
    JSONX,
    MemoryCursor,
    TextDecoration,
    TextX,
    TextXActionType,
    Tools,
    UniverError,
    UniverErrorCode,
    UniverInstanceType,
    UpdateDocsAttributeType,
} from '@univerjs/core';
import { DocSelectionManagerService, RichTextEditingMutation } from '@univerjs/docs';
import { getTextRunAtPosition } from '../../basics/paragraph';
import { DocMenuStyleService } from '../../services/doc-menu-style.service';
import { IEditorService } from '../../services/editor/editor-manager.service';
import { isEastAsianTextAtRange } from '../../utils/east-asian-text';

function handleInlineFormat(
    preCommandId: string,
    params: object | undefined,
    commandService: ICommandService
) {
    // eslint-disable-next-line ts/no-use-before-define
    return commandService.executeCommand(SetInlineFormatCommand.id, {
        preCommandId,
        ...(params ?? {}),
    });
}

export interface ISetInlineFormatCommandParams {
    preCommandId: string;
    value?: string | Partial<ITextStyle> | null;
    underlineType?: TextDecoration;
}

const SetInlineFormatBoldCommandId = 'doc.command.set-inline-format-bold';
export const SetInlineFormatBoldCommand: ICommand = {
    id: SetInlineFormatBoldCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatBoldCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatItalicCommandId = 'doc.command.set-inline-format-italic';
export const SetInlineFormatItalicCommand: ICommand = {
    id: SetInlineFormatItalicCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatItalicCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatUnderlineCommandId = 'doc.command.set-inline-format-underline';
export const SetInlineFormatUnderlineCommand: ICommand<{ underlineType?: TextDecoration }> = {
    id: SetInlineFormatUnderlineCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatUnderlineCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatStrikethroughCommandId = 'doc.command.set-inline-format-strikethrough';
export const SetInlineFormatStrikethroughCommand: ICommand = {
    id: SetInlineFormatStrikethroughCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatStrikethroughCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatSubscriptCommandId = 'doc.command.set-inline-format-subscript';
export const SetInlineFormatSubscriptCommand: ICommand = {
    id: SetInlineFormatSubscriptCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatSubscriptCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatSuperscriptCommandId = 'doc.command.set-inline-format-superscript';
export const SetInlineFormatSuperscriptCommand: ICommand = {
    id: SetInlineFormatSuperscriptCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatSuperscriptCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatFontSizeCommandId = 'doc.command.set-inline-format-fontsize';
export const SetInlineFormatFontSizeCommand: ICommand = {
    id: SetInlineFormatFontSizeCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatFontSizeCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatFontFamilyCommandId = 'doc.command.set-inline-format-font-family';
export const SetInlineFormatFontFamilyCommand: ICommand = {
    id: SetInlineFormatFontFamilyCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatFontFamilyCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatTextColorCommandId = 'doc.command.set-inline-format-text-color';
export const SetInlineFormatTextColorCommand: ICommand = {
    id: SetInlineFormatTextColorCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatTextColorCommandId,
            params,
            commandService
        );
    },
};

const ResetInlineFormatTextColorCommandId = 'doc.command.reset-inline-format-text-color';
export const ResetInlineFormatTextColorCommand: ICommand = {
    id: ResetInlineFormatTextColorCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            ResetInlineFormatTextColorCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatTextFillCommandId = 'doc.command.set-inline-format-text-fill';
export const SetInlineFormatTextFillCommand: ICommand = {
    id: SetInlineFormatTextFillCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatTextFillCommandId,
            params,
            commandService
        );
    },
};

const SetInlineFormatTextBackgroundColorCommandId = 'doc.command.set-inline-format-text-background-color';
export const SetInlineFormatTextBackgroundColorCommand: ICommand = {
    id: SetInlineFormatTextBackgroundColorCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            SetInlineFormatTextBackgroundColorCommandId,
            params,
            commandService
        );
    },
};

const ResetInlineFormatTextBackgroundColorCommandId = 'doc.command.reset-inline-format-text-background-color';
export const ResetInlineFormatTextBackgroundColorCommand: ICommand = {
    id: ResetInlineFormatTextBackgroundColorCommandId,
    type: CommandType.COMMAND,
    handler: async (accessor, params) => {
        const commandService = accessor.get(ICommandService);

        return handleInlineFormat(
            ResetInlineFormatTextBackgroundColorCommandId,
            params,
            commandService
        );
    },
};

const COMMAND_ID_TO_FORMAT_KEY_MAP: Record<string, keyof IStyleBase> = {
    [SetInlineFormatBoldCommand.id]: 'bl',
    [SetInlineFormatItalicCommand.id]: 'it',
    [SetInlineFormatUnderlineCommand.id]: 'ul',
    [SetInlineFormatStrikethroughCommand.id]: 'st',
    [SetInlineFormatFontSizeCommand.id]: 'fs',
    [SetInlineFormatFontFamilyCommand.id]: 'ff',
    [SetInlineFormatTextColorCommand.id]: 'cl',
    [ResetInlineFormatTextColorCommand.id]: 'cl',
    [SetInlineFormatTextBackgroundColorCommand.id]: 'bg',
    [ResetInlineFormatTextBackgroundColorCommand.id]: 'bg',
    [SetInlineFormatSubscriptCommand.id]: 'va',
    [SetInlineFormatSuperscriptCommand.id]: 'va',
};

export const SetInlineFormatCommand: ICommand<ISetInlineFormatCommandParams> = {
    id: 'doc.command.set-inline-format',
    type: CommandType.COMMAND,
    // eslint-disable-next-line max-lines-per-function, complexity
    handler: async (accessor, params: ISetInlineFormatCommandParams) => {
        const { value, preCommandId } = params;
        const underlineType = preCommandId === SetInlineFormatUnderlineCommand.id ? params.underlineType : undefined;
        const commandService = accessor.get(ICommandService);
        const editorService = accessor.has(IEditorService) ? accessor.get(IEditorService) : null;
        const docSelectionManagerService = accessor.get(DocSelectionManagerService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const docMenuStyleService = accessor.get(DocMenuStyleService);

        const textRanges = docSelectionManagerService.getTextRanges() ?? [];
        const docRanges = textRanges.length > 0
            ? textRanges.filter((range) => range.startOffset != null && range.endOffset != null)
            : docSelectionManagerService.getDocRanges();
        const activeRange = docRanges.find((r) => r.isActive) ?? docRanges[0];

        if (docRanges.length === 0) {
            return false;
        }

        const { segmentId } = docRanges[0];

        const docDataModel = univerInstanceService.getCurrentUnitOfType<DocumentDataModel>(UniverInstanceType.UNIVER_DOC);
        if (docDataModel == null) {
            return false;
        }

        const body = docDataModel.getSelfOrHeaderFooterModel(segmentId)?.getBody();

        if (body == null) {
            return false;
        }

        const unitId = docDataModel.getUnitId();

        let formatValue;
        let formatPatch: Partial<ITextStyle> | undefined;

        switch (preCommandId) {
            case SetInlineFormatBoldCommand.id: // fallthrough
            case SetInlineFormatItalicCommand.id: // fallthrough
            case SetInlineFormatUnderlineCommand.id: // fallthrough
            case SetInlineFormatStrikethroughCommand.id: // fallthrough
            case SetInlineFormatSubscriptCommand.id: // fallthrough
            case SetInlineFormatSuperscriptCommand.id: {
                const defaultStyle = docMenuStyleService.getDefaultStyle();
                if (underlineType !== undefined) {
                    if (typeof underlineType !== 'number' || typeof TextDecoration[underlineType] !== 'string') {
                        return false;
                    }
                    const show = underlineType === TextDecoration.NONE ? BooleanNumber.FALSE : BooleanNumber.TRUE;
                    formatPatch = { ul: { ...defaultStyle.ul, s: show, t: underlineType } };
                    break;
                }
                const curTextStyle = getStyleInTextRange(
                    body,
                    activeRange,
                    defaultStyle
                );

                formatValue = getReverseFormatValueInSelection(
                    curTextStyle,
                    preCommandId
                );

                break;
            }

            case SetInlineFormatFontSizeCommand.id: {
                formatValue = value;
                break;
            }

            case SetInlineFormatFontFamilyCommand.id: {
                formatValue = value;

                // Word applies the picked family to East Asian text through the eastAsia slot, so the
                // rendered CJK glyphs, the font selector and the exported w:rFonts keep agreeing.
                if (typeof value === 'string' && docRanges.some(
                    (range) => isEastAsianTextAtRange(body.dataStream, range.startOffset, range.endOffset)
                )) {
                    formatPatch = { ff: value, eastAsiaFontFamily: value };
                }
                break;
            }

            case SetInlineFormatTextColorCommand.id:
            case SetInlineFormatTextBackgroundColorCommand.id: {
                formatValue = {
                    rgb: value,
                };
                break;
            }

            case SetInlineFormatTextFillCommand.id: {
                formatPatch = value as Partial<ITextStyle>;
                break;
            }

            case ResetInlineFormatTextColorCommand.id:
            case ResetInlineFormatTextBackgroundColorCommand.id: {
                formatValue = {
                    rgb: null,
                };
                break;
            }

            default: {
                throw new UniverError(UniverErrorCode.COMMAND_UNAVAILABLE, `Unknown command: ${preCommandId} in handleInlineFormat`);
            }
        }

        const doMutation: IMutationInfo<IRichTextEditingMutationParams> = {
            id: RichTextEditingMutation.id,
            params: {
                unitId,
                actions: [],
                textRanges: docRanges,
            },
        };

        const textX = new TextX();
        const jsonX = JSONX.getInstance();
        const textStylePatch = formatPatch ?? {
            [COMMAND_ID_TO_FORMAT_KEY_MAP[preCommandId]]: formatValue,
        };
        const shouldClearSolidTextFill = preCommandId === SetInlineFormatTextColorCommand.id
            && !isInternalEditorID(unitId)
            && !editorService?.isEditor(unitId);

        const pushTextStyleUpdate = (len: number, ts: Partial<ITextStyle>, replace = false) => {
            if (len <= 0) {
                return;
            }

            textX.push({
                t: TextXActionType.RETAIN,
                body: {
                    dataStream: '',
                    textRuns: [{
                        st: 0,
                        ed: len,
                        ts,
                    }],
                },
                len,
                ...(replace ? { coverType: UpdateDocsAttributeType.REPLACE } : {}),
            });
        };

        const memoryCursor = new MemoryCursor();
        memoryCursor.reset();

        for (const range of docRanges) {
            let { startOffset, endOffset, rangeType } = range;

            if (startOffset == null || endOffset == null) {
                continue;
            }

            // Use to fix https://github.com/dream-num/univer-pro/issues/3101
            if (rangeType === DOC_RANGE_TYPE.RECT) {
                startOffset = startOffset - 1;
            }

            if (startOffset === endOffset) {
                // Cache the menu style for next input.
                const cacheStyle = docMenuStyleService.getStyleCache();
                const key = COMMAND_ID_TO_FORMAT_KEY_MAP[preCommandId];

                if (underlineType !== undefined && formatPatch?.ul) {
                    const underline = getTextRunAtPosition(body, startOffset, textStylePatch, cacheStyle).ts?.ul ?? textStylePatch.ul;
                    docMenuStyleService.setStyleCache({ ul: { ...underline, s: formatPatch.ul.s, t: underlineType } });
                } else if (formatPatch) {
                    docMenuStyleService.setStyleCache(formatPatch);
                } else {
                    docMenuStyleService.setStyleCache(
                        {
                            [key]: cacheStyle?.[key] !== undefined && isNeedReverseValue(key)
                                ? getReverseFormatValue(
                                    cacheStyle,
                                    key,
                                    preCommandId
                                )
                                : formatValue,
                        }
                    );
                }
                continue;
            }

            const len = startOffset - memoryCursor.cursor;

            if (len !== 0) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len,
                });
            }

            if (underlineType !== undefined && formatPatch?.ul) {
                textX.push({
                    t: TextXActionType.RETAIN,
                    len: endOffset - startOffset,
                    body: {
                        dataStream: '',
                        textRuns: getUnderlineTextRuns(body, startOffset, endOffset, formatPatch.ul),
                    },
                });
            } else if (shouldClearSolidTextFill) {
                let currentOffset = startOffset;

                for (const textRun of body.textRuns ?? []) {
                    if (textRun.ts?.textFill?.type !== 'solid') {
                        continue;
                    }

                    const solidStart = Math.max(currentOffset, textRun.st);
                    const solidEnd = Math.min(endOffset, textRun.ed);

                    if (solidStart >= solidEnd) {
                        continue;
                    }

                    pushTextStyleUpdate(solidStart - currentOffset, textStylePatch);

                    const replacementStyle = {
                        ...textRun.ts,
                        ...textStylePatch,
                    };
                    delete replacementStyle.textFill;
                    pushTextStyleUpdate(solidEnd - solidStart, replacementStyle, true);

                    currentOffset = solidEnd;
                }

                pushTextStyleUpdate(endOffset - currentOffset, textStylePatch);
            } else {
                pushTextStyleUpdate(endOffset - startOffset, textStylePatch);
            }

            memoryCursor.reset();
            memoryCursor.moveCursor(endOffset);
        }

        // A collapsed selection only changes input formatting. An empty document
        // mutation can refresh the selection and discard that transient style.
        if (textX.serialize().length === 0) {
            return true;
        }

        const path = getRichTextEditPath(docDataModel, segmentId);
        doMutation.params.actions = jsonX.editOp(textX.serialize(), path);

        const result = commandService.syncExecuteCommand<
            IRichTextEditingMutationParams,
            IRichTextEditingMutationParams
        >(doMutation.id, doMutation.params);

        return Boolean(result);
    },
};

// TextX replaces the whole underline object. Keep run-specific colors while changing the line type.
function getUnderlineTextRuns(body: IDocumentBody, start: number, end: number, underline: ITextDecoration): ITextRun[] {
    const result: ITextRun[] = [];
    let offset = 0;
    for (const run of body.textRuns ?? []) {
        if (run.st >= end) {
            break;
        }
        if (run.ed <= start || run.st === run.ed || !run.ts?.ul) {
            continue;
        }
        const st = Math.max(start, run.st) - start;
        const ed = Math.min(end, run.ed) - start;
        if (offset < st) {
            result.push({ st: offset, ed: st, ts: { ul: underline } });
        }
        result.push({ st, ed, ts: { ul: { ...run.ts.ul, s: underline.s, t: underline.t } } });
        offset = ed;
    }
    if (offset < end - start) {
        result.push({ st: offset, ed: end - start, ts: { ul: underline } });
    }
    return result;
}

function isTextDecoration(value: unknown | ITextDecoration): value is ITextDecoration {
    return value !== null && typeof value === 'object';
}

function isNeedReverseValue(key: keyof IStyleBase): boolean {
    return !(/fs|ff|cl|bg/.test(key));
}

function getReverseFormatValue(ts: Nullable<ITextStyle>, key: keyof IStyleBase, preCommandId: string) {
    if (/bl|it/.test(key)) {
        return ts?.[key] === BooleanNumber.TRUE ? BooleanNumber.FALSE : BooleanNumber.TRUE;
    }

    if (/ul|st/.test(key)) {
        return isTextDecoration(ts?.[key]) && (ts?.[key] as ITextDecoration).s === BooleanNumber.TRUE
            ? {
                s: BooleanNumber.FALSE,
            }
            : {
                s: BooleanNumber.TRUE,
            };
    }

    if (/va/.test(key)) {
        if (preCommandId === SetInlineFormatSubscriptCommand.id) {
            return ts?.[key] === BaselineOffset.SUBSCRIPT
                ? BaselineOffset.NORMAL
                : BaselineOffset.SUBSCRIPT;
        } else {
            return ts?.[key] === BaselineOffset.SUPERSCRIPT
                ? BaselineOffset.NORMAL
                : BaselineOffset.SUPERSCRIPT;
        }
    }
}

export function getStyleInTextRange(
    body: IDocumentBody,
    textRange: ITextRangeWithStyle,
    defaultStyle: ITextStyle
): ITextStyle {
    return getTextRangeStyleInfo(body, textRange, defaultStyle).style;
}

// eslint-disable-next-line complexity
export function getTextRangeStyleInfo(body: IDocumentBody, textRange: ITextRangeWithStyle, defaultStyle: ITextStyle) {
    const { startOffset, endOffset, collapsed } = textRange;

    if (collapsed) {
        return { style: { ...defaultStyle, ...getTextRunAtPosition(body, startOffset, defaultStyle, null).ts }, mixedUnderline: false };
    }

    // Menu state only reads text style. Building a full body slice also scans and
    // clones tables, paragraphs, decorations and custom ranges for every toolbar
    // observable. The text-run slice preserves normalization without touching those
    // unrelated structures.
    const textRuns = getTextRunSlice(body, startOffset, endOffset) ?? [];

    const style = Tools.deepClone(defaultStyle);

    // Get the min font size in range.
    const fsArr = textRuns.map((t) => t?.ts?.fs).filter(Boolean) as number[];
    style.fs = style.fs ? Math.max(style.fs!, ...fsArr) : fsArr.length ? Math.max(...fsArr) : undefined;
    style.fs = !style.fs || Number.isNaN(style.fs) ? undefined : style.fs;
    style.ff = textRuns.find((t) => t.ts?.ff != null)?.ts?.ff ?? style.ff;
    // The font selector reports the East Asian family for CJK selections, so the menu state has
    // to carry that slot for expanded ranges as well.
    const eastAsianRun = textRuns.find((t) => t.ts?.eastAsiaFontFamily != null);
    style.eastAsiaFontFamily = eastAsianRun?.ts?.eastAsiaFontFamily ?? style.eastAsiaFontFamily;
    style.it = textRuns.length && textRuns.every((t) => t.ts?.it === BooleanNumber.TRUE) ? BooleanNumber.TRUE : BooleanNumber.FALSE;
    style.bl = textRuns.length && textRuns.every((t) => t.ts?.bl === BooleanNumber.TRUE) ? BooleanNumber.TRUE : BooleanNumber.FALSE;
    const firstUnderline = textRuns[0]?.ts?.ul ?? defaultStyle.ul;
    let styledLength = 0;
    let underlineLength = 0;
    let mixedUnderline = false;
    for (const run of textRuns) {
        styledLength += run.ed - run.st;
        const ul = run.ts?.ul ?? defaultStyle.ul;
        if (ul?.s === BooleanNumber.TRUE) {
            underlineLength += run.ed - run.st;
            mixedUnderline ||= (ul.t ?? TextDecoration.SINGLE) !== (firstUnderline?.t ?? TextDecoration.SINGLE);
        }
    }
    const gapLength = endOffset - startOffset - styledLength;
    if (gapLength > 0 && defaultStyle.ul?.s === BooleanNumber.TRUE) {
        underlineLength += gapLength;
        mixedUnderline ||= (defaultStyle.ul.t ?? TextDecoration.SINGLE) !== (firstUnderline?.t ?? TextDecoration.SINGLE);
    }
    if (underlineLength === endOffset - startOffset) {
        style.ul = firstUnderline;
    } else {
        style.ul = defaultStyle.ul?.s === BooleanNumber.TRUE ? { s: BooleanNumber.FALSE } : defaultStyle.ul;
    }
    style.st = textRuns.length && textRuns.every((t) => t.ts?.st?.s === BooleanNumber.TRUE) ? textRuns[0].ts?.st : style.st;
    style.bg = textRuns.find((t) => t.ts?.bg != null)?.ts?.bg ?? style.bg;
    style.cl = textRuns.find((t) => t.ts?.cl != null)?.ts?.cl ?? style.cl;
    style.textFill = textRuns.find((t) => t.ts?.textFill != null)?.ts?.textFill ?? style.textFill;

    const vas = textRuns.filter((t) => t?.ts?.va != null);

    if (vas.length > 0 && vas.length === textRuns.length) {
        const va = vas[0].ts?.va;
        let isSame = true;

        for (let i = 1; i < vas.length; i++) {
            if (vas[i].ts?.va !== va) {
                isSame = false;
                break;
            }
        }

        if (isSame) {
            style.va = va;
        }
    }

    return { style, mixedUnderline };
}

/**
 * When clicking on a Bold menu item, you should un-bold if there is bold in the selections,
 * or bold if there is no bold text. This method is used to get the reverse style value calculated
 * from textRuns in the selection
 */

function getReverseFormatValueInSelection(
    textStyle: ITextStyle,
    preCommandId: string
): BooleanNumber | ITextDecoration | BaselineOffset {
    const key: keyof IStyleBase = COMMAND_ID_TO_FORMAT_KEY_MAP[preCommandId];

    const reverseValue = getReverseFormatValue(textStyle, key, preCommandId)!;

    return reverseValue;
}
