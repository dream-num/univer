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

import './global.css';

export { SetActiveCommentOperation } from './commands/operations/comment.operations';
export type { ISetActiveCommentOperationParams } from './commands/operations/comment.operations';
export type { IUniverThreadCommentUIConfig } from './config/config';
export { UniverThreadCommentMobileUIPlugin } from './mobile-plugin';
export { UniverThreadCommentUIPlugin } from './plugin';
export { ThreadCommentCanvasOverlay } from './render-objects/thread-comment-canvas-overlay';
export type {
    IThreadCommentCanvasOutline,
    IThreadCommentCanvasUnderline,
} from './render-objects/thread-comment-canvas-overlay';
export { ThreadCommentDraftService } from './services/thread-comment-draft.service';
export type { IThreadCommentDraft } from './services/thread-comment-draft.service';
export { ThreadCommentPanelService } from './services/thread-comment-panel.service';
export type { ActiveCommentInfo } from './services/thread-comment-panel.service';
export { MobileThreadCommentPanel } from './views/mobile/MobileThreadCommentPanel';
export { MobileThreadCommentTree } from './views/mobile/MobileThreadCommentTree';
export { THREAD_COMMENT_EDITOR_TOOLS_COMPONENT, THREAD_COMMENT_HEADER_COMPONENT, THREAD_COMMENT_ITEM_FOOTER_COMPONENT, THREAD_COMMENT_ITEM_MENU_COMPONENT, THREAD_COMMENT_LINK_COMPONENT, THREAD_COMMENT_REPLY_ATTACHMENT_COMPONENT } from './views/thread-comment-host';
export type { IThreadCommentEditorToolsProps, IThreadCommentHeaderProps, IThreadCommentItemFooterProps, IThreadCommentItemMenuProps, IThreadCommentLinkProps, IThreadCommentReplyAttachmentProps } from './views/thread-comment-host';
export { THREAD_COMMENT_EDITOR_COMPONENT, ThreadCommentEditor } from './views/ThreadCommentEditor';
export type { IThreadCommentEditorInstance, IThreadCommentEditorProps } from './views/ThreadCommentEditor';
export { findCommentLinks } from './views/ThreadCommentLink';
export { ThreadCommentPanel } from './views/ThreadCommentPanel';
export type { IThreadCommentPanelProps } from './views/ThreadCommentPanel';
export { ThreadCommentTree, ThreadCommentTreeLocation } from './views/ThreadCommentTree';
export type { IThreadCommentTreeProps } from './views/ThreadCommentTree';
