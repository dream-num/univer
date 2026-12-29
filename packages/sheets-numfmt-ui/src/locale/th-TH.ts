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
    'sheets-numfmt-ui': {
        title: 'รูปแบบตัวเลข',
        numfmtType: 'ประเภทรูปแบบ',
        cancel: 'ยกเลิก',
        confirm: 'ยืนยัน',
        general: 'ทั่วไป',
        accounting: 'บัญชี',
        text: 'ข้อความ',
        number: 'ตัวเลข',
        percent: 'เปอร์เซ็นต์',
        scientific: 'วิทยาศาสตร์',
        currency: 'สกุลเงิน',
        date: 'วันที่',
        time: 'เวลา',
        thousandthPercentile: 'ตัวคั่นหลักพัน',
        dateTime: 'วันที่และเวลา',
        decimalLength: 'ตำแหน่งทศนิยม',
        currencyType: 'สัญลักษณ์สกุลเงิน',
        moreFmt: 'รูปแบบเพิ่มเติม',
        financialValue: 'ค่าทางการเงิน',
        roundingCurrency: 'ปัดเศษสกุลเงิน',
        timeDuration: 'ระยะเวลา',
        currencyDes: 'รูปแบบสกุลเงินใช้แสดงค่าสกุลเงินทั่วไป รูปแบบบัญชีจะจัดแนวคอลัมน์ของค่าตามจุดทศนิยม',
        accountingDes: 'รูปแบบตัวเลขบัญชีจะจัดแนวคอลัมน์ของค่าตามสัญลักษณ์สกุลเงินและจุดทศนิยม',
        dateType: 'ประเภทวันที่',
        dateDes: 'รูปแบบวันที่จะแสดงค่าอนุกรมของวันที่และเวลาเป็นค่าวันที่',
        negType: 'รูปแบบตัวเลขติดลบ',
        generalDes: 'รูปแบบทั่วไปไม่มีรูปแบบตัวเลขที่ระบุไว้โดยเฉพาะ',
        thousandthPercentileDes: 'แสดงตัวเลขโดยใช้ตัวคั่นหลักพัน',
        addDecimal: 'เพิ่มตำแหน่งทศนิยม',
        subtractDecimal: 'ลดตำแหน่งทศนิยม',
        customFormat: 'รูปแบบที่กำหนดเอง',
        customFormatDes: 'สร้างรูปแบบตัวเลขที่กำหนดเองจากรูปแบบที่มีอยู่',
        info: {
            error: 'ข้อผิดพลาด',
            forceStringInfo: 'ตัวเลขที่จัดเก็บเป็นข้อความ',
            convertToNumber: 'แปลงเป็นตัวเลข',
        },
    },
};

export default locale;
