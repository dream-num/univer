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
    ENCODEURL: {
        description: 'ฟังก์ชัน ENCODEURL ส่งกลับสตริงที่เข้ารหัสด้วย URL โดยแทนที่อักขระที่ไม่ใช่ตัวอักษรและตัวเลขบางตัวด้วยเครื่องหมายเปอร์เซ็นต์ (%) และเลขฐานสิบหก',
        abstract: 'ฟังก์ชัน ENCODEURL ส่งกลับสตริงที่เข้ารหัสด้วย URL โดยแทนที่อักขระที่ไม่ใช่ตัวอักษรและตัวเลขบางตัวด้วยเครื่องหมายเปอร์เซ็นต์ (%) และเลขฐานสิบหก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/encodeurl-function',
            },
        ],
        functionParameter: {
            text: { name: 'ข้อความ', detail: 'สตริงที่จะเข้ารหัสด้วย URL' },
        },
    },
    FILTERXML: {
        description: 'ฟังก์ชัน FILTERXML ส่งกลับข้อมูลเฉพาะจากเนื้อหา XML โดยใช้ xpath ที่ระบุ',
        abstract: 'ฟังก์ชัน FILTERXML ส่งกลับข้อมูลเฉพาะจากเนื้อหา XML โดยใช้ xpath ที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/filterxml-function',
            },
        ],
        functionParameter: {
            xml: { name: 'xml', detail: 'สตริงในรูปแบบ XML ที่ถูกต้อง' },
            xpath: { name: 'xpath', detail: 'สตริงในรูปแบบ XPath มาตรฐาน' },
        },
    },
    WEBSERVICE: {
        description: 'ฟังก์ชัน WEBSERVICE ส่งกลับข้อมูลจากบริการเว็บบนอินเทอร์เน็ตหรืออินทราเน็ต',
        abstract: 'ฟังก์ชัน WEBSERVICE ส่งกลับข้อมูลจากบริการเว็บบนอินเทอร์เน็ตหรืออินทราเน็ต',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/webservice-function',
            },
        ],
        functionParameter: {
            url: { name: 'url', detail: 'URL ของบริการเว็บ' },
        },
    },
};

export default locale;
