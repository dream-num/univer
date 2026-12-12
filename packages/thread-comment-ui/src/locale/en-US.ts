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

const locale = {
    'thread-comment-ui': {
        mobile: { back: 'Back' },
        panel: {
            title: 'Comment Management',
            empty: 'No comments yet',
            reset: 'Reset Filter',
            addComment: 'Add comment',
            solved: 'Solved',
        },
        editor: {
            placeholder: 'Reply or add others with @',
            reply: 'Comment',
            cancelReply: 'Cancel targeted reply',
            cancel: 'Cancel',
            save: 'Save',
            saveUnconfirmed: 'We couldn’t confirm the save. Your draft is still here. We won’t retry automatically. Check the thread before retrying.',
        },
        item: {
            reply: 'Reply',
            showOriginal: 'Show original comment',
            backToReply: 'Back to reply',
            deletedComment: 'Deleted comment',
            markResolved: 'Mark as resolved',
            markUnresolved: 'Mark as unresolved',
            edit: 'Edit',
            delete: 'Delete This Comment',
            more: 'More',
        },
        filter: {
            sheet: {
                all: 'All sheet',
                current: 'Current sheet',
            },
            status: {
                all: 'All comments',
                resolved: 'Resolved',
                unsolved: 'Not resolved',
                concernMe: 'Concern me',
            },
        },
    },
};

export default locale;
