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
    BESSELI: {
        description: 'ส่งกลับฟังก์ชันโมดิฟายด์เบสเซล (Modified Bessel Function) In(x)',
        abstract: 'ส่งกลับฟังก์ชันโมดิฟายด์เบสเซล (Modified Bessel Function) In(x)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/besseli-function',
            },
        ],
        functionParameter: {
            x: { name: 'X', detail: 'ค่าที่ใช้หาค่าผลฟังก์ชัน' },
            n: { name: 'N', detail: 'อันดับของฟังก์ชันเบสเซล หาก n ไม่ใช่จำนวนเต็ม จะถูกปัดเศษทิ้ง' },
        },
    },
    BESSELJ: {
        description: 'ส่งกลับฟังก์ชันเบสเซล (Bessel Function) Jn(x)',
        abstract: 'ส่งกลับฟังก์ชันเบสเซล (Bessel Function) Jn(x)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/besselj-function',
            },
        ],
        functionParameter: {
            x: { name: 'X', detail: 'ค่าที่ใช้หาค่าผลฟังก์ชัน' },
            n: { name: 'N', detail: 'อันดับของฟังก์ชันเบสเซล หาก n ไม่ใช่จำนวนเต็ม จะถูกปัดเศษทิ้ง' },
        },
    },
    BESSELK: {
        description: 'ส่งกลับฟังก์ชันโมดิฟายด์เบสเซล (Modified Bessel Function) Kn(x)',
        abstract: 'ส่งกลับฟังก์ชันโมดิฟายด์เบสเซล (Modified Bessel Function) Kn(x)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/besselk-function',
            },
        ],
        functionParameter: {
            x: { name: 'X', detail: 'ค่า x ที่ใช้หาค่าผลฟังก์ชัน' },
            n: { name: 'N', detail: 'อันดับของฟังก์ชันเบสเซล หาก n ไม่ใช่จำนวนเต็ม จะถูกปัดเศษทิ้ง' },
        },
    },
    BESSELY: {
        description: 'ส่งกลับฟังก์ชันเบสเซล (Bessel Function) Yn(x)',
        abstract: 'ส่งกลับฟังก์ชันเบสเซล (Bessel Function) Yn(x)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bessely-function',
            },
        ],
        functionParameter: {
            x: { name: 'X', detail: 'ค่าที่ใช้หาค่าผลฟังก์ชัน' },
            n: { name: 'N', detail: 'อันดับของฟังก์ชันเบสเซล หาก n ไม่ใช่จำนวนเต็ม จะถูกปัดเศษทิ้ง' },
        },
    },
    BIN2DEC: {
        description: 'แปลงเลขฐานสองเป็นเลขฐานสิบ',
        abstract: 'แปลงเลขฐานสองเป็นเลขฐานสิบ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bin2dec-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานสองที่คุณต้องการแปลง' },
        },
    },
    BIN2HEX: {
        description: 'แปลงเลขฐานสองเป็นเลขฐานสิบหก',
        abstract: 'แปลงเลขฐานสองเป็นเลขฐานสิบหก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bin2hex-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานสองที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
    BIN2OCT: {
        description: 'แปลงเลขฐานสองเป็นเลขฐานแปด',
        abstract: 'แปลงเลขฐานสองเป็นเลขฐานแปด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bin2oct-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'จำเป็น. เลขฐานสองที่คุณต้องการแปลง ตัวเลขต้องมีไม่เกิน 10 อักขระ (10 บิต) บิตที่มีนัยสำคัญสูงสุดเป็นบิตเครื่องหมาย และอีก 9 บิตที่เหลือเป็นบิตขนาด ตัวเลขลบจะแทนด้วยรูปแบบส่วนเติมเต็มของสอง (two\'s-complement)' },
            places: { name: 'จำนวนหลัก', detail: 'ไม่บังคับ. จำนวนอักขระที่ต้องการใช้ หากละเว้น BIN2OCT จะใช้จำนวนอักขระขั้นต่ำที่จำเป็น พารามิเตอร์นี้มีประโยชน์สำหรับเติมเลข 0 นำหน้าค่าที่ส่งกลับ' },
        },
    },
    BITAND: {
        description: 'ส่งกลับผลของการดำเนินการตรรกะ \'AND\' ของสองตัวเลขในรูปของบิต',
        abstract: 'ส่งกลับผลของการดำเนินการตรรกะ \'AND\' ของสองตัวเลขในรูปของบิต',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bitand-function',
            },
        ],
        functionParameter: {
            number1: { name: 'ตัวเลข 1', detail: 'จำเป็น. ต้องอยู่ในรูปเลขฐานสิบและมีค่ามากกว่าหรือเท่ากับ 0' },
            number2: { name: 'ตัวเลข 2', detail: 'จำเป็น. ต้องอยู่ในรูปเลขฐานสิบและมีค่ามากกว่าหรือเท่ากับ 0' },
        },
    },
    BITLSHIFT: {
        description: 'ส่งกลับตัวเลขที่เลื่อนไปทางซ้ายจำนวน shift_amount บิต',
        abstract: 'ส่งกลับตัวเลขที่เลื่อนไปทางซ้ายจำนวน shift_amount บิต',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bitlshift-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'ตัวเลขต้องเป็นจำนวนเต็มที่มากกว่าหรือเท่ากับ 0' },
            shiftAmount: { name: 'จำนวนบิตที่เลื่อน', detail: 'จำนวนบิตที่เลื่อนต้องเป็นจำนวนเต็ม' },
        },
    },
    BITOR: {
        description: 'ส่งกลับผลของการดำเนินการตรรกะ \'OR\' ของสองตัวเลขในรูปของบิต',
        abstract: 'ส่งกลับผลของการดำเนินการตรรกะ \'OR\' ของสองตัวเลขในรูปของบิต',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bitor-function',
            },
        ],
        functionParameter: {
            number1: { name: 'ตัวเลข 1', detail: 'ต้องอยู่ในรูปเลขฐานสิบและมีค่ามากกว่าหรือเท่ากับ 0' },
            number2: { name: 'ตัวเลข 2', detail: 'ต้องอยู่ในรูปเลขฐานสิบและมีค่ามากกว่าหรือเท่ากับ 0' },
        },
    },
    BITRSHIFT: {
        description: 'ส่งกลับตัวเลขที่เลื่อนไปทางขวาจำนวน shift_amount บิต',
        abstract: 'ส่งกลับตัวเลขที่เลื่อนไปทางขวาจำนวน shift_amount บิต',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bitrshift-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'ตัวเลขต้องเป็นจำนวนเต็มที่มากกว่าหรือเท่ากับ 0' },
            shiftAmount: { name: 'จำนวนบิตที่เลื่อน', detail: 'จำนวนบิตที่เลื่อนต้องเป็นจำนวนเต็ม' },
        },
    },
    BITXOR: {
        description: 'ส่งกลับผลของการดำเนินการตรรกะ \'EXCLUSIVE OR\' ของสองตัวเลขในรูปของบิต',
        abstract: 'ส่งกลับผลของการดำเนินการตรรกะ \'EXCLUSIVE OR\' ของสองตัวเลขในรูปของบิต',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/bitxor-function',
            },
        ],
        functionParameter: {
            number1: { name: 'ตัวเลข 1', detail: 'ต้องอยู่ในรูปเลขฐานสิบและมีค่ามากกว่าหรือเท่ากับ 0' },
            number2: { name: 'ตัวเลข 2', detail: 'ต้องอยู่ในรูปเลขฐานสิบและมีค่ามากกว่าหรือเท่ากับ 0' },
        },
    },
    COMPLEX: {
        description: 'แปลงสัมประสิทธิ์ของส่วนจริงและส่วนจินตภาพเป็นจำนวนเชิงซ้อน',
        abstract: 'แปลงสัมประสิทธิ์ของส่วนจริงและส่วนจินตภาพเป็นจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/complex-function',
            },
        ],
        functionParameter: {
            realNum: { name: 'ส่วนจริง', detail: 'สัมประสิทธิ์ของส่วนจริงของจำนวนเชิงซ้อน' },
            iNum: { name: 'ส่วนจินตภาพ', detail: 'สัมประสิทธิ์ของส่วนจินตภาพของจำนวนเชิงซ้อน' },
            suffix: { name: 'อักขระต่อท้าย', detail: 'อักขระต่อท้ายส่วนจินตภาพของจำนวนเชิงซ้อน หากละเว้นจะถือว่าอักขระต่อท้ายคือ "i"' },
        },
    },
    CONVERT: {
        description: 'แปลงจำนวนจากระบบหน่วยวัดหนึ่งเป็นอีกระบบหนึ่ง',
        abstract: 'แปลงจำนวนจากระบบหน่วยวัดหนึ่งเป็นอีกระบบหนึ่ง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/convert-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'ค่าที่มีหน่วยวัดเป็นหน่วยต้นทางที่ต้องการแปลง' },
            fromUnit: { name: 'หน่วยต้นทาง', detail: 'หน่วยวัดของจำนวนที่ระบุ' },
            toUnit: { name: 'หน่วยปลายทาง', detail: 'หน่วยวัดของผลลัพธ์' },
        },
    },
    DEC2BIN: {
        description: 'แปลงเลขฐานสิบเป็นเลขฐานสอง',
        abstract: 'แปลงเลขฐานสิบเป็นเลขฐานสอง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/dec2bin-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'จำนวนเต็มฐานสิบที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
    DEC2HEX: {
        description: 'แปลงเลขฐานสิบเป็นเลขฐานสิบหก',
        abstract: 'แปลงเลขฐานสิบเป็นเลขฐานสิบหก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/dec2hex-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'จำนวนเต็มฐานสิบที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
    DEC2OCT: {
        description: 'แปลงเลขฐานสิบเป็นเลขฐานแปด',
        abstract: 'แปลงเลขฐานสิบเป็นเลขฐานแปด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/dec2oct-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'จำนวนเต็มฐานสิบที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
    DELTA: {
        description: 'ทดสอบว่าจำนวนสองจำนวนมีค่าเท่ากันหรือไม่',
        abstract: 'ทดสอบว่าจำนวนสองจำนวนมีค่าเท่ากันหรือไม่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/delta-function',
            },
        ],
        functionParameter: {
            number1: { name: 'ตัวเลข 1', detail: 'จำนวนแรก' },
            number2: { name: 'ตัวเลข 2', detail: 'จำนวนที่สอง หากละเว้นจะถือว่ามีค่าเป็นศูนย์' },
        },
    },
    ERF: {
        description: 'ส่งกลับฟังก์ชันข้อผิดพลาด (Error Function)',
        abstract: 'ส่งกลับฟังก์ชันข้อผิดพลาด (Error Function)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/erf-function',
            },
        ],
        functionParameter: {
            lowerLimit: { name: 'ขีดจำกัดล่าง', detail: 'ขอบเขตล่างของการอินทิเกรต ERF' },
            upperLimit: { name: 'ขีดจำกัดบน', detail: 'ขอบเขตบนของการอินทิเกรต ERF หากละเว้น ERF จะอินทิเกรตระหว่างศูนย์ถึงขีดจำกัดล่าง' },
        },
    },
    ERF_PRECISE: {
        description: 'ส่งกลับฟังก์ชันข้อผิดพลาด (Error Function)',
        abstract: 'ส่งกลับฟังก์ชันข้อผิดพลาด (Error Function)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/erf-precise-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ขอบเขตล่างสำหรับการอินทิเกรต ERF.PRECISE' },
        },
    },
    ERFC: {
        description: 'ส่งกลับฟังก์ชันค่าผิดพลาดเติมเต็ม (Complementary Error Function)',
        abstract: 'ส่งกลับฟังก์ชันค่าผิดพลาดเติมเต็ม (Complementary Error Function)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/erfc-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ขอบเขตล่างสำหรับการอินทิเกรต ERFC' },
        },
    },
    ERFC_PRECISE: {
        description: 'ส่งกลับฟังก์ชัน ERF เติมเต็มที่อินทิเกรตระหว่าง x ถึงอนันต์',
        abstract: 'ส่งกลับฟังก์ชัน ERF เติมเต็มที่อินทิเกรตระหว่าง x ถึงอนันต์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/erfc-precise-function',
            },
        ],
        functionParameter: {
            x: { name: 'x', detail: 'ขอบเขตล่างสำหรับการอินทิเกรต ERFC.PRECISE' },
        },
    },
    GESTEP: {
        description: 'ทดสอบว่าจำนวนที่ระบุมีค่ามากกว่าค่าที่ใช้เป็นตัวเทียบหรือไม่',
        abstract: 'ทดสอบว่าจำนวนที่ระบุมีค่ามากกว่าค่าที่ใช้เป็นตัวเทียบหรือไม่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/gestep-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'ค่าที่ต้องการทดสอบเทียบกับค่าตัวเทียบ' },
            step: { name: 'ค่าตัวเทียบ', detail: 'ค่าที่ใช้เป็นตัวเทียบ หากละเว้นค่าตัวเทียบ GESTEP จะใช้ค่าศูนย์' },
        },
    },
    HEX2BIN: {
        description: 'แปลงเลขฐานสิบหกเป็นเลขฐานสอง',
        abstract: 'แปลงเลขฐานสิบหกเป็นเลขฐานสอง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/hex2bin-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานสิบหกที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
    HEX2DEC: {
        description: 'แปลงเลขฐานสิบหกเป็นเลขฐานสิบ',
        abstract: 'แปลงเลขฐานสิบหกเป็นเลขฐานสิบ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/hex2dec-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานสิบหกที่คุณต้องการแปลง' },
        },
    },
    HEX2OCT: {
        description: 'แปลงเลขฐานสิบหกเป็นเลขฐานแปด',
        abstract: 'แปลงเลขฐานสิบหกเป็นเลขฐานแปด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/hex2oct-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานสิบหกที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
    IMABS: {
        description: 'ส่งกลับค่าสัมบูรณ์ (โมดูลัส) ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับค่าสัมบูรณ์ (โมดูลัส) ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imabs-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่าสัมบูรณ์' },
        },
    },
    IMAGINARY: {
        description: 'ส่งกลับสัมประสิทธิ์ของส่วนจินตภาพของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับสัมประสิทธิ์ของส่วนจินตภาพของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imaginary-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาสัมประสิทธิ์ของส่วนจินตภาพ' },
        },
    },
    IMARGUMENT: {
        description: 'ส่งกลับค่าอาร์กิวเมนต์ θ (ทีต้า) ซึ่งเป็นค่ามุมในหน่วยเรเดียน',
        abstract: 'ส่งกลับค่าอาร์กิวเมนต์ θ (ทีต้า) ซึ่งเป็นค่ามุมในหน่วยเรเดียน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imargument-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่าอาร์กิวเมนต์ θ (ทีต้า)' },
        },
    },
    IMCONJUGATE: {
        description: 'ส่งกลับสังยุคของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับสังยุคของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imconjugate-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาสังยุค' },
        },
    },
    IMCOS: {
        description: 'ส่งกลับค่าโคไซน์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับค่าโคไซน์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imcos-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่าโคไซน์' },
        },
    },
    IMCOSH: {
        description: 'ส่งกลับไฮเพอร์โบลิกโคไซน์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับไฮเพอร์โบลิกโคไซน์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imcosh-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าไฮเพอร์โบลิกโคไซน์' },
        },
    },
    IMCOT: {
        description: 'ส่งกลับโคแทนเจนต์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับโคแทนเจนต์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imcot-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าโคแทนเจนต์' },
        },
    },
    IMCOTH: {
        description: 'ฟังก์ชัน IMCOTH ส่งกลับไฮเพอร์โบลิกโคแทนเจนต์ของจำนวนเชิงซ้อนที่ระบุ ตัวอย่างเช่น จำนวนเชิงซ้อน "x+yi" จะส่งกลับ "coth(x+yi)"',
        abstract: 'ฟังก์ชัน IMCOTH ส่งกลับไฮเพอร์โบลิกโคแทนเจนต์ของจำนวนเชิงซ้อนที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/9366256?hl=th',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าไฮเพอร์โบลิกโคแทนเจนต์ อาจเป็นผลลัพธ์ของฟังก์ชัน COMPLEX จำนวนจริงที่ตีความเป็นจำนวนเชิงซ้อนซึ่งมีส่วนจินตภาพเท่ากับ 0 หรือสตริงในรูปแบบ "x+yi" โดยที่ x และ y เป็นตัวเลข' },
        },
    },
    IMCSC: {
        description: 'ส่งกลับโคซีแคนท์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับโคซีแคนท์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imcsc-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าโคซีแคนท์' },
        },
    },
    IMCSCH: {
        description: 'ส่งกลับไฮเพอร์โบลิกโคซีแคนท์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับไฮเพอร์โบลิกโคซีแคนท์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imcsch-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าไฮเพอร์โบลิกโคซีแคนท์' },
        },
    },
    IMDIV: {
        description: 'ส่งกลับผลหารของจำนวนเชิงซ้อนสองจำนวนในรูปแบบข้อความ x + yi หรือ x + yj',
        abstract: 'ส่งกลับผลหารของจำนวนเชิงซ้อนสองจำนวนในรูปแบบข้อความ x + yi หรือ x + yj',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imdiv-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'จำนวนเชิงซ้อน 1', detail: 'จำเป็น. จำนวนเชิงซ้อนที่เป็นตัวเศษหรือตัวตั้ง' },
            inumber2: { name: 'จำนวนเชิงซ้อน 2', detail: 'จำเป็น. จำนวนเชิงซ้อนที่เป็นตัวส่วนหรือตัวหาร' },
        },
    },
    IMEXP: {
        description: 'ส่งกลับค่าเอ็กซ์โพเนนเชียลของจำนวนเชิงซ้อนในรูปแบบข้อความ x + yi หรือ x + yj',
        abstract: 'ส่งกลับค่าเอ็กซ์โพเนนเชียลของจำนวนเชิงซ้อนในรูปแบบข้อความ x + yi หรือ x + yj',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imexp-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำเป็น. จำนวนเชิงซ้อนที่คุณต้องการหาค่าเอ็กซ์โพเนนเชียล' },
        },
    },
    IMLN: {
        description: 'ส่งกลับค่าลอการิทึมธรรมชาติของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับค่าลอการิทึมธรรมชาติของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imln-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่าลอการิทึมธรรมชาติ' },
        },
    },
    IMLOG: {
        description: 'ฟังก์ชัน IMLOG ส่งกลับค่าลอการิทึมของจำนวนเชิงซ้อนสำหรับฐานที่ระบุ',
        abstract: 'ฟังก์ชัน IMLOG ส่งกลับค่าลอการิทึมของจำนวนเชิงซ้อนสำหรับฐานที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/9366486?hl=th',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'ค่าอินพุตของฟังก์ชันลอการิทึม สามารถระบุเป็นตัวเลขธรรมดา เช่น 1 เพื่อตีความเป็นจำนวนจริง หรือระบุเป็นข้อความในเครื่องหมายอัญประกาศเพื่อกำหนดทั้งสัมประสิทธิ์ส่วนจริงและส่วนจินตภาพ' },
            base: { name: 'ฐาน', detail: 'ฐานที่ใช้ในการคำนวณลอการิทึม ต้องเป็นจำนวนจริงบวก' },
        },
    },
    IMLOG10: {
        description: 'ส่งกลับค่าลอการิทึมฐาน 10 ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับค่าลอการิทึมฐาน 10 ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imlog10-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่าลอการิทึมฐาน 10' },
        },
    },
    IMLOG2: {
        description: 'ส่งกลับค่าลอการิทึมฐาน 2 ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับค่าลอการิทึมฐาน 2 ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imlog2-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่าลอการิทึมฐาน 2' },
        },
    },
    IMPOWER: {
        description: 'ส่งกลับจำนวนเชิงซ้อนยกกำลังที่มีเลขชี้กำลังเป็นจำนวนเต็ม',
        abstract: 'ส่งกลับจำนวนเชิงซ้อนยกกำลังที่มีเลขชี้กำลังเป็นจำนวนเต็ม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/impower-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการยกกำลัง' },
            number: { name: 'เลขชี้กำลัง', detail: 'เลขชี้กำลังที่คุณต้องการยกกำลังให้จำนวนเชิงซ้อน' },
        },
    },
    IMPRODUCT: {
        description: 'ส่งกลับผลคูณของจำนวนเชิงซ้อนตั้งแต่ 1 ถึง 255 จำนวน',
        abstract: 'ส่งกลับผลคูณของจำนวนเชิงซ้อนตั้งแต่ 1 ถึง 255 จำนวน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/improduct-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'จำนวนเชิงซ้อน 1', detail: 'จำนวนเชิงซ้อนตั้งแต่ 1 ถึง 255 จำนวนที่จะนำมาคูณกัน' },
            inumber2: { name: 'จำนวนเชิงซ้อน 2', detail: 'จำนวนเชิงซ้อนตั้งแต่ 1 ถึง 255 จำนวนที่จะนำมาคูณกัน' },
        },
    },
    IMREAL: {
        description: 'ส่งกลับสัมประสิทธิ์ของส่วนจริงของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับสัมประสิทธิ์ของส่วนจริงของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imreal-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาสัมประสิทธิ์ของส่วนจริง' },
        },
    },
    IMSEC: {
        description: 'ส่งกลับซีแคนท์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับซีแคนท์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imsec-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าซีแคนท์' },
        },
    },
    IMSECH: {
        description: 'ส่งกลับไฮเพอร์โบลิกซีแคนท์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับไฮเพอร์โบลิกซีแคนท์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imsech-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าไฮเพอร์โบลิกซีแคนท์' },
        },
    },
    IMSIN: {
        description: 'ส่งกลับค่าไซน์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับค่าไซน์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imsin-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่าไซน์' },
        },
    },
    IMSINH: {
        description: 'ส่งกลับไฮเพอร์โบลิกไซน์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับไฮเพอร์โบลิกไซน์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imsinh-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าไฮเพอร์โบลิกไซน์' },
        },
    },
    IMSQRT: {
        description: 'ส่งกลับค่ารากที่สองของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับค่ารากที่สองของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imsqrt-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการหาค่ารากที่สอง' },
        },
    },
    IMSUB: {
        description: 'ส่งกลับผลต่างระหว่างจำนวนเชิงซ้อนสองจำนวน',
        abstract: 'ส่งกลับผลต่างระหว่างจำนวนเชิงซ้อนสองจำนวน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imsub-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'จำนวนเชิงซ้อน 1', detail: 'จำนวนเชิงซ้อนที่จะนำจำนวนเชิงซ้อน 2 มาลบออก' },
            inumber2: { name: 'จำนวนเชิงซ้อน 2', detail: 'จำนวนเชิงซ้อนที่จะลบออกจากจำนวนเชิงซ้อน 1' },
        },
    },
    IMSUM: {
        description: 'ส่งกลับผลรวมของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับผลรวมของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imsum-function',
            },
        ],
        functionParameter: {
            inumber1: { name: 'จำนวนเชิงซ้อน 1', detail: 'จำนวนเชิงซ้อนตั้งแต่ 1 ถึง 255 จำนวนที่จะนำมาบวกกัน' },
            inumber2: { name: 'จำนวนเชิงซ้อน 2', detail: 'จำนวนเชิงซ้อนตั้งแต่ 1 ถึง 255 จำนวนที่จะนำมาบวกกัน' },
        },
    },
    IMTAN: {
        description: 'ส่งกลับแทนเจนต์ของจำนวนเชิงซ้อน',
        abstract: 'ส่งกลับแทนเจนต์ของจำนวนเชิงซ้อน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/imtan-function',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าแทนเจนต์' },
        },
    },
    IMTANH: {
        description: 'ฟังก์ชัน IMTANH ส่งกลับไฮเพอร์โบลิกแทนเจนต์ของจำนวนเชิงซ้อนที่ระบุ ตัวอย่างเช่น จำนวนเชิงซ้อน "x+yi" จะส่งกลับ "tanh(x+yi)"',
        abstract: 'ฟังก์ชัน IMTANH ส่งกลับไฮเพอร์โบลิกแทนเจนต์ของจำนวนเชิงซ้อนที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/9366655?hl=th',
            },
        ],
        functionParameter: {
            inumber: { name: 'จำนวนเชิงซ้อน', detail: 'จำนวนเชิงซ้อนที่คุณต้องการคำนวณค่าไฮเพอร์โบลิกแทนเจนต์ อาจเป็นผลลัพธ์ของฟังก์ชัน COMPLEX จำนวนจริงที่ตีความเป็นจำนวนเชิงซ้อนซึ่งมีส่วนจินตภาพเท่ากับ 0 หรือสตริงในรูปแบบ "x+yi" โดยที่ x และ y เป็นตัวเลข' },
        },
    },
    OCT2BIN: {
        description: 'แปลงเลขฐานแปดเป็นเลขฐานสอง',
        abstract: 'แปลงเลขฐานแปดเป็นเลขฐานสอง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/oct2bin-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานแปดที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
    OCT2DEC: {
        description: 'แปลงเลขฐานแปดเป็นเลขฐานสิบ',
        abstract: 'แปลงเลขฐานแปดเป็นเลขฐานสิบ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/oct2dec-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานแปดที่คุณต้องการแปลง' },
        },
    },
    OCT2HEX: {
        description: 'แปลงเลขฐานแปดเป็นเลขฐานสิบหก',
        abstract: 'แปลงเลขฐานแปดเป็นเลขฐานสิบหก',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/oct2hex-function',
            },
        ],
        functionParameter: {
            number: { name: 'ตัวเลข', detail: 'เลขฐานแปดที่คุณต้องการแปลง' },
            places: { name: 'จำนวนหลัก', detail: 'จำนวนอักขระที่ต้องการใช้' },
        },
    },
};

export default locale;
