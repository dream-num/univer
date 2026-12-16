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
        mobile: { back: 'Quay lại' },
        panel: {
            title: 'Quản lý Bình luận',
            empty: 'Chưa có bình luận',
            reset: 'Đặt lại',
            addComment: 'Thêm bình luận',
            solved: 'Đã giải quyết',
        },
        editor: {
            placeholder: 'Phản hồi',
            reply: 'Phản hồi',
            cancelReply: 'Hủy trả lời bình luận này',
            cancel: 'Hủy',
            save: 'Lưu',
            saveUnconfirmed: 'Chưa thể xác nhận bình luận đã được lưu. Bản nháp vẫn còn ở đây. Hệ thống sẽ không tự động thử lại. Hãy kiểm tra cuộc thảo luận trước khi thử lại.',
        },
        item: {
            reply: 'Trả lời',
            showOriginal: 'Xem bình luận gốc',
            backToReply: 'Quay lại phản hồi',
            deletedComment: 'Bình luận đã bị xóa',
            markResolved: 'Đánh dấu là đã giải quyết',
            markUnresolved: 'Đánh dấu là chưa giải quyết',
            edit: 'Chỉnh sửa',
            delete: 'Xóa',
            more: 'Thêm',
        },
        filter: {
            sheet: {
                all: 'Tất cả bảng',
                current: 'Bảng hiện tại',
            },
            status: {
                all: 'Tất cả bình luận',
                resolved: 'Đã giải quyết',
                unsolved: 'Chưa giải quyết',
                concernMe: 'Liên quan đến tôi',
            },
        },
    },

};

export default locale;
