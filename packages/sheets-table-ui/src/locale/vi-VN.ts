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
    'sheets-table-ui': {
        defaultStyleNumber: 'Kiểu mặc định {0}',
        customStyleNumber: 'Kiểu tùy chỉnh {0}',
        removeCustomStyle: 'Xóa kiểu tùy chỉnh {0}',
        calculatedColumn: 'Cột tính toán',
        columnFormula: 'Công thức',
        columnFormulaHint: 'Thay ngay {0} ô dữ liệu, không gồm tiêu đề và tổng. Dừng điền tự động giữ nguyên các ô hiện có. Có thể hoàn tác.',
        applyColumnFormula: 'Áp dụng cho toàn cột',
        stopColumnFormula: 'Dừng điền tự động',
        columnFormulaApplied: 'Đã áp dụng thiết lập',
        settings: 'Cài đặt bảng',
        showFilterButtons: 'Hiển thị nút lọc',
        columnFilterButtons: 'Nút lọc theo cột',
        filterButtonsHint: 'Ẩn nút vẫn giữ các điều kiện lọc hiện có.',
        settingsError: 'Không thể lưu. Bảng có thể đã thay đổi. Hãy mở lại cài đặt và thử lại.',
        title: 'Bảng',
        selectRange: 'Chọn phạm vi bảng',
        rename: 'Đổi tên bảng',
        renamePlaceholder: 'Nhập tên bảng',
        updateRange: 'Cập nhật phạm vi bảng',
        tableRangeWithMergeError: 'Phạm vi bảng không thể chồng lấp với các ô đã được hợp nhất',
        tableRangeWithOtherTableError: 'Phạm vi bảng không thể chồng lấp với các bảng khác',
        tableRangeSingleRowError: 'Phạm vi bảng không thể là một hàng đơn lẻ',
        updateError: 'Không thể đặt phạm vi bảng vào khu vực không chồng lấp với bản gốc và không nằm trên cùng một hàng',
        tableStyle: 'Kiểu bảng',
        defaultStyle: 'Kiểu mặc định',
        customStyle: 'Kiểu tùy chỉnh',
        customTooMore: 'Số lượng chủ đề tùy chỉnh vượt quá giới hạn tối đa, vui lòng xóa một số chủ đề không cần thiết và thêm lại',
        setTheme: 'Thiết lập chủ đề bảng',
        removeTable: 'Xóa bảng',
        cancel: 'Hủy',
        confirm: 'Xác nhận',
        header: 'Đầu trang',
        footer: 'Chân trang',
        firstLine: 'Dòng đầu tiên',
        secondLine: 'Dòng thứ hai',
        tableNameError: 'Tên bảng không thể chứa khoảng trắng, không được bắt đầu bằng số và không được trùng với tên bảng đã có',
        columnMenu: {
            'insert-left': 'Chèn 1 cột bảng bên trái',
            'insert-right': 'Chèn 1 cột bảng bên phải',
            delete: 'Xóa cột bảng',
        },

        sort: {
            'sort-asc': 'Tăng dần',
            'sort-desc': 'Giảm dần',
        },

        insert: {
            main: 'Chèn bảng',
            row: 'Chèn hàng bảng',
            col: 'Chèn cột bảng',
        },

        remove: {
            main: 'Xóa bảng',
            row: 'Xóa hàng bảng',
            col: 'Xóa cột bảng',
        },

        condition: {
            string: 'Văn bản',
            number: 'Số',
            date: 'Ngày',

            empty: '(Trống)',

        },
        string: {
            compare: {
                equal: 'Bằng',
                notEqual: 'Không bằng',
                contains: 'Chứa',
                notContains: 'Không chứa',
                startsWith: 'Bắt đầu với',
                endsWith: 'Kết thúc với',
            },
        },
        number: {
            compare: {
                equal: 'Bằng',
                notEqual: 'Không bằng',
                greaterThan: 'Lớn hơn',
                greaterThanOrEqual: 'Lớn hơn hoặc bằng',
                lessThan: 'Nhỏ hơn',
                lessThanOrEqual: 'Nhỏ hơn hoặc bằng',
                between: 'Trong khoảng',
                notBetween: 'Không trong khoảng',
                above: 'Lớn hơn',
                below: 'Nhỏ hơn',
                topN: 'Trên cùng {0}',
            },
        },
        date: {
            compare: {
                equal: 'Bằng',
                notEqual: 'Không bằng',
                after: 'Sau',
                afterOrEqual: 'Sau hoặc bằng',
                before: 'Trước',
                beforeOrEqual: 'Trước hoặc bằng',
                between: 'Trong khoảng',
                notBetween: 'Không trong khoảng',
                today: 'Hôm nay',
                yesterday: 'Hôm qua',
                tomorrow: 'Ngày mai',
                thisWeek: 'Tuần này',
                lastWeek: 'Tuần trước',
                nextWeek: 'Tuần sau',
                thisMonth: 'Tháng này',
                lastMonth: 'Tháng trước',
                nextMonth: 'Tháng sau',
                thisQuarter: 'Quý này',
                lastQuarter: 'Quý trước',
                nextQuarter: 'Quý sau',
                thisYear: 'Năm nay',
                nextYear: 'Năm sau',
                lastYear: 'Năm trước',
                quarter: 'Theo quý',
                month: 'Theo tháng',
                q1: 'Quý 1',
                q2: 'Quý 2',
                q3: 'Quý 3',
                q4: 'Quý 4',
                m1: 'Tháng 1',
                m2: 'Tháng 2',
                m3: 'Tháng 3',
                m4: 'Tháng 4',
                m5: 'Tháng 5',
                m6: 'Tháng 6',
                m7: 'Tháng 7',
                m8: 'Tháng 8',
                m9: 'Tháng 9',
                m10: 'Tháng 10',
                m11: 'Tháng 11',
                m12: 'Tháng 12',
            },
        },
        filter: {
            'date-hour': 'Giờ {0}',
            'date-minute': 'Phút {0}',
            'date-second': 'Giây {0}',
            'unsupported-calendar': 'Điều kiện lịch này được giữ lại nhưng chưa thể chỉnh sửa. Xóa bộ lọc để chọn lại.',
            'search-replace-description': 'Thay thế sẽ đổi toàn bộ lựa chọn trong cột. Thêm sẽ giữ các lựa chọn khác.',
            'replace-search-selection': 'Thay bằng kết quả đã chọn',
            'append-search-selection': 'Thêm kết quả đã chọn',
            'clear-selection': 'Bỏ chọn tất cả',
            'reselect-date-groups': 'Chọn lại theo nhóm ngày',
            'reselect-date-groups-description': 'Xác nhận sẽ thay thế toàn bộ quy tắc loại trừ. Hủy sẽ giữ quy tắc ban đầu.',
            title: 'Bộ lọc',
            'by-values': 'Theo giá trị',
            'by-colors': 'Theo màu',
            'by-conditions': 'Theo điều kiện',
            back: 'Quay lại',
            resize: 'Thay đổi kích thước',
            'filter-by-cell-fill-color': 'Màu nền ô',
            'filter-by-cell-text-color': 'Màu chữ ô',
            'filter-by-color-none': 'Cột này chỉ chứa một màu',
            'clear-filter': 'Xóa lọc',
            cancel: 'Hủy bỏ',
            confirm: 'Xác nhận',
            'search-values': 'Tìm kiếm giá trị lọc',
            'search-placeholder': 'Sử dụng khoảng trắng để tách các từ khóa',
            'input-values-placeholder': 'Vui lòng nhập',
            'select-all': 'Chọn tất cả',
        },
    },
};

export default locale;
