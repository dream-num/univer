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

import type enUS from './en-US';

const locale: typeof enUS = {
    'thread-comment-ui': {
        mobile: { back: '뒤로' },
        panel: {
            title: '댓글 관리',
            empty: '아직 댓글이 없습니다',
            reset: '필터 초기화',
            addComment: '댓글 추가',
            solved: '해결됨',
        },
        editor: {
            placeholder: '답변 또는 @로 다른 사람 추가',
            reply: '댓글',
            cancelReply: '답글 대상 해제',
            cancel: '취소',
            save: '저장',
            saveUnconfirmed: '댓글 저장 여부를 확인할 수 없습니다. 초안은 유지되며 자동으로 재시도하지 않습니다. 댓글을 확인한 후 필요하면 다시 시도하세요.',
        },
        item: {
            reply: '답글',
            showOriginal: '원본 댓글 보기',
            backToReply: '답글로 돌아가기',
            deletedComment: '삭제된 댓글',
            markResolved: '해결됨으로 표시',
            markUnresolved: '미해결로 표시',
            edit: '편집',
            delete: '댓글 삭제',
            more: '더 보기',
        },
        filter: {
            sheet: {
                all: '모든 시트',
                current: '현재 시트',
            },
            status: {
                all: '모든 댓글',
                resolved: '해결됨',
                unsolved: '해결되지 않음',
                concernMe: '나에게 관련됨',
            },
        },
    },
};

export default locale;
