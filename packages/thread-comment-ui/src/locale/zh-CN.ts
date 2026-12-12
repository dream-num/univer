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
            title: '评论管理',
            empty: '暂无评论',
            reset: '重置',
            addComment: '添加评论',
            solved: '已解决',
        },
        editor: {
            placeholder: '回复',
            reply: '回复',
            cancelReply: '取消指定回复',
            cancel: '取消',
            save: '保存',
            saveUnconfirmed: '无法确认评论是否已保存。草稿已保留，不会自动重试。请先查看评论，再决定是否重试。',
        },
        item: {
            reply: '回复',
            showOriginal: '定位到原评论',
            backToReply: '返回刚才的位置',
            deletedComment: '已删除的评论',
            markResolved: '标记为已解决',
            markUnresolved: '标记为未解决',
            edit: '编辑',
            delete: '删除',
            more: '更多',
        },
        filter: {
            sheet: {
                all: '所有表格',
                current: '当前表格',
            },
            status: {
                all: '所有评论',
                resolved: '已解决',
                unsolved: '未解决',
                concernMe: '与我有关',
            },
        },
    },
};

export default locale;
