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
    AND: {
        description: 'ส่งกลับค่า TRUE หากอาร์กิวเมนต์ทั้งหมดเป็น TRUE',
        abstract: 'ส่งกลับค่า TRUE หากอาร์กิวเมนต์ทั้งหมดเป็น TRUE',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/and-function',
            },
        ],
        functionParameter: {
            logical1: { name: 'ค่าตรรกะ 1', detail: 'เงื่อนไขแรกที่คุณต้องการทดสอบ ซึ่งสามารถประเมินเป็น TRUE หรือ FALSE ได้' },
            logical2: { name: 'ค่าตรรกะ 2', detail: 'เงื่อนไขเพิ่มเติมที่คุณต้องการทดสอบ ซึ่งสามารถประเมินเป็น TRUE หรือ FALSE ได้ สูงสุด 255 เงื่อนไข' },
        },
    },
    BYCOL: {
        description: 'ใช้ฟังก์ชัน LAMBDA กับแต่ละคอลัมน์และส่งกลับอาร์เรย์ของผลลัพธ์',
        abstract: 'ใช้ฟังก์ชัน LAMBDA กับแต่ละคอลัมน์และส่งกลับอาร์เรย์ของผลลัพธ์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bycol-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์ที่จะแยกตามคอลัมน์' },
            lambda: { name: 'lambda', detail: 'ฟังก์ชัน LAMBDA ที่รับหนึ่งคอลัมน์เป็นพารามิเตอร์เดียวและคำนวณผลลัพธ์หนึ่งค่า โดย LAMBDA จะรับพารามิเตอร์เดียวคือหนึ่งคอลัมน์จากอาร์เรย์' },
        },
    },
    BYROW: {
        description: 'ใช้ฟังก์ชัน LAMBDA กับแต่ละแถวและส่งกลับอาร์เรย์ของผลลัพธ์',
        abstract: 'ใช้ฟังก์ชัน LAMBDA กับแต่ละแถวและส่งกลับอาร์เรย์ของผลลัพธ์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/byrow-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์ที่จะแยกตามแถว' },
            lambda: { name: 'lambda', detail: 'ฟังก์ชัน LAMBDA ที่รับหนึ่งแถวเป็นพารามิเตอร์เดียวและคำนวณผลลัพธ์หนึ่งค่า โดย LAMBDA จะรับพารามิเตอร์เดียวคือหนึ่งแถวจากอาร์เรย์' },
        },
    },
    FALSE: {
        description: 'ส่งกลับค่าตรรกะ FALSE',
        abstract: 'ส่งกลับค่าตรรกะ FALSE',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/false-function',
            },
        ],
        functionParameter: {},
    },
    IF: {
        description: 'ระบุการทดสอบตรรกะที่ต้องการดำเนินการ',
        abstract: 'ระบุการทดสอบตรรกะที่ต้องการดำเนินการ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/if-function',
            },
        ],
        functionParameter: {
            logicalTest: { name: 'การทดสอบตรรกะ', detail: 'เงื่อนไขที่คุณต้องการทดสอบ' },
            valueIfTrue: {
                name: 'ค่าหากเป็นจริง',
                detail: 'ค่าที่คุณต้องการให้ส่งกลับหากผลลัพธ์ของการทดสอบตรรกะเป็น TRUE',
            },
            valueIfFalse: {
                name: 'ค่าหากเป็นเท็จ',
                detail: 'ค่าที่คุณต้องการให้ส่งกลับหากผลลัพธ์ของการทดสอบตรรกะเป็น FALSE',
            },
        },
    },
    IFERROR: {
        description: 'ส่งกลับค่าที่คุณระบุหากสูตรให้ผลลัพธ์เป็นข้อผิดพลาด มิฉะนั้นจะส่งกลับผลลัพธ์ของสูตร',
        abstract: 'ส่งกลับค่าที่คุณระบุหากสูตรให้ผลลัพธ์เป็นข้อผิดพลาด มิฉะนั้นจะส่งกลับผลลัพธ์ของสูตร',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/iferror-function',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'อาร์กิวเมนต์ที่ถูกตรวจสอบหาข้อผิดพลาด' },
            valueIfError: { name: 'ค่าหากเกิดข้อผิดพลาด', detail: 'ค่าที่จะส่งกลับหากสูตรให้ผลลัพธ์เป็นข้อผิดพลาด ชนิดข้อผิดพลาดที่ตรวจสอบ ได้แก่ #N/A, #VALUE!, #REF!, #DIV/0!, #NUM!, #NAME? หรือ #NULL!' },
        },
    },
    IFNA: {
        description: 'ส่งกลับค่าที่คุณระบุถ้านิพจน์ให้ผลเป็น #N/A มิฉะนั้นส่งกลับผลลัพธ์ของนิพจน์',
        abstract: 'ส่งกลับค่าที่คุณระบุถ้านิพจน์ให้ผลเป็น #N/A มิฉะนั้นส่งกลับผลลัพธ์ของนิพจน์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ifna-function',
            },
        ],
        functionParameter: {
            value: { name: 'ค่า', detail: 'อาร์กิวเมนต์ที่ถูกตรวจสอบหาค่าความผิดพลาด #N/A' },
            valueIfNa: { name: 'ค่าหากเป็น #N/A', detail: 'ค่าที่จะส่งกลับหากสูตรให้ผลลัพธ์เป็นค่าความผิดพลาด #N/A' },
        },
    },
    IFS: {
        description: 'ตรวจสอบว่าตรงตามเงื่อนไขอย่างน้อยหนึ่งข้อหรือไม่ และส่งกลับค่าที่สอดคล้องกับเงื่อนไขแรกที่เป็น TRUE',
        abstract: 'ตรวจสอบว่าตรงตามเงื่อนไขอย่างน้อยหนึ่งข้อหรือไม่ และส่งกลับค่าที่สอดคล้องกับเงื่อนไขแรกที่เป็น TRUE',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ifs-function',
            },
        ],
        functionParameter: {
            logicalTest1: { name: 'การทดสอบตรรกะ 1', detail: 'เงื่อนไขที่ประเมินค่าเป็น TRUE หรือ FALSE' },
            valueIfTrue1: { name: 'ค่าหากเป็นจริง 1', detail: 'ผลลัพธ์ที่จะส่งกลับหากการทดสอบตรรกะ 1 ประเมินค่าเป็น TRUE สามารถเว้นว่างได้' },
            logicalTest2: { name: 'การทดสอบตรรกะ 2', detail: 'เงื่อนไขที่ประเมินค่าเป็น TRUE หรือ FALSE' },
            valueIfTrue2: { name: 'ค่าหากเป็นจริง 2', detail: 'ผลลัพธ์ที่จะส่งกลับหากการทดสอบตรรกะที่สอดคล้องกันประเมินค่าเป็น TRUE แต่ละค่าหากเป็นจริงจะคู่กับเงื่อนไขการทดสอบตรรกะเดียวกัน สามารถเว้นว่างได้' },
        },
    },
    LAMBDA: {
        description: 'ใช้ฟังก์ชัน LAMBDA เพื่อสร้างฟังก์ชันแบบกำหนดเองที่นำกลับมาใช้ใหม่ได้ และเรียกใช้ด้วยชื่อที่เข้าใจง่าย ฟังก์ชันใหม่นี้จะพร้อมใช้งานตลอดทั้งเวิร์กบุ๊กและเรียกใช้ได้เหมือนฟังก์ชันมาตรฐานของ Excel',
        abstract: 'สร้างฟังก์ชันแบบกำหนดเองที่นำกลับมาใช้ใหม่ได้และเรียกใช้ด้วยชื่อที่เข้าใจง่าย',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/lambda-function',
            },
        ],
        functionParameter: {
            parameter: {
                name: 'พารามิเตอร์',
                detail: 'ค่าที่คุณต้องการส่งเข้าฟังก์ชัน เช่น การอ้างอิงเซลล์ ข้อความ หรือตัวเลข สามารถป้อนได้สูงสุด 253 พารามิเตอร์ อาร์กิวเมนต์นี้ไม่บังคับ',
            },
            calculation: {
                name: 'การคำนวณ',
                detail: 'สูตรที่คุณต้องการดำเนินการและส่งกลับเป็นผลลัพธ์ของฟังก์ชัน ต้องเป็นอาร์กิวเมนต์สุดท้ายและต้องส่งกลับผลลัพธ์ อาร์กิวเมนต์นี้จำเป็น',
            },
        },
    },
    LET: {
        description: 'กำหนดชื่อให้กับผลลัพธ์ของการคำนวณ',
        abstract: 'กำหนดชื่อให้กับผลลัพธ์ของการคำนวณ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/let-function',
            },
        ],
        functionParameter: {
            name1: { name: 'ชื่อ 1', detail: 'ชื่อแรกที่ต้องการกำหนด ต้องขึ้นต้นด้วยตัวอักษร ไม่สามารถเป็นผลลัพธ์ของสูตรหรือขัดแย้งกับไวยากรณ์ของช่วงเซลล์ได้' },
            nameValue1: { name: 'ค่าของชื่อ 1', detail: 'ค่าที่กำหนดให้กับชื่อ 1' },
            calculationOrName2: { name: 'การคำนวณหรือชื่อ 2', detail: 'หนึ่งในตัวเลือกต่อไปนี้:\n1. การคำนวณที่ใช้ชื่อทั้งหมดภายในฟังก์ชัน LET โดยต้องเป็นอาร์กิวเมนต์สุดท้ายในฟังก์ชัน LET\n2. ชื่อที่สองที่จะกำหนดให้กับค่าของชื่อ 2 หากระบุชื่อ จะจำเป็นต้องระบุค่าของชื่อ 2 และการคำนวณหรือชื่อ 3' },
            nameValue2: { name: 'ค่าของชื่อ 2', detail: 'ค่าที่กำหนดให้กับชื่อ 2 (การคำนวณหรือชื่อ 2)' },
            calculationOrName3: { name: 'การคำนวณหรือชื่อ 3', detail: 'หนึ่งในตัวเลือกต่อไปนี้:\n1. การคำนวณที่ใช้ชื่อทั้งหมดภายในฟังก์ชัน LET โดยอาร์กิวเมนต์สุดท้ายในฟังก์ชัน LET ต้องเป็นการคำนวณ\n2. ชื่อที่สามที่จะกำหนดให้กับค่าของชื่อ 3 หากระบุชื่อ จะจำเป็นต้องระบุค่าของชื่อ 3 และการคำนวณหรือชื่อ 4' },
        },
    },
    MAKEARRAY: {
        description: 'ส่งกลับอาร์เรย์ที่คำนวณตามขนาดแถวและคอลัมน์ที่ระบุ โดยใช้ฟังก์ชัน LAMBDA',
        abstract: 'ส่งกลับอาร์เรย์ที่คำนวณตามขนาดแถวและคอลัมน์ที่ระบุ โดยใช้ฟังก์ชัน LAMBDA',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/makearray-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวนแถว', detail: 'จำนวนแถวในอาร์เรย์ ต้องมากกว่าศูนย์' },
            number2: { name: 'จำนวนคอลัมน์', detail: 'จำนวนคอลัมน์ในอาร์เรย์ ต้องมากกว่าศูนย์' },
            value3: {
                name: 'lambda',
                detail: 'ฟังก์ชัน LAMBDA ที่ถูกเรียกเพื่อสร้างอาร์เรย์ โดยรับพารามิเตอร์สองตัว คือ แถว (ดัชนีแถวของอาร์เรย์) และคอลัมน์ (ดัชนีคอลัมน์ของอาร์เรย์)',
            },
        },
    },
    MAP: {
        description: 'ส่งกลับอาร์เรย์ที่สร้างจากการแมปแต่ละค่าในอาร์เรย์ไปยังค่าใหม่โดยใช้ฟังก์ชัน LAMBDA เพื่อสร้างค่าใหม่',
        abstract: 'ส่งกลับอาร์เรย์ที่สร้างจากการแมปแต่ละค่าในอาร์เรย์ไปยังค่าใหม่โดยใช้ฟังก์ชัน LAMBDA',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/map-function',
            },
        ],
        functionParameter: {
            array1: { name: 'อาร์เรย์ 1', detail: 'อาร์เรย์ 1 ที่จะถูกแมป' },
            array2: { name: 'อาร์เรย์ 2', detail: 'อาร์เรย์ 2 ที่จะถูกแมป' },
            lambda: { name: 'lambda', detail: 'ฟังก์ชัน LAMBDA ซึ่งต้องเป็นอาร์กิวเมนต์สุดท้าย และต้องมีพารามิเตอร์สำหรับแต่ละอาร์เรย์ที่ส่งผ่าน' },
        },
    },
    NOT: {
        description: 'กลับค่าตรรกะของอาร์กิวเมนต์ (TRUE เป็น FALSE และ FALSE เป็น TRUE)',
        abstract: 'กลับค่าตรรกะของอาร์กิวเมนต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/not-function',
            },
        ],
        functionParameter: {
            logical: { name: 'ค่าตรรกะ', detail: 'เงื่อนไขที่คุณต้องการกลับค่าตรรกะ ซึ่งสามารถประเมินเป็น TRUE หรือ FALSE ได้' },
        },
    },
    OR: {
        description: 'ส่งกลับค่า TRUE หากมีอาร์กิวเมนต์ใดประเมินเป็น TRUE และส่งกลับค่า FALSE หากอาร์กิวเมนต์ทั้งหมดประเมินเป็น FALSE',
        abstract: 'ส่งกลับค่า TRUE หากมีอาร์กิวเมนต์ใดเป็น TRUE',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/or-function',
            },
        ],
        functionParameter: {
            logical1: { name: 'ค่าตรรกะ 1', detail: 'เงื่อนไขแรกที่คุณต้องการทดสอบ ซึ่งสามารถประเมินเป็น TRUE หรือ FALSE ได้' },
            logical2: { name: 'ค่าตรรกะ 2', detail: 'เงื่อนไขเพิ่มเติมที่คุณต้องการทดสอบ ซึ่งสามารถประเมินเป็น TRUE หรือ FALSE ได้ สูงสุด 255 เงื่อนไข' },
        },
    },
    REDUCE: {
        description: 'ลดอาร์เรย์ให้เป็นค่าสะสมโดยการใช้ฟังก์ชัน LAMBDA กับแต่ละค่า และส่งกลับค่ารวมในตัวสะสม',
        abstract: 'ลดอาร์เรย์ให้เป็นค่าสะสมโดยการใช้ฟังก์ชัน LAMBDA กับแต่ละค่า และส่งกลับค่ารวมในตัวสะสม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/reduce-function',
            },
        ],
        functionParameter: {
            initialValue: { name: 'ค่าเริ่มต้น', detail: 'กำหนดค่าเริ่มต้นสำหรับตัวสะสม' },
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์ที่จะถูกลดค่า' },
            lambda: { name: 'lambda', detail: 'ฟังก์ชัน LAMBDA ที่ถูกเรียกเพื่อลดค่าอาร์เรย์ โดยรับสามส่วน: 1. ค่าที่รวมไว้และส่งกลับเป็นผลลัพธ์สุดท้าย 2. ค่าปัจจุบันจากอาร์เรย์ 3. การคำนวณที่นำไปใช้กับแต่ละองค์ประกอบในอาร์เรย์' },
        },
    },
    SCAN: {
        description: 'สแกนอาร์เรย์โดยนำฟังก์ชัน LAMBDA ไปใช้กับแต่ละค่า และส่งกลับอาร์เรย์ที่มีค่ากลางแต่ละค่า',
        abstract: 'สแกนอาร์เรย์โดยนำฟังก์ชัน LAMBDA ไปใช้กับแต่ละค่า และส่งกลับอาร์เรย์ที่มีค่ากลางแต่ละค่า',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/scan-function',
            },
        ],
        functionParameter: {
            initialValue: { name: 'ค่าเริ่มต้น', detail: 'กำหนดค่าเริ่มต้นสำหรับตัวสะสม' },
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์ที่จะถูกสแกน' },
            lambda: { name: 'lambda', detail: 'ฟังก์ชัน LAMBDA ที่ถูกเรียกเพื่อสแกนอาร์เรย์ โดยรับสามส่วน: 1. ค่าที่รวมไว้และส่งกลับเป็นผลลัพธ์สุดท้าย 2. ค่าปัจจุบันจากอาร์เรย์ 3. การคำนวณที่นำไปใช้กับแต่ละองค์ประกอบในอาร์เรย์' },
        },
    },
    SWITCH: {
        description: 'ประเมินนิพจน์เทียบกับรายการค่าและส่งกลับผลลัพธ์ที่สอดคล้องกับค่าแรกที่ตรงกัน หากไม่มีค่าที่ตรงกัน อาจส่งกลับค่าเริ่มต้นที่ระบุได้',
        abstract: 'ประเมินนิพจน์เทียบกับรายการค่าและส่งกลับผลลัพธ์ที่สอดคล้องกับค่าแรกที่ตรงกัน หากไม่มีค่าที่ตรงกัน อาจส่งกลับค่าเริ่มต้นได้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/switch-function',
            },
        ],
        functionParameter: {
            expression: { name: 'นิพจน์', detail: 'ค่า (เช่น ตัวเลข วันที่ หรือข้อความ) ที่จะนำไปเปรียบเทียบกับค่า 1…ค่า 126' },
            value1: { name: 'ค่า 1', detail: 'ค่าที่จะนำไปเปรียบเทียบกับนิพจน์' },
            result1: { name: 'ผลลัพธ์ 1', detail: 'ค่าที่จะส่งกลับเมื่ออาร์กิวเมนต์ค่าที่สอดคล้องกันตรงกับนิพจน์ ต้องระบุผลลัพธ์ให้คู่กับอาร์กิวเมนต์ค่าแต่ละตัว' },
            defaultOrValue2: { name: 'ค่าเริ่มต้นหรือค่า 2', detail: 'ค่าเริ่มต้นที่จะส่งกลับในกรณีที่ไม่พบค่าที่ตรงกันในอาร์กิวเมนต์ค่า อาร์กิวเมนต์ค่าเริ่มต้นจะระบุได้จากการที่ไม่มีผลลัพธ์คู่กัน และต้องเป็นอาร์กิวเมนต์สุดท้ายในฟังก์ชัน' },
            result2: { name: 'ผลลัพธ์ 2', detail: 'ค่าที่จะส่งกลับเมื่ออาร์กิวเมนต์ค่าที่สอดคล้องกันตรงกับนิพจน์ ต้องระบุผลลัพธ์ให้คู่กับอาร์กิวเมนต์ค่าแต่ละตัว' },
        },
    },
    TRUE: {
        description: 'ส่งกลับค่าตรรกะ TRUE',
        abstract: 'ส่งกลับค่าตรรกะ TRUE',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/true-function',
            },
        ],
        functionParameter: {},
    },
    XOR: {
        description: 'ส่งกลับค่า TRUE หากมีจำนวนอาร์กิวเมนต์ที่ประเมินเป็น TRUE เป็นจำนวนคี่ และส่งกลับ FALSE หากมีจำนวนอาร์กิวเมนต์ที่ประเมินเป็น TRUE เป็นจำนวนคู่',
        abstract: 'ส่งกลับค่า TRUE หากมีจำนวนอาร์กิวเมนต์ที่เป็น TRUE เป็นจำนวนคี่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/xor-function',
            },
        ],
        functionParameter: {
            logical1: { name: 'ค่าตรรกะ 1', detail: 'เงื่อนไขแรกที่คุณต้องการทดสอบ ซึ่งสามารถประเมินเป็น TRUE หรือ FALSE ได้' },
            logical2: { name: 'ค่าตรรกะ 2', detail: 'เงื่อนไขเพิ่มเติมที่คุณต้องการทดสอบ ซึ่งสามารถประเมินเป็น TRUE หรือ FALSE ได้ สูงสุด 255 เงื่อนไข' },
        },
    },
};

export default locale;
