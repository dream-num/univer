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
            notifications: 'การแจ้งเตือน',
            clearInput: 'ล้างข้อมูลที่ป้อน',
            closeBadge: 'ปิดป้าย',
            close: 'ปิด',
            menu: 'เมนู',
            previous: 'ก่อนหน้า',
            next: 'ถัดไป',
            imageGallery: 'แกลเลอรีรูปภาพ',
            image: 'รูปภาพ {0} จาก {1}',
            zoomIn: 'ขยายเข้า',
            zoomOut: 'ย่อออก',
            resetZoom: 'รีเซ็ตการซูม',
            increment: 'เพิ่มค่า',
            decrement: 'ลดค่า',
        },
        Confirm: {
            cancel: 'ยกเลิก',
            confirm: 'ตกลง',
        },
        CascaderList: {
            empty: 'ไม่มี',
        },
        Calendar: {
            year: '',
            weekDays: ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'],
            months: [
                'ม.ค.',
                'ก.พ.',
                'มี.ค.',
                'เม.ย.',
                'พ.ค.',
                'มิ.ย.',
                'ก.ค.',
                'ส.ค.',
                'ก.ย.',
                'ต.ค.',
                'พ.ย.',
                'ธ.ค.',
            ],
            ariaLabels: {
                previousMonth: 'เดือนก่อนหน้า',
                nextMonth: 'เดือนถัดไป',
                selectYear: 'เลือกปี',
                selectMonth: 'เลือกเดือน',
            },
        },
        ColorPicker: {
            hue: 'เฉดสี',
            opacity: 'ความทึบ',
            spectrum: 'สเปกตรัมสี',
            more: 'สีเพิ่มเติม',
            cancel: 'ยกเลิก',
            confirm: 'ตกลง',
        },
        GradientColorPicker: {
            add: 'เพิ่มจุดไล่ระดับสี',
            linear: 'เชิงเส้น',
            radial: 'แบบรัศมี',
            angular: 'เชิงมุม',
            diamond: 'ข้าวหลามตัด',
            offset: 'ระยะเยื้อง',
            angle: 'มุม',
            delete: 'ลบ',
            transparency: 'ความโปร่งใส',
        },
    },
};

export default locale;
