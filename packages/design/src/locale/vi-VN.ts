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
    design: {
        Accessibility: {
            notifications: 'Thông báo',
            clearInput: 'Xóa nội dung nhập',
            closeBadge: 'Đóng huy hiệu',
            close: 'Đóng',
            menu: 'Trình đơn',
            previous: 'Trước',
            next: 'Tiếp theo',
            imageGallery: 'Thư viện ảnh',
            image: 'Ảnh {0} trên {1}',
            zoomIn: 'Phóng to',
            zoomOut: 'Thu nhỏ',
            resetZoom: 'Đặt lại thu phóng',
            increment: 'Tăng',
            decrement: 'Giảm',
        },
        Confirm: {
            cancel: 'Hủy bỏ',
            confirm: 'Xác nhận',
        },
        CascaderList: {
            empty: 'Không có',
        },
        Calendar: {
            year: 'Năm',
            weekDays: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],
            months: [
                'Tháng 1',
                'Tháng 2',
                'Tháng 3',
                'Tháng 4',
                'Tháng 5',
                'Tháng 6',
                'Tháng 7',
                'Tháng 8',
                'Tháng 9',
                'Tháng 10',
                'Tháng 11',
                'Tháng 12',
            ],
            ariaLabels: {
                previousMonth: 'Tháng trước',
                nextMonth: 'Tháng sau',
                selectYear: 'Chọn năm',
                selectMonth: 'Chọn tháng',
            },
        },
        ColorPicker: {
            hue: 'Sắc độ',
            opacity: 'Độ đục',
            spectrum: 'Phổ màu',
            more: 'Màu sắc khác',
            cancel: 'Hủy bỏ',
            confirm: 'Xác nhận',
        },
        GradientColorPicker: {
            add: 'Thêm điểm chuyển màu',
            linear: 'Tuyến tính',
            radial: 'Tỏa ra',
            angular: 'Góc',
            diamond: 'Hình thoi',
            offset: 'Độ lệch',
            angle: 'Góc',
            delete: 'Xóa',
            transparency: 'Độ trong suốt',
        },
    },
};

export default locale;
