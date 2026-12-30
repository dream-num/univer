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
    AVEDEV: {
        description: 'ส่งกลับค่าเฉลี่ยของส่วนเบี่ยงเบนสัมบูรณ์ของจุดข้อมูลจากค่าเฉลี่ยข้อมูลทั้งหมด',
        abstract: 'ส่งกลับค่าเฉลี่ยของส่วนเบี่ยงเบนสัมบูรณ์ของจุดข้อมูลจากค่าเฉลี่ยข้อมูลทั้งหมด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/avedev-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าเฉลี่ยของส่วนเบี่ยงเบนสัมบูรณ์' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าเฉลี่ยของส่วนเบี่ยงเบนสัมบูรณ์ สูงสุด 255 ค่า' },
        },
    },
    AVERAGE: {
        description: 'ส่งกลับค่าเฉลี่ย (ค่าเฉลี่ยเลขคณิต) ของอาร์กิวเมนต์',
        abstract: 'ส่งกลับค่าเฉลี่ยของอาร์กิวเมนต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/average-function',
            },
        ],
        functionParameter: {
            number1: {
                name: 'จำนวน1',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าเฉลี่ย',
            },
            number2: {
                name: 'จำนวน2',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าเฉลี่ย สูงสุด 255 ค่า',
            },
        },
    },
    AVERAGE_WEIGHTED: {
        description: 'ฟังก์ชัน AVERAGE.WEIGHTED คำนวณค่าเฉลี่ยถ่วงน้ำหนักของชุดข้อมูล โดยกำหนดค่าและน้ำหนักที่สอดคล้องกัน',
        abstract: 'ฟังก์ชัน AVERAGE.WEIGHTED คำนวณค่าเฉลี่ยถ่วงน้ำหนักของชุดข้อมูล โดยกำหนดค่าและน้ำหนักที่สอดคล้องกัน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/9084098?hl=th',
            },
        ],
        functionParameter: {
            values: { name: 'ค่า', detail: 'ค่าที่ต้องการหาค่าเฉลี่ย สามารถอ้างอิงช่วงเซลล์หรือระบุค่าโดยตรงก็ได้' },
            weights: { name: 'น้ำหนัก', detail: 'รายการน้ำหนักที่สอดคล้องกันที่จะนำมาใช้ สามารถอ้างอิงช่วงเซลล์หรือระบุน้ำหนักโดยตรงก็ได้ น้ำหนักต้องไม่เป็นค่าลบ แต่อาจเป็นศูนย์ได้ และต้องมีน้ำหนักอย่างน้อยหนึ่งค่าที่เป็นบวก หากใช้ช่วงเซลล์ ช่วงนั้นต้องมีจำนวนแถวและคอลัมน์เท่ากับช่วงของค่า' },
            additionalValues: { name: 'ค่าเพิ่มเติม', detail: 'ค่าเพิ่มเติมที่ต้องการหาค่าเฉลี่ย ค่าเพิ่มเติมเป็นอาร์กิวเมนต์ไม่บังคับ' },
            additionalWeights: { name: 'น้ำหนักเพิ่มเติม', detail: 'น้ำหนักเพิ่มเติมที่จะนำมาใช้ น้ำหนักเพิ่มเติมเป็นอาร์กิวเมนต์ไม่บังคับ แต่ค่าเพิ่มเติมแต่ละค่าต้องตามด้วยน้ำหนักเพิ่มเติมหนึ่งค่าพอดี' },
        },
    },
    AVERAGEA: {
        description: 'ส่งกลับค่าเฉลี่ยของอาร์กิวเมนต์ รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        abstract: 'ส่งกลับค่าเฉลี่ยของอาร์กิวเมนต์ รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/averagea-function',
            },
        ],
        functionParameter: {
            value1: {
                name: 'ค่า1',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าเฉลี่ย',
            },
            value2: {
                name: 'ค่า2',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าเฉลี่ย สูงสุด 255 ค่า',
            },
        },
    },
    AVERAGEIF: {
        description: 'ส่งกลับค่าเฉลี่ย (ค่าเฉลี่ยเลขคณิต) ของเซลล์ทั้งหมดในช่วงที่ตรงตามเกณฑ์ที่กำหนด',
        abstract: 'ส่งกลับค่าเฉลี่ย (ค่าเฉลี่ยเลขคณิต) ของเซลล์ทั้งหมดในช่วงที่ตรงตามเกณฑ์ที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/averageif-function',
            },
        ],
        functionParameter: {
            range: { name: 'ช่วง', detail: 'เซลล์หนึ่งเซลล์หรือหลายเซลล์ที่ต้องการหาค่าเฉลี่ย รวมถึงตัวเลข หรือชื่อ อาร์เรย์ หรือการอ้างอิงที่มีตัวเลข' },
            criteria: { name: 'เกณฑ์', detail: 'เกณฑ์ในรูปแบบตัวเลข นิพจน์ การอ้างอิงเซลล์ หรือข้อความที่กำหนดว่าจะนำเซลล์ใดมาหาค่าเฉลี่ย ตัวอย่างเช่น สามารถระบุเกณฑ์เป็น 32, "32", ">32", "แอปเปิล" หรือ B4' },
            averageRange: { name: 'ช่วงค่าเฉลี่ย', detail: 'ชุดเซลล์จริงที่ต้องการหาค่าเฉลี่ย หากละเว้นจะใช้ช่วงแรกแทน' },
        },
    },
    AVERAGEIFS: {
        description: 'ส่งกลับค่าเฉลี่ย (ค่าเฉลี่ยเลขคณิต) ของเซลล์ทั้งหมดที่ตรงตามหลายเกณฑ์',
        abstract: 'ส่งกลับค่าเฉลี่ย (ค่าเฉลี่ยเลขคณิต) ของเซลล์ทั้งหมดที่ตรงตามหลายเกณฑ์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/averageifs-function',
            },
        ],
        functionParameter: {
            averageRange: { name: 'ช่วงค่าเฉลี่ย', detail: 'เซลล์หนึ่งเซลล์หรือหลายเซลล์ที่ต้องการหาค่าเฉลี่ย รวมถึงตัวเลข หรือชื่อ อาร์เรย์ หรือการอ้างอิงที่มีตัวเลข' },
            criteriaRange1: { name: 'ช่วงเกณฑ์1', detail: 'ชุดเซลล์ที่ต้องการประเมินด้วยเกณฑ์ที่ระบุ' },
            criteria1: { name: 'เกณฑ์1', detail: 'ใช้กำหนดเซลล์ที่จะนำมาคำนวณค่าเฉลี่ย ตัวอย่างเช่น สามารถระบุเกณฑ์เป็น 32, "32", ">32", "แอปเปิล" หรือ B4' },
            criteriaRange2: { name: 'ช่วงเกณฑ์2', detail: 'ช่วงเพิ่มเติม สามารถป้อนได้สูงสุด 127 ช่วง' },
            criteria2: { name: 'เกณฑ์2', detail: 'เกณฑ์เพิ่มเติมที่เกี่ยวข้อง สามารถป้อนได้สูงสุด 127 เกณฑ์' },
        },
    },
    BETA_DIST: {
        description: 'ส่งกลับฟังก์ชันการแจกแจงสะสมแบบเบต้า',
        abstract: 'ส่งกลับฟังก์ชันการแจกแจงสะสมแบบเบต้า',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/beta-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าระหว่าง A และ B ที่ใช้หาค่าฟังก์ชัน' },
            alpha: { name: 'แอลฟา', detail: 'พารามิเตอร์ของการแจกแจง' },
            beta: { name: 'เบต้า', detail: 'พารามิเตอร์ของการแจกแจง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน BETA.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
            A: { name: 'A', detail: 'ขอบล่างของช่วงค่า x' },
            B: { name: 'B', detail: 'ขอบบนของช่วงค่า x' },
        },
    },
    BETA_INV: {
        description: 'ส่งกลับค่าผกผันของฟังก์ชันการแจกแจงสะสมสำหรับการแจกแจงแบบเบต้าที่ระบุ',
        abstract: 'ส่งกลับค่าผกผันของฟังก์ชันการแจกแจงสะสมสำหรับการแจกแจงแบบเบต้าที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/beta-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงแบบเบต้า' },
            alpha: { name: 'แอลฟา', detail: 'พารามิเตอร์ของการแจกแจง' },
            beta: { name: 'เบต้า', detail: 'พารามิเตอร์ของการแจกแจง' },
            A: { name: 'A', detail: 'ขอบล่างของช่วงค่า x' },
            B: { name: 'B', detail: 'ขอบบนของช่วงค่า x' },
        },
    },
    BINOM_DIST: {
        description: 'ส่งกลับความน่าจะเป็นของการแจกแจงแบบทวินามสำหรับแต่ละชุดของผลการทดลอง',
        abstract: 'ส่งกลับความน่าจะเป็นของการแจกแจงแบบทวินามสำหรับแต่ละชุดของผลการทดลอง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/binom-dist-function',
            },
        ],
        functionParameter: {
            numberS: { name: 'จำนวนสำเร็จ', detail: 'จำนวนครั้งของความสำเร็จในการทดลอง' },
            trials: { name: 'จำนวนครั้งที่ทดลอง', detail: 'จำนวนครั้งของการทดลองที่เป็นอิสระต่อกัน' },
            probabilityS: { name: 'ความน่าจะเป็นสำเร็จ', detail: 'ความน่าจะเป็นที่จะได้รับความสำเร็จในการทดลองแต่ละครั้ง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน BINOM.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันมวลความน่าจะเป็น' },
        },
    },
    BINOM_DIST_RANGE: {
        description: 'ส่งกลับความน่าจะเป็นของผลการทดลองโดยใช้การแจกแจงแบบทวินาม',
        abstract: 'ส่งกลับความน่าจะเป็นของผลการทดลองโดยใช้การแจกแจงแบบทวินาม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/binom-dist-range-function',
            },
        ],
        functionParameter: {
            trials: { name: 'จำนวนครั้งที่ทดลอง', detail: 'จำนวนครั้งของการทดลองที่เป็นอิสระต่อกัน' },
            probabilityS: { name: 'ความน่าจะเป็นสำเร็จ', detail: 'ความน่าจะเป็นที่จะได้รับความสำเร็จในการทดลองแต่ละครั้ง' },
            numberS: { name: 'จำนวนสำเร็จ', detail: 'จำนวนครั้งของความสำเร็จในการทดลอง' },
            numberS2: { name: 'จำนวนสำเร็จ2', detail: 'หากระบุ จะส่งกลับความน่าจะเป็นที่จำนวนการทดลองที่สำเร็จจะอยู่ระหว่าง number_s และ number_s2' },
        },
    },
    BINOM_INV: {
        description: 'ส่งกลับค่าที่น้อยที่สุดที่ทำให้การแจกแจงแบบทวินามสะสมมีค่ามากกว่าหรือเท่ากับค่าเกณฑ์',
        abstract: 'ส่งกลับค่าที่น้อยที่สุดที่ทำให้การแจกแจงแบบทวินามสะสมมีค่ามากกว่าหรือเท่ากับค่าเกณฑ์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/binom-inv-function',
            },
        ],
        functionParameter: {
            trials: { name: 'จำนวนครั้งที่ทดลอง', detail: 'จำนวนครั้งของการทดลองเบอร์นูลลี' },
            probabilityS: { name: 'ความน่าจะเป็นสำเร็จ', detail: 'ความน่าจะเป็นที่จะได้รับความสำเร็จในการทดลองแต่ละครั้ง' },
            alpha: { name: 'แอลฟา', detail: 'ค่าเกณฑ์' },
        },
    },
    CHISQ_DIST: {
        description: 'ส่งกลับค่าความน่าจะเป็นด้านซ้ายของการแจกแจงแบบไค-สแควร์',
        abstract: 'ส่งกลับค่าความน่าจะเป็นด้านซ้ายของการแจกแจงแบบไค-สแควร์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/chisq-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการประเมินการแจกแจง' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนองศาความเป็นอิสระ' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน CHISQ.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    CHISQ_DIST_RT: {
        description: 'ส่งกลับค่าความน่าจะเป็นด้านขวาของการแจกแจงแบบไค-สแควร์',
        abstract: 'ส่งกลับค่าความน่าจะเป็นด้านขวาของการแจกแจงแบบไค-สแควร์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/chisq-dist-rt-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการประเมินการแจกแจง' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนองศาความเป็นอิสระ' },
        },
    },
    CHISQ_INV: {
        description: 'ส่งกลับค่าผกผันของความน่าจะเป็นด้านซ้ายของการแจกแจงแบบไค-สแควร์',
        abstract: 'ส่งกลับค่าผกผันของความน่าจะเป็นด้านซ้ายของการแจกแจงแบบไค-สแควร์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/chisq-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงแบบไค-สแควร์' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนองศาความเป็นอิสระ' },
        },
    },
    CHISQ_INV_RT: {
        description: 'ส่งกลับค่าผกผันของความน่าจะเป็นด้านขวาของการแจกแจงแบบไค-สแควร์',
        abstract: 'ส่งกลับค่าผกผันของความน่าจะเป็นด้านขวาของการแจกแจงแบบไค-สแควร์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/chisq-inv-rt-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงแบบไค-สแควร์' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนองศาความเป็นอิสระ' },
        },
    },
    CHISQ_TEST: {
        description: 'ส่งกลับผลการทดสอบความเป็นอิสระ',
        abstract: 'ส่งกลับผลการทดสอบความเป็นอิสระ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/chisq-test-function',
            },
        ],
        functionParameter: {
            actualRange: { name: 'ช่วงค่าจริง', detail: 'ช่วงข้อมูลที่มีค่าสังเกตสำหรับทดสอบเทียบกับค่าคาดหวัง' },
            expectedRange: { name: 'ช่วงค่าคาดหวัง', detail: 'ช่วงข้อมูลที่มีอัตราส่วนระหว่างผลคูณของผลรวมแถวกับผลรวมคอลัมน์ต่อผลรวมทั้งหมด' },
        },
    },
    CONFIDENCE_NORM: {
        description: 'ส่งกลับช่วงความเชื่อมั่นของค่าเฉลี่ยประชากร โดยใช้การแจกแจงปกติ',
        abstract: 'ส่งกลับช่วงความเชื่อมั่นของค่าเฉลี่ยประชากร โดยใช้การแจกแจงปกติ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/confidence-norm-function',
            },
        ],
        functionParameter: {
            alpha: { name: 'แอลฟา', detail: 'ระดับนัยสำคัญที่ใช้คำนวณระดับความเชื่อมั่น ระดับความเชื่อมั่นเท่ากับ 100*(1 - alpha)% กล่าวคือ ค่าแอลฟา 0.05 หมายถึงระดับความเชื่อมั่น 95 เปอร์เซ็นต์' },
            standardDev: { name: 'ส่วนเบี่ยงเบนมาตรฐาน', detail: 'ส่วนเบี่ยงเบนมาตรฐานของประชากรสำหรับช่วงข้อมูล โดยสมมติว่าทราบค่าแล้ว' },
            size: { name: 'ขนาด', detail: 'ขนาดของกลุ่มตัวอย่าง' },
        },
    },
    CONFIDENCE_T: {
        description: 'ส่งกลับช่วงความเชื่อมั่นของค่าเฉลี่ยประชากร โดยใช้การแจกแจงแบบ t ของ Student',
        abstract: 'ส่งกลับช่วงความเชื่อมั่นของค่าเฉลี่ยประชากร โดยใช้การแจกแจงแบบ t ของ Student',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/confidence-t-function',
            },
        ],
        functionParameter: {
            alpha: { name: 'แอลฟา', detail: 'ระดับนัยสำคัญที่ใช้คำนวณระดับความเชื่อมั่น ระดับความเชื่อมั่นเท่ากับ 100*(1 - alpha)% กล่าวคือ ค่าแอลฟา 0.05 หมายถึงระดับความเชื่อมั่น 95 เปอร์เซ็นต์' },
            standardDev: { name: 'ส่วนเบี่ยงเบนมาตรฐาน', detail: 'ส่วนเบี่ยงเบนมาตรฐานของประชากรสำหรับช่วงข้อมูล โดยสมมติว่าทราบค่าแล้ว' },
            size: { name: 'ขนาด', detail: 'ขนาดของกลุ่มตัวอย่าง' },
        },
    },
    CORREL: {
        description: 'ส่งกลับค่าสัมประสิทธิ์สหสัมพันธ์ระหว่างชุดข้อมูลสองชุด',
        abstract: 'ส่งกลับค่าสัมประสิทธิ์สหสัมพันธ์ระหว่างชุดข้อมูลสองชุด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/correl-function',
            },
        ],
        functionParameter: {
            array1: { name: 'อาร์เรย์1', detail: 'ช่วงค่าของเซลล์ชุดแรก' },
            array2: { name: 'อาร์เรย์2', detail: 'ช่วงค่าของเซลล์ชุดที่สอง' },
        },
    },
    COUNT: {
        description: 'นับจำนวนเซลล์ที่มีตัวเลข และนับตัวเลขในรายการอาร์กิวเมนต์',
        abstract: 'นับจำนวนตัวเลขในรายการอาร์กิวเมนต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/count-function',
            },
        ],
        functionParameter: {
            value1: {
                name: 'ค่า1',
                detail: 'รายการ การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการนับตัวเลข',
            },
            value2: {
                name: 'ค่า2',
                detail: 'รายการ การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการนับตัวเลข สูงสุด 255 ค่า',
            },
        },
    },
    COUNTA: {
        description: 'นับเซลล์ที่มีข้อมูลทุกประเภท รวมถึงค่าความผิดพลาดและข้อความว่าง ("") หากไม่ต้องการนับค่าตรรกะ ข้อความ หรือค่าความผิดพลาด ให้ใช้ฟังก์ชัน COUNT',
        abstract: 'นับจำนวนค่าในรายการอาร์กิวเมนต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/counta-function',
            },
        ],
        functionParameter: {
            value1: {
                name: 'ค่า1',
                detail: 'อาร์กิวเมนต์ การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการนับค่าที่ไม่ว่าง',
            },
            value2: {
                name: 'ค่า2',
                detail: 'อาร์กิวเมนต์ การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการนับค่าที่ไม่ว่าง สูงสุด 255 ค่า',
            },
        },
    },
    COUNTBLANK: {
        description: 'นับจำนวนเซลล์ว่างในช่วงที่ระบุ',
        abstract: 'นับจำนวนเซลล์ว่างในช่วงที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/countblank-function',
            },
        ],
        functionParameter: {
            range: { name: 'ช่วง', detail: 'ช่วงที่คุณต้องการนับเซลล์ว่าง' },
        },
    },
    COUNTIF: {
        description: 'นับจำนวนเซลล์ในช่วงที่ตรงตามเกณฑ์ที่กำหนด',
        abstract: 'นับจำนวนเซลล์ในช่วงที่ตรงตามเกณฑ์ที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/use-the-countif-function-in-microsoft-excel',
            },
        ],
        functionParameter: {
            range: { name: 'ช่วง', detail: 'กลุ่มเซลล์ที่คุณต้องการนับ ช่วงสามารถมีตัวเลข อาร์เรย์ ช่วงที่มีชื่อ หรือการอ้างอิงที่มีตัวเลข โดยจะละเว้นค่าว่างและข้อความ' },
            criteria: { name: 'เกณฑ์', detail: 'ตัวเลข นิพจน์ การอ้างอิงเซลล์ หรือข้อความที่กำหนดว่าจะนับเซลล์ใด\nตัวอย่างเช่น สามารถใช้ตัวเลขอย่าง 32 การเปรียบเทียบอย่าง ">32" เซลล์อย่าง B4 หรือคำอย่าง "แอปเปิล"\nCOUNTIF ใช้ได้เพียงเกณฑ์เดียว หากต้องการใช้หลายเกณฑ์ให้ใช้ COUNTIFS' },
        },
    },
    COUNTIFS: {
        description: 'นับจำนวนเซลล์ในช่วงที่ตรงตามหลายเกณฑ์',
        abstract: 'นับจำนวนเซลล์ในช่วงที่ตรงตามหลายเกณฑ์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/countifs-function',
            },
        ],
        functionParameter: {
            criteriaRange1: { name: 'ช่วงเกณฑ์1', detail: 'ช่วงแรกที่ต้องการประเมินด้วยเกณฑ์ที่เกี่ยวข้อง' },
            criteria1: { name: 'เกณฑ์1', detail: 'เกณฑ์ในรูปแบบตัวเลข นิพจน์ การอ้างอิงเซลล์ หรือข้อความที่กำหนดว่าจะนับเซลล์ใด ตัวอย่างเช่น สามารถระบุเกณฑ์เป็น 32, ">32", B4, "แอปเปิล" หรือ "32"' },
            criteriaRange2: { name: 'ช่วงเกณฑ์2', detail: 'ช่วงเพิ่มเติม สามารถป้อนได้สูงสุด 127 ช่วง' },
            criteria2: { name: 'เกณฑ์2', detail: 'เกณฑ์เพิ่มเติมที่เกี่ยวข้อง สามารถป้อนได้สูงสุด 127 เกณฑ์' },
        },
    },
    COVARIANCE_P: {
        description: 'ส่งกลับความแปรปรวนร่วมของประชากร ซึ่งเป็นค่าเฉลี่ยของผลคูณของส่วนเบี่ยงเบนสำหรับคู่จุดข้อมูลแต่ละคู่ในชุดข้อมูลสองชุด',
        abstract: 'ส่งกลับความแปรปรวนร่วมของประชากร',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/covariance-p-function',
            },
        ],
        functionParameter: {
            array1: { name: 'อาร์เรย์1', detail: 'ช่วงค่าของเซลล์ชุดแรก' },
            array2: { name: 'อาร์เรย์2', detail: 'ช่วงค่าของเซลล์ชุดที่สอง' },
        },
    },
    COVARIANCE_S: {
        description: 'ส่งกลับความแปรปรวนร่วมของกลุ่มตัวอย่าง ซึ่งเป็นค่าเฉลี่ยของผลคูณของส่วนเบี่ยงเบนสำหรับคู่จุดข้อมูลแต่ละคู่ในชุดข้อมูลสองชุด',
        abstract: 'ส่งกลับความแปรปรวนร่วมของกลุ่มตัวอย่าง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/covariance-s-function',
            },
        ],
        functionParameter: {
            array1: { name: 'อาร์เรย์1', detail: 'ช่วงค่าของเซลล์ชุดแรก' },
            array2: { name: 'อาร์เรย์2', detail: 'ช่วงค่าของเซลล์ชุดที่สอง' },
        },
    },
    DEVSQ: {
        description: 'ส่งกลับผลรวมของส่วนเบี่ยงเบนยกกำลังสอง',
        abstract: 'ส่งกลับผลรวมของส่วนเบี่ยงเบนยกกำลังสอง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/devsq-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'อาร์กิวเมนต์แรกที่คุณต้องการคำนวณผลรวมของส่วนเบี่ยงเบนยกกำลังสอง' },
            number2: { name: 'จำนวน2', detail: 'อาร์กิวเมนต์ที่ 2 ถึง 255 ที่คุณต้องการคำนวณผลรวมของส่วนเบี่ยงเบนยกกำลังสอง' },
        },
    },
    EXPON_DIST: {
        description: 'ส่งกลับการแจกแจงแบบเอ็กซ์โพเนนเชียล',
        abstract: 'ส่งกลับการแจกแจงแบบเอ็กซ์โพเนนเชียล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/expon-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการประเมินการแจกแจง' },
            lambda: { name: 'แลมบ์ดา', detail: 'ค่าพารามิเตอร์' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน EXPON.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    F_DIST: {
        description: 'ส่งกลับการแจกแจงความน่าจะเป็นแบบ F',
        abstract: 'ส่งกลับการแจกแจงความน่าจะเป็นแบบ F',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/f-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่ใช้ประเมินฟังก์ชัน' },
            degFreedom1: { name: 'องศาความเป็นอิสระ1', detail: 'องศาความเป็นอิสระตัวเศษ' },
            degFreedom2: { name: 'องศาความเป็นอิสระ2', detail: 'องศาความเป็นอิสระตัวส่วน' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน F.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    F_DIST_RT: {
        description: 'ส่งกลับการแจกแจงความน่าจะเป็นแบบ F (ด้านขวา)',
        abstract: 'ส่งกลับการแจกแจงความน่าจะเป็นแบบ F (ด้านขวา)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/f-dist-rt-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่ใช้ประเมินฟังก์ชัน' },
            degFreedom1: { name: 'องศาความเป็นอิสระ1', detail: 'องศาความเป็นอิสระตัวเศษ' },
            degFreedom2: { name: 'องศาความเป็นอิสระ2', detail: 'องศาความเป็นอิสระตัวส่วน' },
        },
    },
    F_INV: {
        description: 'ส่งกลับค่าผกผันของการแจกแจงความน่าจะเป็นแบบ F',
        abstract: 'ส่งกลับค่าผกผันของการแจกแจงความน่าจะเป็นแบบ F',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/f-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงสะสมแบบ F' },
            degFreedom1: { name: 'องศาความเป็นอิสระ1', detail: 'องศาความเป็นอิสระตัวเศษ' },
            degFreedom2: { name: 'องศาความเป็นอิสระ2', detail: 'องศาความเป็นอิสระตัวส่วน' },
        },
    },
    F_INV_RT: {
        description: 'ส่งกลับค่าผกผันของการแจกแจงความน่าจะเป็นแบบ F (ด้านขวา)',
        abstract: 'ส่งกลับค่าผกผันของการแจกแจงความน่าจะเป็นแบบ F (ด้านขวา)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/f-inv-rt-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงสะสมแบบ F' },
            degFreedom1: { name: 'องศาความเป็นอิสระ1', detail: 'องศาความเป็นอิสระตัวเศษ' },
            degFreedom2: { name: 'องศาความเป็นอิสระ2', detail: 'องศาความเป็นอิสระตัวส่วน' },
        },
    },
    F_TEST: {
        description: 'ส่งกลับผลลัพธ์ของการทดสอบ F-test',
        abstract: 'ส่งกลับผลลัพธ์ของการทดสอบ F-test',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/f-test-function',
            },
        ],
        functionParameter: {
            array1: { name: 'อาร์เรย์1', detail: 'อาร์เรย์หรือช่วงข้อมูลชุดแรก' },
            array2: { name: 'อาร์เรย์2', detail: 'อาร์เรย์หรือช่วงข้อมูลชุดที่สอง' },
        },
    },
    FISHER: {
        description: 'ส่งกลับค่าการแปลง Fisher',
        abstract: 'ส่งกลับค่าการแปลง Fisher',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/fisher-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าตัวเลขที่คุณต้องการทำการแปลง' },
        },
    },
    FISHERINV: {
        description: 'ส่งกลับค่าผกผันของการแปลง Fisher',
        abstract: 'ส่งกลับค่าผกผันของการแปลง Fisher',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/fisherinv-function',
            },
        ],
        functionParameter: {
            y: { name: 'y', detail: 'ค่าที่คุณต้องการทำฟังก์ชันผกผันของการแปลง' },
        },
    },
    FORECAST: {
        description: 'ส่งกลับค่าตามแนวโน้มเชิงเส้น',
        abstract: 'ส่งกลับค่าตามแนวโน้มเชิงเส้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/forecast-and-forecast-linear-functions',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'จุดข้อมูลที่คุณต้องการทำนายค่า' },
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลไม่อิสระ' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลอิสระ' },
        },
    },
    FORECAST_ETS: {
        description: 'ส่งกลับค่าในอนาคตตามค่าที่มีอยู่ (ข้อมูลในอดีต) โดยใช้อัลกอริทึมเอ็กซ์โพเนนเชียลปรับเรียบ (ETS) เวอร์ชัน AAA',
        abstract: 'ส่งกลับค่าในอนาคตตามค่าที่มีอยู่ (ข้อมูลในอดีต) โดยใช้อัลกอริทึมเอ็กซ์โพเนนเชียลปรับเรียบ (ETS) เวอร์ชัน AAA',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/forecast-ets-function',
            },
        ],
        functionParameter: {
            targetDate: { name: 'วันที่เป้าหมาย', detail: 'จุดข้อมูลที่คุณต้องการทำนายค่า' },
            values: { name: 'ค่า', detail: 'ค่าในอดีตที่คุณต้องการพยากรณ์จุดถัดไป' },
            timeline: { name: 'ไทม์ไลน์', detail: 'ช่วงหรืออาร์เรย์อิสระของวันที่หรือเวลาที่เป็นตัวเลขซึ่งมีระยะห่างคงที่' },
            seasonality: { name: 'ฤดูกาล', detail: 'ไม่บังคับ. ความยาวของรูปแบบตามฤดูกาล ใช้ 1 เพื่อตรวจหาอัตโนมัติ (ค่าเริ่มต้น) หรือ 0 หากไม่มีรูปแบบตามฤดูกาล' },
            dataCompletion: { name: 'การเติมข้อมูล', detail: 'ไม่บังคับ. วิธีจัดการจุดข้อมูลที่หายไป ใช้ 1 เพื่อประมาณค่าในช่วง (ค่าเริ่มต้น) หรือ 0 เพื่อแทนด้วยศูนย์' },
            aggregation: { name: 'การรวมข้อมูล', detail: 'ไม่บังคับ. ค่าระหว่าง 1 ถึง 7 ที่ระบุวิธีรวมค่าที่มีการประทับเวลาซ้ำกัน' },
        },
    },
    FORECAST_ETS_CONFINT: {
        description: 'ส่งกลับช่วงความเชื่อมั่นสำหรับค่าการคาดการณ์ในวันที่เป้าหมายที่ระบุ',
        abstract: 'ส่งกลับช่วงความเชื่อมั่นสำหรับค่าการคาดการณ์ในวันที่เป้าหมายที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/forecast-ets-confint-function',
            },
        ],
        functionParameter: {
            targetDate: { name: 'วันที่เป้าหมาย', detail: 'จุดข้อมูลที่คุณต้องการหาช่วงความเชื่อมั่น' },
            values: { name: 'ค่า', detail: 'ค่าในอดีตที่ใช้สำหรับการพยากรณ์' },
            timeline: { name: 'ไทม์ไลน์', detail: 'ช่วงหรืออาร์เรย์อิสระของวันที่หรือเวลาที่เป็นตัวเลขซึ่งมีระยะห่างคงที่' },
            confidenceLevel: { name: 'ระดับความเชื่อมั่น', detail: 'ไม่บังคับ. ตัวเลขระหว่าง 0 ถึง 1 สำหรับระดับความเชื่อมั่น ค่าเริ่มต้นคือ 0.95' },
            seasonality: { name: 'ฤดูกาล', detail: 'ไม่บังคับ. ความยาวของรูปแบบตามฤดูกาล ใช้ 1 เพื่อตรวจหาอัตโนมัติ (ค่าเริ่มต้น) หรือ 0 หากไม่มีรูปแบบตามฤดูกาล' },
            dataCompletion: { name: 'การเติมข้อมูล', detail: 'ไม่บังคับ. วิธีจัดการจุดข้อมูลที่หายไป ใช้ 1 เพื่อประมาณค่าในช่วง (ค่าเริ่มต้น) หรือ 0 เพื่อแทนด้วยศูนย์' },
            aggregation: { name: 'การรวมข้อมูล', detail: 'ไม่บังคับ. ค่าระหว่าง 1 ถึง 7 ที่ระบุวิธีรวมค่าที่มีการประทับเวลาซ้ำกัน' },
        },
    },
    FORECAST_ETS_SEASONALITY: {
        description: 'ส่งกลับความยาวของรูปแบบที่ซ้ำกันซึ่ง Excel ตรวจพบสำหรับอนุกรมเวลาที่ระบุ',
        abstract: 'ส่งกลับความยาวของรูปแบบที่ซ้ำกันซึ่ง Excel ตรวจพบสำหรับอนุกรมเวลาที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/forecast-ets-seasonality-function',
            },
        ],
        functionParameter: {
            values: { name: 'ค่า', detail: 'ค่าในอดีตที่คุณต้องการตรวจหารูปแบบตามฤดูกาล' },
            timeline: { name: 'ไทม์ไลน์', detail: 'ช่วงหรืออาร์เรย์อิสระของวันที่หรือเวลาที่เป็นตัวเลขซึ่งมีระยะห่างคงที่' },
            dataCompletion: { name: 'การเติมข้อมูล', detail: 'ไม่บังคับ. วิธีจัดการจุดข้อมูลที่หายไป ใช้ 1 เพื่อประมาณค่าในช่วง (ค่าเริ่มต้น) หรือ 0 เพื่อแทนด้วยศูนย์' },
            aggregation: { name: 'การรวมข้อมูล', detail: 'ไม่บังคับ. ค่าระหว่าง 1 ถึง 7 ที่ระบุวิธีรวมค่าที่มีการประทับเวลาซ้ำกัน' },
        },
    },
    FORECAST_ETS_STAT: {
        description: 'ส่งกลับค่าสถิติอันเป็นผลจากการพยากรณ์อนุกรมเวลา',
        abstract: 'ส่งกลับค่าสถิติอันเป็นผลจากการพยากรณ์อนุกรมเวลา',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/forecast-ets-stat-function',
            },
        ],
        functionParameter: {
            values: { name: 'ค่า', detail: 'ค่าในอดีตที่ใช้สำหรับการพยากรณ์' },
            timeline: { name: 'ไทม์ไลน์', detail: 'ช่วงหรืออาร์เรย์อิสระของวันที่หรือเวลาที่เป็นตัวเลขซึ่งมีระยะห่างคงที่' },
            statisticType: { name: 'ประเภทสถิติ', detail: 'ค่าระหว่าง 1 ถึง 8 ที่ระบุว่าจะส่งกลับค่าสถิติการพยากรณ์ใด' },
            seasonality: { name: 'ฤดูกาล', detail: 'ไม่บังคับ. ความยาวของรูปแบบตามฤดูกาล ใช้ 1 เพื่อตรวจหาอัตโนมัติ (ค่าเริ่มต้น) หรือ 0 หากไม่มีรูปแบบตามฤดูกาล' },
            dataCompletion: { name: 'การเติมข้อมูล', detail: 'ไม่บังคับ. วิธีจัดการจุดข้อมูลที่หายไป ใช้ 1 เพื่อประมาณค่าในช่วง (ค่าเริ่มต้น) หรือ 0 เพื่อแทนด้วยศูนย์' },
            aggregation: { name: 'การรวมข้อมูล', detail: 'ไม่บังคับ. ค่าระหว่าง 1 ถึง 7 ที่ระบุวิธีรวมค่าที่มีการประทับเวลาซ้ำกัน' },
        },
    },
    FORECAST_LINEAR: {
        description: 'ส่งกลับค่าในอนาคตตามค่าที่มีอยู่',
        abstract: 'ส่งกลับค่าในอนาคตตามค่าที่มีอยู่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/forecast-and-forecast-linear-functions',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'จุดข้อมูลที่คุณต้องการทำนายค่า' },
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลไม่อิสระ' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลอิสระ' },
        },
    },
    FREQUENCY: {
        description: 'ส่งกลับการแจกแจงความถี่เป็นอาร์เรย์แนวตั้ง',
        abstract: 'ส่งกลับการแจกแจงความถี่เป็นอาร์เรย์แนวตั้ง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/frequency-function',
            },
        ],
        functionParameter: {
            dataArray: { name: 'อาร์เรย์ข้อมูล', detail: 'อาร์เรย์หรือการอ้างอิงไปยังชุดค่าที่คุณต้องการนับความถี่ หาก data_array ไม่มีค่าใดๆ ฟังก์ชัน FREQUENCY จะส่งกลับอาร์เรย์ของศูนย์' },
            binsArray: { name: 'อาร์เรย์ช่วงชั้น', detail: 'อาร์เรย์หรือการอ้างอิงไปยังช่วงชั้นที่คุณต้องการจัดกลุ่มค่าใน data_array หาก bins_array ไม่มีค่าใดๆ ฟังก์ชัน FREQUENCY จะส่งกลับจำนวนองค์ประกอบใน data_array' },
        },
    },
    GAMMA: {
        description: 'ส่งกลับค่าฟังก์ชันแกมมา',
        abstract: 'ส่งกลับค่าฟังก์ชันแกมมา',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gamma-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'ค่าอินพุตสำหรับฟังก์ชันแกมมา' },
        },
    },
    GAMMA_DIST: {
        description: 'ส่งกลับการแจกแจงแบบแกมมา',
        abstract: 'ส่งกลับการแจกแจงแบบแกมมา',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gamma-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการหาการแจกแจง' },
            alpha: { name: 'แอลฟา', detail: 'พารามิเตอร์ของการแจกแจง' },
            beta: { name: 'เบต้า', detail: 'พารามิเตอร์ของการแจกแจง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน GAMMA.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    GAMMA_INV: {
        description: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบแกมมา',
        abstract: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบแกมมา',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gamma-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงแบบแกมมา' },
            alpha: { name: 'แอลฟา', detail: 'พารามิเตอร์ของการแจกแจง' },
            beta: { name: 'เบต้า', detail: 'พารามิเตอร์ของการแจกแจง' },
        },
    },
    GAMMALN: {
        description: 'ส่งกลับค่าลอการิทึมธรรมชาติของฟังก์ชันแกมมา Γ(x)',
        abstract: 'ส่งกลับค่าลอการิทึมธรรมชาติของฟังก์ชันแกมมา Γ(x)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gammaln-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการคำนวณ GAMMALN' },
        },
    },
    GAMMALN_PRECISE: {
        description: 'ส่งกลับค่าลอการิทึมธรรมชาติของฟังก์ชันแกมมา Γ(x)',
        abstract: 'ส่งกลับค่าลอการิทึมธรรมชาติของฟังก์ชันแกมมา Γ(x)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gammaln-precise-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการคำนวณ GAMMALN.PRECISE' },
        },
    },
    GAUSS: {
        description: 'ส่งกลับค่าที่น้อยกว่าการแจกแจงสะสมปกติมาตรฐานอยู่ 0.5',
        abstract: 'ส่งกลับค่าที่น้อยกว่าการแจกแจงสะสมปกติมาตรฐานอยู่ 0.5',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gauss-function',
            },
        ],
        functionParameter: {
            z: { name: 'z', detail: 'ค่าที่คุณต้องการหาการแจกแจง' },
        },
    },
    GEOMEAN: {
        description: 'ส่งกลับค่าเฉลี่ยเรขาคณิต',
        abstract: 'ส่งกลับค่าเฉลี่ยเรขาคณิต',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/geomean-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าเฉลี่ยเรขาคณิต' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าเฉลี่ยเรขาคณิต สูงสุด 255 ค่า' },
        },
    },
    GROWTH: {
        description: 'ส่งกลับค่าตามแนวโน้มแบบเอ็กซ์โพเนนเชียล',
        abstract: 'ส่งกลับค่าตามแนวโน้มแบบเอ็กซ์โพเนนเชียล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/growth-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'ชุดค่า y ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = b*m^x' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'ชุดค่า x ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = b*m^x' },
            newXs: { name: 'ค่า_x_ใหม่', detail: 'ค่า x ใหม่ที่คุณต้องการให้ GROWTH ส่งกลับค่า y ที่สอดคล้องกัน' },
            constb: { name: 'ค่าคงที่', detail: 'ค่าตรรกะที่ระบุว่าจะบังคับให้ค่าคงที่ b เท่ากับ 1 หรือไม่' },
        },
    },
    HARMEAN: {
        description: 'ส่งกลับค่าเฉลี่ยฮาร์มอนิก',
        abstract: 'ส่งกลับค่าเฉลี่ยฮาร์มอนิก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/harmean-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าเฉลี่ยฮาร์มอนิก' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าเฉลี่ยฮาร์มอนิก สูงสุด 255 ค่า' },
        },
    },
    HYPGEOM_DIST: {
        description: 'ส่งกลับการแจกแจงแบบไฮเพอร์จีออเมตริก',
        abstract: 'ส่งกลับการแจกแจงแบบไฮเพอร์จีออเมตริก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/hypgeom-dist-function',
            },
        ],
        functionParameter: {
            sampleS: { name: 'จำนวนสำเร็จในตัวอย่าง', detail: 'จำนวนความสำเร็จในกลุ่มตัวอย่าง' },
            numberSample: { name: 'ขนาดตัวอย่าง', detail: 'ขนาดของกลุ่มตัวอย่าง' },
            populationS: { name: 'จำนวนสำเร็จในประชากร', detail: 'จำนวนความสำเร็จในประชากร' },
            numberPop: { name: 'ขนาดประชากร', detail: 'ขนาดของประชากร' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน HYPGEOM.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันมวลความน่าจะเป็น' },
        },
    },
    INTERCEPT: {
        description: 'ส่งกลับจุดตัดแกนของเส้นถดถอยเชิงเส้น',
        abstract: 'ส่งกลับจุดตัดแกนของเส้นถดถอยเชิงเส้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/intercept-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลไม่อิสระ' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลอิสระ' },
        },
    },
    KURT: {
        description: 'ส่งกลับค่าเคอร์โทซิส (ความโด่ง) ของชุดข้อมูล',
        abstract: 'ส่งกลับค่าเคอร์โทซิส (ความโด่ง) ของชุดข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/kurt-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าเคอร์โทซิส' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าเคอร์โทซิส สูงสุด 255 ค่า' },
        },
    },
    LARGE: {
        description: 'ส่งกลับค่าที่มากที่สุดอันดับที่ k ในชุดข้อมูล',
        abstract: 'ส่งกลับค่าที่มากที่สุดอันดับที่ k ในชุดข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/large-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่คุณต้องการหาค่าที่มากที่สุดอันดับที่ k' },
            k: { name: 'k', detail: 'ตำแหน่ง (นับจากค่าที่มากที่สุด) ในอาร์เรย์หรือช่วงเซลล์ของข้อมูลที่จะส่งกลับ' },
        },
    },
    LINEST: {
        description: 'ส่งกลับพารามิเตอร์ของแนวโน้มเชิงเส้น',
        abstract: 'ส่งกลับพารามิเตอร์ของแนวโน้มเชิงเส้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/linest-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'ชุดค่า y ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = m*x+b' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'ชุดค่า x ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = m*x+b' },
            constb: { name: 'ค่าคงที่', detail: 'ค่าตรรกะที่ระบุว่าจะบังคับให้ค่าคงที่ b เท่ากับ 0 หรือไม่' },
            stats: { name: 'สถิติ', detail: 'ค่าตรรกะที่ระบุว่าจะส่งกลับค่าสถิติการถดถอยเพิ่มเติมหรือไม่' },
        },
    },
    LOGEST: {
        description: 'ส่งกลับพารามิเตอร์ของแนวโน้มแบบเอ็กซ์โพเนนเชียล',
        abstract: 'ส่งกลับพารามิเตอร์ของแนวโน้มแบบเอ็กซ์โพเนนเชียล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/logest-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'ชุดค่า y ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = b*m^x' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'ชุดค่า x ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = b*m^x' },
            constb: { name: 'ค่าคงที่', detail: 'ค่าตรรกะที่ระบุว่าจะบังคับให้ค่าคงที่ b เท่ากับ 1 หรือไม่' },
            stats: { name: 'สถิติ', detail: 'ค่าตรรกะที่ระบุว่าจะส่งกลับค่าสถิติการถดถอยเพิ่มเติมหรือไม่' },
        },
    },
    LOGNORM_DIST: {
        description: 'ส่งกลับการแจกแจงสะสมแบบ lognormal',
        abstract: 'ส่งกลับการแจกแจงสะสมแบบ lognormal',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/lognorm-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการหาการแจกแจง' },
            mean: { name: 'ค่าเฉลี่ย', detail: 'ค่าเฉลี่ยเลขคณิตของการแจกแจง' },
            standardDev: { name: 'ส่วนเบี่ยงเบนมาตรฐาน', detail: 'ส่วนเบี่ยงเบนมาตรฐานของการแจกแจง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน LOGNORM.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    LOGNORM_INV: {
        description: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบ lognormal',
        abstract: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบ lognormal',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/lognorm-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่สอดคล้องกับการแจกแจงแบบ lognormal' },
            mean: { name: 'ค่าเฉลี่ย', detail: 'ค่าเฉลี่ยเลขคณิตของการแจกแจง' },
            standardDev: { name: 'ส่วนเบี่ยงเบนมาตรฐาน', detail: 'ส่วนเบี่ยงเบนมาตรฐานของการแจกแจง' },
        },
    },
    MARGINOFERROR: {
        description: 'ฟังก์ชันนี้คำนวณขอบเขตความคลาดเคลื่อนจากช่วงค่าและระดับความเชื่อมั่น',
        abstract: 'ฟังก์ชันนี้คำนวณขอบเขตความคลาดเคลื่อนจากช่วงค่าและระดับความเชื่อมั่น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/12487850?hl=th',
            },
        ],
        functionParameter: {
            range: { name: 'ช่วง', detail: 'ช่วงค่าที่ใช้คำนวณขอบเขตความคลาดเคลื่อน' },
            confidence: { name: 'ความเชื่อมั่น', detail: 'ระดับความเชื่อมั่นที่ต้องการระหว่าง (0, 1)' },
        },
    },
    MAX: {
        description: 'ส่งกลับค่าที่มากที่สุดในชุดค่า',
        abstract: 'ส่งกลับค่าที่มากที่สุดในรายการอาร์กิวเมนต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/max-function',
            },
        ],
        functionParameter: {
            number1: {
                name: 'จำนวน1',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่ต้องการคำนวณค่าสูงสุด',
            },
            number2: {
                name: 'จำนวน2',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่ต้องการคำนวณค่าสูงสุด สูงสุด 255 ค่า',
            },
        },
    },
    MAXA: {
        description: 'ส่งกลับค่าที่มากที่สุดในรายการอาร์กิวเมนต์ รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        abstract: 'ส่งกลับค่าที่มากที่สุดในรายการอาร์กิวเมนต์ รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/maxa-function',
            },
        ],
        functionParameter: {
            value1: { name: 'ค่า1', detail: 'อาร์กิวเมนต์แรกที่คุณต้องการหาค่าที่มากที่สุด' },
            value2: { name: 'ค่า2', detail: 'อาร์กิวเมนต์ที่ 2 ถึง 255 ที่คุณต้องการหาค่าที่มากที่สุด' },
        },
    },
    MAXIFS: {
        description: 'ส่งกลับค่าที่มากที่สุดในเซลล์ที่ระบุด้วยชุดเงื่อนไขหรือเกณฑ์ที่กำหนด',
        abstract: 'ส่งกลับค่าที่มากที่สุดในเซลล์ที่ระบุด้วยชุดเงื่อนไขหรือเกณฑ์ที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/maxifs-function',
            },
        ],
        functionParameter: {
            maxRange: { name: 'ช่วงค่าสูงสุด', detail: 'ช่วงเซลล์ที่ต้องการหาค่าสูงสุด' },
            criteriaRange1: { name: 'ช่วงเกณฑ์1', detail: 'ชุดเซลล์ที่ต้องการประเมินด้วยเกณฑ์ที่ระบุ' },
            criteria1: { name: 'เกณฑ์1', detail: 'เกณฑ์ในรูปแบบตัวเลข นิพจน์ หรือข้อความที่กำหนดว่าจะประเมินเซลล์ใดเพื่อหาค่าสูงสุด' },
            criteriaRange2: { name: 'ช่วงเกณฑ์2', detail: 'ช่วงเพิ่มเติม สามารถป้อนได้สูงสุด 127 ช่วง' },
            criteria2: { name: 'เกณฑ์2', detail: 'เกณฑ์เพิ่มเติมที่เกี่ยวข้อง สามารถป้อนได้สูงสุด 127 เกณฑ์' },
        },
    },
    MEDIAN: {
        description: 'ส่งกลับค่ามัธยฐานของจำนวนที่กำหนด',
        abstract: 'ส่งกลับค่ามัธยฐานของจำนวนที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/median-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่ามัธยฐาน' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่ามัธยฐาน สูงสุด 255 ค่า' },
        },
    },
    MIN: {
        description: 'ส่งกลับจำนวนที่น้อยที่สุดในชุดค่า',
        abstract: 'ส่งกลับค่าที่น้อยที่สุดในรายการอาร์กิวเมนต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/min-function',
            },
        ],
        functionParameter: {
            number1: {
                name: 'จำนวน1',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่ต้องการคำนวณค่าต่ำสุด',
            },
            number2: {
                name: 'จำนวน2',
                detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่ต้องการคำนวณค่าต่ำสุด สูงสุด 255 ค่า',
            },
        },
    },
    MINA: {
        description: 'ส่งกลับค่าที่น้อยที่สุดในรายการอาร์กิวเมนต์ รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        abstract: 'ส่งกลับค่าที่น้อยที่สุดในรายการอาร์กิวเมนต์ รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mina-function',
            },
        ],
        functionParameter: {
            value1: { name: 'ค่า1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่ต้องการคำนวณค่าต่ำสุด' },
            value2: { name: 'ค่า2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่ต้องการคำนวณค่าต่ำสุด สูงสุด 255 ค่า' },
        },
    },
    MINIFS: {
        description: 'ส่งกลับค่าที่น้อยที่สุดในเซลล์ที่ระบุด้วยชุดเงื่อนไขหรือเกณฑ์ที่กำหนด',
        abstract: 'ส่งกลับค่าที่น้อยที่สุดในเซลล์ที่ระบุด้วยชุดเงื่อนไขหรือเกณฑ์ที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/minifs-function',
            },
        ],
        functionParameter: {
            minRange: { name: 'ช่วงค่าต่ำสุด', detail: 'ช่วงเซลล์จริงที่จะใช้หาค่าต่ำสุด' },
            criteriaRange1: { name: 'ช่วงเกณฑ์1', detail: 'ชุดเซลล์ที่ต้องการประเมินด้วยเกณฑ์ที่ระบุ' },
            criteria1: { name: 'เกณฑ์1', detail: 'เกณฑ์ในรูปแบบตัวเลข นิพจน์ หรือข้อความที่กำหนดว่าจะประเมินเซลล์ใดเพื่อหาค่าต่ำสุด ชุดเกณฑ์เดียวกันนี้ใช้ได้กับฟังก์ชัน MAXIFS, SUMIFS และ AVERAGEIFS' },
            criteriaRange2: { name: 'ช่วงเกณฑ์2', detail: 'ช่วงเพิ่มเติม สามารถป้อนได้สูงสุด 127 ช่วง' },
            criteria2: { name: 'เกณฑ์2', detail: 'เกณฑ์เพิ่มเติมที่เกี่ยวข้อง สามารถป้อนได้สูงสุด 127 เกณฑ์' },
        },
    },
    MODE_MULT: {
        description: 'ส่งกลับอาร์เรย์แนวตั้งของค่าที่พบบ่อยหรือซ้ำกันมากที่สุดในอาร์เรย์หรือช่วงข้อมูล',
        abstract: 'ส่งกลับอาร์เรย์แนวตั้งของค่าที่พบบ่อยหรือซ้ำกันมากที่สุดในอาร์เรย์หรือช่วงข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mode-mult-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการคำนวณฐานนิยม' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการคำนวณฐานนิยม สูงสุด 255 ค่า' },
        },
    },
    MODE_SNGL: {
        description: 'ส่งกลับค่าที่พบบ่อยที่สุดในชุดข้อมูล',
        abstract: 'ส่งกลับค่าที่พบบ่อยที่สุดในชุดข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mode-sngl-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการคำนวณฐานนิยม' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการคำนวณฐานนิยม สูงสุด 255 ค่า' },
        },
    },
    NEGBINOM_DIST: {
        description: 'ส่งกลับการแจกแจงแบบทวินามลบ',
        abstract: 'ส่งกลับการแจกแจงแบบทวินามลบ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/negbinom-dist-function',
            },
        ],
        functionParameter: {
            numberF: { name: 'จำนวนล้มเหลว', detail: 'จำนวนครั้งของความล้มเหลว' },
            numberS: { name: 'จำนวนสำเร็จ', detail: 'จำนวนครั้งของความสำเร็จที่เป็นเกณฑ์' },
            probabilityS: { name: 'ความน่าจะเป็นสำเร็จ', detail: 'ความน่าจะเป็นของความสำเร็จ' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน NEGBINOM.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันมวลความน่าจะเป็น' },
        },
    },
    NORM_DIST: {
        description: 'ส่งกลับการแจกแจงสะสมแบบปกติ',
        abstract: 'ส่งกลับการแจกแจงสะสมแบบปกติ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/norm-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการหาการแจกแจง' },
            mean: { name: 'ค่าเฉลี่ย', detail: 'ค่าเฉลี่ยเลขคณิตของการแจกแจง' },
            standardDev: { name: 'ส่วนเบี่ยงเบนมาตรฐาน', detail: 'ส่วนเบี่ยงเบนมาตรฐานของการแจกแจง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน NORM.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    NORM_INV: {
        description: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบปกติ',
        abstract: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบปกติ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/norm-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่สอดคล้องกับการแจกแจงแบบปกติ' },
            mean: { name: 'ค่าเฉลี่ย', detail: 'ค่าเฉลี่ยเลขคณิตของการแจกแจง' },
            standardDev: { name: 'ส่วนเบี่ยงเบนมาตรฐาน', detail: 'ส่วนเบี่ยงเบนมาตรฐานของการแจกแจง' },
        },
    },
    NORM_S_DIST: {
        description: 'ส่งกลับการแจกแจงสะสมแบบปกติมาตรฐาน',
        abstract: 'ส่งกลับการแจกแจงสะสมแบบปกติมาตรฐาน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/norm-s-dist-function',
            },
        ],
        functionParameter: {
            z: { name: 'z', detail: 'ค่าที่คุณต้องการหาการแจกแจง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน NORM.S.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    NORM_S_INV: {
        description: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบปกติมาตรฐาน',
        abstract: 'ส่งกลับค่าผกผันของการแจกแจงสะสมแบบปกติมาตรฐาน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/norm-s-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่สอดคล้องกับการแจกแจงแบบปกติ' },
        },
    },
    PEARSON: {
        description: 'ส่งกลับค่าสัมประสิทธิ์สหสัมพันธ์เพียร์สัน (Pearson product moment correlation coefficient)',
        abstract: 'ส่งกลับค่าสัมประสิทธิ์สหสัมพันธ์เพียร์สัน (Pearson product moment correlation coefficient)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/pearson-function',
            },
        ],
        functionParameter: {
            array1: { name: 'อาร์เรย์1', detail: 'อาร์เรย์หรือช่วงข้อมูลไม่อิสระ' },
            array2: { name: 'อาร์เรย์2', detail: 'อาร์เรย์หรือช่วงข้อมูลอิสระ' },
        },
    },
    PERCENTILE_EXC: {
        description: 'ส่งกลับค่าเปอร์เซ็นต์ไทล์อันดับที่ k ของค่าในชุดข้อมูล (ไม่รวม 0 และ 1)',
        abstract: 'ส่งกลับค่าเปอร์เซ็นต์ไทล์อันดับที่ k ของค่าในชุดข้อมูล (ไม่รวม 0 และ 1)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/percentile-exc-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่กำหนดตำแหน่งสัมพัทธ์' },
            k: { name: 'k', detail: 'ค่าเปอร์เซ็นต์ไทล์ในช่วงเปิด 0 ถึง 1 (0 < k < 1, ไม่รวม 0 และ 1)' },
        },
    },
    PERCENTILE_INC: {
        description: 'ส่งกลับค่าเปอร์เซ็นต์ไทล์อันดับที่ k ของค่าในชุดข้อมูล (รวม 0 และ 1)',
        abstract: 'ส่งกลับค่าเปอร์เซ็นต์ไทล์อันดับที่ k ของค่าในชุดข้อมูล (รวม 0 และ 1)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/percentile-inc-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่กำหนดตำแหน่งสัมพัทธ์' },
            k: { name: 'k', detail: 'ค่าเปอร์เซ็นต์ไทล์ในช่วงปิด 0 ถึง 1 (รวม 0 และ 1)' },
        },
    },
    PERCENTRANK_EXC: {
        description: 'ส่งกลับอันดับเปอร์เซ็นต์ของค่าในชุดข้อมูล (ไม่รวม 0 และ 1)',
        abstract: 'ส่งกลับอันดับเปอร์เซ็นต์ของค่าในชุดข้อมูล (ไม่รวม 0 และ 1)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/percentrank-exc-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่กำหนดตำแหน่งสัมพัทธ์' },
            x: { name: 'x', detail: 'ค่าที่คุณต้องการทราบอันดับ' },
            significance: { name: 'นัยสำคัญ', detail: 'ค่าที่ระบุจำนวนเลขนัยสำคัญสำหรับค่าเปอร์เซ็นต์ที่ส่งกลับ หากละเว้น ฟังก์ชัน PERCENTRANK.EXC จะใช้สามหลัก (0.xxx)' },
        },
    },
    PERCENTRANK_INC: {
        description: 'ส่งกลับอันดับเปอร์เซ็นต์ของค่าในชุดข้อมูล (รวม 0 และ 1)',
        abstract: 'ส่งกลับอันดับเปอร์เซ็นต์ของค่าในชุดข้อมูล (รวม 0 และ 1)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/percentrank-inc-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่กำหนดตำแหน่งสัมพัทธ์' },
            x: { name: 'x', detail: 'ค่าที่คุณต้องการทราบอันดับ' },
            significance: { name: 'นัยสำคัญ', detail: 'ค่าที่ระบุจำนวนเลขนัยสำคัญสำหรับค่าเปอร์เซ็นต์ที่ส่งกลับ หากละเว้น ฟังก์ชัน PERCENTRANK.INC จะใช้สามหลัก (0.xxx)' },
        },
    },
    PERMUT: {
        description: 'ส่งกลับจำนวนวิธีการเรียงสับเปลี่ยนสำหรับจำนวนวัตถุที่กำหนด',
        abstract: 'ส่งกลับจำนวนวิธีการเรียงสับเปลี่ยนสำหรับจำนวนวัตถุที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/permut-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'จำนวนวัตถุทั้งหมด' },
            numberChosen: { name: 'จำนวนที่เลือก', detail: 'จำนวนวัตถุในการเรียงสับเปลี่ยนแต่ละครั้ง' },
        },
    },
    PERMUTATIONA: {
        description: 'ส่งกลับจำนวนวิธีการเรียงสับเปลี่ยนสำหรับจำนวนวัตถุที่กำหนด (รวมที่ซ้ำ) ที่เลือกจากวัตถุทั้งหมด',
        abstract: 'ส่งกลับจำนวนวิธีการเรียงสับเปลี่ยนสำหรับจำนวนวัตถุที่กำหนด (รวมที่ซ้ำ) ที่เลือกจากวัตถุทั้งหมด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/permutationa-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'จำนวนวัตถุทั้งหมด' },
            numberChosen: { name: 'จำนวนที่เลือก', detail: 'จำนวนวัตถุในการเรียงสับเปลี่ยนแต่ละครั้ง' },
        },
    },
    PHI: {
        description: 'ส่งกลับค่าของฟังก์ชันความหนาแน่นสำหรับการแจกแจงปกติมาตรฐาน',
        abstract: 'ส่งกลับค่าของฟังก์ชันความหนาแน่นสำหรับการแจกแจงปกติมาตรฐาน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/phi-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ตัวเลขที่คุณต้องการหาความหนาแน่นของการแจกแจงปกติมาตรฐาน' },
        },
    },
    POISSON_DIST: {
        description: 'ส่งกลับการแจกแจงแบบปัวซอง',
        abstract: 'ส่งกลับการแจกแจงแบบปัวซอง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/poisson-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการหาการแจกแจง' },
            mean: { name: 'ค่าเฉลี่ย', detail: 'ค่าเฉลี่ยเลขคณิตของการแจกแจง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน POISSON.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันมวลความน่าจะเป็น' },
        },
    },
    PROB: {
        description: 'ส่งกลับความน่าจะเป็นที่ค่าในช่วงจะอยู่ระหว่างขีดจำกัดสองค่า',
        abstract: 'ส่งกลับความน่าจะเป็นที่ค่าในช่วงจะอยู่ระหว่างขีดจำกัดสองค่า',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/prob-function',
            },
        ],
        functionParameter: {
            xRange: { name: 'ช่วงค่า_x', detail: 'ช่วงของค่าตัวเลข x ที่มีความน่าจะเป็นที่เกี่ยวข้อง' },
            probRange: { name: 'ช่วงความน่าจะเป็น', detail: 'ชุดความน่าจะเป็นที่เกี่ยวข้องกับค่าใน x_range' },
            lowerLimit: { name: 'ขีดจำกัดล่าง', detail: 'ขอบล่างของค่าที่คุณต้องการหาความน่าจะเป็น' },
            upperLimit: { name: 'ขีดจำกัดบน', detail: 'ขอบบนของค่าที่คุณต้องการหาความน่าจะเป็น' },
        },
    },
    QUARTILE_EXC: {
        description: 'ส่งกลับค่าควอร์ไทล์ของชุดข้อมูล (ไม่รวม 0 และ 1)',
        abstract: 'ส่งกลับค่าควอร์ไทล์ของชุดข้อมูล (ไม่รวม 0 และ 1)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/quartile-exc-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่คุณต้องการหาค่าควอร์ไทล์' },
            quart: { name: 'ควอร์ไทล์', detail: 'ค่าควอร์ไทล์ที่ต้องการส่งกลับ' },
        },
    },
    QUARTILE_INC: {
        description: 'ส่งกลับค่าควอร์ไทล์ของชุดข้อมูล (รวม 0 และ 1)',
        abstract: 'ส่งกลับค่าควอร์ไทล์ของชุดข้อมูล (รวม 0 และ 1)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/quartile-inc-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่คุณต้องการหาค่าควอร์ไทล์' },
            quart: { name: 'ควอร์ไทล์', detail: 'ค่าควอร์ไทล์ที่ต้องการส่งกลับ' },
        },
    },
    RANK_AVG: {
        description: 'ส่งกลับอันดับของตัวเลขในรายการตัวเลข (ใช้ค่าเฉลี่ยหากอันดับซ้ำ)',
        abstract: 'ส่งกลับอันดับของตัวเลขในรายการตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rank-avg-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'ตัวเลขที่คุณต้องการหาอันดับ' },
            ref: { name: 'การอ้างอิง', detail: 'การอ้างอิงไปยังรายการตัวเลข ค่าที่ไม่ใช่ตัวเลขใน ref จะถูกละเว้น' },
            order: { name: 'ลำดับ', detail: 'ตัวเลขที่ระบุวิธีจัดอันดับ number หาก order เป็น 0 (ศูนย์) หรือละเว้น Microsoft Excel จะจัดอันดับ number เสมือนว่า ref เรียงลำดับจากมากไปน้อย หาก order เป็นค่าที่ไม่ใช่ศูนย์ Microsoft Excel จะจัดอันดับ number เสมือนว่า ref เรียงลำดับจากน้อยไปมาก' },
        },
    },
    RANK_EQ: {
        description: 'ส่งกลับอันดับของตัวเลขในรายการตัวเลข (ใช้อันดับสูงสุดหากอันดับซ้ำ)',
        abstract: 'ส่งกลับอันดับของตัวเลขในรายการตัวเลข',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rank-eq-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'ตัวเลขที่คุณต้องการหาอันดับ' },
            ref: { name: 'การอ้างอิง', detail: 'การอ้างอิงไปยังรายการตัวเลข ค่าที่ไม่ใช่ตัวเลขใน ref จะถูกละเว้น' },
            order: { name: 'ลำดับ', detail: 'ตัวเลขที่ระบุวิธีจัดอันดับ number หาก order เป็น 0 (ศูนย์) หรือละเว้น Microsoft Excel จะจัดอันดับ number เสมือนว่า ref เรียงลำดับจากมากไปน้อย หาก order เป็นค่าที่ไม่ใช่ศูนย์ Microsoft Excel จะจัดอันดับ number เสมือนว่า ref เรียงลำดับจากน้อยไปมาก' },
        },
    },
    RSQ: {
        description: 'ส่งกลับกำลังสองของค่าสัมประสิทธิ์สหสัมพันธ์เพียร์สัน (Pearson product moment correlation coefficient)',
        abstract: 'ส่งกลับกำลังสองของค่าสัมประสิทธิ์สหสัมพันธ์เพียร์สัน (Pearson product moment correlation coefficient)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rsq-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลไม่อิสระ' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลอิสระ' },
        },
    },
    SKEW: {
        description: 'ส่งกลับค่าความเบ้ของการแจกแจง',
        abstract: 'ส่งกลับค่าความเบ้ของการแจกแจง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/skew-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าความเบ้' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าความเบ้ สูงสุด 255 ค่า' },
        },
    },
    SKEW_P: {
        description: 'ส่งกลับค่าความเบ้ของการแจกแจงโดยอิงจากประชากร',
        abstract: 'ส่งกลับค่าความเบ้ของการแจกแจงโดยอิงจากประชากร',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/skew-p-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงแรกที่คุณต้องการหาค่าความเบ้' },
            number2: { name: 'จำนวน2', detail: 'ตัวเลข การอ้างอิงเซลล์ หรือช่วงเพิ่มเติมที่คุณต้องการหาค่าความเบ้ สูงสุด 255 ค่า' },
        },
    },
    SLOPE: {
        description: 'ส่งกลับค่าความชันของเส้นถดถอยเชิงเส้น',
        abstract: 'ส่งกลับค่าความชันของเส้นถดถอยเชิงเส้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/slope-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลไม่อิสระ' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลอิสระ' },
        },
    },
    SMALL: {
        description: 'ส่งกลับค่าที่น้อยที่สุดอันดับที่ k ในชุดข้อมูล',
        abstract: 'ส่งกลับค่าที่น้อยที่สุดอันดับที่ k ในชุดข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/small-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่คุณต้องการหาค่าที่น้อยที่สุดอันดับที่ k' },
            k: { name: 'k', detail: 'ตำแหน่ง (นับจากค่าที่น้อยที่สุด) ในอาร์เรย์หรือช่วงเซลล์ของข้อมูลที่จะส่งกลับ' },
        },
    },
    STANDARDIZE: {
        description: 'ส่งกลับค่ามาตรฐาน (normalized value)',
        abstract: 'ส่งกลับค่ามาตรฐาน (normalized value)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/standardize-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่คุณต้องการทำให้เป็นค่ามาตรฐาน' },
            mean: { name: 'ค่าเฉลี่ย', detail: 'ค่าเฉลี่ยเลขคณิตของการแจกแจง' },
            standardDev: { name: 'ส่วนเบี่ยงเบนมาตรฐาน', detail: 'ส่วนเบี่ยงเบนมาตรฐานของการแจกแจง' },
        },
    },
    STDEV_P: {
        description: 'คำนวณส่วนเบี่ยงเบนมาตรฐานจากประชากรทั้งหมดที่กำหนดเป็นอาร์กิวเมนต์ (ละเว้นค่าตรรกะและข้อความ)',
        abstract: 'คำนวณส่วนเบี่ยงเบนมาตรฐานจากประชากรทั้งหมด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/stdev-p-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'อาร์กิวเมนต์ตัวเลขตัวแรกที่แทนประชากร' },
            number2: { name: 'จำนวน2', detail: 'อาร์กิวเมนต์ตัวเลขที่ 2 ถึง 254 ที่แทนประชากร คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนอาร์กิวเมนต์ที่คั่นด้วยเครื่องหมายจุลภาคได้' },
        },
    },
    STDEV_S: {
        description: 'ประมาณค่าส่วนเบี่ยงเบนมาตรฐานจากกลุ่มตัวอย่าง (ละเว้นค่าตรรกะและข้อความในกลุ่มตัวอย่าง)',
        abstract: 'ประมาณค่าส่วนเบี่ยงเบนมาตรฐานจากกลุ่มตัวอย่าง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/stdev-s-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'อาร์กิวเมนต์ตัวเลขตัวแรกที่แทนตัวอย่างของประชากร คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนอาร์กิวเมนต์ที่คั่นด้วยเครื่องหมายจุลภาคได้' },
            number2: { name: 'จำนวน2', detail: 'อาร์กิวเมนต์ตัวเลขที่ 2 ถึง 254 ที่แทนตัวอย่างของประชากร คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนอาร์กิวเมนต์ที่คั่นด้วยเครื่องหมายจุลภาคได้' },
        },
    },
    STDEVA: {
        description: 'ประมาณค่าส่วนเบี่ยงเบนมาตรฐานจากกลุ่มตัวอย่าง รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        abstract: 'ประมาณค่าส่วนเบี่ยงเบนมาตรฐานจากกลุ่มตัวอย่าง รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/stdeva-function',
            },
        ],
        functionParameter: {
            value1: { name: 'ค่า1', detail: 'อาร์กิวเมนต์ค่าแรกที่แทนตัวอย่างของประชากร คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนอาร์กิวเมนต์ที่คั่นด้วยเครื่องหมายจุลภาคได้' },
            value2: { name: 'ค่า2', detail: 'อาร์กิวเมนต์ค่าที่ 2 ถึง 254 ที่แทนตัวอย่างของประชากร คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนอาร์กิวเมนต์ที่คั่นด้วยเครื่องหมายจุลภาคได้' },
        },
    },
    STDEVPA: {
        description: 'คำนวณส่วนเบี่ยงเบนมาตรฐานจากประชากรทั้งหมดที่กำหนดเป็นอาร์กิวเมนต์ รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        abstract: 'คำนวณส่วนเบี่ยงเบนมาตรฐานจากประชากรทั้งหมด รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/stdevpa-function',
            },
        ],
        functionParameter: {
            value1: { name: 'ค่า1', detail: 'อาร์กิวเมนต์ค่าแรกที่แทนประชากร' },
            value2: { name: 'ค่า2', detail: 'อาร์กิวเมนต์ค่าที่ 2 ถึง 254 ที่แทนประชากร คุณยังสามารถใช้อาร์เรย์เดียวหรือการอ้างอิงไปยังอาร์เรย์แทนอาร์กิวเมนต์ที่คั่นด้วยเครื่องหมายจุลภาคได้' },
        },
    },
    STEYX: {
        description: 'ส่งกลับค่าคลาดเคลื่อนมาตรฐานของค่า y ที่ทำนายสำหรับค่า x แต่ละค่าบนเส้นถดถอย',
        abstract: 'ส่งกลับค่าคลาดเคลื่อนมาตรฐานของค่า y ที่ทำนายสำหรับค่า x แต่ละค่าบนเส้นถดถอย',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/steyx-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลไม่อิสระ' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'อาร์เรย์หรือช่วงข้อมูลอิสระ' },
        },
    },
    T_DIST: {
        description: 'ส่งกลับความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student',
        abstract: 'ส่งกลับความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/t-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าตัวเลขที่ใช้ประเมินการแจกแจง' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนเต็มที่ระบุจำนวนองศาความเป็นอิสระ' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน T.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    T_DIST_2T: {
        description: 'ส่งกลับความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student (สองด้าน)',
        abstract: 'ส่งกลับความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student (สองด้าน)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/t-dist-2t-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าตัวเลขที่ใช้ประเมินการแจกแจง' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนเต็มที่ระบุจำนวนองศาความเป็นอิสระ' },
        },
    },
    T_DIST_RT: {
        description: 'ส่งกลับความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student (ด้านขวา)',
        abstract: 'ส่งกลับความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student (ด้านขวา)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/t-dist-rt-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าตัวเลขที่ใช้ประเมินการแจกแจง' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนเต็มที่ระบุจำนวนองศาความเป็นอิสระ' },
        },
    },
    T_INV: {
        description: 'ส่งกลับค่าผกผันของความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student',
        abstract: 'ส่งกลับค่าผกผันของความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/t-inv-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงแบบ t ของ Student' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนเต็มที่ระบุจำนวนองศาความเป็นอิสระ' },
        },
    },
    T_INV_2T: {
        description: 'ส่งกลับค่าผกผันของความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student (สองด้าน)',
        abstract: 'ส่งกลับค่าผกผันของความน่าจะเป็นสำหรับการแจกแจงแบบ t ของ Student (สองด้าน)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/t-inv-2t-function',
            },
        ],
        functionParameter: {
            probability: { name: 'ความน่าจะเป็น', detail: 'ความน่าจะเป็นที่เกี่ยวข้องกับการแจกแจงแบบ t ของ Student' },
            degFreedom: { name: 'องศาความเป็นอิสระ', detail: 'จำนวนเต็มที่ระบุจำนวนองศาความเป็นอิสระ' },
        },
    },
    T_TEST: {
        description: 'ส่งกลับความน่าจะเป็นที่เกี่ยวข้องกับการทดสอบ t-test ของ Student',
        abstract: 'ส่งกลับความน่าจะเป็นที่เกี่ยวข้องกับการทดสอบ t-test ของ Student',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/t-test-function',
            },
        ],
        functionParameter: {
            array1: { name: 'อาร์เรย์1', detail: 'อาร์เรย์หรือช่วงข้อมูลชุดแรก' },
            array2: { name: 'อาร์เรย์2', detail: 'อาร์เรย์หรือช่วงข้อมูลชุดที่สอง' },
            tails: { name: 'ด้าน', detail: 'ระบุจำนวนด้านของการแจกแจง หาก tails = 1 ฟังก์ชัน T.TEST จะใช้การแจกแจงด้านเดียว หาก tails = 2 ฟังก์ชัน T.TEST จะใช้การแจกแจงสองด้าน' },
            type: { name: 'ประเภท', detail: 'ชนิดของการทดสอบ t-test ที่ต้องการใช้' },
        },
    },
    TREND: {
        description: 'ส่งกลับค่าตามแนวโน้มเชิงเส้น',
        abstract: 'ส่งกลับค่าตามแนวโน้มเชิงเส้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/trend-function',
            },
        ],
        functionParameter: {
            knownYs: { name: 'ค่า_y_ที่ทราบ', detail: 'ชุดค่า y ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = m*x+b' },
            knownXs: { name: 'ค่า_x_ที่ทราบ', detail: 'ชุดค่า x ที่คุณทราบอยู่แล้วตามความสัมพันธ์ y = m*x+b' },
            newXs: { name: 'ค่า_x_ใหม่', detail: 'ค่า x ใหม่ที่คุณต้องการให้ TREND ส่งกลับค่า y ที่สอดคล้องกัน' },
            constb: { name: 'ค่าคงที่', detail: 'ค่าตรรกะที่ระบุว่าจะบังคับให้ค่าคงที่ b เท่ากับ 0 หรือไม่' },
        },
    },
    TRIMMEAN: {
        description: 'ส่งกลับค่าเฉลี่ยของส่วนภายในของชุดข้อมูล (ตัดค่าสูงสุดและต่ำสุดบางส่วนออก)',
        abstract: 'ส่งกลับค่าเฉลี่ยของส่วนภายในของชุดข้อมูล',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/trimmean-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงของค่าที่จะตัดออกแล้วหาค่าเฉลี่ย' },
            percent: { name: 'เปอร์เซ็นต์', detail: 'สัดส่วนของจุดข้อมูลที่ต้องการตัดออกจากการคำนวณ' },
        },
    },
    VAR_P: {
        description: 'คำนวณความแปรปรวนจากประชากรทั้งหมด (ละเว้นค่าตรรกะและข้อความในประชากร)',
        abstract: 'คำนวณความแปรปรวนจากประชากรทั้งหมด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/var-p-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'อาร์กิวเมนต์ตัวเลขตัวแรกที่แทนประชากร' },
            number2: { name: 'จำนวน2', detail: 'อาร์กิวเมนต์ตัวเลขที่ 2 ถึง 254 ที่แทนประชากร' },
        },
    },
    VAR_S: {
        description: 'ประมาณค่าความแปรปรวนจากกลุ่มตัวอย่าง (ละเว้นค่าตรรกะและข้อความในกลุ่มตัวอย่าง)',
        abstract: 'ประมาณค่าความแปรปรวนจากกลุ่มตัวอย่าง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/var-s-function',
            },
        ],
        functionParameter: {
            number1: { name: 'จำนวน1', detail: 'อาร์กิวเมนต์ตัวเลขตัวแรกที่แทนตัวอย่างของประชากร' },
            number2: { name: 'จำนวน2', detail: 'อาร์กิวเมนต์ตัวเลขที่ 2 ถึง 254 ที่แทนตัวอย่างของประชากร' },
        },
    },
    VARA: {
        description: 'ประมาณค่าความแปรปรวนจากกลุ่มตัวอย่าง รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        abstract: 'ประมาณค่าความแปรปรวนจากกลุ่มตัวอย่าง รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/vara-function',
            },
        ],
        functionParameter: {
            value1: { name: 'ค่า1', detail: 'อาร์กิวเมนต์ค่าแรกที่แทนตัวอย่างของประชากร' },
            value2: { name: 'ค่า2', detail: 'อาร์กิวเมนต์ค่าที่ 2 ถึง 254 ที่แทนตัวอย่างของประชากร' },
        },
    },
    VARPA: {
        description: 'คำนวณความแปรปรวนจากประชากรทั้งหมด รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        abstract: 'คำนวณความแปรปรวนจากประชากรทั้งหมด รวมถึงตัวเลข ข้อความ และค่าตรรกะ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/varpa-function',
            },
        ],
        functionParameter: {
            value1: { name: 'ค่า1', detail: 'อาร์กิวเมนต์ค่าแรกที่แทนประชากร' },
            value2: { name: 'ค่า2', detail: 'อาร์กิวเมนต์ค่าที่ 2 ถึง 254 ที่แทนประชากร' },
        },
    },
    WEIBULL_DIST: {
        description: 'ส่งกลับการแจกแจงแบบ Weibull',
        abstract: 'ส่งกลับการแจกแจงแบบ Weibull',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/weibull-dist-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ค่าที่ใช้ประเมินฟังก์ชัน' },
            alpha: { name: 'แอลฟา', detail: 'พารามิเตอร์ของการแจกแจง' },
            beta: { name: 'เบต้า', detail: 'พารามิเตอร์ของการแจกแจง' },
            cumulative: { name: 'สะสม', detail: 'ค่าตรรกะที่กำหนดรูปแบบของฟังก์ชัน หากเป็น TRUE ฟังก์ชัน WEIBULL.DIST จะส่งกลับฟังก์ชันการแจกแจงสะสม หากเป็น FALSE จะส่งกลับฟังก์ชันความหนาแน่นของความน่าจะเป็น' },
        },
    },
    Z_TEST: {
        description: 'ส่งกลับค่าความน่าจะเป็นด้านเดียวของการทดสอบ z-test',
        abstract: 'ส่งกลับค่าความน่าจะเป็นด้านเดียวของการทดสอบ z-test',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/z-test-function',
            },
        ],
        functionParameter: {
            array: { name: 'อาร์เรย์', detail: 'อาร์เรย์หรือช่วงข้อมูลที่ใช้ทดสอบเทียบกับ x' },
            x: { name: 'x', detail: 'ค่าที่ต้องการทดสอบ' },
            sigma: { name: 'ซิกมา', detail: 'ส่วนเบี่ยงเบนมาตรฐานของประชากร (ที่ทราบค่าแล้ว) หากละเว้นจะใช้ส่วนเบี่ยงเบนมาตรฐานของกลุ่มตัวอย่าง' },
        },
    },
};

export default locale;
