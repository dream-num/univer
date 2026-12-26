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
    'sheets-filter-ui': {
        toolbar: {
            'smart-toggle-filter-tooltip': 'Lọc',
            'clear-filter-criteria': 'Xóa điều kiện lọc',
            're-calc-filter-conditions': 'Tính toán lại',
        },
        shortcut: {
            'smart-toggle-filter': 'Chuyển đổi lọc',
        },
        permission: {
            filterErr: 'Phạm vi được bảo vệ và bạn không có quyền lọc. Để lọc, vui lòng liên hệ với người tạo.',
        },
        panel: {
            'clear-filter': 'Xóa lọc',
            cancel: 'Hủy bỏ',
            confirm: 'Xác nhận',
            mobile: {
                resize: 'Thay đổi kích thước bảng lọc',
                back: 'Quay lại',
                column: 'Cột {0}',
                'previous-column': 'Cột trước',
                'next-column': 'Cột tiếp theo',
            },
            'by-values': 'Theo giá trị',
            'by-colors': 'Theo màu sắc',
            'filter-by-cell-fill-color': 'Lọc theo màu nền ô',
            'filter-by-cell-text-color': 'Lọc theo màu chữ ô',
            'filter-by-color-none': 'Cột này chỉ chứa một màu',
            'by-conditions': 'Theo điều kiện',
            'filter-only': 'Chỉ lọc',
            'search-placeholder': 'Sử dụng khoảng trắng để tách các từ khóa',
            'select-all': 'Chọn tất cả',
            'clear-selection': 'Bỏ chọn tất cả',
            'selection-count': 'Đã chọn {0}/{1}',
            'date-hour': 'Giờ {0}',
            'date-minute': 'Phút {0}',
            'date-second': 'Giây {0}',
            'unsupported-calendar': 'Điều kiện lịch này được giữ lại nhưng chưa thể chỉnh sửa. Xóa bộ lọc để chọn lại.',
            'search-replace-description': 'Thay thế sẽ đổi toàn bộ lựa chọn trong cột. Thêm sẽ giữ các lựa chọn khác.',
            'replace-search-selection': 'Thay bằng kết quả đã chọn',
            'append-search-selection': 'Thêm kết quả đã chọn',
            'input-values-placeholder': 'Vui lòng nhập',
            or: 'HOẶC',
            and: 'VÀ',
            empty: '(Trống)',
            '?': 'Sử dụng ? để đại diện cho một ký tự',
            '*': 'Sử dụng * để đại diện cho nhiều ký tự',
        },
        conditions: {
            none: 'Không',
            empty: 'Trống',
            'not-empty': 'Không trống',
            'text-contains': 'Văn bản chứa',
            'does-not-contain': 'Văn bản không chứa',
            'starts-with': 'Văn bản bắt đầu với',
            'ends-with': 'Văn bản kết thúc với',
            equals: 'Văn bản khớp',
            'greater-than': 'Lớn hơn',
            'greater-than-or-equal': 'Lớn hơn hoặc bằng',
            'less-than': 'Nhỏ hơn',
            'less-than-or-equal': 'Nhỏ hơn hoặc bằng',
            equal: 'Bằng',
            'not-equal': 'Không bằng',
            between: 'Giữa',
            'not-between': 'Không giữa',
            custom: 'Tùy chỉnh',
        },
        date: {
            1: 'Tháng 1',
            2: 'Tháng 2',
            3: 'Tháng 3',
            4: 'Tháng 4',
            5: 'Tháng 5',
            6: 'Tháng 6',
            7: 'Tháng 7',
            8: 'Tháng 8',
            9: 'Tháng 9',
            10: 'Tháng 10',
            11: 'Tháng 11',
            12: 'Tháng 12',
        },
        sync: {
            title: 'Lọc cho tất cả mọi người đều thấy',
            statusTips: {
                on: 'Khi bật, tất cả cộng tác viên sẽ thấy kết quả lọc',
                off: 'Khi tắt, chỉ bạn mới thấy kết quả lọc',
            },
            switchTips: {
                on: 'Đã bật "Lọc cho tất cả mọi người đều thấy", tất cả cộng tác viên sẽ thấy kết quả lọc',
                off: 'Đã tắt "Lọc cho tất cả mọi người đều thấy", chỉ bạn mới thấy kết quả lọc',
            },
        },
    },

};

export default locale;
