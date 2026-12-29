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
    'sheets-data-validation-ui': {
        title: 'การตรวจสอบความถูกต้องของข้อมูล',
        ribbon: {
            setCheckbox: 'ตั้งค่ากล่องทำเครื่องหมาย',
            clearCheckbox: 'ล้างกล่องทำเครื่องหมาย',
            dropdownPresetTitle: 'นำค่าที่ตั้งไว้ล่วงหน้าไปใช้:',
            editDropdown: 'แก้ไขตัวเลือก',
            clearDropdown: 'ล้างดรอปดาวน์',
            dateTime: 'วันที่และเวลา',
            presets: {
                yes: 'ใช่',
                no: 'ไม่ใช่',
                notStarted: 'ยังไม่เริ่ม',
                inProgress: 'กำลังดำเนินการ',
                completed: 'เสร็จสมบูรณ์',
                option1: 'ตัวเลือก 1',
                option2: 'ตัวเลือก 2',
            },
        },
        operators: {
            legal: 'ถูกต้องสำหรับประเภทนี้',
        },
        validFail: {
            formulaError: 'ช่วงอ้างอิงมีข้อมูลที่มองไม่เห็น โปรดปรับช่วงใหม่อีกครั้ง',
        },
        panel: {
            title: 'จัดการการตรวจสอบความถูกต้องของข้อมูล',
            addTitle: 'สร้างการตรวจสอบความถูกต้องของข้อมูลใหม่',
            removeAll: 'นำออกทั้งหมด',
            add: 'เพิ่มกฎ',
            range: 'ช่วง',
            type: 'ประเภท',
            options: 'ตัวเลือกขั้นสูง',
            operator: 'ตัวดำเนินการ',
            removeRule: 'นำออก',
            done: 'เสร็จสิ้น',
            formulaPlaceholder: 'โปรดป้อนค่าหรือสูตร',
            valuePlaceholder: 'โปรดป้อนค่า',
            formulaAnd: 'และ',
            invalid: 'ไม่ถูกต้อง',
            showWarning: 'แสดงคำเตือน',
            rejectInput: 'ปฏิเสธข้อมูลที่ป้อน',
            messageInfo: 'ข้อความช่วยเหลือ',
            showInfo: 'แสดงข้อความช่วยเหลือสำหรับเซลล์ที่เลือก',
            rangeError: 'ช่วงไม่ถูกต้อง',
            allowBlank: 'อนุญาตให้เว้นว่างได้',
        },
        date: {
            title: 'วันที่',
        },
        list: {
            title: 'ดรอปดาวน์',
            add: 'เพิ่ม',
            options: 'ตัวเลือก',
            customOptions: 'กำหนดเอง',
            refOptions: 'จากช่วงข้อมูล',
            edit: 'แก้ไข',
        },
        checkbox: {
            title: 'กล่องทำเครื่องหมาย',
            tips: 'ใช้ค่าที่กำหนดเองภายในเซลล์',
            checked: 'ค่าเมื่อเลือก',
            unchecked: 'ค่าเมื่อไม่เลือก',
        },
        alert: {
            title: 'ข้อผิดพลาด',
            ok: 'ตกลง',
        },
        error: {
            title: 'ไม่ถูกต้อง:',
        },
        renderMode: {
            arrow: 'ลูกศร',
            chip: 'ชิป',
            text: 'ข้อความธรรมดา',
            label: 'รูปแบบการแสดงผล',
        },
        showTime: {
            label: 'แสดงตัวเลือกเวลา',
        },
    },
};

export default locale;
