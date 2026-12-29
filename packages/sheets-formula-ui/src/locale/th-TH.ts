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
            circularTitle: 'การอ้างอิงแบบวงกลม',
            title: 'ตัวเลือกการคำนวณ',
            enable: 'เปิดใช้งานการคำนวณซ้ำ',
            iterations: 'รอบการคำนวณซ้ำสูงสุด (1–{0})',
            change: 'การเปลี่ยนแปลงสูงสุด',
            workbook: 'การตั้งค่าเหล่านี้มีผลกับเวิร์กบุ๊กปัจจุบัน',
            invalidIterations: 'รอบการคำนวณซ้ำสูงสุดต้องเป็นจำนวนเต็มตั้งแต่ 1 ถึง {0}',
            invalidChange: 'การเปลี่ยนแปลงสูงสุดต้องเป็นจำนวนจริงบวก',
            cancel: 'ยกเลิก',
            confirm: 'ตกลง',
            circular: 'สูตรนี้มีการอ้างอิงแบบวงกลม เปิดตัวเลือกการคำนวณเพื่อเปิดใช้งานการคำนวณซ้ำ',
            action: 'การคำนวณซ้ำ',
        },

        shortcut: {
            'quick-sum': 'ผลรวมด่วน',
        },

        insert: {
            tooltip: 'ฟังก์ชัน',
            common: 'ฟังก์ชันที่ใช้บ่อย',
        },
        prompt: {
            helpExample: 'ตัวอย่าง',
            helpAbstract: 'เกี่ยวกับ',
            required: 'จำเป็น',
            optional: 'ไม่บังคับ',
        },
        error: {
            title: 'ข้อผิดพลาด',
            divByZero: 'ข้อผิดพลาดจากการหารด้วยศูนย์',
            name: 'ข้อผิดพลาดชื่อไม่ถูกต้อง',
            value: 'ข้อผิดพลาดในค่า',
            num: 'ข้อผิดพลาดตัวเลข',
            na: 'ข้อผิดพลาดไม่มีค่า',
            cycle: 'ข้อผิดพลาดการอ้างอิงแบบวงกลม',
            ref: 'ข้อผิดพลาดการอ้างอิงเซลล์ไม่ถูกต้อง',
            spill: 'ช่วงสปิลล์ไม่ว่างเปล่า',
            calc: 'ข้อผิดพลาดในการคำนวณ',
            error: 'ข้อผิดพลาด',
            connect: 'กำลังรับข้อมูล',
            null: 'ข้อผิดพลาดค่าว่าง (Null)',
        },

        functionType: {
            financial: 'การเงิน',
            date: 'วันที่และเวลา',
            math: 'คณิตศาสตร์และตรีโกณมิติ',
            statistical: 'สถิติ',
            lookup: 'การค้นหาและการอ้างอิง',
            database: 'ฐานข้อมูล',
            text: 'ข้อความ',
            logical: 'ตรรกะ',
            information: 'ข้อมูล',
            engineering: 'วิศวกรรม',
            cube: 'คิวบ์',
            compatibility: 'ความเข้ากันได้',
            web: 'เว็บ',
            array: 'อาร์เรย์',
            univer: 'Univer',
            user: 'ที่ผู้ใช้กำหนด',
            definedname: 'ชื่อที่กำหนด',
        },
        moreFunctions: {
            confirm: 'ยืนยัน',
            prev: 'ก่อนหน้า',
            next: 'ถัดไป',
            searchFunctionPlaceholder: 'ค้นหาฟังก์ชัน',
            allFunctions: 'ฟังก์ชันทั้งหมด',
            syntax: 'ไวยากรณ์',
        },
        mobileFunction: {
            title: 'แทรกฟังก์ชัน',
            recommended: 'แนะนำ',
            recent: 'ล่าสุด',
            details: 'รายละเอียด',
            insert: 'แทรกฟังก์ชัน',
            empty: 'ไม่มีฟังก์ชัน',
            close: 'ปิด',
        },
        operation: {
            copyFormulaOnly: 'คัดลอกเฉพาะสูตร',
            pasteFormula: 'วางสูตร',
        },

        rangeSelector: {
            title: 'เลือกช่วงข้อมูล',
            removeRange: 'นำช่วง {0} ออก',
            addAnotherRange: 'เพิ่มช่วง',
            buttonTooltip: 'เลือกช่วงข้อมูล',
            placeHolder: 'เลือกช่วงหรือป้อนค่า',
            confirm: 'ยืนยัน',
            cancel: 'ยกเลิก',
        },
    },
};

export default locale;
