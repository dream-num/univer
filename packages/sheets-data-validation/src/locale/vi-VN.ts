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
    'sheets-data-validation': {
        operators: {
            between: 'Giữa',
            greaterThan: 'Lớn hơn',
            greaterThanOrEqual: 'Lớn hơn hoặc bằng',
            lessThan: 'Nhỏ hơn',
            lessThanOrEqual: 'Nhỏ hơn hoặc bằng',
            equal: 'Bằng',
            notEqual: 'Không bằng',
            notBetween: 'Không nằm giữa',
        },
        ruleName: {
            between: 'Giữa {0} và {1}',
            greaterThan: 'Lớn hơn {0}',
            greaterThanOrEqual: 'Lớn hơn hoặc bằng {0}',
            lessThan: 'Nhỏ hơn {0}',
            lessThanOrEqual: 'Nhỏ hơn hoặc bằng {0}',
            equal: 'Bằng {0}',
            notEqual: 'Không bằng {0}',
            notBetween: 'Không nằm giữa {0} và {1}',
            legal: 'là một {0} hợp lệ',
        },
        errorMsg: {
            between: 'Giá trị phải nằm giữa {0} và {1}',
            greaterThan: 'Giá trị phải lớn hơn {0}',
            greaterThanOrEqual: 'Giá trị phải lớn hơn hoặc bằng {0}',
            lessThan: 'Giá trị phải nhỏ hơn {0}',
            lessThanOrEqual: 'Giá trị phải nhỏ hơn hoặc bằng {0}',
            equal: 'Giá trị phải bằng {0}',
            notEqual: 'Giá trị phải không bằng {0}',
            notBetween: 'Giá trị phải không nằm giữa {0} và {1}',
            legal: 'Giá trị phải là một {0} hợp lệ',
        },
        date: {
            operators: {
                between: 'Giữa',
                greaterThan: 'Sau',
                greaterThanOrEqual: 'Sau hoặc bằng',
                lessThan: 'Trước',
                lessThanOrEqual: 'Trước hoặc bằng',
                equal: 'Bằng',
                notEqual: 'Không bằng',
                notBetween: 'Không nằm giữa',
            },
            ruleName: {
                between: 'Giữa {0} và {1}',
                greaterThan: 'Sau {0}',
                greaterThanOrEqual: 'Sau hoặc bằng {0}',
                lessThan: 'Trước {0}',
                lessThanOrEqual: 'Trước hoặc bằng {0}',
                equal: 'Bằng {0}',
                notEqual: 'Không bằng {0}',
                notBetween: 'Không nằm giữa {0} và {1}',
                legal: 'là một ngày hợp lệ',
            },
            errorMsg: {
                between: 'Ngày phải nằm giữa {0} và {1}',
                greaterThan: 'Ngày phải sau {0}',
                greaterThanOrEqual: 'Ngày phải sau hoặc bằng {0}',
                lessThan: 'Ngày phải trước {0}',
                lessThanOrEqual: 'Ngày phải trước hoặc bằng {0}',
                equal: 'Ngày phải bằng {0}',
                notEqual: 'Ngày phải không bằng {0}',
                notBetween: 'Ngày phải không nằm giữa {0} và {1}',
                legal: 'Giá trị phải là một ngày hợp lệ',
            },
            title: 'Ngày',
        },
        textLength: {
            errorMsg: {
                between: 'Độ dài văn bản phải nằm giữa {0} và {1}',
                greaterThan: 'Độ dài văn bản phải lớn hơn {0}',
                greaterThanOrEqual: 'Độ dài văn bản phải lớn hơn hoặc bằng {0}',
                lessThan: 'Độ dài văn bản phải nhỏ hơn {0}',
                lessThanOrEqual: 'Độ dài văn bản phải nhỏ hơn hoặc bằng {0}',
                equal: 'Độ dài văn bản phải bằng {0}',
                notEqual: 'Độ dài văn bản phải không bằng {0}',
                notBetween: 'Độ dài văn bản phải không nằm giữa {0} và {1}',
            },
            title: 'Độ dài văn bản',
        },
        custom: {
            ruleName: 'Công thức tùy chỉnh {0}',
            title: 'Công thức tùy chỉnh',
            error: 'Nội dung của ô này vi phạm quy tắc xác thực',
        },
        validFail: {
            value: 'Vui lòng nhập một giá trị hợp lệ',
            number: 'Vui lòng nhập một số hợp lệ hoặc công thức',
            formula: 'Vui lòng nhập một công thức hợp lệ',
            date: 'Vui lòng nhập một ngày hợp lệ hoặc công thức',
            list: 'Vui lòng nhập ít nhất một tùy chọn hợp lệ',
            listInvalid: 'Nguồn danh sách phải là một danh sách phân tách hoặc một tham chiếu đến một hàng hoặc cột đơn.',
            checkboxEqual: 'Nhập các giá trị khác nhau cho các ô được chọn và không được chọn.',
            listIntersects: 'Phạm vi đã chọn không thể giao với phạm vi quy tắc',
            primitive: 'Các giá trị tùy chỉnh cho ô được chọn và không được chọn không được phép sử dụng công thức.',
        },
        any: {
            title: 'Bất kỳ giá trị',
            error: 'Nội dung của ô này vi phạm quy tắc xác thực',
        },
        list: {
            title: 'Danh sách thả xuống',
            name: 'Giá trị phải nằm trong danh sách',
            error: 'Đầu vào phải nằm trong phạm vi chỉ định',
        },
        listMultiple: {
            title: 'Danh sách thả xuống - Chọn nhiều',
        },
        decimal: {
            title: 'Số thập phân',
        },
        whole: {
            title: 'Số nguyên',
        },
        checkbox: {
            title: 'Hộp kiểm',
            error: 'Nội dung của ô này vi phạm quy tắc xác thực',
        },
        permission: {
            dialog: {
                setStyleErr: 'Phạm vi này đã được bảo vệ, hiện không có quyền thiết lập kiểu. Nếu cần thiết lập kiểu, vui lòng liên hệ với người tạo.',
            },
        },
    },
};

export default locale;
