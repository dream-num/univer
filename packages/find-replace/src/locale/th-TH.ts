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
    'find-replace': {
        toolbar: 'ค้นหาและแทนที่',
        mobile: {
            settings: 'การตั้งค่าค้นหาและแทนที่',
            'settings-title': 'การตั้งค่าค้นหาและแทนที่',
            'previous-match': 'รายการที่ตรงกันก่อนหน้า',
            'next-match': 'รายการที่ตรงกันถัดไป',
            close: 'ปิดการค้นหาและแทนที่',
        },
        shortcut: {
            'open-find-dialog': 'เปิดกล่องโต้ตอบค้นหา',
            'open-replace-dialog': 'เปิดกล่องโต้ตอบแทนที่',
            'go-to-next-match': 'ไปยังรายการที่ตรงกันถัดไป',
            'go-to-previous-match': 'ไปยังรายการที่ตรงกันก่อนหน้า',
            'focus-selection': 'โฟกัสที่ส่วนที่เลือก',
            panel: 'ค้นหาและแทนที่',
        },
        dialog: {
            title: 'ค้นหา',
            find: 'ค้นหา',
            replace: 'แทนที่',
            'replace-all': 'แทนที่ทั้งหมด',
            'case-sensitive': 'ตรงตามตัวพิมพ์ใหญ่-เล็ก',
            'find-placeholder': 'ค้นหา',
            'advanced-finding': 'ค้นหาและแทนที่ขั้นสูง',
            'replace-placeholder': 'ป้อนข้อความที่จะแทนที่',
            'match-the-whole-cell': 'ตรงกับทั้งเซลล์',
            'match-the-whole-word': 'ตรงทั้งคำ',
            'find-direction': {
                title: 'ทิศทางการค้นหา',
                row: 'ค้นหาตามแถว',
                column: 'ค้นหาตามคอลัมน์',
            },
            'find-scope': {
                title: 'ช่วงการค้นหา',
                'current-sheet': 'แผ่นงานปัจจุบัน',
                selection: 'ช่วงที่เลือก',
                workbook: 'เวิร์กบุ๊ก',
            },
            'find-by': {
                title: 'ค้นหาตาม',
                value: 'ค้นหาตามค่า',
                formula: 'ค้นหาสูตร',
            },
            'no-match': 'ค้นหาเสร็จสิ้นแล้ว แต่ไม่พบรายการที่ตรงกัน',
            'no-result': 'ไม่พบผลลัพธ์',
        },
        replace: {
            'all-success': 'แทนที่รายการที่ตรงกันทั้งหมด {0} รายการแล้ว',
            'partial-success': 'แทนที่สำเร็จ {0} รายการ แทนที่ไม่สำเร็จ {1} รายการ',
            'all-failure': 'แทนที่ไม่สำเร็จ',
            confirm: {
                title: 'คุณแน่ใจหรือไม่ว่าต้องการแทนที่รายการที่ตรงกันทั้งหมด?',
            },
        },
        button: {
            confirm: 'ตกลง',
            cancel: 'ยกเลิก',
        },
    },
};

export default locale;
