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
    'sheets-conditional-formatting-ui': {
        title: 'การจัดรูปแบบตามเงื่อนไข',
        menu: {
            manageConditionalFormatting: 'จัดการการจัดรูปแบบตามเงื่อนไข',
            createConditionalFormatting: 'สร้างการจัดรูปแบบตามเงื่อนไข',
            clearRangeRules: 'ล้างกฎสำหรับช่วงที่เลือก',
            clearWorkSheetRules: 'ล้างกฎสำหรับทั้งแผ่นงาน',
        },
        form: {
            lessThan: 'ค่าต้องน้อยกว่า {0}',
            lessThanOrEqual: 'ค่าต้องน้อยกว่าหรือเท่ากับ {0}',
            greaterThan: 'ค่าต้องมากกว่า {0}',
            greaterThanOrEqual: 'ค่าต้องมากกว่าหรือเท่ากับ {0}',
        },
        iconSet: {
            direction: 'ทิศทาง',
            shape: 'รูปร่าง',
            rank: 'อันดับ',
            rule: 'กฎ',
            icon: 'ไอคอน',
            type: 'ประเภท',
            value: 'ค่า',
            reverseIconOrder: 'เรียงไอคอนในลำดับย้อนกลับ',
            and: 'และ',
            when: 'เมื่อ',
            onlyShowIcon: 'แสดงไอคอนเท่านั้น',
            noCellIcon: 'ไม่มีไอคอนของเซลล์',
        },
        symbol: {
            greaterThan: '>',
            greaterThanOrEqual: '>=',
            lessThan: '<',
            lessThanOrEqual: '<=',
        },
        panel: {
            stopIfTrue: 'หยุดถ้าเป็นจริง',
            createRule: 'สร้างกฎ',
            clear: 'ล้างกฎทั้งหมด',
            range: 'ช่วงที่นำไปใช้',
            styleType: 'ประเภทสไตล์',
            submit: 'ยืนยัน',
            cancel: 'ยกเลิก',
            rankAndAverage: 'บน/ล่าง/ค่าเฉลี่ย',
            styleRule: 'กฎสไตล์',
            isNotBottom: 'บน',
            isBottom: 'ล่าง',
            greaterThanAverage: 'มากกว่าค่าเฉลี่ย',
            lessThanAverage: 'น้อยกว่าค่าเฉลี่ย',
            medianValue: 'ค่ามัธยฐาน',
            fillType: 'ประเภทการเติม',
            pureColor: 'สีทึบ',
            gradient: 'ไล่ระดับสี',
            colorSet: 'ชุดสี',
            positive: 'ค่าบวก',
            native: 'ค่าลบ',
            workSheet: 'ทั้งแผ่นงาน',
            selectedRange: 'ช่วงที่เลือก',
            managerRuleSelect: 'จัดการกฎ {0}',
            onlyShowDataBar: 'แสดงแถบข้อมูลเท่านั้น',
        },
        preview: {
            describe: {
                beginsWith: 'เริ่มต้นด้วย {0}',
                endsWith: 'ลงท้ายด้วย {0}',
                containsText: 'ข้อความมี {0}',
                notContainsText: 'ข้อความไม่มี {0}',
                equal: 'เท่ากับ {0}',
                notEqual: 'ไม่เท่ากับ {0}',
                containsBlanks: 'มีเซลล์ว่าง',
                notContainsBlanks: 'ไม่มีเซลล์ว่าง',
                containsErrors: 'มีข้อผิดพลาด',
                notContainsErrors: 'ไม่มีข้อผิดพลาด',
                greaterThan: 'มากกว่า {0}',
                greaterThanOrEqual: 'มากกว่าหรือเท่ากับ {0}',
                lessThan: 'น้อยกว่า {0}',
                lessThanOrEqual: 'น้อยกว่าหรือเท่ากับ {0}',
                notBetween: 'ไม่อยู่ระหว่าง {0} และ {1}',
                between: 'ระหว่าง {0} และ {1}',
                yesterday: 'เมื่อวานนี้',
                tomorrow: 'พรุ่งนี้',
                last7Days: '7 วันที่ผ่านมา',
                thisMonth: 'เดือนนี้',
                lastMonth: 'เดือนที่แล้ว',
                nextMonth: 'เดือนถัดไป',
                thisWeek: 'สัปดาห์นี้',
                lastWeek: 'สัปดาห์ที่แล้ว',
                nextWeek: 'สัปดาห์หน้า',
                today: 'วันนี้',
                topN: '{0} อันดับแรก',
                bottomN: '{0} อันดับสุดท้าย',
                topNPercent: '{0}% แรก',
                bottomNPercent: '{0}% สุดท้าย',
            },
        },
        operator: {
            beginsWith: 'เริ่มต้นด้วย',
            endsWith: 'ลงท้ายด้วย',
            containsText: 'ข้อความมี',
            notContainsText: 'ข้อความไม่มี',
            equal: 'เท่ากับ',
            notEqual: 'ไม่เท่ากับ',
            containsBlanks: 'มีเซลล์ว่าง',
            notContainsBlanks: 'ไม่มีเซลล์ว่าง',
            containsErrors: 'มีข้อผิดพลาด',
            notContainsErrors: 'ไม่มีข้อผิดพลาด',
            greaterThan: 'มากกว่า',
            greaterThanOrEqual: 'มากกว่าหรือเท่ากับ',
            lessThan: 'น้อยกว่า',
            lessThanOrEqual: 'น้อยกว่าหรือเท่ากับ',
            notBetween: 'ไม่อยู่ระหว่าง',
            between: 'ระหว่าง',
            yesterday: 'เมื่อวานนี้',
            tomorrow: 'พรุ่งนี้',
            last7Days: '7 วันที่ผ่านมา',
            thisMonth: 'เดือนนี้',
            lastMonth: 'เดือนที่แล้ว',
            nextMonth: 'เดือนถัดไป',
            thisWeek: 'สัปดาห์นี้',
            lastWeek: 'สัปดาห์ที่แล้ว',
            nextWeek: 'สัปดาห์หน้า',
            today: 'วันนี้',
        },
        ruleType: {
            highlightCell: 'ไฮไลต์เซลล์',
            dataBar: 'แถบข้อมูล',
            colorScale: 'ระดับสี',
            formula: 'สูตรกำหนดเอง',
            iconSet: 'ชุดไอคอน',
        },
        subRuleType: {
            uniqueValues: 'ค่าที่ไม่ซ้ำ',
            duplicateValues: 'ค่าที่ซ้ำกัน',
            text: 'ข้อความ',
            timePeriod: 'ช่วงเวลา',
            number: 'ตัวเลข',
            average: 'ค่าเฉลี่ย',
        },
        valueType: {
            num: 'ตัวเลข',
            min: 'ค่าต่ำสุด',
            max: 'ค่าสูงสุด',
            percent: 'เปอร์เซ็นต์',
            percentile: 'เปอร์เซ็นไทล์',
            formula: 'สูตร',
            none: 'ไม่มี',
        },
        errorMessage: {
            notBlank: 'เงื่อนไขต้องไม่ว่างเปล่า',
            formulaError: 'สูตรไม่ถูกต้อง',
            rangeError: 'ช่วงที่เลือกไม่ถูกต้อง',
        },
    },
};

export default locale;
