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
        mobile: { back: '返回' },
        panel: {
            title: '註解管理',
            empty: '尚無註解',
            reset: '重設',
            addComment: '新增註解',
            solved: '已解決',
        },
        editor: {
            placeholder: '回覆',
            reply: '回覆',
            cancelReply: '取消指定回覆',
            cancel: '取消',
            save: '儲存',
            saveUnconfirmed: '無法確認註解是否已儲存。草稿已保留，不會自動重試。請先查看註解，再決定是否重試。',
        },
        item: {
            reply: '回覆',
            showOriginal: '查看原始註解',
            backToReply: '返回回覆',
            deletedComment: '已刪除的註解',
            markResolved: '標記為已解決',
            markUnresolved: '標記為未解決',
            edit: '編輯',
            delete: '刪除',
            more: '更多',
        },
        filter: {
            sheet: {
                all: '所有工作表',
                current: '目前工作表',
            },
            status: {
                all: '所有註解',
                resolved: '已解決',
                unsolved: '未解決',
                concernMe: '與我有關',
            },
        },
    },
};

export default locale;
