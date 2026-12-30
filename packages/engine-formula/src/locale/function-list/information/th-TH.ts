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
    CELL: {
        description: 'ส่งกลับข้อมูลเกี่ยวกับการจัดรูปแบบ ตำแหน่งที่ตั้ง หรือเนื้อหาของเซลล์',
        abstract: 'ส่งกลับข้อมูลเกี่ยวกับการจัดรูปแบบ ตำแหน่งที่ตั้ง หรือเนื้อหาของเซลล์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cell-function',
            },
        ],
        functionParameter: {
            infoType: { name: 'ชนิดข้อมูล', detail: 'ค่าข้อความที่ระบุชนิดของข้อมูลของเซลล์ที่คุณต้องการให้ส่งกลับ' },
            reference: { name: 'การอ้างอิง', detail: 'เซลล์ที่คุณต้องการทราบข้อมูล' },
        },
    },
    ERROR_TYPE: {
        description: 'ส่งกลับตัวเลขที่ตรงกับชนิดของค่าความผิดพลาด',
        abstract: 'ส่งกลับตัวเลขที่ตรงกับชนิดของค่าความผิดพลาด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/error-type-function',
            },
        ],
        functionParameter: {
            errorVal: { name: 'ค่าความผิดพลาด', detail: 'ค่าความผิดพลาดที่คุณต้องการหาตัวเลขระบุชนิด' },
        },
    },
    INFO: {
        description: 'ส่งกลับข้อมูลเกี่ยวกับสภาพแวดล้อมการปฏิบัติการปัจจุบัน',
        abstract: 'ส่งกลับข้อมูลเกี่ยวกับสภาพแวดล้อมการปฏิบัติการปัจจุบัน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/info-function',
            },
        ],
        functionParameter: {
            typeText: { name: 'ข้อความชนิดข้อมูล', detail: 'จำเป็น. ข้อความที่ระบุชนิดของข้อมูลที่คุณต้องการให้ส่งกลับ' },
        },
    },
    ISBETWEEN: {
        description: 'ตรวจสอบว่าตัวเลขที่ระบุอยู่ระหว่างตัวเลขอีกสองตัวหรือไม่ โดยสามารถระบุให้รวมหรือไม่รวมค่าขอบเขตได้',
        abstract: 'ตรวจสอบว่าตัวเลขที่ระบุอยู่ระหว่างตัวเลขอีกสองตัวหรือไม่ โดยสามารถระบุให้รวมหรือไม่รวมค่าขอบเขตได้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/10538337?hl=th',
            },
        ],
        functionParameter: {
            valueToCompare: { name: 'ค่าที่ต้องการเปรียบเทียบ', detail: 'ค่าที่ต้องการทดสอบว่าอยู่ระหว่างขีดจำกัดล่างและขีดจำกัดบนหรือไม่' },
            lowerValue: { name: 'ขีดจำกัดล่าง', detail: 'ขีดจำกัดล่างของช่วงค่าที่ค่าที่ต้องการเปรียบเทียบสามารถอยู่ภายในได้' },
            upperValue: { name: 'ขีดจำกัดบน', detail: 'ขีดจำกัดบนของช่วงค่าที่ค่าที่ต้องการเปรียบเทียบสามารถอยู่ภายในได้' },
            lowerValueIsInclusive: { name: 'รวมขีดจำกัดล่างหรือไม่', detail: 'ระบุว่าช่วงค่าจะรวมขีดจำกัดล่างด้วยหรือไม่ ค่าเริ่มต้นคือ TRUE' },
            upperValueIsInclusive: { name: 'รวมขีดจำกัดบนหรือไม่', detail: 'ระบุว่าช่วงค่าจะรวมขีดจำกัดบนด้วยหรือไม่ ค่าเริ่มต้นคือ TRUE' },
        },
    },
    ISBLANK: {
        description: 'ส่งกลับค่า TRUE หากค่าว่างเปล่า',
        abstract: 'ส่งกลับค่า TRUE หากค่าว่างเปล่า',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISDATE: {
        description: 'ฟังก์ชัน ISDATE ส่งกลับว่าค่าที่ระบุเป็นวันที่หรือไม่',
        abstract: 'ฟังก์ชัน ISDATE ส่งกลับว่าค่าที่ระบุเป็นวันที่หรือไม่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/9061381?hl=th',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่ต้องการตรวจสอบว่าเป็นวันที่หรือไม่' },
        },
    },
    ISEMAIL: {
        description: 'ใช้ฟังก์ชัน ISEMAIL เพื่อตรวจสอบว่าค่าเป็นที่อยู่อีเมลที่ถูกต้องหรือไม่ โดยตรวจสอบว่าค่านั้นตรงตามรูปแบบที่อยู่อีเมลที่ใช้กันทั่วไป แต่ไม่ตรวจสอบว่ามีอีเมลนั้นอยู่จริงหรือไม่',
        abstract: 'ตรวจสอบว่าค่าเป็นที่อยู่อีเมลตามรูปแบบที่ยอมรับทั่วไปหรือไม่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/3256503?hl=th',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่ต้องการตรวจสอบว่าเป็นที่อยู่อีเมลหรือไม่' },
        },
    },
    ISERR: {
        description: 'ส่งกลับค่า TRUE หากค่าเป็นค่าความผิดพลาดใดๆ ยกเว้น #N/A',
        abstract: 'ส่งกลับค่า TRUE หากค่าเป็นค่าความผิดพลาดใดๆ ยกเว้น #N/A',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISERROR: {
        description: 'ส่งกลับค่า TRUE หากค่าเป็นค่าความผิดพลาดใดๆ',
        abstract: 'ส่งกลับค่า TRUE หากค่าเป็นค่าความผิดพลาดใดๆ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISEVEN: {
        description: 'ส่งกลับค่า TRUE หากตัวเลขเป็นเลขคู่ หรือส่งกลับ FALSE หากเป็นเลขคี่',
        abstract: 'ส่งกลับค่า TRUE หากตัวเลขเป็นเลขคู่ หรือส่งกลับ FALSE หากเป็นเลขคี่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/iseven-function',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'จำเป็น. ค่าที่ต้องการทดสอบ หากตัวเลขไม่ใช่จำนวนเต็มจะถูกปัดเศษทิ้ง' },
        },
    },
    ISFORMULA: {
        description: 'ส่งกลับค่า TRUE หากมีการอ้างอิงไปยังเซลล์ที่มีสูตรอยู่',
        abstract: 'ส่งกลับค่า TRUE หากมีการอ้างอิงไปยังเซลล์ที่มีสูตรอยู่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/isformula-function',
            },
        ],
        functionParameter: {
            reference: { name: 'การอ้างอิง', detail: 'การอ้างอิงไปยังเซลล์ที่คุณต้องการทดสอบ' },
        },
    },
    ISLOGICAL: {
        description: 'ส่งกลับค่า TRUE หากค่าเป็นค่าตรรกะ (TRUE หรือ FALSE)',
        abstract: 'ส่งกลับค่า TRUE หากค่าเป็นค่าตรรกะ (TRUE หรือ FALSE)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISNA: {
        description: 'ส่งกลับค่า TRUE หากค่าเป็นค่าความผิดพลาด #N/A',
        abstract: 'ส่งกลับค่า TRUE หากค่าเป็นค่าความผิดพลาด #N/A',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISNONTEXT: {
        description: 'ส่งกลับค่า TRUE หากค่าไม่ใช่ข้อความ (เซลล์ว่างไม่ถือว่าเป็นข้อความ)',
        abstract: 'ส่งกลับค่า TRUE หากค่าไม่ใช่ข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISNUMBER: {
        description: 'ส่งกลับค่า TRUE หากค่าเป็นตัวเลข',
        abstract: 'ส่งกลับค่า TRUE หากค่าเป็นตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISODD: {
        description: 'ส่งกลับค่า TRUE หากจำนวนที่ระบุเป็นเลขคี่',
        abstract: 'ส่งกลับค่า TRUE หากจำนวนที่ระบุเป็นเลขคี่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/isodd-function',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่ต้องการทดสอบ หากตัวเลขไม่ใช่จำนวนเต็มจะถูกปัดเศษทิ้ง' },
        },
    },
    ISOMITTED: {
        description: 'ตรวจสอบว่าค่าใน LAMBDA ถูกเว้นไว้หรือไม่ และส่งกลับ TRUE หรือ FALSE',
        abstract: 'ตรวจสอบว่าค่าใน LAMBDA ถูกเว้นไว้หรือไม่ และส่งกลับ TRUE หรือ FALSE',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/isomitted-function',
            },
        ],
        functionParameter: {
            argument: { name: 'อาร์กิวเมนต์', detail: 'ค่าที่คุณต้องการทดสอบ เช่น พารามิเตอร์ LAMBDA' },
        },
    },
    ISREF: {
        description: 'ส่งกลับค่า TRUE หากค่าเป็นการอ้างอิง',
        abstract: 'ส่งกลับค่า TRUE หากค่าเป็นการอ้างอิง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISTEXT: {
        description: 'ส่งกลับค่า TRUE หากค่าเป็นข้อความ',
        abstract: 'ส่งกลับค่า TRUE หากค่าเป็นข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/is-functions',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการทดสอบ อาร์กิวเมนต์ค่าอาจเป็นเซลล์ว่าง ค่าความผิดพลาด ค่าตรรกะ ข้อความ ตัวเลข ค่าการอ้างอิง หรือชื่อที่อ้างถึงสิ่งใดสิ่งหนึ่งเหล่านี้' },
        },
    },
    ISURL: {
        description: 'ตรวจสอบว่าค่าเป็น URL ที่ถูกต้องหรือไม่',
        abstract: 'ตรวจสอบว่าค่าเป็น URL ที่ถูกต้องหรือไม่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/3256501?hl=th',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่ต้องการตรวจสอบว่าเป็น URL หรือไม่' },
        },
    },
    N: {
        description: 'ส่งกลับค่าที่แปลงเป็นตัวเลข',
        abstract: 'ส่งกลับค่าที่แปลงเป็นตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/n-function',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ค่าที่คุณต้องการแปลง' },
        },
    },
    NA: {
        description: 'ส่งกลับค่าความผิดพลาด #N/A',
        abstract: 'ส่งกลับค่าความผิดพลาด #N/A',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/na-function',
            },
        ],
        functionParameter: {
        },
    },
    SHEET: {
        description: 'ส่งกลับเลขที่ของแผ่นงานที่อ้างอิง',
        abstract: 'ส่งกลับเลขที่ของแผ่นงานที่อ้างอิง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sheet-function',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'ชื่อของแผ่นงานหรือการอ้างอิงที่คุณต้องการหาเลขที่ของแผ่นงาน หากไม่ใส่ค่า SHEET จะส่งกลับเลขที่ของแผ่นงานที่มีฟังก์ชันนี้' },
        },
    },
    SHEETS: {
        description: 'ส่งกลับจำนวนแผ่นงานในเวิร์กบุ๊ก',
        abstract: 'ส่งกลับจำนวนแผ่นงานในเวิร์กบุ๊ก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sheets-function',
            },
        ],
        functionParameter: {
        },
    },
    TYPE: {
        description: 'ส่งกลับตัวเลขที่ระบุชนิดข้อมูลของค่า',
        abstract: 'ส่งกลับตัวเลขที่ระบุชนิดข้อมูลของค่า',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/type-function',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'สามารถเป็นค่าใดๆ ก็ได้ เช่น ตัวเลข ข้อความ ค่าตรรกะ และอื่นๆ' },
        },
    },
};

export default locale;
