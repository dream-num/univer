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

import type { IDocumentBody, IDocumentData } from '@univerjs/core';
import type { Editor, IKeyboardEventConfig, IReplaceSelectionCommandParams } from '@univerjs/docs-ui';
import type { IThreadComment } from '@univerjs/thread-comment';
import {
    BuildTextUtils,
    CustomRangeType,
    DOCS_NORMAL_EDITOR_UNIT_ID_KEY,
    getBodySlice,
    ICommandService,
    LocaleService,
    Quantity,
    RichTextBuilder,
    Tools,
    UniverInstanceType,
} from '@univerjs/core';
import { ActionRow, Button } from '@univerjs/design';
import {
    BreakLineCommand,
    DeleteLeftCommand,
    DeleteRightCommand,
    IEditorService,
    ReplaceSelectionCommand,
    RichTextEditor,
} from '@univerjs/docs-ui';
import { ComponentManager, KeyCode, useDependency } from '@univerjs/ui';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { LocaleKey } from '../locale/types';
import type { IThreadCommentEditorToolsProps } from './thread-comment-host';
import { SetActiveCommentOperation } from '../commands/operations/comment.operations';
import { focusThreadCommentEditor } from './thread-comment-editor/util';
import { THREAD_COMMENT_EDITOR_TOOLS_COMPONENT } from './thread-comment-host';

export interface IThreadCommentEditorProps {
    id?: string;
    threadId?: string;
    isNewThread?: boolean;
    comment?: Pick<IThreadComment, 'attachments' | 'text' | 'mentions'>;
    /** Check isCurrentDraft before closing or clearing a composer after an asynchronous save. */
    onSave?: (comment: Pick<IThreadComment, 'attachments' | 'text'>, isCurrentDraft?: () => boolean) => boolean | void | Promise<boolean | void>;
    onCancel?: () => void;
    onTextChange?: (text: string) => void;
    placeholder?: string;
    autoFocus?: boolean;
    unitId: string;
    subUnitId: string;
    type: UniverInstanceType;
    editorId: string;
    ActionRowComponent?: typeof ActionRow;
}

export interface IThreadCommentEditorInstance {
    reply: (text: IDocumentBody) => void;
}

function getSnapshot(body: IDocumentBody): IDocumentData {
    return {
        id: 'd',
        body,
        documentStyle: {},
    };
}

interface IReplyPrefix {
    id: string;
    text: string;
}

function hasReplyPrefix(body: IDocumentBody | undefined, prefix: IReplyPrefix) {
    const mention = body?.customRanges?.[0];
    return mention?.rangeType === CustomRangeType.MENTION && mention.startIndex === 0 &&
        mention.rangeId === prefix.id && body?.dataStream.startsWith(prefix.text);
}

