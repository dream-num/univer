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
    'sheets-data-validation': {
        operators: {
            between: 'ระหว่าง',
            greaterThan: 'มากกว่า',
            greaterThanOrEqual: 'มากกว่าหรือเท่ากับ',
            lessThan: 'น้อยกว่า',
            lessThanOrEqual: 'น้อยกว่าหรือเท่ากับ',
            equal: 'เท่ากับ',
            notEqual: 'ไม่เท่ากับ',
            notBetween: 'ไม่อยู่ระหว่าง',
        },
        ruleName: {
            between: '{2} อยู่ระหว่าง {0} และ {1}',
            greaterThan: '{2} มากกว่า {0}',
            greaterThanOrEqual: '{2} มากกว่าหรือเท่ากับ {0}',
            lessThan: '{2} น้อยกว่า {0}',
            lessThanOrEqual: '{2} น้อยกว่าหรือเท่ากับ {0}',
            equal: '{2} เท่ากับ {0}',
            notEqual: '{2} ไม่เท่ากับ {0}',
            notBetween: '{2} ไม่อยู่ระหว่าง {0} และ {1}',
            legal: 'เป็น{0}ที่ถูกต้อง',
        },
        errorMsg: {
            between: 'ค่าต้องอยู่ระหว่าง {0} และ {1}',
            greaterThan: 'ค่าต้องมากกว่า {0}',
            greaterThanOrEqual: 'ค่าต้องมากกว่าหรือเท่ากับ {0}',
            lessThan: 'ค่าต้องน้อยกว่า {0}',
            lessThanOrEqual: 'ค่าต้องน้อยกว่าหรือเท่ากับ {0}',
            equal: 'ค่าต้องเท่ากับ {0}',
            notEqual: 'ค่าต้องไม่เท่ากับ {0}',
            notBetween: 'ค่าต้องไม่อยู่ระหว่าง {0} และ {1}',
            legal: 'ค่าต้องเป็น{0}ที่ถูกต้อง',
        },
        date: {
            operators: {
                between: 'ระหว่าง',
                greaterThan: 'หลัง',
                greaterThanOrEqual: 'ในหรือหลัง',
                lessThan: 'ก่อน',
                lessThanOrEqual: 'ในหรือก่อน',
                equal: 'เท่ากับ',
                notEqual: 'ไม่เท่ากับ',
                notBetween: 'ไม่อยู่ระหว่าง',
            },
            ruleName: {
                between: '{2} อยู่ระหว่าง {0} และ {1}',
                greaterThan: '{2} อยู่หลัง {0}',
                greaterThanOrEqual: '{2} อยู่ในหรือหลัง {0}',
                lessThan: '{2} อยู่ก่อน {0}',
                lessThanOrEqual: '{2} อยู่ในหรือก่อน {0}',
                equal: '{2} คือ {0}',
                notEqual: '{2} ไม่ใช่ {0}',
                notBetween: '{2} ไม่อยู่ระหว่าง {0} และ {1}',
                legal: 'เป็นวันที่ที่ถูกต้อง',
            },
            errorMsg: {
                between: 'ค่าต้องเป็นวันที่ที่ถูกต้องและอยู่ระหว่าง {0} และ {1}',
                greaterThan: 'ค่าต้องเป็นวันที่ที่ถูกต้องและอยู่หลัง {0}',
                greaterThanOrEqual: 'ค่าต้องเป็นวันที่ที่ถูกต้องและอยู่ในหรือหลัง {0}',
                lessThan: 'ค่าต้องเป็นวันที่ที่ถูกต้องและอยู่ก่อน {0}',
                lessThanOrEqual: 'ค่าต้องเป็นวันที่ที่ถูกต้องและอยู่ในหรือก่อน {0}',
                equal: 'ค่าต้องเป็นวันที่ที่ถูกต้องและตรงกับ {0}',
                notEqual: 'ค่าต้องเป็นวันที่ที่ถูกต้องและไม่ตรงกับ {0}',
                notBetween: 'ค่าต้องเป็นวันที่ที่ถูกต้องและไม่อยู่ระหว่าง {0} และ {1}',
                legal: 'ค่าต้องเป็นวันที่ที่ถูกต้อง',
            },
            title: 'วันที่',
        },
        time: {
            title: 'เวลา',
        },
        textLength: {
            errorMsg: {
                between: 'ความยาวข้อความต้องอยู่ระหว่าง {0} และ {1}',
                greaterThan: 'ความยาวข้อความต้องมากกว่า {0}',
                greaterThanOrEqual: 'ความยาวข้อความต้องมากกว่าหรือเท่ากับ {0}',
                lessThan: 'ความยาวข้อความต้องน้อยกว่า {0}',
                lessThanOrEqual: 'ความยาวข้อความต้องน้อยกว่าหรือเท่ากับ {0}',
                equal: 'ความยาวข้อความต้องเท่ากับ {0}',
                notEqual: 'ความยาวข้อความต้องไม่เท่ากับ {0}',
                notBetween: 'ความยาวข้อความต้องไม่อยู่ระหว่าง {0} และ {1}',
            },
            title: 'ความยาวข้อความ',
        },
        custom: {
            ruleName: 'สูตรกำหนดเองคือ {0}',
            title: 'สูตรกำหนดเอง',
            error: 'เนื้อหาของเซลล์นี้ละเมิดกฎการตรวจสอบความถูกต้องของข้อมูล',
        },
        validFail: {
            value: 'โปรดป้อนค่า',
            number: 'โปรดป้อนตัวเลขหรือสูตร',
            formula: 'โปรดป้อนสูตร',
            date: 'โปรดป้อนวันที่หรือสูตร',
            time: 'โปรดป้อนเวลาหรือสูตร',
            list: 'โปรดป้อนตัวเลือก',
            listInvalid: 'แหล่งข้อมูลของรายการต้องเป็นรายการที่คั่นด้วยตัวคั่น หรือการอ้างอิงไปยังแถวหรือคอลัมน์เดียว',
            checkboxEqual: 'โปรดป้อนค่าที่แตกต่างกันสำหรับเซลล์ที่เลือกและไม่เลือก',
            listIntersects: 'ช่วงที่เลือกต้องไม่ทับซ้อนกับขอบเขตของกฎ',
            primitive: 'ไม่อนุญาตให้ใช้สูตรสำหรับค่าที่กำหนดเองเมื่อเลือกและไม่เลือก',
        },
        any: {
            title: 'ค่าใดๆ',
            error: 'เนื้อหาของเซลล์นี้ละเมิดกฎการตรวจสอบความถูกต้องของข้อมูล',
        },
        list: {
            title: 'ดรอปดาวน์',
            name: 'ค่าเป็นหนึ่งในรายการจากช่วง',
            error: 'ค่าที่ป้อนต้องอยู่ในช่วงที่ระบุ',
        },
        listMultiple: {
            title: 'ดรอปดาวน์ (หลายรายการ)',
        },
        decimal: {
            title: 'ตัวเลข',
        },
        whole: {
            title: 'จำนวนเต็ม',
        },
        checkbox: {
            title: 'กล่องทำเครื่องหมาย',
            error: 'เนื้อหาของเซลล์นี้ละเมิดกฎการตรวจสอบความถูกต้องของข้อมูล',
        },
        permission: {
            dialog: {
                setStyleErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์ในการตั้งค่าสไตล์ หากต้องการตั้งค่าสไตล์ โปรดติดต่อผู้สร้าง',
            },
        },
    },
};

export default locale;
