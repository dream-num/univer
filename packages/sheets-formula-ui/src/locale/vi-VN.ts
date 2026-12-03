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
    'sheets-formula-ui': {
        calculation: {
            circularTitle: 'Tham chiếu vòng',
            title: 'Tùy chọn tính toán',
            enable: 'Bật tính toán lặp',
            iterations: 'Số lần lặp tối đa (1–{0})',
            change: 'Mức thay đổi tối đa',
            workbook: 'Các thiết lập áp dụng cho sổ làm việc hiện tại.',
            invalidIterations: 'Số lần lặp tối đa phải là số nguyên từ 1 đến {0}.',
            invalidChange: 'Mức thay đổi tối đa phải là số dương hữu hạn.',
            cancel: 'Hủy',
            confirm: 'OK',
            circular: 'Công thức chứa tham chiếu vòng. Mở tùy chọn tính toán để bật tính toán lặp.',
            action: 'Tính toán lặp',
        },

        shortcut: {
            'quick-sum': 'Tổng nhanh',
            'toggle-show-formulas': 'Hiển thị công thức',
        },
        showFormulas: {
            tooltip: 'Hiển thị công thức',
        },

        insert: {
            tooltip: 'Hàm',
            common: 'Hàm thường dùng',
        },
        prompt: {
            helpExample: 'Ví dụ',
            helpAbstract: 'Giới thiệu',
            required: 'Bắt buộc.',
            optional: 'Tùy chọn.',
        },

        error: {
            title: 'Lỗi',
            divByZero: 'Mẫu số bằng không',
            name: 'Tên không hợp lệ',
            value: 'Lỗi trong giá trị',
            num: 'Lỗi số',
            na: 'Giá trị không khả dụng',
            cycle: 'Tham chiếu vòng lặp',
            ref: 'Tham chiếu ô không hợp lệ',
            spill: 'Vùng tràn không phải vùng trống',
            calc: 'Lỗi tính toán',
            error: 'Lỗi',
            connect: 'Đang kết nối',
            null: 'Lỗi giá trị rỗng',
        },

        functionType: {
            financial: 'Tài chính',
            date: 'Ngày và giờ',
            math: 'Toán học và lượng giác',
            statistical: 'Thống kê',
            lookup: 'Tra cứu và tham chiếu',
            database: 'Cơ sở dữ liệu',
            text: 'Văn bản',
            logical: 'Lôgic',
            information: 'Thông tin',
            engineering: 'Kỹ thuật',
            cube: 'Khối dữ liệu',
            compatibility: 'Tương thích',
            web: 'Web',
            array: 'Mảng',
            univer: 'Univer',
            user: 'Tùy chỉnh của người dùng',
            definedname: 'Tên đã xác định',
        },

        moreFunctions: {
            confirm: 'Áp dụng',
            prev: 'Bước trước',
            next: 'Bước tiếp theo',
            searchFunctionPlaceholder: 'Tìm kiếm hàm',
            allFunctions: 'Tất cả các hàm',
            syntax: 'Cú pháp',
        },

        mobileFunction: {
            title: 'Chèn hàm',
            recommended: 'Đề xuất',
            recent: 'Gần đây',
            details: 'Chi tiết',
            insert: 'Chèn hàm',
            empty: 'Không có hàm',
            close: 'Đóng',
        },
        operation: {
            copyFormulaOnly: 'Chỉ sao chép công thức',
            pasteFormula: 'Chỉ dán công thức',
        },
        rangeSelector: {
            title: 'Chọn một phạm vi dữ liệu',
            removeRange: 'Xóa phạm vi {0}',
            addAnotherRange: 'Thêm phạm vi',
            buttonTooltip: 'Chọn phạm vi dữ liệu',
            placeHolder: 'Chọn phạm vi hoặc nhập',
            confirm: 'Xác nhận',
            cancel: 'Hủy',
        },
    },

};

export default locale;