export const ThreadCommentEditor = forwardRef<IThreadCommentEditorInstance, IThreadCommentEditorProps>((props, ref) => {
    const { comment, onSave, id, onCancel, autoFocus, unitId, type, editorId, ActionRowComponent = ActionRow } = props;
    const createLabel = props.isNewThread ? 'thread-comment-ui.panel.addComment' : 'thread-comment-ui.editor.reply';
    const placeholder = props.isNewThread ? 'thread-comment-ui.panel.addComment' : 'thread-comment-ui.editor.placeholder';
    const commandService = useDependency(ICommandService);
    const localeService = useDependency(LocaleService);
    const [editing, setEditing] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [saveUnconfirmed, setSaveUnconfirmed] = useState(false);
    const submittingRef = useRef(false);
    const mountedRef = useRef(true);
    const components = useDependency(ComponentManager, Quantity.OPTIONAL);
    const ToolsComponent: React.ComponentType<IThreadCommentEditorToolsProps> | undefined = components?.get(THREAD_COMMENT_EDITOR_TOOLS_COMPONENT);
    const [selectedAttachments, setSelectedAttachments] = useState<string[]>();
    const attachments = selectedAttachments ?? comment?.attachments;
    const [pending, setPending] = useState(false);
    const pendingRef = useRef(false);
    const [draft, setDraft] = useState(0);
    const activeDraftRef = useRef(0);
    const resetDraft = () => {
        activeDraftRef.current += 1;
        setDraft(activeDraftRef.current);
        setSaveUnconfirmed(false);
        setSelectedAttachments(undefined);
        pendingRef.current = false;
        setPending(false);
    };
    const acceptsToolChange = () => mountedRef.current && draft === activeDraftRef.current && !submittingRef.current;
    const editorService = useDependency(IEditorService);
    const editorRef = useRef<Editor>(null);
    const restoreFocusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const replyRevisionRef = useRef(0);
    const replyPrefixRef = useRef<IReplyPrefix | undefined>(undefined);
    const rootEditorId = type === UniverInstanceType.UNIVER_DOC ? DOCS_NORMAL_EDITOR_UNIT_ID_KEY : unitId;
    const [canSubmit, setCanSubmit] = useState(() => (
        BuildTextUtils.transform.getPlainText(comment?.text?.dataStream ?? '')
    ));

    const keyboardEventConfig: IKeyboardEventConfig = useMemo(() => (
        {
            keyCodes: [
                { keyCode: KeyCode.ENTER },
                { keyCode: KeyCode.BACKSPACE },
                { keyCode: KeyCode.DELETE },
            ],
            handler: (keyCode) => {
                let commandId: string;
                switch (keyCode) {
                    case KeyCode.ENTER:
                        commandId = BreakLineCommand.id;
                        break;
                    case KeyCode.BACKSPACE:
                        commandId = DeleteLeftCommand.id;
                        break;
                    case KeyCode.DELETE:
                        commandId = DeleteRightCommand.id;
                        break;
                    default:
                        return;
                }

                focusThreadCommentEditor(editorService, editorId, editorRef.current);
                commandService.executeCommand(commandId).then(() => {
                    if (keyCode !== KeyCode.ENTER && mountedRef.current) {
                        const dataStream = editorRef.current?.getDocumentData().body?.dataStream ?? '';
                        setCanSubmit(BuildTextUtils.transform.getPlainText(dataStream));
                    }
                });
            },
        }
    ), [commandService, editorId, editorService]);

    useImperativeHandle(ref, () => ({
        reply(text) {
            if (!editorRef.current) {
                return;
            }
            // Two reply targets can share an author and identical text.
            replyRevisionRef.current += 1;
            setSaveUnconfirmed(false);
            // A reply button is outside the editor, but it keeps the draft focused.
            clearTimeout(restoreFocusTimerRef.current);
            focusThreadCommentEditor(editorService, editorId, editorRef.current);
            setEditing(true);
            const current = editorRef.current.getDocumentData();
            const previous = replyPrefixRef.current;
            const replacePrefix = previous && hasReplyPrefix(current.body, previous);
            // A user-edited draft owns its mentions. Only replace the original automatic prefix.
            if (!replacePrefix && current.body && current.body.dataStream.length > 2) {
                replyPrefixRef.current = undefined;
                setCanSubmit(BuildTextUtils.transform.getPlainText(current.body.dataStream));
                return;
            }

            let next = getSnapshot(text);
            if (previous && replacePrefix) {
                const draft = RichTextBuilder.create(Tools.deepClone(current));
                draft.delete(0, previous.text.length);
                if (text.dataStream.length > 2) {
                    draft.insertRichText(0, getSnapshot(getBodySlice(text, 0, text.dataStream.length - 2)));
                }
                next = draft.getData();
            }
            const mention = text.customRanges?.[0];
            replyPrefixRef.current = mention?.rangeType === CustomRangeType.MENTION
                ? { id: mention.rangeId, text: text.dataStream.slice(0, -2) }
                : undefined;
            const offset = next.body!.dataStream.length - 2;
            editorRef.current.setDocumentData(next, [{ startOffset: offset, endOffset: offset, collapsed: true }]);
            setCanSubmit(BuildTextUtils.transform.getPlainText(next.body!.dataStream));
        },
    }));

    const insertText = async (text: string): Promise<boolean> => {
        const editor = editorRef.current;
        if (!editor || !text || !acceptsToolChange()) {
            return false;
        }

        focusThreadCommentEditor(editorService, editorId, editor);
        const end = Math.max(0, (editor.getDocumentData().body?.dataStream.length ?? 2) - 2);
        const selection = editor.getSelectionRanges()[0] ?? { startOffset: end, endOffset: end, collapsed: true };

        const inserted = await commandService.executeCommand<IReplaceSelectionCommandParams>(ReplaceSelectionCommand.id, {
            unitId: editorId,
            segmentId: '',
            selection,
            body: { dataStream: text },
        });
        if (inserted && acceptsToolChange()) {
            setCanSubmit(BuildTextUtils.transform.getPlainText(editor.getDocumentData().body?.dataStream ?? ''));
            setEditing(true);
        }
        return inserted;
    };

    const handleSave = async () => {
        const currentEditor = editorRef.current;
        if (!currentEditor || submittingRef.current || pendingRef.current) {
            return;
        }

        const newText = Tools.deepClone(currentEditor.getDocumentData().body);
        const submittedReply = replyRevisionRef.current;
        const isCurrentDraft = () => mountedRef.current && currentEditor === editorRef.current &&
            draft === activeDraftRef.current && submittedReply === replyRevisionRef.current &&
            Tools.diffValue(newText, currentEditor.getDocumentData().body);
        submittingRef.current = true;
        setSubmitting(true);
        setSaveUnconfirmed(false);
        let success: boolean | void;
        try {
            success = await onSave?.({
                ...comment,
                ...(attachments !== undefined && { attachments }),
                text: newText!,
            }, isCurrentDraft);
        } catch {
            success = false;
        } finally {
            submittingRef.current = false;
            if (mountedRef.current) {
                setSubmitting(false);
            }
        }
        if (!isCurrentDraft()) {
            return;
        }
        if (success === false) {
            // The server may have saved the comment before the response was lost.
            setSaveUnconfirmed(true);
            return;
        }

        replyPrefixRef.current = undefined;
        currentEditor.blur();
        currentEditor.replaceText('', false);
        currentEditor.setSelectionRanges([], false);
        resetDraft();
        setCanSubmit('');
        setEditing(false);
    };

    const handleEditorMouseDown = () => {
        focusThreadCommentEditor(editorService, editorId, editorRef.current);
        setEditing(true);
    };

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            clearTimeout(restoreFocusTimerRef.current);
        };
    }, []);

    useEffect(() => {
        if (!autoFocus) {
            return;
        }

        const timer = setTimeout(() => {
            focusThreadCommentEditor(editorService, editorId, editorRef.current);
        });

        return () => clearTimeout(timer);
    }, [autoFocus, editorId, editorService]);

    return (
        <div onClick={(e) => e.preventDefault()}>
            <div onMouseDown={handleEditorMouseDown}>
                {/* Comments are hosted by Sheets/Docs, so editing should not replace the host's global focus. */}
                <RichTextEditor
                    className="univer-w-full"
                    editorRef={editorRef}
                    editorId={editorId}
                    preserveHostFocus
                    autoFocus={autoFocus}
                    keyboardEventConfig={keyboardEventConfig}
                    placeholder={props.placeholder ?? localeService.t<LocaleKey>(placeholder)}
                    initialValue={comment?.text && getSnapshot(comment.text)}
                    onChange={(data) => {
                        if (replyPrefixRef.current && !hasReplyPrefix(data.body, replyPrefixRef.current)) {
                            replyPrefixRef.current = undefined;
                        }
                        const text = BuildTextUtils.transform.getPlainText(data.body?.dataStream ?? '');
                        setCanSubmit(text);
                        props.onTextChange?.(text);
                    }}
                    onFocusChange={(isFocus) => isFocus && setEditing(isFocus)}
                    isSingle={false}
                    maxHeight={64}
                    onClickOutside={() => {
                        clearTimeout(restoreFocusTimerRef.current);
                        restoreFocusTimerRef.current = setTimeout(() => {
                            editorService.focus(rootEditorId);
                        }, 30);
                    }}
                />
            </div>
            {ToolsComponent && (
                <div onClick={(event) => event.stopPropagation()}>
                    <ToolsComponent
                        key={draft}
                        unitId={unitId}
                        subUnitId={props.subUnitId}
                        threadId={props.threadId}
                        commentId={id}
                        editorId={editorId}
                        attachments={attachments ?? []}
                        onAttachmentsChange={(ids) => {
                            if (acceptsToolChange()) {
                                setSelectedAttachments([...ids]);
                                setEditing(true);
                            }
                        }}
                        insertText={insertText}
                        setPending={(value) => {
                            if (acceptsToolChange()) {
                                pendingRef.current = value;
                                setPending(value);
                                if (value) {
                                    setEditing(true);
                                }
                            }
                        }}
                        submitting={submitting}
                    />
                </div>
            )}
            {saveUnconfirmed && (
                <div
                    role="alert"
                    className="
                      univer-mt-1 univer-text-xs univer-text-red-600
                      dark:!univer-text-red-400
                    "
                >
                    {localeService.t<LocaleKey>('thread-comment-ui.editor.saveUnconfirmed')}
                </div>
            )}
            {editing
                ? (
                    <ActionRowComponent
                        className="univer-mt-3 univer-flex univer-flex-row univer-justify-end univer-gap-2"
                    >
                        <Button
                            type="button"
                            onClick={() => {
                                const currentEditor = editorRef.current;
                                replyPrefixRef.current = undefined;
                                currentEditor?.blur();
                                currentEditor?.replaceText('', false);
                                currentEditor?.setSelectionRanges([], false);
                                resetDraft();
                                setCanSubmit('');
                                onCancel?.();
                                setEditing(false);
                                commandService.executeCommand(SetActiveCommentOperation.id);
                            }}
                        >
                            {localeService.t<LocaleKey>('thread-comment-ui.editor.cancel')}
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            disabled={(!canSubmit && !(ToolsComponent && attachments?.length)) || submitting || pending}
                            onClick={handleSave}
                        >
                            {localeService.t<LocaleKey>(id ? 'thread-comment-ui.editor.save' : createLabel)}
                        </Button>
                    </ActionRowComponent>
                )
                : null}
        </div>
    );
});

/**
 * Register a host editor with FUniver.registerComponent before opening a comment view.
 * Forward the reply ref and pass the supplied props when wrapping ThreadCommentEditor.
 */
export const THREAD_COMMENT_EDITOR_COMPONENT = 'ThreadCommentEditor';

export const ThreadCommentEditorSlot = forwardRef<IThreadCommentEditorInstance, IThreadCommentEditorProps>((props, ref) => {
    const components = useDependency(ComponentManager);
    const EditorComponent: typeof ThreadCommentEditor = components.get(THREAD_COMMENT_EDITOR_COMPONENT)
        ?? ThreadCommentEditor;
    return <EditorComponent {...props} ref={ref} />;
});
