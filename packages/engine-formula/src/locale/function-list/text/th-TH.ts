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
    ASC: {
        description: 'เปลี่ยนอักษรภาษาอังกฤษหรือคาตาคานะแบบเต็มความกว้าง (ไบต์คู่) ภายในสายอักขระให้เป็นอักขระแบบครึ่งความกว้าง (ไบต์เดี่ยว)',
        abstract: 'เปลี่ยนอักษรภาษาอังกฤษหรือคาตาคานะแบบเต็มความกว้าง (ไบต์คู่) ภายในสายอักขระให้เป็นอักขระแบบครึ่งความกว้าง (ไบต์เดี่ยว)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/asc-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความหรือการอ้างอิงไปยังเซลล์ที่มีข้อความที่คุณต้องการเปลี่ยน หากข้อความไม่มีตัวอักษรแบบเต็มความกว้าง ข้อความจะไม่ถูกเปลี่ยนแปลง' },
        },
    },
    ARRAYTOTEXT: {
        description: 'ส่งกลับอาร์เรย์ของค่าข้อความจากช่วงใดๆ ที่ระบุ',
        abstract: 'ส่งกลับอาร์เรย์ของค่าข้อความจากช่วงใดๆ ที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/arraytotext-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ที่จะส่งกลับเป็นข้อความ' },
            format: { name: 'format', detail: 'รูปแบบของข้อมูลที่ส่งกลับ สามารถเป็นค่าใดค่าหนึ่งในสองค่าต่อไปนี้:\n0 ค่าเริ่มต้น รูปแบบกระชับที่อ่านง่าย\n1 รูปแบบเข้มงวดที่มีอักขระหลีกและตัวคั่นแถว สร้างสตริงที่สามารถแยกวิเคราะห์ได้เมื่อป้อนในแถบสูตร โดยครอบสตริงที่ส่งกลับด้วยเครื่องหมายอัญประกาศ ยกเว้นค่าบูลีน ตัวเลข และข้อผิดพลาด' },
        },
    },
    BAHTTEXT: {
        description: 'แปลงตัวเลขเป็นข้อความ โดยใช้รูปแบบสกุลเงิน ฿ (บาท)',
        abstract: 'แปลงตัวเลขเป็นข้อความ โดยใช้รูปแบบสกุลเงิน ฿ (บาท)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bahttext-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการแปลงเป็นข้อความ การอ้างอิงไปยังเซลล์ที่มีตัวเลข หรือสูตรที่ประเมินค่าเป็นตัวเลข' },
        },
    },
    CHAR: {
        description: 'ส่งกลับอักขระที่ระบุโดยหมายเลขโค้ด',
        abstract: 'ส่งกลับอักขระที่ระบุโดยหมายเลขโค้ด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/char-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขระหว่าง 1 ถึง 255 ที่ระบุอักขระที่คุณต้องการ โดยอักขระมาจากชุดอักขระที่ใช้โดยเครื่องคอมพิวเตอร์ของคุณ' },
        },
    },
    CLEAN: {
        description: 'เอาอักขระทั้งหมดที่ไม่สามารถพิมพ์ได้ออกจากข้อความ',
        abstract: 'เอาอักขระทั้งหมดที่ไม่สามารถพิมพ์ได้ออกจากข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/clean-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อมูลใดๆ ในเวิร์กชีตที่คุณต้องการเอาอักขระที่ไม่สามารถพิมพ์ได้ออก' },
        },
    },
    CODE: {
        description: 'ส่งกลับค่าโค้ดตัวเลขสำหรับอักขระตัวแรกในสายอักขระข้อความ',
        abstract: 'ส่งกลับค่าโค้ดตัวเลขสำหรับอักขระตัวแรกในสายอักขระข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/code-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการทราบโค้ดของอักขระตัวแรก' },
        },
    },
    CONCAT: {
        description: 'รวมข้อความจากหลายช่วงและ/หรือหลายสตริง แต่ไม่มีอาร์กิวเมนต์ตัวคั่นหรือ IgnoreEmpty',
        abstract: 'รวมข้อความจากหลายช่วงและ/หรือหลายสตริง แต่ไม่มีอาร์กิวเมนต์ตัวคั่นหรือ IgnoreEmpty',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/concat-function',
            },
        ],
        functionParameter: {
            text1: { name: 'text1', detail: 'รายการข้อความที่จะนำมารวมกัน สามารถเป็นสตริงหรืออาร์เรย์ของสตริง เช่น ช่วงของเซลล์' },
            text2: { name: 'text2', detail: 'รายการข้อความเพิ่มเติมที่จะนำมารวมกัน สามารถมีอาร์กิวเมนต์ข้อความได้สูงสุด 253 รายการ โดยแต่ละรายการเป็นสตริงหรืออาร์เรย์ของสตริง เช่น ช่วงของเซลล์' },
        },
    },
    CONCATENATE: {
        description: 'รวมรายการข้อความหลายรายการให้เป็นรายการข้อความเดียว',
        abstract: 'รวมรายการข้อความหลายรายการให้เป็นรายการข้อความเดียว',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/concatenate-function',
            },
        ],
        functionParameter: {
            text1: { name: 'text1', detail: 'รายการแรกที่จะนำมารวมกัน โดยอาจเป็นค่าข้อความ ตัวเลข หรือการอ้างอิงเซลล์' },
            text2: { name: 'text2', detail: 'รายการข้อความเพิ่มเติมที่จะนำมารวมกัน สามารถมีได้สูงสุด 255 รายการ รวมสูงสุดไม่เกิน 8,192 อักขระ' },
        },
    },
    DBCS: {
        description: 'เปลี่ยนอักษรภาษาอังกฤษหรือคาตาคานะแบบครึ่งความกว้าง (ไบต์เดี่ยว) ภายในสายอักขระให้เป็นอักขระแบบเต็มความกว้าง (ไบต์คู่)',
        abstract: 'เปลี่ยนอักษรภาษาอังกฤษหรือคาตาคานะแบบครึ่งความกว้าง (ไบต์เดี่ยว) ภายในสายอักขระให้เป็นอักขระแบบเต็มความกว้าง (ไบต์คู่)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/dbcs-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความหรือการอ้างอิงไปยังเซลล์ที่มีข้อความที่คุณต้องการเปลี่ยน หากข้อความไม่มีตัวอักษรภาษาอังกฤษหรือคาตาคานะแบบครึ่งความกว้าง ข้อความจะไม่ถูกเปลี่ยนแปลง' },
        },
    },
    DOLLAR: {
        description: 'แปลงตัวเลขเป็นข้อความโดยใช้รูปแบบสกุลเงิน',
        abstract: 'แปลงตัวเลขเป็นข้อความโดยใช้รูปแบบสกุลเงิน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/dollar-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลข การอ้างอิงไปยังเซลล์ที่มีตัวเลข หรือสูตรที่ประเมินค่าเป็นตัวเลข' },
            decimals: { name: 'decimals', detail: 'จำนวนหลักทางด้านขวาของจุดทศนิยม หากเป็นค่าลบ ตัวเลขจะถูกปัดไปทางซ้ายของจุดทศนิยม หากละ decimals ไว้ ระบบจะถือว่าเท่ากับ 2' },
        },
    },
    EXACT: {
        description: 'ตรวจสอบว่าค่าข้อความสองค่าเหมือนกันทุกประการหรือไม่',
        abstract: 'ตรวจสอบว่าค่าข้อความสองค่าเหมือนกันทุกประการหรือไม่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/exact-function',
            },
        ],
        functionParameter: {
            text1: { name: 'text1', detail: 'สายอักขระข้อความแรก' },
            text2: { name: 'text2', detail: 'สายอักขระข้อความที่สอง' },
        },
    },
    FIND: {
        description: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        abstract: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/this-article-has-been-retired',
            },
        ],
        functionParameter: {
            findText: { name: 'find_text', detail: 'ข้อความที่คุณต้องการค้นหา' },
            withinText: { name: 'within_text', detail: 'ข้อความที่มีข้อความที่คุณต้องการค้นหาอยู่ภายใน' },
            startNum: { name: 'start_num', detail: 'ระบุอักขระที่ต้องการเริ่มการค้นหา หากละ start_num ไว้ ระบบจะถือว่าเท่ากับ 1' },
        },
    },
    FINDB: {
        description: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        abstract: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/this-article-has-been-retired',
            },
        ],
        functionParameter: {
            findText: { name: 'find_text', detail: 'ข้อความที่คุณต้องการค้นหา' },
            withinText: { name: 'within_text', detail: 'ข้อความที่มีข้อความที่คุณต้องการค้นหาอยู่ภายใน' },
            startNum: { name: 'start_num', detail: 'ระบุอักขระที่ต้องการเริ่มการค้นหา หากละ start_num ไว้ ระบบจะถือว่าเท่ากับ 1' },
        },
    },
    FIXED: {
        description: 'จัดรูปแบบตัวเลขเป็นข้อความโดยมีจำนวนตำแหน่งทศนิยมคงที่',
        abstract: 'จัดรูปแบบตัวเลขเป็นข้อความโดยมีจำนวนตำแหน่งทศนิยมคงที่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/fixed-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการปัดเศษและแปลงเป็นข้อความ' },
            decimals: { name: 'decimals', detail: 'จำนวนหลักทางด้านขวาของจุดทศนิยม หากเป็นค่าลบ ตัวเลขจะถูกปัดไปทางซ้ายของจุดทศนิยม หากละ decimals ไว้ ระบบจะถือว่าเท่ากับ 2' },
            noCommas: { name: 'no_commas', detail: 'ค่าตรรกะที่หากเป็น TRUE จะป้องกันไม่ให้ FIXED ใส่เครื่องหมายจุลภาคในข้อความที่ส่งกลับ' },
        },
    },
    LEFT: {
        description: 'ส่งกลับอักขระทางด้านซ้ายสุดจากค่าข้อความ',
        abstract: 'ส่งกลับอักขระทางด้านซ้ายสุดจากค่าข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/left-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'สายอักขระข้อความที่มีอักขระที่คุณต้องการแยก' },
            numChars: { name: 'num_chars', detail: 'ระบุจำนวนอักขระที่คุณต้องการให้ LEFT แยกออกมา' },
        },
    },
    LEFTB: {
        description: 'ส่งกลับอักขระทางด้านซ้ายสุดจากค่าข้อความ',
        abstract: 'ส่งกลับอักขระทางด้านซ้ายสุดจากค่าข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/left-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'สายอักขระข้อความที่มีอักขระที่คุณต้องการแยก' },
            numBytes: { name: 'num_bytes', detail: 'ระบุจำนวนอักขระที่คุณต้องการให้ LEFTB แยกออกมาโดยนับเป็นไบต์' },
        },
    },
    LEN: {
        description: 'ส่งกลับจำนวนของอักขระในสายอักขระข้อความ',
        abstract: 'ส่งกลับจำนวนของอักขระในสายอักขระข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/len-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการหาความยาว ช่องว่างจะถูกนับเป็นอักขระ' },
        },
    },
    LENB: {
        description: 'ส่งกลับจำนวนไบต์ที่ใช้แทนอักขระในสายอักขระข้อความ',
        abstract: 'ส่งกลับจำนวนไบต์ที่ใช้แทนอักขระในสายอักขระข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/len-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการหาความยาว ช่องว่างจะถูกนับเป็นอักขระ' },
        },
    },
    LOWER: {
        description: 'แปลงข้อความให้เป็นตัวพิมพ์เล็ก',
        abstract: 'แปลงข้อความให้เป็นตัวพิมพ์เล็ก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/lower-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการแปลงเป็นตัวพิมพ์เล็ก' },
        },
    },
    MID: {
        description: 'ส่งกลับอักขระตามจำนวนที่ระบุจากสายอักขระข้อความ โดยเริ่มจากตำแหน่งที่คุณระบุ',
        abstract: 'ส่งกลับอักขระตามจำนวนที่ระบุจากสายอักขระข้อความ โดยเริ่มจากตำแหน่งที่คุณระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mid-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'สายอักขระข้อความที่มีอักขระที่คุณต้องการแยก' },
            startNum: { name: 'start_num', detail: 'ตำแหน่งของอักขระตัวแรกที่คุณต้องการแยกใน text' },
            numChars: { name: 'num_chars', detail: 'ระบุจำนวนอักขระที่คุณต้องการให้ MID แยกออกมา' },
        },
    },
    MIDB: {
        description: 'ส่งกลับอักขระตามจำนวนที่ระบุจากสายอักขระข้อความ โดยเริ่มจากตำแหน่งที่คุณระบุ',
        abstract: 'ส่งกลับอักขระตามจำนวนที่ระบุจากสายอักขระข้อความ โดยเริ่มจากตำแหน่งที่คุณระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mid-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'สายอักขระข้อความที่มีอักขระที่คุณต้องการแยก' },
            startNum: { name: 'start_num', detail: 'ตำแหน่งของอักขระตัวแรกที่คุณต้องการแยกใน text' },
            numBytes: { name: 'num_bytes', detail: 'ระบุจำนวนอักขระที่คุณต้องการให้ MIDB แยกออกมาโดยนับเป็นไบต์' },
        },
    },
    NUMBERSTRING: {
        description: 'แปลงตัวเลขเป็นสตริงภาษาจีน',
        abstract: 'แปลงตัวเลขเป็นสตริงภาษาจีน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://www.wps.cn/learning/course/detail/id/340.html?chan=pc_kdocs_function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่จะแปลงเป็นสตริงภาษาจีน' },
            type: { name: 'type', detail: 'ชนิดของผลลัพธ์ที่ส่งกลับ\n1. ตัวเลขจีนแบบตัวพิมพ์เล็ก\n2. ตัวเลขจีนแบบตัวพิมพ์ใหญ่\n3. การอ่านและการเขียนตัวอักษรจีน' },
        },
    },
    NUMBERVALUE: {
        description: 'แปลงข้อความให้เป็นตัวเลขในลักษณะที่ไม่ขึ้นอยู่กับการตั้งค่าภูมิภาค',
        abstract: 'แปลงข้อความให้เป็นตัวเลขในลักษณะที่ไม่ขึ้นอยู่กับการตั้งค่าภูมิภาค',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/numbervalue-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่จะแปลงเป็นตัวเลข' },
            decimalSeparator: { name: 'decimal_separator', detail: 'อักขระที่ใช้แยกส่วนจำนวนเต็มและส่วนทศนิยมของผลลัพธ์' },
            groupSeparator: { name: 'group_separator', detail: 'อักขระที่ใช้แยกกลุ่มตัวเลข' },
        },
    },
    PHONETIC: {
        description: 'แยกอักขระแสดงเสียงอ่าน (ฟุริงานะ) ออกจากสายอักขระข้อความ',
        abstract: 'แยกอักขระแสดงเสียงอ่าน (ฟุริงานะ) ออกจากสายอักขระข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/phonetic-function',
            },
        ],
        functionParameter: {
            reference: { name: 'Reference', detail: 'จำเป็น. สายอักขระข้อความหรือการอ้างอิงไปยังเซลล์เดียวหรือช่วงของเซลล์ที่มีสายอักขระฟุริงานะ' },
        },
    },
    PROPER: {
        description: 'แปลงตัวอักษรตัวแรกของแต่ละคำในค่าข้อความให้เป็นตัวพิมพ์ใหญ่',
        abstract: 'แปลงตัวอักษรตัวแรกของแต่ละคำในค่าข้อความให้เป็นตัวพิมพ์ใหญ่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/proper-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่อยู่ในเครื่องหมายอัญประกาศ สูตรที่ส่งกลับข้อความ หรือการอ้างอิงไปยังเซลล์ที่มีข้อความที่คุณต้องการทำให้บางส่วนเป็นตัวพิมพ์ใหญ่' },
        },
    },
    REGEXEXTRACT: {
        description: 'แยกสตริงย่อยแรกที่ตรงกันตามนิพจน์ทั่วไป (regular expression)',
        abstract: 'แยกสตริงย่อยแรกที่ตรงกันตามนิพจน์ทั่วไป (regular expression)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/3098244?hl=th',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความอินพุต' },
            regularExpression: { name: 'regular_expression', detail: 'ส่วนแรกของข้อความที่ตรงกับนิพจน์นี้จะถูกส่งกลับ' },
        },
    },
    REGEXMATCH: {
        description: 'ตรวจสอบว่าข้อความตรงกับนิพจน์ทั่วไป (regular expression) หรือไม่',
        abstract: 'ตรวจสอบว่าข้อความตรงกับนิพจน์ทั่วไป (regular expression) หรือไม่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/3098292?hl=th',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่จะใช้ทดสอบกับนิพจน์ทั่วไป' },
            regularExpression: { name: 'regular_expression', detail: 'นิพจน์ทั่วไปที่จะใช้ทดสอบข้อความ' },
        },
    },
    REGEXREPLACE: {
        description: 'แทนที่บางส่วนของสายอักขระข้อความด้วยสายอักขระข้อความอื่นโดยใช้นิพจน์ทั่วไป (regular expression)',
        abstract: 'แทนที่บางส่วนของสายอักขระข้อความด้วยสายอักขระข้อความอื่นโดยใช้นิพจน์ทั่วไป (regular expression)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/3098245?hl=th',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่มีบางส่วนจะถูกแทนที่' },
            regularExpression: { name: 'regular_expression', detail: 'นิพจน์ทั่วไป โดยรายการที่ตรงกันทั้งหมดในข้อความจะถูกแทนที่' },
            replacement: { name: 'replacement', detail: 'ข้อความที่จะแทรกลงไปแทนในข้อความเดิม' },
        },
    },
    REPLACE: {
        description: 'แทนที่อักขระภายในข้อความ',
        abstract: 'แทนที่อักขระภายในข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/replace-function',
            },
        ],
        functionParameter: {
            oldText: { name: 'old_text', detail: 'ข้อความที่คุณต้องการแทนที่อักขระบางตัว' },
            startNum: { name: 'start_num', detail: 'ตำแหน่งของอักขระใน old_text ที่คุณต้องการแทนที่ด้วย new_text' },
            numChars: { name: 'num_chars', detail: 'จำนวนอักขระใน old_text ที่คุณต้องการให้ REPLACE แทนที่ด้วย new_text' },
            newText: { name: 'new_text', detail: 'ข้อความที่จะแทนที่อักขระใน old_text' },
        },
    },
    REPLACEB: {
        description: 'แทนที่อักขระภายในข้อความ',
        abstract: 'แทนที่อักขระภายในข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/replace-function',
            },
        ],
        functionParameter: {
            oldText: { name: 'old_text', detail: 'ข้อความที่คุณต้องการแทนที่อักขระบางตัว' },
            startNum: { name: 'start_num', detail: 'ตำแหน่งของอักขระใน old_text ที่คุณต้องการแทนที่ด้วย new_text' },
            numBytes: { name: 'num_bytes', detail: 'จำนวนไบต์ใน old_text ที่คุณต้องการให้ REPLACEB แทนที่ด้วย new_text' },
            newText: { name: 'new_text', detail: 'ข้อความที่จะแทนที่อักขระใน old_text' },
        },
    },
    REPT: {
        description: 'ทำซ้ำข้อความตามจำนวนครั้งที่ระบุ',
        abstract: 'ทำซ้ำข้อความตามจำนวนครั้งที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rept-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการทำซ้ำ' },
            numberTimes: { name: 'number_times', detail: 'จำนวนบวกที่ระบุจำนวนครั้งที่จะทำซ้ำข้อความ' },
        },
    },
    RIGHT: {
        description: 'ส่งกลับอักขระทางด้านขวาสุดจากค่าข้อความ',
        abstract: 'ส่งกลับอักขระทางด้านขวาสุดจากค่าข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/right-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'สายอักขระข้อความที่มีอักขระที่คุณต้องการแยก' },
            numChars: { name: 'num_chars', detail: 'ระบุจำนวนอักขระที่คุณต้องการให้ RIGHT แยกออกมา' },
        },
    },
    RIGHTB: {
        description: 'ส่งกลับอักขระทางด้านขวาสุดจากค่าข้อความ',
        abstract: 'ส่งกลับอักขระทางด้านขวาสุดจากค่าข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/right-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'สายอักขระข้อความที่มีอักขระที่คุณต้องการแยก' },
            numBytes: { name: 'num_bytes', detail: 'ระบุจำนวนอักขระที่คุณต้องการให้ RIGHTB แยกออกมาโดยนับเป็นไบต์' },
        },
    },
    SEARCH: {
        description: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (ไม่คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        abstract: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (ไม่คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/search-function',
            },
        ],
        functionParameter: {
            findText: { name: 'find_text', detail: 'ข้อความที่คุณต้องการค้นหา' },
            withinText: { name: 'within_text', detail: 'ข้อความที่มีข้อความที่คุณต้องการค้นหาอยู่ภายใน' },
            startNum: { name: 'start_num', detail: 'ระบุอักขระที่ต้องการเริ่มการค้นหา หากละ start_num ไว้ ระบบจะถือว่าเท่ากับ 1' },
        },
    },
    SEARCHB: {
        description: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (ไม่คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        abstract: 'ค้นหาค่าข้อความหนึ่งภายในอีกค่าข้อความหนึ่ง (ไม่คำนึงถึงตัวพิมพ์ใหญ่-เล็ก)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/search-function',
            },
        ],
        functionParameter: {
            findText: { name: 'find_text', detail: 'ข้อความที่คุณต้องการค้นหา' },
            withinText: { name: 'within_text', detail: 'ข้อความที่มีข้อความที่คุณต้องการค้นหาอยู่ภายใน' },
            startNum: { name: 'start_num', detail: 'ระบุอักขระที่ต้องการเริ่มการค้นหา หากละ start_num ไว้ ระบบจะถือว่าเท่ากับ 1' },
        },
    },
    SUBSTITUTE: {
        description: 'แทนที่ข้อความเดิมด้วยข้อความใหม่ในสายอักขระข้อความ',
        abstract: 'แทนที่ข้อความเดิมด้วยข้อความใหม่ในสายอักขระข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/substitute-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความหรือการอ้างอิงไปยังเซลล์ที่มีข้อความที่คุณต้องการแทนที่อักขระ' },
            oldText: { name: 'old_text', detail: 'ข้อความที่คุณต้องการแทนที่' },
            newText: { name: 'new_text', detail: 'ข้อความที่คุณต้องการใช้แทนที่ old_text' },
            instanceNum: { name: 'instance_num', detail: 'ระบุครั้งที่ปรากฏของ old_text ที่คุณต้องการแทนที่ด้วย new_text หากระบุ instance_num จะแทนที่เฉพาะครั้งที่ระบุเท่านั้น มิฉะนั้นจะแทนที่ทุกครั้งที่ปรากฏของ old_text ใน text ด้วย new_text' },
        },
    },
    T: {
        description: 'แปลงอาร์กิวเมนต์ให้เป็นข้อความ',
        abstract: 'แปลงอาร์กิวเมนต์ให้เป็นข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/t-function',
            },
        ],
        functionParameter: {
            value: { name: 'value', detail: 'ค่าที่คุณต้องการทดสอบ' },
        },
    },
    TEXT: {
        description: 'จัดรูปแบบตัวเลขและแปลงให้เป็นข้อความ',
        abstract: 'จัดรูปแบบตัวเลขและแปลงให้เป็นข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/text-function',
            },
        ],
        functionParameter: {
            value: { name: 'value', detail: 'ค่าตัวเลขที่คุณต้องการแปลงเป็นข้อความ' },
            formatText: { name: 'format_text', detail: 'สายอักขระข้อความที่กำหนดรูปแบบที่คุณต้องการนำไปใช้กับค่าที่ระบุ' },
        },
    },
    TEXTAFTER: {
        description: 'ส่งกลับข้อความที่อยู่หลังอักขระหรือสตริงที่ระบุ',
        abstract: 'ส่งกลับข้อความที่อยู่หลังอักขระหรือสตริงที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/textafter-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการค้นหาภายใน ไม่อนุญาตให้ใช้อักขระตัวแทน' },
            delimiter: { name: 'delimiter', detail: 'ข้อความที่ระบุจุดซึ่งคุณต้องการแยกข้อความที่อยู่หลังจุดนั้น' },
            instanceNum: { name: 'instance_num', detail: 'ครั้งที่ปรากฏของตัวคั่นที่คุณต้องการแยกข้อความที่อยู่หลังครั้งนั้น' },
            matchMode: { name: 'match_mode', detail: 'กำหนดว่าการค้นหาข้อความจะคำนึงถึงตัวพิมพ์ใหญ่-เล็กหรือไม่ ค่าเริ่มต้นคือคำนึงถึงตัวพิมพ์ใหญ่-เล็ก' },
            matchEnd: { name: 'match_end', detail: 'ถือว่าจุดสิ้นสุดของข้อความเป็นตัวคั่น โดยค่าเริ่มต้นข้อความต้องตรงกันทุกประการ' },
            ifNotFound: { name: 'if_not_found', detail: 'ค่าที่จะส่งกลับหากไม่พบรายการที่ตรงกัน โดยค่าเริ่มต้นจะส่งกลับ #N/A' },
        },
    },
    TEXTBEFORE: {
        description: 'ส่งกลับข้อความที่อยู่ก่อนอักขระหรือสตริงที่ระบุ',
        abstract: 'ส่งกลับข้อความที่อยู่ก่อนอักขระหรือสตริงที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/textbefore-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการค้นหาภายใน ไม่อนุญาตให้ใช้อักขระตัวแทน' },
            delimiter: { name: 'delimiter', detail: 'ข้อความที่ระบุจุดซึ่งคุณต้องการแยกข้อความที่อยู่ก่อนจุดนั้น' },
            instanceNum: { name: 'instance_num', detail: 'ครั้งที่ปรากฏของตัวคั่นที่คุณต้องการแยกข้อความที่อยู่ก่อนครั้งนั้น' },
            matchMode: { name: 'match_mode', detail: 'กำหนดว่าการค้นหาข้อความจะคำนึงถึงตัวพิมพ์ใหญ่-เล็กหรือไม่ ค่าเริ่มต้นคือคำนึงถึงตัวพิมพ์ใหญ่-เล็ก' },
            matchEnd: { name: 'match_end', detail: 'ถือว่าจุดสิ้นสุดของข้อความเป็นตัวคั่น โดยค่าเริ่มต้นข้อความต้องตรงกันทุกประการ' },
            ifNotFound: { name: 'if_not_found', detail: 'ค่าที่จะส่งกลับหากไม่พบรายการที่ตรงกัน โดยค่าเริ่มต้นจะส่งกลับ #N/A' },
        },
    },
    TEXTJOIN: {
        description: 'รวมข้อความจากหลายช่วงและ/หรือหลายสตริง',
        abstract: 'รวมข้อความจากหลายช่วงและ/หรือหลายสตริง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/textjoin-function',
            },
        ],
        functionParameter: {
            delimiter: { name: 'delimiter', detail: 'สายอักขระข้อความ อาจเป็นสตริงว่าง หรืออักขระอย่างน้อยหนึ่งตัวในเครื่องหมายอัญประกาศคู่ หรือการอ้างอิงไปยังสายอักขระข้อความที่ถูกต้อง' },
            ignoreEmpty: { name: 'ignore_empty', detail: 'หากเป็น TRUE จะละเว้นเซลล์ว่าง' },
            text1: { name: 'text1', detail: 'รายการข้อความที่จะนำมารวมกัน อาจเป็นสายอักขระข้อความ หรืออาร์เรย์ของสตริง เช่น ช่วงของเซลล์' },
            text2: { name: 'text2', detail: 'รายการข้อความเพิ่มเติมที่จะนำมารวมกัน สามารถมีอาร์กิวเมนต์ข้อความได้สูงสุด 252 รายการ รวมถึง text1 โดยแต่ละรายการเป็นสายอักขระข้อความ หรืออาร์เรย์ของสตริง เช่น ช่วงของเซลล์' },
        },
    },
    TEXTSPLIT: {
        description: 'แยกสายอักขระข้อความโดยใช้ตัวคั่นคอลัมน์และตัวคั่นแถว',
        abstract: 'แยกสายอักขระข้อความโดยใช้ตัวคั่นคอลัมน์และตัวคั่นแถว',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/textsplit-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่จะแยก' },
            colDelimiter: { name: 'col_delimiter', detail: 'อักขระหรือสตริงที่ใช้แยกคอลัมน์' },
            rowDelimiter: { name: 'row_delimiter', detail: 'อักขระหรือสตริงที่ใช้แยกแถว' },
            ignoreEmpty: { name: 'ignore_empty', detail: 'จะละเว้นเซลล์ว่างหรือไม่ ค่าเริ่มต้นคือ FALSE' },
            matchMode: { name: 'match_mode', detail: 'ค้นหาการจับคู่ตัวคั่นในข้อความ โดยค่าเริ่มต้นจะจับคู่แบบคำนึงถึงตัวพิมพ์ใหญ่-เล็ก' },
            padWith: { name: 'pad_with', detail: 'ค่าที่ใช้เติม โดยค่าเริ่มต้นจะใช้ #N/A' },
        },
    },
    TRIM: {
        description: 'เอาช่องว่างทั้งหมดออกจากข้อความ ยกเว้นช่องว่างเดี่ยวระหว่างคำ',
        abstract: 'เอาช่องว่างออกจากข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/trim-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการเอาช่องว่างออก' },
        },
    },
    UNICHAR: {
        description: 'ส่งกลับอักขระ Unicode ที่อ้างอิงตามค่าตัวเลขที่ระบุ',
        abstract: 'ส่งกลับอักขระ Unicode ที่อ้างอิงตามค่าตัวเลขที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/unichar-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'number คือตัวเลข Unicode ซึ่งแสดงแทนอักขระ' },
        },
    },
    UNICODE: {
        description: 'ส่งกลับตัวเลข (Code Point) ที่สอดคล้องกับอักขระตัวแรกของข้อความ',
        abstract: 'ส่งกลับตัวเลข (Code Point) ที่สอดคล้องกับอักขระตัวแรกของข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/unicode-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'text คืออักขระที่คุณต้องการค่า Unicode' },
        },
    },
    UPPER: {
        description: 'แปลงข้อความให้เป็นตัวพิมพ์ใหญ่',
        abstract: 'แปลงข้อความให้เป็นตัวพิมพ์ใหญ่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/upper-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความที่คุณต้องการแปลงเป็นตัวพิมพ์ใหญ่' },
        },
    },
    VALUE: {
        description: 'แปลงอาร์กิวเมนต์ข้อความให้เป็นตัวเลข',
        abstract: 'แปลงอาร์กิวเมนต์ข้อความให้เป็นตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/value-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ข้อความในเครื่องหมายอัญประกาศหรือการอ้างอิงไปยังเซลล์ที่มีข้อความที่คุณต้องการแปลง' },
        },
    },
    VALUETOTEXT: {
        description: 'ส่งกลับข้อความจากค่าใดๆ ที่ระบุ',
        abstract: 'ส่งกลับข้อความจากค่าใดๆ ที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/valuetotext-function',
            },
        ],
        functionParameter: {
            value: { name: 'value', detail: 'ค่าที่จะส่งกลับเป็นข้อความ' },
            format: { name: 'format', detail: 'รูปแบบของข้อมูลที่ส่งกลับ สามารถเป็นค่าใดค่าหนึ่งในสองค่าต่อไปนี้:\n0 ค่าเริ่มต้น รูปแบบกระชับที่อ่านง่าย\n1 รูปแบบเข้มงวดที่มีอักขระหลีกและตัวคั่นแถว สร้างสตริงที่สามารถแยกวิเคราะห์ได้เมื่อป้อนในแถบสูตร โดยครอบสตริงที่ส่งกลับด้วยเครื่องหมายอัญประกาศ ยกเว้นค่าบูลีน ตัวเลข และข้อผิดพลาด' },
        },
    },
    CALL: {
        description: 'เรียกใช้กระบวนงานใน Dynamic Link Library (DLL) หรือ Code Resource',
        abstract: 'เรียกใช้กระบวนงานใน Dynamic Link Library (DLL) หรือ Code Resource',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/call-function',
            },
        ],
        functionParameter: {
            moduleText: { name: 'Module_text', detail: 'จำเป็น. ข้อความในเครื่องหมายอัญประกาศที่ระบุชื่อของ Dynamic Link Library (DLL) ที่มีกระบวนงานใน Microsoft Excel สำหรับ Windows' },
            procedure: { name: 'Procedure', detail: 'จำเป็น. ข้อความที่ระบุชื่อของฟังก์ชันใน DLL ใน Microsoft Excel สำหรับ Windows คุณยังสามารถใช้ค่าลำดับที่ของฟังก์ชันจากคำสั่ง EXPORTS ในไฟล์กำหนดโมดูล (.DEF) ได้ โดยค่าลำดับที่ต้องไม่อยู่ในรูปข้อความ' },
            typeText: { name: 'Type_text', detail: 'จำเป็น. ข้อความที่ระบุชนิดข้อมูลของค่าที่ส่งกลับและชนิดข้อมูลของอาร์กิวเมนต์ทั้งหมดที่ส่งไปยัง DLL หรือ Code Resource ตัวอักษรแรกของ type_text ระบุค่าที่ส่งกลับ รหัสที่ใช้สำหรับ type_text อธิบายไว้โดยละเอียดในหัวข้อการใช้ฟังก์ชัน CALL และ REGISTER สำหรับ DLL หรือ Code Resource แบบสแตนด์อโลน (XLL) คุณสามารถละอาร์กิวเมนต์นี้ได้' },
            argument1: { name: 'Argument1,...', detail: 'ไม่บังคับ. อาร์กิวเมนต์ที่จะส่งไปยังกระบวนงาน' },
        },
    },
    EUROCONVERT: {
        description: 'แปลงตัวเลขเป็นสกุลเงินยูโร แปลงตัวเลขจากสกุลเงินยูโรเป็นสกุลเงินของประเทศสมาชิกยูโร หรือแปลงตัวเลขจากสกุลเงินของประเทศสมาชิกยูโรหนึ่งไปยังอีกสกุลเงินหนึ่งโดยใช้ยูโรเป็นตัวกลาง (triangulation)',
        abstract: 'แปลงตัวเลขเป็นสกุลเงินยูโร แปลงตัวเลขจากสกุลเงินยูโรเป็นสกุลเงินของประเทศสมาชิกยูโร หรือแปลงตัวเลขจากสกุลเงินของประเทศสมาชิกยูโรหนึ่งไปยังอีกสกุลเงินหนึ่งโดยใช้ยูโรเป็นตัวกลาง (triangulation)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/euroconvert-function',
            },
        ],
        functionParameter: {
            number: { name: 'Number', detail: 'จำเป็น. ค่าสกุลเงินที่คุณต้องการแปลง หรือการอ้างอิงไปยังเซลล์ที่มีค่านั้น' },
            source: { name: 'Source', detail: 'จำเป็น. สตริงสามตัวอักษร หรือการอ้างอิงไปยังเซลล์ที่มีสตริงนั้น ซึ่งสอดคล้องกับรหัส ISO ของสกุลเงินต้นทาง รหัสสกุลเงินต่อไปนี้สามารถใช้ได้ในฟังก์ชัน EUROCONVERT:' },
            target: { name: 'Target', detail: 'จำเป็น. สตริงสามตัวอักษร หรือการอ้างอิงเซลล์ ซึ่งสอดคล้องกับรหัส ISO ของสกุลเงินที่คุณต้องการแปลงตัวเลขไป ดูตาราง Source ก่อนหน้าสำหรับรหัส ISO' },
            fullPrecision: { name: 'Full_precision', detail: 'จำเป็น. ค่าตรรกะ (TRUE หรือ FALSE) หรือนิพจน์ที่ประเมินค่าเป็น TRUE หรือ FALSE ซึ่งระบุวิธีแสดงผลลัพธ์' },
            triangulationPrecision: { name: 'Triangulation_precision', detail: 'ไม่บังคับ. จำนวนเต็มที่มากกว่าหรือเท่ากับ 3 ซึ่งระบุจำนวนเลขนัยสำคัญที่จะใช้สำหรับค่ายูโรตัวกลางเมื่อแปลงระหว่างสกุลเงินของประเทศสมาชิกยูโรสองสกุล หากคุณละอาร์กิวเมนต์นี้ Excel จะไม่ปัดเศษค่ายูโรตัวกลาง หากคุณรวมอาร์กิวเมนต์นี้เมื่อแปลงจากสกุลเงินของประเทศสมาชิกยูโรเป็นยูโร Excel จะคำนวณค่ายูโรตัวกลางที่สามารถนำไปแปลงเป็นสกุลเงินของประเทศสมาชิกยูโรต่อไปได้' },
        },
    },
    REGISTER_ID: {
        description: 'ส่งกลับค่า Register ID ของ Dynamic Link Library (DLL) หรือ Code Resource ที่ระบุซึ่งได้รับการลงทะเบียนไว้ก่อนหน้านี้',
        abstract: 'ส่งกลับค่า Register ID ของ Dynamic Link Library (DLL) หรือ Code Resource ที่ระบุซึ่งได้รับการลงทะเบียนไว้ก่อนหน้านี้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/register-id-function',
            },
        ],
        functionParameter: {
            moduleText: { name: 'Module_text', detail: 'จำเป็น. ข้อความที่ระบุชื่อของ DLL ที่มีฟังก์ชันใน Microsoft Excel สำหรับ Windows' },
            procedure: { name: 'Procedure', detail: 'จำเป็น. ข้อความที่ระบุชื่อของฟังก์ชันใน DLL ใน Microsoft Excel สำหรับ Windows คุณยังสามารถใช้ค่าลำดับที่ของฟังก์ชันจากคำสั่ง EXPORTS ในไฟล์กำหนดโมดูล (.DEF) ได้ โดยค่าลำดับที่หรือหมายเลข Resource ID ต้องไม่อยู่ในรูปข้อความ' },
            typeText: { name: 'Type_text', detail: 'ไม่บังคับ. ข้อความที่ระบุชนิดข้อมูลของค่าที่ส่งกลับและชนิดข้อมูลของอาร์กิวเมนต์ทั้งหมดที่ส่งไปยัง DLL ตัวอักษรแรกของ type_text ระบุค่าที่ส่งกลับ หากฟังก์ชันหรือ Code Resource ได้รับการลงทะเบียนแล้ว คุณสามารถละอาร์กิวเมนต์นี้ได้' },
        },
    },
};

export default locale;
