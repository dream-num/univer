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

import type { IDocumentBody } from '@univerjs/core';

export interface IThreadCommentMention {
    label: string;
    id: string;
    icon?: string;
}

export interface IBaseComment {
    id: string;
    threadId: string;
    dT: string;
    /** Creation time in Unix milliseconds, when available. */
    createTimestamp?: number;
    updateT?: string;
    personId: string;
    /** Display-only fallback when the author profile cannot be resolved. Never used for permissions. */
    authorName?: string;
    text: IDocumentBody;
    attachments?: string[];
    updated?: boolean;
    mentions?: string[];
    parentId?: string;
    /** ID of the specific comment this reply addresses within its thread. */
    replyToCommentId?: string;
    resolved?: boolean;
    unitId: string;
    subUnitId: string;
    children?: IBaseComment[];
}

export interface IThreadComment extends IBaseComment {
    ref: string;
    /** Original Word reference identity used when reviewing a deletion of the comment marker. */
    sourceWordAnchor?: { referenceRevisionId?: string; markers?: Array<{ kind: string; scope?: string[] | null }> };
    /** Inclusive start offset for a document text-range comment. */
    startOffset?: number;
    /** Exclusive end offset for a document text-range comment. */
    endOffset?: number;
    /** Document segment that owns the text range. Empty string means the document body. */
    segmentId?: string;
    /** Whether the document text range is collapsed. */
    collapsed?: boolean;
}
