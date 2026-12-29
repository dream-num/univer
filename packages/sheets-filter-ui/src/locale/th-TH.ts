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
            'smart-toggle-filter-tooltip': 'สลับตัวกรอง',
            'clear-filter-criteria': 'ล้างเงื่อนไขตัวกรอง',
            're-calc-filter-conditions': 'คำนวณเงื่อนไขตัวกรองใหม่',
        },
        shortcut: {
            'smart-toggle-filter': 'สลับตัวกรอง',
        },
        permission: {
            filterErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์ในการกรอง หากต้องการกรอง โปรดติดต่อผู้สร้าง',
        },
        panel: {
            'clear-filter': 'ล้างตัวกรอง',
            cancel: 'ยกเลิก',
            confirm: 'ยืนยัน',
            mobile: {
                resize: 'ปรับขนาดแผงตัวกรอง',
                back: 'ย้อนกลับ',
                column: 'คอลัมน์ {0}',
                'previous-column': 'คอลัมน์ก่อนหน้า',
                'next-column': 'คอลัมน์ถัดไป',
            },
            'by-values': 'ตามค่า',
            'by-colors': 'ตามสี',
            'filter-by-cell-fill-color': 'กรองตามสีเติมของเซลล์',
            'filter-by-cell-text-color': 'กรองตามสีข้อความของเซลล์',
            'filter-by-color-none': 'คอลัมน์นี้มีเพียงสีเดียว',
            'by-conditions': 'ตามเงื่อนไข',
            'filter-only': 'กรองเท่านั้น',
            'search-placeholder': 'ใช้ช่องว่างเพื่อแยกคำค้นหา',
            'select-all': 'เลือกทั้งหมด',
            'clear-selection': 'ล้างการเลือก',
            'selection-count': 'เลือกแล้ว {0} จาก {1}',
            'input-values-placeholder': 'ป้อนค่า',
            and: 'และ',
            or: 'หรือ',
            empty: '(ว่าง)',
            '?': 'ใช้ “?” เพื่อแทนอักขระหนึ่งตัว',
            '*': 'ใช้ “*” เพื่อแทนอักขระหลายตัว',
        },
        conditions: {
            none: 'ไม่มี',
            empty: 'ว่างเปล่า',
            'not-empty': 'ไม่ว่างเปล่า',
            'text-contains': 'ข้อความมี',
            'does-not-contain': 'ข้อความไม่มี',
            'starts-with': 'ข้อความเริ่มต้นด้วย',
            'ends-with': 'ข้อความลงท้ายด้วย',
            equals: 'ข้อความเท่ากับ',
            'greater-than': 'มากกว่า',
            'greater-than-or-equal': 'มากกว่าหรือเท่ากับ',
            'less-than': 'น้อยกว่า',
            'less-than-or-equal': 'น้อยกว่าหรือเท่ากับ',
            equal: 'เท่ากับ',
            'not-equal': 'ไม่เท่ากับ',
            between: 'ระหว่าง',
            'not-between': 'ไม่อยู่ระหว่าง',
            custom: 'กำหนดเอง',
        },
        date: {
            1: 'มกราคม',
            2: 'กุมภาพันธ์',
            3: 'มีนาคม',
            4: 'เมษายน',
            5: 'พฤษภาคม',
            6: 'มิถุนายน',
            7: 'กรกฎาคม',
            8: 'สิงหาคม',
            9: 'กันยายน',
            10: 'ตุลาคม',
            11: 'พฤศจิกายน',
            12: 'ธันวาคม',
        },
        sync: {
            title: 'ตัวกรองจะมองเห็นได้สำหรับทุกคน',
            statusTips: {
                on: 'เมื่อเปิด ผู้ร่วมงานทุกคนจะเห็นผลลัพธ์ของตัวกรอง',
                off: 'เมื่อปิด มีเพียงคุณเท่านั้นที่จะเห็นผลลัพธ์ของตัวกรอง',
            },
            switchTips: {
                on: 'เปิดใช้งาน "ตัวกรองจะมองเห็นได้สำหรับทุกคน" แล้ว ผู้ร่วมงานทุกคนจะเห็นผลลัพธ์ของตัวกรอง',
                off: 'ปิดใช้งาน "ตัวกรองจะมองเห็นได้สำหรับทุกคน" แล้ว มีเพียงคุณเท่านั้นที่จะเห็นผลลัพธ์ของตัวกรอง',
            },
        },
    },
};

export default locale;
