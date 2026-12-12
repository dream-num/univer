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

export const THREAD_COMMENT_EDITOR_TOOLS_COMPONENT = 'ThreadCommentEditorTools';
export const THREAD_COMMENT_ITEM_FOOTER_COMPONENT = 'ThreadCommentItemFooter';
/** Optional, non-interactive summary of the files on a quoted comment. */
export const THREAD_COMMENT_REPLY_ATTACHMENT_COMPONENT = 'ThreadCommentReplyAttachment';

export type IThreadCommentReplyAttachmentProps = Pick<IThreadCommentItemFooterProps, 'unitId' | 'subUnitId' | 'threadId' | 'commentId' | 'attachments'>;

/** Register an inline link component with univerAPI.registerComponent before opening a comment view. */
export const THREAD_COMMENT_LINK_COMPONENT = 'ThreadCommentLink';

/** A hyperlink or plain HTTP(S) URL in a saved comment or quoted reply target. */
export interface IThreadCommentLinkProps {
    unitId: string;
    subUnitId: string;
    threadId: string;
    commentId: string;
    url: string;
    /** Original visible text, which can differ from the URL for an explicit hyperlink. */
    label: string;
}

/** Optional controls registered by the host inside the default comment editor. */
export interface IThreadCommentEditorToolsProps {
    unitId: string;
    subUnitId: string;
    /** Omitted until a new root comment is submitted. */
    threadId?: string;
    /** Present when editing a saved comment. */
    commentId?: string;
    editorId: string;
    attachments: readonly string[];
    onAttachmentsChange: (ids: string[]) => void;
    /** Insert plain text at the comment editor's selection using its normal edit history. */
    insertText: (text: string) => Promise<boolean>;
    /** Prevent submission while the host is preparing attachments. */
    setPending: (pending: boolean) => void;
    submitting: boolean;
}

/** A host renderer below each saved comment, including replies and resolved threads. */
export interface IThreadCommentItemFooterProps {
    unitId: string;
    subUnitId: string;
    threadId: string;
    commentId: string;
    attachments: readonly string[];
    canReply: boolean;
    resolved: boolean;
}
