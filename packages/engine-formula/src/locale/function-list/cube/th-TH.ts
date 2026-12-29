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
    CUBEKPIMEMBER: {
        description: 'ส่งกลับคุณสมบัติของตัวชี้วัดผลการดำเนินงานหลัก (KPI) และแสดงชื่อ KPI ในเซลล์ โดย KPI คือหน่วยวัดที่สามารถระบุเป็นตัวเลขได้ เช่น กำไรขั้นต้นรายเดือน หรืออัตราการลาออกของพนักงานรายไตรมาส ซึ่งใช้สำหรับติดตามผลการดำเนินงานขององค์กร',
        abstract: 'ส่งกลับคุณสมบัติของตัวชี้วัดผลการดำเนินงานหลัก (KPI) และแสดงชื่อ KPI ในเซลล์ โดย KPI คือหน่วยวัดที่สามารถระบุเป็นตัวเลขได้ เช่น กำไรขั้นต้นรายเดือน หรืออัตราการลาออกของพนักงานรายไตรมาส ซึ่งใช้สำหรับติดตามผลการดำเนินงานขององค์กร',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cubekpimember-function',
            },
        ],
        functionParameter: {
            connection: { name: 'Connection', detail: 'จำเป็น. สตริงข้อความระบุชื่อการเชื่อมต่อไปยังคิวบ์' },
            kpiName: { name: 'Kpi_name', detail: 'จำเป็น. สตริงข้อความระบุชื่อ KPI ในคิวบ์' },
            kpiProperty: { name: 'Kpi_property', detail: 'จำเป็น. องค์ประกอบของ KPI ที่ต้องการส่งกลับ ซึ่งสามารถเป็นค่าใดค่าหนึ่งต่อไปนี้:' },
            caption: { name: 'Caption', detail: 'ไม่บังคับ. สตริงข้อความอื่นที่จะแสดงในเซลล์แทน kpi_name และ kpi_property' },
        },
    },
    CUBEMEMBER: {
        description: 'ส่งกลับสมาชิกหรือทูเปิล (tuple) จากคิวบ์ ใช้เพื่อตรวจสอบว่าสมาชิกหรือทูเปิลนั้นมีอยู่จริงในคิวบ์',
        abstract: 'ส่งกลับสมาชิกหรือทูเปิล (tuple) จากคิวบ์ ใช้เพื่อตรวจสอบว่าสมาชิกหรือทูเปิลนั้นมีอยู่จริงในคิวบ์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cubemember-function',
            },
        ],
        functionParameter: {
            connection: { name: 'Connection', detail: 'จำเป็น. สตริงข้อความระบุชื่อการเชื่อมต่อไปยังคิวบ์' },
            memberExpression: { name: 'Member_expression', detail: 'จำเป็น. สตริงข้อความของนิพจน์หลายมิติ (MDX) ที่ประเมินผลได้เป็นสมาชิกที่เฉพาะเจาะจงในคิวบ์ หรือ member_expression สามารถเป็นทูเปิลที่ระบุเป็นช่วงเซลล์หรือค่าคงที่อาร์เรย์ก็ได้' },
            caption: { name: 'Caption', detail: 'ไม่บังคับ. สตริงข้อความที่จะแสดงในเซลล์แทนคำอธิบายภาพ (caption) จากคิวบ์ หากมีการกำหนดไว้ เมื่อส่งกลับเป็นทูเปิล จะใช้คำอธิบายภาพของสมาชิกสุดท้ายในทูเปิล' },
        },
    },
    CUBEMEMBERPROPERTY: {
        description: 'ฟังก์ชัน CUBEMEMBERPROPERTY ซึ่งเป็นหนึ่งในฟังก์ชันคิวบ์ใน Excel จะส่งกลับค่าคุณสมบัติของสมาชิกจากคิวบ์ ใช้เพื่อตรวจสอบว่าชื่อสมาชิกมีอยู่จริงภายในคิวบ์ และส่งกลับคุณสมบัติที่ระบุสำหรับสมาชิกนี้',
        abstract: 'ฟังก์ชัน CUBEMEMBERPROPERTY ซึ่งเป็นหนึ่งในฟังก์ชันคิวบ์ใน Excel จะส่งกลับค่าคุณสมบัติของสมาชิกจากคิวบ์ ใช้เพื่อตรวจสอบว่าชื่อสมาชิกมีอยู่จริงภายในคิวบ์ และส่งกลับคุณสมบัติที่ระบุสำหรับสมาชิกนี้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cubememberproperty-function',
            },
        ],
        functionParameter: {
            connection: { name: 'Connection', detail: 'จำเป็น. สตริงข้อความระบุชื่อการเชื่อมต่อไปยังคิวบ์' },
            memberExpression: { name: 'Member_expression', detail: 'จำเป็น. สตริงข้อความของนิพจน์หลายมิติ (MDX) ของสมาชิกภายในคิวบ์' },
            property: { name: 'Property', detail: 'จำเป็น. สตริงข้อความระบุชื่อคุณสมบัติที่ต้องการส่งกลับ หรือการอ้างอิงไปยังเซลล์ที่มีชื่อคุณสมบัตินั้น' },
        },
    },
    CUBERANKEDMEMBER: {
        description: 'ส่งกลับสมาชิกอันดับที่ n หรือสมาชิกตามอันดับในชุด ใช้เพื่อส่งกลับองค์ประกอบหนึ่งรายการหรือมากกว่าในชุด เช่น พนักงานขายยอดเยี่ยม หรือนักเรียน 10 อันดับแรก',
        abstract: 'ส่งกลับสมาชิกอันดับที่ n หรือสมาชิกตามอันดับในชุด ใช้เพื่อส่งกลับองค์ประกอบหนึ่งรายการหรือมากกว่าในชุด เช่น พนักงานขายยอดเยี่ยม หรือนักเรียน 10 อันดับแรก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cuberankedmember-function',
            },
        ],
        functionParameter: {
            connection: { name: 'Connection', detail: 'จำเป็น. สตริงข้อความระบุชื่อการเชื่อมต่อไปยังคิวบ์' },
            setExpression: { name: 'Set_expression', detail: 'จำเป็น. สตริงข้อความของนิพจน์สำหรับชุด เช่น "{[Item1].children}" โดย set_expression สามารถเป็นฟังก์ชัน CUBESET หรือการอ้างอิงไปยังเซลล์ที่มีฟังก์ชัน CUBESET ได้เช่นกัน' },
            rank: { name: 'Rank', detail: 'จำเป็น. ค่าจำนวนเต็มที่ระบุอันดับของค่าสูงสุดที่ต้องการส่งกลับ หาก rank เท่ากับ 1 จะส่งกลับค่าสูงสุด หาก rank เท่ากับ 2 จะส่งกลับค่ารองลงมา และเป็นเช่นนี้ต่อไป หากต้องการส่งกลับ 5 อันดับแรก ให้ใช้ CUBERANKEDMEMBER ห้าครั้ง โดยระบุค่า rank ที่ต่างกันตั้งแต่ 1 ถึง 5 ในแต่ละครั้ง' },
            caption: { name: 'Caption', detail: 'ไม่บังคับ. สตริงข้อความที่จะแสดงในเซลล์แทนคำอธิบายภาพ (caption) จากคิวบ์ หากมีการกำหนดไว้' },
        },
    },
    CUBESET: {
        description: 'กำหนดชุดจากการคำนวณของสมาชิกหรือทูเปิล (tuple) โดยการส่งนิพจน์ของชุดไปยังคิวบ์บนเซิร์ฟเวอร์ ซึ่งจะสร้างชุด แล้วส่งกลับชุดนั้นไปยัง Microsoft Excel',
        abstract: 'กำหนดชุดจากการคำนวณของสมาชิกหรือทูเปิล (tuple) โดยการส่งนิพจน์ของชุดไปยังคิวบ์บนเซิร์ฟเวอร์ ซึ่งจะสร้างชุด แล้วส่งกลับชุดนั้นไปยัง Microsoft Excel',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cubeset-function',
            },
        ],
        functionParameter: {
            connection: { name: 'Connection', detail: 'จำเป็น. สตริงข้อความระบุชื่อการเชื่อมต่อไปยังคิวบ์' },
            setExpression: { name: 'Set_expression', detail: 'จำเป็น. สตริงข้อความของนิพจน์สำหรับชุดที่ให้ผลลัพธ์เป็นชุดของสมาชิกหรือทูเปิล โดย set_expression สามารถเป็นการอ้างอิงเซลล์ไปยังช่วง Excel ที่มีสมาชิก ทูเปิล หรือชุดอย่างน้อยหนึ่งรายการรวมอยู่ในชุดได้เช่นกัน' },
            caption: { name: 'Caption', detail: 'ไม่บังคับ. สตริงข้อความที่จะแสดงในเซลล์แทนคำอธิบายภาพ (caption) จากคิวบ์ หากมีการกำหนดไว้' },
            sortOrder: { name: 'Sort_order', detail: 'ไม่บังคับ. ชนิดของลำดับการจัดเรียงที่ต้องการดำเนินการ (ถ้ามี) ซึ่งสามารถเป็นค่าใดค่าหนึ่งต่อไปนี้:' },
            sortBy: { name: 'Sort_by', detail: 'ไม่บังคับ. สตริงข้อความระบุค่าที่จะใช้เรียงลำดับตาม ตัวอย่างเช่น หากต้องการหาเมืองที่มียอดขายสูงสุด set_expression จะเป็นชุดของเมือง และ sort_by จะเป็นตัววัดยอดขาย หรือหากต้องการหาเมืองที่มีประชากรมากที่สุด set_expression จะเป็นชุดของเมือง และ sort_by จะเป็นตัววัดประชากร หาก sort_order จำเป็นต้องใช้ sort_by และละเว้น sort_by ไว้ CUBESET จะส่งกลับข้อผิดพลาด #VALUE!' },
        },
    },
    CUBESETCOUNT: {
        description: 'ส่งกลับจำนวนรายการในชุด',
        abstract: 'ส่งกลับจำนวนรายการในชุด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cubesetcount-function',
            },
        ],
        functionParameter: {
            set: { name: 'Set', detail: 'จำเป็น. สตริงข้อความของนิพจน์ Microsoft Excel ที่ประเมินผลเป็นชุดที่กำหนดโดยฟังก์ชัน CUBESET โดย set สามารถเป็นฟังก์ชัน CUBESET หรือการอ้างอิงไปยังเซลล์ที่มีฟังก์ชัน CUBESET ได้เช่นกัน' },
        },
    },
    CUBEVALUE: {
        description: 'ส่งกลับค่าการรวมจากคิวบ์',
        abstract: 'ส่งกลับค่าการรวมจากคิวบ์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cubevalue-function',
            },
        ],
        functionParameter: {
            connection: { name: 'Connection', detail: 'จำเป็น. สตริงข้อความระบุชื่อการเชื่อมต่อไปยังคิวบ์' },
            memberExpression: { name: 'Member_expression', detail: 'ไม่บังคับ. สตริงข้อความของนิพจน์หลายมิติ (MDX) ที่ประเมินผลเป็นสมาชิกหรือทูเปิลภายในคิวบ์ หรือ member_expression สามารถเป็นชุดที่กำหนดด้วยฟังก์ชัน CUBESET ได้ ใช้ member_expression เป็นตัวแบ่งส่วนข้อมูล (slicer) เพื่อกำหนดส่วนของคิวบ์ที่จะส่งกลับค่าการรวม หากไม่ได้ระบุตัววัด (measure) ใน member_expression ระบบจะใช้ตัววัดเริ่มต้นของคิวบ์นั้น' },
        },
    },
};

export default locale;
