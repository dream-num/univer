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

import type { DocumentDataModel } from '@univerjs/core';
import type { ISidebarService } from '@univerjs/ui';
import type { ComponentType, ReactNode } from 'react';

export const DOC_REVIEW_PANEL = 'doc.review-panel';
// Keep the built-in Docs comment component addressable by existing SDK customizations.
export const DOC_REVIEW_COMMENTS = 'univer.doc.thread-comment-panel';
export const DOC_REVIEW_RIBBON_TAB = 'doc.ribbon.review';

export const DOC_REVIEW_LIST = 'doc.review-panel.list';

export function openDocReviewPanel(
    sidebar: ISidebarService,
    title = 'docs-ui.review.panel',
    width = 360,
    autoFocus?: boolean,
    initialUnitId?: string
): void {
    const children = sidebar.options.children;
    if (sidebar.visible && children?.label === DOC_REVIEW_PANEL) {
        if (!initialUnitId || children.value === initialUnitId) return;
        // A hostless pane can already be mounted while an embedded editor is current.
        sidebar.open({ ...sidebar.options, autoFocus: false, children: { ...children, value: initialUnitId } });
        return;
    }
    sidebar.open({
        autoFocus,
        id: DOC_REVIEW_PANEL,
        header: { title },
        children: { label: DOC_REVIEW_PANEL, value: initialUnitId },
        width,
    });
}

export interface IDocReviewReplyEditorProps {
    unitId: string;
    revisionId: string;
    draft: string;
    replyTo?: string;
    onChange: (text: string) => void;
    onSubmit: (text: string) => boolean;
    onCancel: () => void;
}

interface IDocReviewHostProps {
    /** Seed the panel while an embedded editor is current. Subsequent document switches take precedence. */
    initialDocument?: DocumentDataModel;
}

export interface IDocReviewListProps extends IDocReviewHostProps {
    document?: DocumentDataModel;
    comments?: IDocReviewComments;
}

export interface IDocReviewCommentsPanelProps extends IDocReviewHostProps {
    RevisionList?: ComponentType<IDocReviewListProps>;
}

export interface IDocReviewComments {
    items: { key: string; offset: number; resolved: boolean; content: ReactNode }[];
    status: 'all' | 'unsolved' | 'resolved' | 'concern_me';
    userId?: string;
    empty: ReactNode;
    ReplyEditor: ComponentType<IDocReviewReplyEditorProps>;
}
