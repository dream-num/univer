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
    ABS: {
        description: 'ส่งกลับค่าสัมบูรณ์ของตัวเลข โดยค่าสัมบูรณ์ของตัวเลขคือตัวเลขที่ไม่มีเครื่องหมาย',
        abstract: 'ส่งกลับค่าสัมบูรณ์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/abs-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงที่คุณต้องการหาค่าสัมบูรณ์' },
        },
    },
    ACOS: {
        description: 'ส่งกลับค่าอาร์กโคไซน์ หรือโคไซน์ผกผันของตัวเลข โดยอาร์กโคไซน์คือมุมที่มีค่าโคไซน์เป็น number มุมที่ส่งกลับจะอยู่ในหน่วยเรเดียนในช่วง 0 ถึง pi',
        abstract: 'ส่งกลับค่าอาร์กโคไซน์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/acos-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าโคไซน์ของมุมที่คุณต้องการ และต้องมีค่าอยู่ระหว่าง -1 ถึง 1' },
        },
    },
    ACOSH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกโคไซน์ผกผันของตัวเลข โดยตัวเลขต้องมากกว่าหรือเท่ากับ 1 ไฮเพอร์โบลิกโคไซน์ผกผันคือค่าที่มีไฮเพอร์โบลิกโคไซน์เป็น number ดังนั้น ACOSH(COSH(number)) จะเท่ากับ number',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกโคไซน์ผกผันของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/acosh-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงใดๆ ที่มีค่าเท่ากับหรือมากกว่า 1' },
        },
    },
    ACOT: {
        description: 'ส่งกลับค่าหลักของอาร์กโคแทนเจนต์ หรือโคแทนเจนต์ผกผันของตัวเลข',
        abstract: 'ส่งกลับค่าอาร์กโคแทนเจนต์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/acot-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าโคแทนเจนต์ของมุมที่คุณต้องการ ต้องเป็นจำนวนจริง' },
        },
    },
    ACOTH: {
        description: 'ส่งกลับค่าอาร์กโคแทนเจนต์แบบไฮเพอร์โบลิกของตัวเลข',
        abstract: 'ส่งกลับค่าอาร์กโคแทนเจนต์แบบไฮเพอร์โบลิกของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/acoth-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าสัมบูรณ์ของ number ต้องมากกว่า 1' },
        },
    },
    AGGREGATE: {
        description: 'ส่งกลับการรวมในรายการหรือฐานข้อมูล',
        abstract: 'ส่งกลับการรวมในรายการหรือฐานข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/aggregate-function',
            },
        ],
        functionParameter: {
            functionNum: { name: 'function_num', detail: 'ตัวเลข 1 ถึง 19 ที่ระบุฟังก์ชันที่จะใช้' },
            options: { name: 'options', detail: 'ค่าตัวเลขที่กำหนดว่าค่าใดจะถูกละเว้นในช่วงการประเมินผลของฟังก์ชัน' },
            ref1: { name: 'ref1', detail: 'อาร์กิวเมนต์ตัวเลขตัวแรกสำหรับฟังก์ชันที่รับอาร์กิวเมนต์ตัวเลขหลายค่าที่คุณต้องการหาค่าการรวม' },
            ref2: { name: 'ref2', detail: 'อาร์กิวเมนต์ตัวเลขลำดับที่ 2 ถึง 252 ที่คุณต้องการหาค่าการรวม' },
        },
    },
    ARABIC: {
        description: 'แปลงตัวเลขโรมันให้เป็นเลขอารบิค',
        abstract: 'แปลงตัวเลขโรมันให้เป็นเลขอารบิค',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/arabic-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'จำเป็น. สตริงที่อยู่ในเครื่องหมายอัญประกาศ สตริงว่าง ("") หรือการอ้างอิงไปยังเซลล์ที่มีข้อความ' },
        },
    },
    ASIN: {
        description: 'ส่งกลับค่าอาร์กไซน์ หรือไซน์ผกผันของตัวเลข โดยอาร์กไซน์คือมุมที่มีค่าไซน์เป็น number มุมที่ส่งกลับจะอยู่ในหน่วยเรเดียนในช่วง -pi/2 ถึง pi/2',
        abstract: 'ส่งกลับค่าอาร์กไซน์ หรือไซน์ผกผันของตัวเลข โดยอาร์กไซน์คือมุมที่มีค่าไซน์เป็น number มุมที่ส่งกลับจะอยู่ในหน่วยเรเดียนในช่วง -pi/2 ถึง pi/2',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/asin-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำเป็น. ค่าไซน์ของมุมที่คุณต้องการ และต้องมีค่าอยู่ในช่วง -1 ถึง 1' },
        },
    },
    ASINH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกไซน์ผกผันของตัวเลข โดยไฮเพอร์โบลิกไซน์ผกผันคือค่าที่มีไฮเพอร์โบลิกไซน์เป็น number ดังนั้น ASINH(SINH(number)) จะเท่ากับ number',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกไซน์ผกผันของตัวเลข โดยไฮเพอร์โบลิกไซน์ผกผันคือค่าที่มีไฮเพอร์โบลิกไซน์เป็น number ดังนั้น ASINH(SINH(number)) จะเท่ากับ number',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/asinh-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำเป็น. จำนวนจริงใดๆ' },
        },
    },
    ATAN: {
        description: 'ส่งกลับค่าอาร์กแทนเจนต์ของตัวเลข',
        abstract: 'ส่งกลับค่าอาร์กแทนเจนต์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/atan-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าแทนเจนต์ของมุมที่คุณต้องการ' },
        },
    },
    ATAN2: {
        description: 'ส่งกลับค่าอาร์กแทนเจนต์จากพิกัด x และ y',
        abstract: 'ส่งกลับค่าอาร์กแทนเจนต์จากพิกัด x และ y',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/atan2-function',
            },
        ],
        functionParameter: {
            xNum: { name: 'x_num', detail: 'พิกัด x ของจุด' },
            yNum: { name: 'y_num', detail: 'พิกัด y ของจุด' },
        },
    },
    ATANH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกแทนเจนต์ผกผันของตัวเลข โดย number ต้องอยู่ระหว่าง -1 และ 1 (ไม่รวม -1 และ 1) ไฮเพอร์โบลิกแทนเจนต์ผกผันคือค่าที่มีไฮเพอร์โบลิกแทนเจนต์เป็น number ดังนั้น ATANH(TANH(number)) จะเท่ากับ number',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกแทนเจนต์ผกผันของตัวเลข โดย number ต้องอยู่ระหว่าง -1 และ 1 (ไม่รวม -1 และ 1) ไฮเพอร์โบลิกแทนเจนต์ผกผันคือค่าที่มีไฮเพอร์โบลิกแทนเจนต์เป็น number ดังนั้น ATANH(TANH(number)) จะเท่ากับ number',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/atanh-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำเป็น. จำนวนจริงใดๆ ระหว่าง -1 และ 1' },
        },
    },
    BASE: {
        description: 'แปลงตัวเลขให้เป็นข้อความที่ใช้แทนตัวเลขนั้นในฐาน (radix) ที่กำหนด',
        abstract: 'แปลงตัวเลขให้เป็นข้อความที่ใช้แทนตัวเลขนั้นในฐาน (radix) ที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/base-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำเป็น. ตัวเลขที่คุณต้องการแปลง ต้องเป็นจำนวนเต็มที่มากกว่าหรือเท่ากับ 0 และน้อยกว่า 2^53' },
            radix: { name: 'radix', detail: 'จำเป็น. ฐานเลขที่คุณต้องการแปลงตัวเลขไปเป็นฐานนั้น ต้องเป็นจำนวนเต็มที่มากกว่าหรือเท่ากับ 2 และน้อยกว่าหรือเท่ากับ 36' },
            minLength: { name: 'min_length', detail: 'ไม่บังคับ. ความยาวต่ำสุดของสตริงที่ส่งกลับ ต้องเป็นจำนวนเต็มที่มากกว่าหรือเท่ากับ 0' },
        },
    },
    CEILING: {
        description: 'ปัดเศษขึ้นเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        abstract: 'ปัดเศษขึ้นเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ceiling-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            significance: { name: 'significance', detail: 'พหุคูณที่คุณต้องการปัดเศษไปหา' },
        },
    },
    CEILING_MATH: {
        description: 'ปัดเศษตัวเลขขึ้นเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        abstract: 'ปัดเศษตัวเลขขึ้นเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ceiling-math-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            significance: { name: 'significance', detail: 'พหุคูณที่คุณต้องการปัดเศษไปหา' },
            mode: { name: 'mode', detail: 'สำหรับจำนวนลบ ใช้ควบคุมว่าจะปัดเศษ number เข้าใกล้ศูนย์หรือห่างออกจากศูนย์' },
        },
    },
    CEILING_PRECISE: {
        description: 'ปัดเศษตัวเลขเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ ไม่ว่าเครื่องหมายของตัวเลขจะเป็นบวกหรือลบ ตัวเลขจะถูกปัดเศษขึ้น',
        abstract: 'ปัดเศษตัวเลขเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ ไม่ว่าเครื่องหมายของตัวเลขจะเป็นบวกหรือลบ ตัวเลขจะถูกปัดเศษขึ้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ceiling-precise-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            significance: { name: 'significance', detail: 'พหุคูณที่คุณต้องการปัดเศษไปหา' },
        },
    },
    COMBIN: {
        description: 'ส่งกลับจำนวนวิธีจัดหมู่ที่เป็นไปได้สำหรับจำนวนรายการที่ระบุ',
        abstract: 'ส่งกลับจำนวนวิธีจัดหมู่ที่เป็นไปได้สำหรับจำนวนรายการที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/combin-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนรายการทั้งหมด' },
            numberChosen: { name: 'number_chosen', detail: 'จำนวนรายการในแต่ละวิธีจัดหมู่' },
        },
    },
    COMBINA: {
        description: 'ส่งกลับจำนวนวิธีจัดหมู่ที่เป็นไปได้รวมที่ซ้ำสำหรับจำนวนรายการที่ระบุ',
        abstract: 'ส่งกลับจำนวนวิธีจัดหมู่ที่เป็นไปได้รวมที่ซ้ำสำหรับจำนวนรายการที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/combina-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนรายการทั้งหมด' },
            numberChosen: { name: 'number_chosen', detail: 'จำนวนรายการในแต่ละวิธีจัดหมู่' },
        },
    },
    COS: {
        description: 'ส่งกลับค่าโคไซน์ของตัวเลข',
        abstract: 'ส่งกลับค่าโคไซน์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cos-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าโคไซน์' },
        },
    },
    COSH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกโคไซน์ของตัวเลข',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกโคไซน์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cosh-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงใดๆ ที่คุณต้องการหาค่าไฮเพอร์โบลิกโคไซน์' },
        },
    },
    COT: {
        description: 'ส่งกลับค่าโคแทนเจนต์ของมุม',
        abstract: 'ส่งกลับค่าโคแทนเจนต์ของมุม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cot-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าโคแทนเจนต์' },
        },
    },
    COTH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกโคแทนเจนต์ของตัวเลข',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกโคแทนเจนต์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/coth-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงใดๆ ที่คุณต้องการหาค่าไฮเพอร์โบลิกโคแทนเจนต์' },
        },
    },
    CSC: {
        description: 'ส่งกลับค่าโคซีแคนท์ของมุม',
        abstract: 'ส่งกลับค่าโคซีแคนท์ของมุม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/csc-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าโคซีแคนท์' },
        },
    },
    CSCH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกโคซีแคนท์ของมุม',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกโคซีแคนท์ของมุม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/csch-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าไฮเพอร์โบลิกโคซีแคนท์' },
        },
    },
    DECIMAL: {
        description: 'แปลงข้อความที่แสดงแทนตัวเลขในฐานที่กำหนดให้เป็นเลขฐานสิบ',
        abstract: 'แปลงข้อความที่แสดงแทนตัวเลขในฐานที่กำหนดให้เป็นเลขฐานสิบ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/decimal-function',
            },
        ],
        functionParameter: {
            text: { name: 'text', detail: 'ความยาวของสตริง text ต้องน้อยกว่าหรือเท่ากับ 255 อักขระ' },
            radix: { name: 'radix', detail: 'ฐานเลข (radix) ของตัวเลขที่คุณต้องการแปลง ต้องเป็นจำนวนเต็มที่มากกว่าหรือเท่ากับ 2 และน้อยกว่าหรือเท่ากับ 36' },
        },
    },
    DEGREES: {
        description: 'แปลงมุมเรเดียนเป็นมุมองศา',
        abstract: 'แปลงมุมเรเดียนเป็นมุมองศา',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/degrees-function',
            },
        ],
        functionParameter: {
            angle: { name: 'angle', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการแปลง' },
        },
    },
    EVEN: {
        description: 'ปัดเศษตัวเลขขึ้นเป็นจำนวนเต็มคู่ที่ใกล้ที่สุด',
        abstract: 'ปัดเศษตัวเลขขึ้นเป็นจำนวนเต็มคู่ที่ใกล้ที่สุด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/even-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
        },
    },
    EXP: {
        description: 'ส่งกลับค่า e ยกกำลังจำนวนที่ระบุ',
        abstract: 'ส่งกลับค่า e ยกกำลังจำนวนที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/exp-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'เลขชี้กำลังที่นำไปใช้กับฐาน e' },
        },
    },
    FACT: {
        description: 'ส่งกลับค่าแฟกทอเรียลของตัวเลข',
        abstract: 'ส่งกลับค่าแฟกทอเรียลของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/fact-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าตัวเลขที่ไม่เป็นลบที่คุณต้องการหาค่าแฟกทอเรียล หาก number ไม่ใช่จำนวนเต็ม ทศนิยมจะถูกตัดออก' },
        },
    },
    FACTDOUBLE: {
        description: 'ส่งกลับค่าดับเบิลแฟกทอเรียลของตัวเลข',
        abstract: 'ส่งกลับค่าดับเบิลแฟกทอเรียลของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/factdouble-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าตัวเลขที่ไม่เป็นลบที่คุณต้องการหาค่าดับเบิลแฟกทอเรียล หาก number ไม่ใช่จำนวนเต็ม ทศนิยมจะถูกตัดออก' },
        },
    },
    FLOOR: {
        description: 'ปัดเศษตัวเลขลงเข้าใกล้ศูนย์',
        abstract: 'ปัดเศษตัวเลขลงเข้าใกล้ศูนย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/floor-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            significance: { name: 'significance', detail: 'พหุคูณที่คุณต้องการปัดเศษไปหา' },
        },
    },
    FLOOR_MATH: {
        description: 'ปัดเศษตัวเลขลงเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        abstract: 'ปัดเศษตัวเลขลงเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/floor-math-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            significance: { name: 'significance', detail: 'พหุคูณที่คุณต้องการปัดเศษไปหา' },
            mode: { name: 'mode', detail: 'สำหรับจำนวนลบ ใช้ควบคุมว่าจะปัดเศษ number เข้าใกล้ศูนย์หรือห่างออกจากศูนย์' },
        },
    },
    FLOOR_PRECISE: {
        description: 'ปัดเศษตัวเลขลงเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ ไม่ว่าเครื่องหมายของตัวเลขจะเป็นบวกหรือลบ ตัวเลขจะถูกปัดเศษลง',
        abstract: 'ปัดเศษตัวเลขลงเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/floor-precise-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            significance: { name: 'significance', detail: 'พหุคูณที่คุณต้องการปัดเศษไปหา' },
        },
    },
    GCD: {
        description: 'ส่งกลับตัวหารร่วมมาก',
        abstract: 'ส่งกลับตัวหารร่วมมาก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gcd-function',
            },
        ],
        functionParameter: {
            number1: { name: 'number1', detail: 'ตัวเลขแรกที่ต้องการหาตัวหารร่วมมาก คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนพารามิเตอร์ที่คั่นด้วยจุลภาคได้' },
            number2: { name: 'number2', detail: 'ตัวเลขที่สองที่ต้องการหาตัวหารร่วมมาก สามารถระบุตัวเลขได้สูงสุด 255 ค่าด้วยวิธีนี้' },
        },
    },
    INT: {
        description: 'ปัดเศษจำนวนลงให้เป็นจำนวนเต็มที่ใกล้เคียงที่สุด',
        abstract: 'ปัดเศษจำนวนลงให้เป็นจำนวนเต็มที่ใกล้เคียงที่สุด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/int-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงที่คุณต้องการปัดเศษลงให้เป็นจำนวนเต็ม' },
        },
    },
    ISO_CEILING: {
        description: 'ส่งกลับตัวเลขที่ปัดเศษขึ้นเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        abstract: 'ส่งกลับตัวเลขที่ปัดเศษขึ้นเป็นจำนวนเต็มที่ใกล้ที่สุด หรือเป็นพหุคูณที่ใกล้ที่สุดของค่านัยสำคัญ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/iso-ceiling-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            significance: { name: 'significance', detail: 'พหุคูณที่คุณต้องการปัดเศษไปหา' },
        },
    },
    LCM: {
        description: 'ส่งกลับตัวคูณร่วมน้อย',
        abstract: 'ส่งกลับตัวคูณร่วมน้อย',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/lcm-function',
            },
        ],
        functionParameter: {
            number1: { name: 'number1', detail: 'ตัวเลขแรกที่ต้องการหาตัวคูณร่วมน้อย คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนพารามิเตอร์ที่คั่นด้วยจุลภาคได้' },
            number2: { name: 'number2', detail: 'ตัวเลขที่สองที่ต้องการหาตัวคูณร่วมน้อย สามารถระบุตัวเลขได้สูงสุด 255 ค่าด้วยวิธีนี้' },
        },
    },
    LN: {
        description: 'ส่งกลับค่าลอการิทึมธรรมชาติของตัวเลข',
        abstract: 'ส่งกลับค่าลอการิทึมธรรมชาติของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ln-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงบวกที่คุณต้องการหาค่าลอการิทึมธรรมชาติ' },
        },
    },
    LOG: {
        description: 'ส่งกลับค่าลอการิทึมของตัวเลขตามฐานที่ระบุ',
        abstract: 'ส่งกลับค่าลอการิทึมของตัวเลขตามฐานที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/log-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงบวกที่คุณต้องการหาค่าลอการิทึม' },
            base: { name: 'base', detail: 'ฐานของลอการิทึม หากละเว้นค่า base ระบบจะถือว่าเป็น 10' },
        },
    },
    LOG10: {
        description: 'ส่งกลับค่าลอการิทึมฐาน 10 ของตัวเลข',
        abstract: 'ส่งกลับค่าลอการิทึมฐาน 10 ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/log10-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงบวกที่คุณต้องการหาค่าลอการิทึมฐาน 10' },
        },
    },
    MDETERM: {
        description: 'ส่งกลับค่าเมทริกซ์ดีเทอร์มิแนนต์ของอาร์เรย์',
        abstract: 'ส่งกลับค่าเมทริกซ์ดีเทอร์มิแนนต์ของอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mdeterm-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ตัวเลขที่มีจำนวนแถวและจำนวนคอลัมน์เท่ากัน' },
        },
    },
    MINVERSE: {
        description: 'ส่งกลับเมทริกซ์ผกผันของอาร์เรย์',
        abstract: 'ส่งกลับเมทริกซ์ผกผันของอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/minverse-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ตัวเลขที่มีจำนวนแถวและจำนวนคอลัมน์เท่ากัน' },
        },
    },
    MMULT: {
        description: 'ส่งกลับผลคูณเมทริกซ์ของสองอาร์เรย์',
        abstract: 'ส่งกลับผลคูณเมทริกซ์ของสองอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mmult-function',
            },
        ],
        functionParameter: {
            array1: { name: 'array1', detail: 'อาร์เรย์ที่คุณต้องการคูณ' },
            array2: { name: 'array2', detail: 'อาร์เรย์ที่คุณต้องการคูณ' },
        },
    },
    MOD: {
        description: 'ส่งกลับค่าเศษที่เหลือหลังจาก number ถูกหารด้วย divisor โดยผลลัพธ์จะมีเครื่องหมายเดียวกับ divisor',
        abstract: 'ส่งกลับเศษที่เหลือจากการหาร',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mod-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการหาเศษที่เหลือ' },
            divisor: { name: 'divisor', detail: 'ตัวเลขที่ใช้หาร number' },
        },
    },
    MROUND: {
        description: 'ส่งกลับตัวเลขที่ปัดเศษเป็นพหุคูณที่ต้องการ',
        abstract: 'ส่งกลับตัวเลขที่ปัดเศษเป็นพหุคูณที่ต้องการ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mround-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
            multiple: { name: 'multiple', detail: 'พหุคูณที่คุณต้องการปัดเศษ number ไปหา' },
        },
    },
    MULTINOMIAL: {
        description: 'ส่งกลับพหุนาม (multinomial) ของชุดข้อมูลตัวเลข',
        abstract: 'ส่งกลับพหุนาม (multinomial) ของชุดข้อมูลตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/multinomial-function',
            },
        ],
        functionParameter: {
            number1: { name: 'number1', detail: 'ค่าหรือช่วงแรกที่จะใช้ในการคำนวณ' },
            number2: { name: 'number2', detail: 'ค่าหรือช่วงเพิ่มเติมที่จะใช้ในการคำนวณ' },
        },
    },
    MUNIT: {
        description: 'ส่งกลับเมทริกซ์หน่วยตามมิติที่ระบุ',
        abstract: 'ส่งกลับเมทริกซ์หน่วยตามมิติที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/munit-function',
            },
        ],
        functionParameter: {
            dimension: { name: 'dimension', detail: 'จำนวนเต็มที่ระบุมิติของเมทริกซ์หน่วยที่คุณต้องการให้ส่งกลับ โดยจะส่งกลับเป็นอาร์เรย์และค่ามิติต้องมากกว่าศูนย์' },
        },
    },
    ODD: {
        description: 'ปัดเศษตัวเลขขึ้นเป็นจำนวนเต็มคี่ที่ใกล้ที่สุด',
        abstract: 'ปัดเศษตัวเลขขึ้นเป็นจำนวนเต็มคี่ที่ใกล้ที่สุด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/odd-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ค่าที่คุณต้องการปัดเศษ' },
        },
    },
    PI: {
        description: 'ส่งกลับค่าไพ (pi)',
        abstract: 'ส่งกลับค่าไพ (pi)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/pi-function',
            },
        ],
        functionParameter: {
        },
    },
    POWER: {
        description: 'ส่งกลับค่าผลลัพธ์ของตัวเลขที่ยกกำลัง',
        abstract: 'ส่งกลับค่าผลลัพธ์ของตัวเลขที่ยกกำลัง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/power-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'เลขฐาน สามารถเป็นจำนวนจริงใดๆ' },
            power: { name: 'power', detail: 'เลขชี้กำลังที่นำไปใช้ยกกำลังเลขฐาน' },
        },
    },
    PRODUCT: {
        description: 'คูณตัวเลขทั้งหมดที่กำหนดเป็นอาร์กิวเมนต์และส่งกลับผลคูณ',
        abstract: 'คูณอาร์กิวเมนต์ทั้งหมดเข้าด้วยกัน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/product-function',
            },
        ],
        functionParameter: {
            number1: { name: 'number1', detail: 'ตัวเลขหรือช่วงแรกที่คุณต้องการคูณ' },
            number2: { name: 'number2', detail: 'ตัวเลขหรือช่วงเพิ่มเติมที่คุณต้องการคูณ สูงสุดได้ไม่เกิน 255 อาร์กิวเมนต์' },
        },
    },
    QUOTIENT: {
        description: 'ส่งกลับส่วนจำนวนเต็มของผลหาร',
        abstract: 'ส่งกลับส่วนจำนวนเต็มของผลหาร',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/quotient-function',
            },
        ],
        functionParameter: {
            numerator: { name: 'numerator', detail: 'ตัวตั้ง' },
            denominator: { name: 'denominator', detail: 'ตัวหาร' },
        },
    },
    RADIANS: {
        description: 'แปลงมุมองศาเป็นมุมเรเดียน',
        abstract: 'แปลงมุมองศาเป็นมุมเรเดียน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/radians-function',
            },
        ],
        functionParameter: {
            angle: { name: 'angle', detail: 'มุมในหน่วยองศาที่คุณต้องการแปลง' },
        },
    },
    RAND: {
        description: 'ส่งกลับตัวเลขสุ่มระหว่าง 0 และ 1',
        abstract: 'ส่งกลับตัวเลขสุ่มระหว่าง 0 และ 1',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rand-function',
            },
        ],
        functionParameter: {
        },
    },
    RANDARRAY: {
        description: 'ส่งกลับอาร์เรย์ของตัวเลขสุ่มระหว่าง 0 และ 1 อย่างไรก็ตาม คุณสามารถระบุจำนวนแถวและคอลัมน์ที่จะเติม ค่าต่ำสุดและสูงสุด และเลือกว่าจะส่งกลับเป็นจำนวนเต็มหรือทศนิยมได้',
        abstract: 'ส่งกลับอาร์เรย์ของตัวเลขสุ่มระหว่าง 0 และ 1',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/randarray-function',
            },
        ],
        functionParameter: {
            rows: { name: 'rows', detail: 'จำนวนแถวที่จะส่งกลับ' },
            columns: { name: 'columns', detail: 'จำนวนคอลัมน์ที่จะส่งกลับ' },
            min: { name: 'min', detail: 'จำนวนต่ำสุดที่คุณต้องการให้ส่งกลับ' },
            max: { name: 'max', detail: 'จำนวนสูงสุดที่คุณต้องการให้ส่งกลับ' },
            wholeNumber: { name: 'whole_number', detail: 'ส่งกลับเป็นจำนวนเต็มหรือค่าทศนิยม' },
        },
    },
    RANDBETWEEN: {
        description: 'ส่งกลับตัวเลขสุ่มที่มีค่าระหว่างจำนวนที่คุณระบุ',
        abstract: 'ส่งกลับตัวเลขสุ่มที่มีค่าระหว่างจำนวนที่คุณระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/randbetween-function',
            },
        ],
        functionParameter: {
            bottom: { name: 'bottom', detail: 'จำนวนเต็มที่น้อยที่สุดที่ RANDBETWEEN จะส่งกลับ' },
            top: { name: 'top', detail: 'จำนวนเต็มที่มากที่สุดที่ RANDBETWEEN จะส่งกลับ' },
        },
    },
    ROMAN: {
        description: 'แปลงตัวเลขอารบิกให้เป็นเลขโรมันในรูปแบบข้อความ',
        abstract: 'แปลงตัวเลขอารบิกให้เป็นเลขโรมันในรูปแบบข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/roman-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขอารบิกที่คุณต้องการแปลง' },
            form: { name: 'form', detail: 'ตัวเลขที่ระบุชนิดของตัวเลขโรมันที่คุณต้องการ รูปแบบตัวเลขโรมันมีตั้งแต่แบบคลาสสิก (Classic) ไปจนถึงแบบย่อ (Simplified) โดยจะกระชับมากขึ้นเมื่อค่า form เพิ่มขึ้น' },
        },
    },
    ROUND: {
        description: 'ปัดเศษตัวเลขให้เป็นจำนวนหลักที่ระบุ',
        abstract: 'ปัดเศษตัวเลขให้เป็นจำนวนหลักที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/round-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการปัดเศษ' },
            numDigits: { name: 'num_digits', detail: 'จำนวนหลักที่คุณต้องการปัดเศษอาร์กิวเมนต์ number' },
        },
    },
    ROUNDBANK: {
        description: 'ปัดเศษตัวเลขด้วยวิธีปัดเศษแบบธนาคาร (banker\'s rounding)',
        abstract: 'ปัดเศษตัวเลขด้วยวิธีปัดเศษแบบธนาคาร (banker\'s rounding)',
        links: [
            {
                title: 'คำแนะนำ',
                url: '',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการปัดเศษด้วยวิธีปัดเศษแบบธนาคาร (banker\'s rounding)' },
            numDigits: { name: 'num_digits', detail: 'จำนวนหลักที่คุณต้องการปัดเศษด้วยวิธีปัดเศษแบบธนาคาร (banker\'s rounding)' },
        },
    },
    ROUNDDOWN: {
        description: 'ปัดเศษตัวเลขลงเข้าใกล้ศูนย์',
        abstract: 'ปัดเศษตัวเลขลงเข้าใกล้ศูนย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rounddown-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการปัดเศษ' },
            numDigits: { name: 'num_digits', detail: 'จำนวนหลักที่คุณต้องการปัดเศษอาร์กิวเมนต์ number' },
        },
    },
    ROUNDUP: {
        description: 'ปัดเศษตัวเลขขึ้นห่างออกจากศูนย์',
        abstract: 'ปัดเศษตัวเลขขึ้นห่างออกจากศูนย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/roundup-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการปัดเศษ' },
            numDigits: { name: 'num_digits', detail: 'จำนวนหลักที่คุณต้องการปัดเศษอาร์กิวเมนต์ number' },
        },
    },
    SEC: {
        description: 'ส่งกลับค่าซีแคนท์ของมุม',
        abstract: 'ส่งกลับค่าซีแคนท์ของมุม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sec-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าซีแคนท์' },
        },
    },
    SECH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกซีแคนท์ของมุม',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกซีแคนท์ของมุม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sech-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าไฮเพอร์โบลิกซีแคนท์' },
        },
    },
    SERIESSUM: {
        description: 'ส่งกลับผลรวมของอนุกรมกำลังตามสูตร',
        abstract: 'ส่งกลับผลรวมของอนุกรมกำลังตามสูตร',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/seriessum-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าป้อนเข้าสำหรับอนุกรมกำลัง' },
            n: { name: 'n', detail: 'เลขชี้กำลังเริ่มต้นที่คุณต้องการยกกำลังให้ค่า x' },
            m: { name: 'm', detail: 'ค่าที่เพิ่มให้กับ n ในแต่ละพจน์ของอนุกรม' },
            coefficients: { name: 'coefficients', detail: 'ชุดค่าสัมประสิทธิ์ที่นำไปคูณกับกำลังที่เพิ่มขึ้นต่อเนื่องของ x' },
        },
    },
    SEQUENCE: {
        description: 'สร้างรายการตัวเลขต่อเนื่องในอาร์เรย์ เช่น 1, 2, 3, 4',
        abstract: 'สร้างรายการตัวเลขต่อเนื่องในอาร์เรย์ เช่น 1, 2, 3, 4',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sequence-function',
            },
        ],
        functionParameter: {
            rows: { name: 'rows', detail: 'จำนวนแถวที่จะส่งกลับ' },
            columns: { name: 'columns', detail: 'จำนวนคอลัมน์ที่จะส่งกลับ' },
            start: { name: 'start', detail: 'ตัวเลขตัวแรกในลำดับ' },
            step: { name: 'step', detail: 'จำนวนที่จะเพิ่มให้แต่ละค่าถัดไปในอาร์เรย์' },
        },
    },
    SIGN: {
        description: 'ส่งกลับเครื่องหมายของตัวเลข',
        abstract: 'ส่งกลับเครื่องหมายของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sign-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงใดๆ' },
        },
    },
    SIN: {
        description: 'ส่งกลับค่าไซน์ของมุมที่ระบุ',
        abstract: 'ส่งกลับค่าไซน์ของมุมที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sin-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าไซน์' },
        },
    },
    SINH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกไซน์ของตัวเลข',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกไซน์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sinh-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงใดๆ' },
        },
    },
    SQRT: {
        description: 'ส่งกลับค่ารากที่สองที่เป็นบวก',
        abstract: 'ส่งกลับค่ารากที่สองที่เป็นบวก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sqrt-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการหาค่ารากที่สอง' },
        },
    },
    SQRTPI: {
        description: 'ส่งกลับค่ารากที่สองของ (number * pi)',
        abstract: 'ส่งกลับค่ารากที่สองของ (number * pi)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sqrtpi-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนที่นำไปคูณกับ pi' },
        },
    },
    SUBTOTAL: {
        description: 'ส่งกลับค่าผลรวมย่อยในรายการหรือฐานข้อมูล',
        abstract: 'ส่งกลับค่าผลรวมย่อยในรายการหรือฐานข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/subtotal-function',
            },
        ],
        functionParameter: {
            functionNum: { name: 'function_num', detail: 'ตัวเลข 1-11 หรือ 101-111 ที่ระบุฟังก์ชันที่จะใช้สำหรับผลรวมย่อย โดย 1-11 จะรวมแถวที่ถูกซ่อนด้วยตนเอง ส่วน 101-111 จะไม่รวมแถวเหล่านั้น และเซลล์ที่ถูกกรองออกจะไม่ถูกรวมเสมอ' },
            ref1: { name: 'ref1', detail: 'ช่วงที่มีชื่อหรือการอ้างอิงแรกที่คุณต้องการทำผลรวมย่อย' },
            ref2: { name: 'ref2', detail: 'ช่วงที่มีชื่อหรือการอ้างอิงลำดับที่ 2 ถึง 254 ที่คุณต้องการทำผลรวมย่อย' },
        },
    },
    SUM: {
        description: 'คุณสามารถบวกค่าแต่ละรายการ การอ้างอิงเซลล์ ช่วงเซลล์ หรือใช้ผสมกันทั้งสามแบบได้',
        abstract: 'บวกอาร์กิวเมนต์ทั้งหมดเข้าด้วยกัน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sum-function',
            },
        ],
        functionParameter: {
            number1: { name: 'Number 1', detail: 'ตัวเลขแรกที่คุณต้องการบวก ตัวเลขอาจเป็นค่าอย่าง 4 การอ้างอิงเซลล์อย่าง B6 หรือช่วงเซลล์อย่าง B2:B8' },
            number2: { name: 'Number 2', detail: 'ตัวเลขที่สองที่คุณต้องการบวก คุณสามารถระบุตัวเลขได้สูงสุด 255 ค่าด้วยวิธีนี้' },
        },
    },
    SUMIF: {
        description: 'หาผลรวมของค่าในช่วงที่ตรงกับเงื่อนไขที่คุณระบุ',
        abstract: 'บวกเซลล์ที่ตรงกับเงื่อนไขที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sumif-function',
            },
        ],
        functionParameter: {
            range: { name: 'range', detail: 'ช่วงของเซลล์ที่คุณต้องการประเมินตามเกณฑ์' },
            criteria: { name: 'criteria', detail: 'เกณฑ์ในรูปแบบตัวเลข นิพจน์ การอ้างอิงเซลล์ ข้อความ หรือฟังก์ชันที่ใช้กำหนดว่าจะบวกเซลล์ใด สามารถใช้อักขระแทนได้ ได้แก่ เครื่องหมายคำถาม (?) แทนอักขระใดก็ได้หนึ่งตัว และเครื่องหมายดอกจัน (*) แทนลำดับอักขระใดๆ หากต้องการค้นหาเครื่องหมายคำถามหรือดอกจันจริง ให้พิมพ์เครื่องหมายตัวหนอน (~) นำหน้าอักขระนั้น' },
            sumRange: { name: 'sum_range', detail: 'เซลล์จริงที่ต้องการนำมาบวก หากคุณต้องการบวกเซลล์อื่นนอกเหนือจากที่ระบุในอาร์กิวเมนต์ range ถ้าละเว้น sum_range ไว้ Excel จะบวกเซลล์ที่ระบุในอาร์กิวเมนต์ range (เซลล์เดียวกับที่นำเกณฑ์ไปใช้)' },
        },
    },
    SUMIFS: {
        description: 'บวกอาร์กิวเมนต์ทั้งหมดที่ตรงกับหลายเงื่อนไข',
        abstract: 'บวกอาร์กิวเมนต์ทั้งหมดที่ตรงกับหลายเงื่อนไข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sumifs-function',
            },
        ],
        functionParameter: {
            sumRange: { name: 'sum_range', detail: 'ช่วงของเซลล์ที่จะหาผลรวม' },
            criteriaRange1: { name: 'criteria_range1', detail: 'ช่วงที่ถูกทดสอบโดยใช้ criteria1 โดย criteria_range1 และ criteria1 จะสร้างคู่การค้นหาสำหรับค้นหาเกณฑ์ที่ระบุในหนึ่งช่วง เมื่อพบรายการในช่วงนั้น ค่าที่สอดคล้องกันใน sum_range จะถูกนำมาบวก' },
            criteria1: { name: 'criteria1', detail: 'เกณฑ์ที่กำหนดว่าจะบวกเซลล์ใดใน criteria_range1 ตัวอย่างเช่น สามารถป้อนเกณฑ์เป็น 32, ">32", B4, "apples" หรือ "32"' },
            criteriaRange2: { name: 'criteriaRange2', detail: 'ช่วงเพิ่มเติม คุณสามารถป้อนได้สูงสุด 127 คู่ช่วง' },
            criteria2: { name: 'criteria2', detail: 'เกณฑ์ที่เกี่ยวข้องเพิ่มเติม คุณสามารถป้อนได้สูงสุด 127 คู่เกณฑ์' },
        },
    },
    SUMPRODUCT: {
        description: 'ส่งกลับผลรวมของผลคูณขององค์ประกอบในอาร์เรย์ที่สอดคล้องกัน',
        abstract: 'ส่งกลับผลรวมของผลคูณขององค์ประกอบในอาร์เรย์ที่สอดคล้องกัน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sumproduct-function',
            },
        ],
        functionParameter: {
            array1: { name: 'array', detail: 'อาร์กิวเมนต์อาร์เรย์แรกที่คุณต้องการคูณองค์ประกอบแล้วนำมาบวกกัน' },
            array2: { name: 'array', detail: 'อาร์กิวเมนต์อาร์เรย์ลำดับที่ 2 ถึง 255 ที่คุณต้องการคูณองค์ประกอบแล้วนำมาบวกกัน' },
        },
    },
    SUMSQ: {
        description: 'ส่งกลับผลรวมของกำลังสองของอาร์กิวเมนต์',
        abstract: 'ส่งกลับผลรวมของกำลังสองของอาร์กิวเมนต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sumsq-function',
            },
        ],
        functionParameter: {
            number1: { name: 'number1', detail: 'ตัวเลขแรกที่ต้องการยกกำลังสองและหาผลรวม คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนพารามิเตอร์ที่คั่นด้วยจุลภาคได้' },
            number2: { name: 'number2', detail: 'ตัวเลขที่สองที่ต้องการยกกำลังสองและนำมาบวก สามารถระบุตัวเลขได้สูงสุด 255 ค่าด้วยวิธีนี้' },
        },
    },
    SUMX2MY2: {
        description: 'ส่งกลับผลรวมของผลต่างระหว่างกำลังสองของค่าที่สอดคล้องกันในสองอาร์เรย์',
        abstract: 'ส่งกลับผลรวมของผลต่างระหว่างกำลังสองของค่าที่สอดคล้องกันในสองอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sumx2my2-function',
            },
        ],
        functionParameter: {
            arrayX: { name: 'array_x', detail: 'อาร์เรย์หรือช่วงแรกของค่า' },
            arrayY: { name: 'array_y', detail: 'อาร์เรย์หรือช่วงที่สองของค่า' },
        },
    },
    SUMX2PY2: {
        description: 'ส่งกลับผลรวมของผลบวกระหว่างกำลังสองของค่าที่สอดคล้องกันในสองอาร์เรย์',
        abstract: 'ส่งกลับผลรวมของผลบวกระหว่างกำลังสองของค่าที่สอดคล้องกันในสองอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sumx2py2-function',
            },
        ],
        functionParameter: {
            arrayX: { name: 'array_x', detail: 'อาร์เรย์หรือช่วงแรกของค่า' },
            arrayY: { name: 'array_y', detail: 'อาร์เรย์หรือช่วงที่สองของค่า' },
        },
    },
    SUMXMY2: {
        description: 'ส่งกลับผลรวมของกำลังสองของผลต่างระหว่างค่าที่สอดคล้องกันในสองอาร์เรย์',
        abstract: 'ส่งกลับผลรวมของกำลังสองของผลต่างระหว่างค่าที่สอดคล้องกันในสองอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sumxmy2-function',
            },
        ],
        functionParameter: {
            arrayX: { name: 'array_x', detail: 'อาร์เรย์หรือช่วงแรกของค่า' },
            arrayY: { name: 'array_y', detail: 'อาร์เรย์หรือช่วงที่สองของค่า' },
        },
    },
    TAN: {
        description: 'ส่งกลับค่าแทนเจนต์ของตัวเลข',
        abstract: 'ส่งกลับค่าแทนเจนต์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/tan-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'มุมในหน่วยเรเดียนที่คุณต้องการหาค่าแทนเจนต์' },
        },
    },
    TANH: {
        description: 'ส่งกลับค่าไฮเพอร์โบลิกแทนเจนต์ของตัวเลข',
        abstract: 'ส่งกลับค่าไฮเพอร์โบลิกแทนเจนต์ของตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/tanh-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'จำนวนจริงใดๆ' },
        },
    },
    TRUNC: {
        description: 'ตัดทศนิยมของตัวเลขให้เป็นจำนวนเต็ม',
        abstract: 'ตัดทศนิยมของตัวเลขให้เป็นจำนวนเต็ม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/trunc-function',
            },
        ],
        functionParameter: {
            number: { name: 'number', detail: 'ตัวเลขที่คุณต้องการตัดทศนิยมออก' },
            numDigits: { name: 'num_digits', detail: 'ตัวเลขที่ระบุความละเอียดของการตัดทศนิยม ค่าเริ่มต้นของ num_digits คือ 0 (ศูนย์)' },
        },
    },
};

export default locale;
