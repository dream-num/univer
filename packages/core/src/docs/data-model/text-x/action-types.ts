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

import type { UpdateDocsAttributeType } from '../../../shared/command-enum';
import type {
    ICustomRange,
    IDocumentBody,
    IDocumentInsertRevision,
    IDocumentRevision,
} from '../../../types/interfaces/i-document-data';

// Internal TextX identity marker for structural replacements and insertions at
// paragraph boundaries. Replays must not reinterpret them as interior splits.
export const PRESERVE_INSERTED_PARAGRAPH_IDS = '__textXPreserveParagraphIds';

export enum TextXActionType {
    RETAIN = 'r',
    INSERT = 'i',
    DELETE = 'd',
}

export type BookmarkOrderSegment = string | [start: number, count: number];

export type BookmarkOrder =
    | string[]
    | [prefixCount: number, suffixCount: number, inserted: string[]]
    | { segments: BookmarkOrderSegment[] };

/**
 * Retain mutation is used to move the cursor or to update properties of the text in the given range.
 */
export interface IRetainAction {
    t: TextXActionType.RETAIN;
    len: number;
    body?: IDocumentBody;
    oldBody?: IDocumentBody;
    coverType?: UpdateDocsAttributeType;
    /**
     * Identity edits applied after the text operation, with absolute result-document offsets.
     * nextRangeId restores array order by identity (null means the end), including coincident SDT nesting.
     * Collaboration peers must support this extension; legacy TextX implementations ignore it.
     */
    rangeUpdates?: Array<{
        rangeId: string;
        range: ICustomRange | null;
        nextRangeId?: string | null;
        /** Where to reinsert a moved bookmark if a concurrent text edit removed its old target. */
        fallbackNextRangeId?: string | null;
        /** Index in the latest bookmarkOrders table in this operation. */
        fallbackOrderIndex?: number;
        /** Position used when a range-bearing insertion sorted the old ranges. */
        bookmarkOrderPosition?: number;
        /** Only these property paths are written; missing values remove properties. Arrays are atomic. */
        propertyPaths?: string[][];
    }>;
    /** Shared orders for this and following retains. Splices and copy segments refer to the preceding order in the table. */
    bookmarkOrders?: BookmarkOrder[];
    /** Before-document values captured by makeInvertible; never persisted in a document body. */
    oldRangeUpdates?: IRetainAction['rangeUpdates'];
    /** Changes to revision identities after all text edits, in result coordinates. */
    revisionUpdates?: IDocumentRevisionUpdate[];
    /** Before-document values needed to undo explicit updates or a lossy text deletion. */
    oldRevisionUpdates?: IDocumentRevisionUpdate[];
    /** Common-source positions retained where a text deletion collapses distinct anchors. */
    revisionAnchors?: IDocumentRevisionAnchor[];
}

export interface IDocumentRevisionAnchor {
    id: string;
    bias: 'left' | 'right';
    before: number;
    after: number;
}

export interface IDocumentRevisionUpdate {
    revisionId: string;
    revision: IDocumentRevision | null;
    /** This identity belongs to an atomic edit of an already deleted fragment. */
    fragmentEdit?: true;
    /** Identifies a single reviewer's decision for same-target OT arbitration. */
    decision?: 'accept' | 'reject';
    /** This decision was composed with another edit and cannot be undone in isolation. */
    compoundDecision?: true;
    /** Stable source order when this decision restores a deleted fragment. */
    restoreOrder?: number;
    /** Other pending values hidden by a later format. Used only to rebase a rejection. */
    formatPeers?: IDocumentRevisionUpdate[];
    /** Folded formatting resets become proposals only if a concurrent acceptance changes their baseline. */
    formatResets?: IDocumentRevisionUpdate[];
    /** Original coordinates of other identities touched by this decision. */
    decisionDependencies?: IDocumentRevisionUpdate[];
    /** Empty insertions still held by the listed sibling deletions when this deletion is accepted. */
    coveredInsertions?: Array<{ revisionId: string; revision: IDocumentInsertRevision; holders: string[] }>;
    /** Source-fragment order for a deletion involving more than one insertion. */
    coveredInsertionOrder?: string[];
    /** Source ranges captured by a new deletion, discarded once the operation commits. */
    captured?: Array<{ start: number; end: number; fragmentStart: number }>;
    /** Source identity and UTF-16 offset for pieces separated by concurrent typing. */
    splitSource?: { revisionId: string; start: number };
    createsSplit?: true;
}

/**
 * Insert mutation is used to insert text (maybe with rich text properties) at the given position.
 */
export interface IInsertAction {
    t: TextXActionType.INSERT;
    body: IDocumentBody;
    len: number;
    /** Scalar selection intent, not snapshot data. All collaboration peers must support this extension. */
    valueRangeId?: string;
}

/**
 * Delete mutation is used to delete text at the given position.
 */
export interface IDeleteAction {
    t: TextXActionType.DELETE;
    len: number;
    body?: IDocumentBody; // Add a body property to make this action invertible.
    /** Preserved through inversion so undo participates in scalar conflict resolution. */
    valueRangeId?: string;
}

export type TextXAction = IRetainAction | IInsertAction | IDeleteAction;
