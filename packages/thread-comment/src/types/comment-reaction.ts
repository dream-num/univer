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

export interface IThreadCommentReactionTarget {
    unitId: string;
    subUnitId: string;
    threadId: string;
    /** Stable ID of a saved root comment or reply in this thread. */
    commentId: string;
}

export interface ISetThreadCommentReactionOptions extends IThreadCommentReactionTarget {
    emoji: string;
    /** The requested membership of the authenticated user. Repeating it is idempotent. */
    active: boolean;
}

export interface IThreadCommentReaction {
    emoji: string;
    /** Number of users who currently have this reaction. */
    count: number;
    /** Whether the user authenticated by the data source has this reaction. */
    mine: boolean;
}

/** An unsupported source is distinct from an empty reaction list. */
export type IThreadCommentReactionResult =
    | { supported: false }
    | { supported: true; reactions: IThreadCommentReaction[] };
