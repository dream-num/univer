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

import type { IDocumentData, JSONXActions } from '@univerjs/core';
import { JSON1, JSONX } from '@univerjs/core';
import { DocumentEditArea } from '@univerjs/engine-render';

export enum DocSegmentKind {
    BODY = 'body',
    HEADER = 'header',
    FOOTER = 'footer',
    NOTE = 'note',
}

export interface IDocSegmentState {
    readonly id: string;
    readonly kind: DocSegmentKind;
    readonly page: number;
    readonly editArea: DocumentEditArea;
}

export const DOC_BODY_SEGMENT_STATE: IDocSegmentState = Object.freeze({
    id: '',
    kind: DocSegmentKind.BODY,
    page: -1,
    editArea: DocumentEditArea.BODY,
});

export function getDocSegmentKind(snapshot: IDocumentData, segmentId?: string): DocSegmentKind {
    if (!segmentId) {
        return DocSegmentKind.BODY;
    }
    if (snapshot.headers?.[segmentId] != null) {
        return DocSegmentKind.HEADER;
    }
    if (snapshot.footers?.[segmentId] != null) {
        return DocSegmentKind.FOOTER;
    }
    if (snapshot.notes?.[segmentId] != null) {
        return DocSegmentKind.NOTE;
    }
    return DocSegmentKind.BODY;
}

export function hasDocSegment(snapshot: IDocumentData, segmentId: string): boolean {
    if (!segmentId) {
        return snapshot.body != null;
    }
    return snapshot.headers?.[segmentId]?.body != null ||
        snapshot.footers?.[segmentId]?.body != null ||
        snapshot.notes?.[segmentId]?.body != null;
}

/**
 * Collects unique content-stream segment IDs modified by a JSONX action payload.
 * Whole-segment creation/deletion and metadata-only edits (`documentStyle`, `body.sectionBreaks`, `drawings`)
 * do not count as content-stream edits and return `[]`.
 */
export function collectEditedSegments(actions: JSONXActions): string[] {
    if (JSONX.isNoop(actions)) {
        return [];
    }

    const segments: string[] = [];
    const seen = new Set<string>();
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, () => {
        const path = cursor.getPath();
        let nextSegmentId: string | undefined;
        if (path[0] === 'body' && (path.length === 1 || path[1] !== 'sectionBreaks')) {
            nextSegmentId = '';
        } else if (
            (path[0] === 'headers' || path[0] === 'footers' || path[0] === 'notes') &&
            typeof path[1] === 'string' &&
            path[2] === 'body'
        ) {
            nextSegmentId = path[1];
        }
        if (nextSegmentId !== undefined && !seen.has(nextSegmentId)) {
            seen.add(nextSegmentId);
            segments.push(nextSegmentId);
        }
    });

    return segments;
}
