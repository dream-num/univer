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
    IDocumentBody,
    IDocumentData,
    JSONXActions,
    TextXAction,
} from '@univerjs/core';
import {
    captureDocumentRevisionAnchors,
    CustomCommandExecutionError,
    deletesDocumentRevisionText,
    hasDocumentReviewData,
    JSON1,
    TextX,
    Tools,
    withoutRevisionUpdates,
} from '@univerjs/core';

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function hasRevisions(value: unknown): boolean {
    return isRecord(value) && value.revisions != null;
}

function assertDirectTextEdit(body: IDocumentBody | undefined, actions: TextXAction[]): void {
    for (const action of actions) {
        if ('body' in action && hasRevisions(action.body)) throw new Error('Use a review operation to change tracked content.');
        if ('oldBody' in action && hasRevisions(action.oldBody)) throw new Error('Unexpected revision payload in text attributes.');
        if ('revisionUpdates' in action || 'oldRevisionUpdates' in action) throw new Error('Use a review operation to change revision records.');
    }
    if (body?.revisions && deletesDocumentRevisionText(body, actions)) {
        throw new Error('Review the pending insertion before overwriting it.');
    }
    if (body?.revisions || actions.some((action) => 'revisionAnchors' in action)) {
        const text = withoutRevisionUpdates(actions);
        const canonical = body ? captureDocumentRevisionAnchors(body, text) : text;
        if (!Tools.diffValue(canonical, actions)) throw new Error('The deletion anchors have changed. Refresh and retry the edit.');
    }
}

/** Protect review state at the same JSONX boundary used to persist changesets. */
export function assertDirectDocumentEdit(doc: DocumentDataModel, actions: JSONXActions): void {
    if (!actions) return;
    const snapshot = doc.getSnapshot();
    const cursor = JSON1.type.readCursor(actions);
    cursor.traverse(null, (component) => {
        const path = cursor.getPath();
        const root = path[0];
        if (!path.length) {
            if (hasDocumentReviewData(snapshot) || (isRecord(component.i) && hasDocumentReviewData(component.i as unknown as IDocumentData))) {
                throw new Error('A direct edit cannot replace document review data.');
            }
            return;
        }
        if (root === 'review') throw new Error('Use a review operation to change decisions or replies.');
        const story = root === 'headers' || root === 'footers' || root === 'notes';
        const incoming: unknown = component.i;
        const drawingText = root === 'drawings' && path[2] === 'textBox';
        if (root === 'drawings' && path.length < 3) {
            const drawings = path.length === 1
                ? [...Object.values(snapshot.drawings ?? {}), ...Object.values(isRecord(incoming) ? incoming : {})]
                : [snapshot.drawings?.[path[1]], incoming];
            if (drawings.some((drawing) => isRecord(drawing) && isRecord(drawing.textBox) && hasRevisions(drawing.textBox.body))) {
                throw new Error('A direct edit cannot replace a drawing with tracked text.');
            }
            return;
        }
        if (root !== 'body' && !story && !drawingText) return;
        const drawingBody = drawingText ? snapshot.drawings?.[path[1]]?.textBox?.body : undefined;
        if (drawingText && path.length === 3) {
            if (drawingBody?.revisions || (isRecord(incoming) && hasRevisions(incoming.body))) throw new Error('A direct edit cannot replace a reviewed text box.');
            return;
        }
        if (story && path.length < 3) {
            const values = path.length === 1
                ? [...Object.values(snapshot[root] ?? {}), ...Object.values(isRecord(incoming) ? incoming : {})]
                : [snapshot[root]?.[path[1]], incoming];
            if (values.some((value) => isRecord(value) && hasRevisions(value.body))) {
                throw new CustomCommandExecutionError('A direct edit cannot replace a reviewed story.');
            }
            return;
        }
        let bodyIndex = 0;
        let body = snapshot.body;
        if (drawingText) {
            bodyIndex = 3;
            body = drawingBody;
        } else if (story) {
            bodyIndex = 2;
            body = snapshot[root]?.[path[1]]?.body;
        }
        if (path[bodyIndex] !== 'body') return;
        const key = path[bodyIndex + 1];
        if (key === 'revisions' || (key === 'dataStream' && body?.revisions)) {
            throw new Error('Use a text or review operation on this body.');
        }
        if (key !== undefined) return;
        if (component.et === TextX.id && Array.isArray(component.e)) {
            assertDirectTextEdit(body, component.e as TextXAction[]);
        } else if (body?.revisions || hasRevisions(incoming)) {
            throw new Error('A direct edit cannot replace a reviewed body.');
        }
    });
}
