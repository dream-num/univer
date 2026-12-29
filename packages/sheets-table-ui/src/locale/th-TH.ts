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
        defaultStyleNumber: 'สไตล์เริ่มต้น {0}',
        customStyleNumber: 'สไตล์ที่กำหนดเอง {0}',
        removeCustomStyle: 'ลบสไตล์ที่กำหนดเอง {0}',
        calculatedColumn: 'คอลัมน์คำนวณ',
        columnFormula: 'สูตร',
        columnFormulaHint: 'การนำไปใช้จะแทนที่เซลล์ข้อมูลทั้งหมด {0} เซลล์ในคอลัมน์นี้ทันที โดยไม่รวมส่วนหัวและส่วนท้าย การหยุดจะคงเซลล์ที่มีอยู่ไว้ การเปลี่ยนแปลงสามารถเลิกทำได้',
        applyColumnFormula: 'นำไปใช้กับทั้งคอลัมน์',
        stopColumnFormula: 'หยุดการเติมอัตโนมัติ',
        columnFormulaApplied: 'นำการตั้งค่าคอลัมน์ไปใช้แล้ว',
        settings: 'การตั้งค่าตาราง',
        showFilterButtons: 'แสดงปุ่มตัวกรอง',
        columnFilterButtons: 'ปุ่มตัวกรองคอลัมน์',
        filterButtonsHint: 'การซ่อนปุ่มจะยังคงเกณฑ์ตัวกรองที่มีอยู่ไว้',
        settingsError: 'ไม่สามารถบันทึกได้ ตารางอาจมีการเปลี่ยนแปลง โปรดเปิดการตั้งค่าใหม่แล้วลองอีกครั้ง',
        title: 'ตาราง',
        selectRange: 'เลือกช่วงตาราง',
        rename: 'เปลี่ยนชื่อตาราง',
        renamePlaceholder: 'กรอกชื่อตาราง',
        updateRange: 'อัปเดตช่วงตาราง',
        tableRangeWithMergeError: 'ช่วงตารางต้องไม่ทับซ้อนกับเซลล์ที่ผสาน',
        tableRangeWithOtherTableError: 'ช่วงตารางต้องไม่ทับซ้อนกับตารางอื่น',
        tableRangeSingleRowError: 'ช่วงตารางต้องไม่เป็นเพียงแถวเดียว',
        updateError: 'ไม่สามารถกำหนดช่วงตารางไปยังพื้นที่ที่ไม่ทับซ้อนกับช่วงเดิมและไม่อยู่ในแถวเดียวกันได้',
        tableStyle: 'สไตล์ตาราง',
        defaultStyle: 'สไตล์เริ่มต้น',
        customStyle: 'สไตล์ที่กำหนดเอง',
        customTooMore: 'จำนวนธีมที่กำหนดเองเกินขีดจำกัดสูงสุด โปรดลบธีมที่ไม่จำเป็นออกแล้วเพิ่มใหม่อีกครั้ง',
        setTheme: 'ตั้งค่าธีมตาราง',
        removeTable: 'นำตารางออก',
        cancel: 'ยกเลิก',
        confirm: 'ยืนยัน',
        header: 'ส่วนหัว',
        footer: 'ส่วนท้าย',
        firstLine: 'บรรทัดแรก',
        secondLine: 'บรรทัดที่สอง',
        tableNameError: 'ชื่อตารางต้องไม่มีช่องว่าง ต้องไม่ขึ้นต้นด้วยตัวเลข และต้องไม่ซ้ำกับชื่อตารางที่มีอยู่',
        columnMenu: {
            'insert-left': 'แทรก 1 คอลัมน์ตารางทางซ้าย',
            'insert-right': 'แทรก 1 คอลัมน์ตารางทางขวา',
            delete: 'ลบคอลัมน์ตาราง',
        },

        sort: {
            'sort-asc': 'จากน้อยไปหามาก',
            'sort-desc': 'จากมากไปหาน้อย',
        },

        insert: {
            main: 'แทรกตาราง',
            row: 'แทรกแถวตาราง',
            col: 'แทรกคอลัมน์ตาราง',
        },

        remove: {
            main: 'นำตารางออก',
            row: 'นำแถวตารางออก',
            col: 'นำคอลัมน์ตารางออก',
        },
        condition: {
            string: 'ข้อความ',
            number: 'ตัวเลข',
            date: 'วันที่',

            empty: '(ว่าง)',
        },
        string: {
            compare: {
                equal: 'เท่ากับ',
                notEqual: 'ไม่เท่ากับ',
                contains: 'มี',
                notContains: 'ไม่มี',
                startsWith: 'ขึ้นต้นด้วย',
                endsWith: 'ลงท้ายด้วย',
            },
        },
        number: {
            compare: {
                equal: 'เท่ากับ',
                notEqual: 'ไม่เท่ากับ',
                greaterThan: 'มากกว่า',
                greaterThanOrEqual: 'มากกว่าหรือเท่ากับ',
                lessThan: 'น้อยกว่า',
                lessThanOrEqual: 'น้อยกว่าหรือเท่ากับ',
                between: 'ระหว่าง',
                notBetween: 'ไม่อยู่ระหว่าง',
                above: 'สูงกว่า',
                below: 'ต่ำกว่า',
                topN: '{0} อันดับแรก',
            },
        },
        date: {
            compare: {
                equal: 'เท่ากับ',
                notEqual: 'ไม่เท่ากับ',
                after: 'หลัง',
                afterOrEqual: 'หลังหรือเท่ากับ',
                before: 'ก่อน',
                beforeOrEqual: 'ก่อนหรือเท่ากับ',
                between: 'ระหว่าง',
                notBetween: 'ไม่อยู่ระหว่าง',
                today: 'วันนี้',
                yesterday: 'เมื่อวานนี้',
                tomorrow: 'พรุ่งนี้',
                thisWeek: 'สัปดาห์นี้',
                lastWeek: 'สัปดาห์ที่แล้ว',
                nextWeek: 'สัปดาห์หน้า',
                thisMonth: 'เดือนนี้',
                lastMonth: 'เดือนที่แล้ว',
                nextMonth: 'เดือนหน้า',
                thisQuarter: 'ไตรมาสนี้',
                lastQuarter: 'ไตรมาสที่แล้ว',
                nextQuarter: 'ไตรมาสหน้า',
                thisYear: 'ปีนี้',
                nextYear: 'ปีหน้า',
                lastYear: 'ปีที่แล้ว',
                quarter: 'ตามไตรมาส',
                month: 'ตามเดือน',
                q1: 'ไตรมาสที่ 1',
                q2: 'ไตรมาสที่ 2',
                q3: 'ไตรมาสที่ 3',
                q4: 'ไตรมาสที่ 4',
                m1: 'มกราคม',
                m2: 'กุมภาพันธ์',
                m3: 'มีนาคม',
                m4: 'เมษายน',
                m5: 'พฤษภาคม',
                m6: 'มิถุนายน',
                m7: 'กรกฎาคม',
                m8: 'สิงหาคม',
                m9: 'กันยายน',
                m10: 'ตุลาคม',
                m11: 'พฤศจิกายน',
                m12: 'ธันวาคม',
            },
        },
        filter: {
            title: 'ตัวกรอง',
            'by-values': 'ตามค่า',
            'by-colors': 'ตามสี',
            'by-conditions': 'ตามเงื่อนไข',
            back: 'ย้อนกลับ',
            resize: 'ปรับขนาด',
            'filter-by-cell-fill-color': 'สีพื้นของเซลล์',
            'filter-by-cell-text-color': 'สีข้อความของเซลล์',
            'filter-by-color-none': 'คอลัมน์นี้มีเพียงสีเดียว',
            'clear-filter': 'ล้างตัวกรอง',
            cancel: 'ยกเลิก',
            confirm: 'ยืนยัน',
            'search-placeholder': 'ใช้ช่องว่างเพื่อแยกคำค้นหา',
            'input-values-placeholder': 'กรอกค่า',
            'select-all': 'เลือกทั้งหมด',
        },
    },
};

export default locale;
