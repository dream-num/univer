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

import { Injector, IUniverInstanceService, UniverInstanceType, UserManagerService } from '@univerjs/core';
import { ThreadCommentAnchorKind } from '@univerjs/thread-comment';
import { BehaviorSubject, Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { getThreadCommentEditorDraftKey } from '../../views/thread-comment-editor/util';
import { ThreadCommentDraftService } from '../thread-comment-draft.service';

describe('ThreadCommentDraftService', () => {
    it('moves from placement mode to an anchored draft and can cancel', () => {
        const injector = new Injector();
        const unitDisposed$ = new Subject<{ getUnitId: () => string }>();
        const focused$ = new BehaviorSubject<string | null>('board-1');
        const currentUser$ = new BehaviorSubject({ userID: 'user-1', name: 'User 1' });
        injector.add([IUniverInstanceService, { useValue: { focused$, unitDisposed$ } as never }]);
        injector.add([UserManagerService, {
            useValue: {
                currentUser$,
                getCurrentUser: () => currentUser$.value,
            } as never,
        }]);
        injector.add([ThreadCommentDraftService]);
        const service = injector.get(ThreadCommentDraftService);
        const token = service.getEditorDraftToken('editor-unit');
        const replyKey = getThreadCommentEditorDraftKey('editor');
        const rootKey = getThreadCommentEditorDraftKey('editor', 'root');
        const childKey = getThreadCommentEditorDraftKey('editor', 'child');
        service.setEditorDraft('editor-unit', replyKey, { dataStream: 'Reply draft\r\n' }, token);
        expect(service.getEditorDraft('editor-unit', rootKey)).toBeUndefined();
        service.setEditorDraft('editor-unit', rootKey, { dataStream: 'Root edit\r\n' }, token);
        service.setEditorDraft('editor-unit', childKey, { dataStream: 'Child edit\r\n' }, token);
        expect(service.getEditorDraft('editor-unit', replyKey)?.dataStream).toBe('Reply draft\r\n');
        expect(service.getEditorDraft('editor-unit', rootKey)?.dataStream).toBe('Root edit\r\n');
        const sent = service.setEditorDraft('editor-unit', replyKey, { dataStream: 'Sent version\r\n' }, token);
        service.setEditorDraft('editor-unit', replyKey, { dataStream: 'New unsent version\r\n' }, token);
        expect(service.completeEditorDraft('editor-unit', replyKey, token, sent)).toBe(false);
        expect(service.getEditorDraft('editor-unit', replyKey)?.dataStream).toBe('New unsent version\r\n');
        const latest = service.setEditorDraft('editor-unit', replyKey, { dataStream: 'Latest sent\r\n' }, token);
        expect(service.completeEditorDraft('editor-unit', replyKey, token, latest)).toBe(true);
        expect(service.getEditorDraft('editor-unit', replyKey)).toBeUndefined();

        const body = { dataStream: 'Unsent reply\r\n' };
        service.setEditorDraft('editor-unit', 'reply', body, token);
        body.dataStream = 'Changed outside';
        expect(service.getEditorDraft('editor-unit', 'reply')?.dataStream).toBe('Unsent reply\r\n');
        currentUser$.next({ userID: 'user-2', name: 'User 2' });
        expect(service.getEditorDraft('editor-unit', 'reply')).toBeUndefined();
        const nextToken = service.getEditorDraftToken('editor-unit');
        service.setEditorDraft('editor-unit', 'reply', { dataStream: 'New author\r\n' }, nextToken);
        service.setEditorDraft('editor-unit', 'reply', undefined, token);
        expect(service.getEditorDraft('editor-unit', 'reply')?.dataStream).toBe('New author\r\n');
        unitDisposed$.next({ getUnitId: () => 'editor-unit' });
        expect(service.getEditorDraft('editor-unit', 'reply')).toBeUndefined();
        service.setEditorDraft('editor-unit', 'reply', { dataStream: 'Stale response\r\n' }, nextToken);
        expect(service.getEditorDraft('editor-unit', 'reply')).toBeUndefined();
        currentUser$.next({ userID: 'user-1', name: 'User 1' });

        service.startPlacement(UniverInstanceType.UNIVER_BOARD, 'board-1');
        expect(service.placementType).toBe(UniverInstanceType.UNIVER_BOARD);

        service.startPlacement(UniverInstanceType.UNIVER_BOARD, 'board-1');
        expect(service.placementType).toBeNull();

        service.startPlacement(UniverInstanceType.UNIVER_BOARD, 'board-1');
        unitDisposed$.next({ getUnitId: () => 'other-board' });
        expect(service.placementType).toBe(UniverInstanceType.UNIVER_BOARD);
        focused$.next('board-2');
        expect(service.placementType).toBeNull();

        focused$.next('board-1');
        service.startPlacement(UniverInstanceType.UNIVER_BOARD, 'board-1');
        unitDisposed$.next({ getUnitId: () => 'board-1' });
        expect(service.placementType).toBeNull();

        service.startPlacement(UniverInstanceType.UNIVER_BOARD, 'board-1');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(service.placementType).toBeNull();

        service.place({
            unitId: 'board-1',
            subUnitId: 'page-1',
            anchor: { kind: ThreadCommentAnchorKind.BOARD_POSITION, x: 10, y: 20 },
        });
        expect(service.placementType).toBeNull();
        expect(service.draft?.anchor).toEqual({ kind: ThreadCommentAnchorKind.BOARD_POSITION, x: 10, y: 20 });

        unitDisposed$.next({ getUnitId: () => 'other-board' });
        expect(service.draft).not.toBeNull();
        unitDisposed$.next({ getUnitId: () => 'board-1' });
        expect(service.draft).toBeNull();

        service.place({
            unitId: 'board-2',
            subUnitId: 'page-1',
            anchor: { kind: ThreadCommentAnchorKind.BOARD_POSITION, x: 1, y: 2 },
        });
        currentUser$.next({ userID: 'user-2', name: 'User 2' });
        expect(service.draft).toBeNull();

        service.place({
            unitId: 'board-2',
            subUnitId: 'page-1',
            anchor: { kind: ThreadCommentAnchorKind.BOARD_POSITION, x: 3, y: 4 },
        });
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(service.draft).toBeNull();

        service.cancel();
        expect(service.draft).toBeNull();
        injector.dispose();
    });
});
