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
    ACCRINT: {
        description: 'ส่งกลับดอกเบี้ยค้างรับสำหรับหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        abstract: 'ส่งกลับดอกเบี้ยค้างรับสำหรับหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/accrint-function',
            },
        ],
        functionParameter: {
            issue: { name: 'issue', detail: 'วันที่ออกจำหน่ายของหลักทรัพย์' },
            firstInterest: { name: 'first_interest', detail: 'วันที่ชำระดอกเบี้ยครั้งแรกของหลักทรัพย์' },
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยรายปีของหลักทรัพย์' },
            par: { name: 'par', detail: 'มูลค่าที่ตราไว้ของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
            calcMethod: { name: 'calc_method', detail: 'ค่าตรรกะ: ดอกเบี้ยค้างรับจากวันที่ออกจำหน่าย = TRUE หรือไม่ใส่ค่า; ดอกเบี้ยค้างรับจากวันจ่ายดอกเบี้ยครั้งล่าสุด = FALSE' },
        },
    },
    ACCRINTM: {
        description: 'ส่งกลับดอกเบี้ยค้างรับสำหรับหลักทรัพย์ที่จ่ายดอกเบี้ยในวันครบกำหนดไถ่ถอน',
        abstract: 'ส่งกลับดอกเบี้ยค้างรับสำหรับหลักทรัพย์ที่จ่ายดอกเบี้ยในวันครบกำหนดไถ่ถอน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/accrintm-function',
            },
        ],
        functionParameter: {
            issue: { name: 'issue', detail: 'วันที่ออกจำหน่ายของหลักทรัพย์' },
            settlement: { name: 'settlement', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยรายปีของหลักทรัพย์' },
            par: { name: 'par', detail: 'มูลค่าที่ตราไว้ของหลักทรัพย์' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    AMORDEGRC: {
        description: 'ส่งกลับค่าเสื่อมราคาสำหรับแต่ละงวดบัญชีโดยใช้สัมประสิทธิ์ค่าเสื่อมราคา',
        abstract: 'ส่งกลับค่าเสื่อมราคาสำหรับแต่ละงวดบัญชีโดยใช้สัมประสิทธิ์ค่าเสื่อมราคา',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/amordegrc-function',
            },
        ],
        functionParameter: {
            cost: { name: 'cost', detail: 'ราคาทุนของสินทรัพย์' },
            datePurchased: { name: 'date_purchased', detail: 'วันที่ซื้อสินทรัพย์' },
            firstPeriod: { name: 'first_period', detail: 'วันที่สิ้นสุดงวดแรก' },
            salvage: { name: 'salvage', detail: 'มูลค่าซากเมื่อสิ้นอายุสินทรัพย์' },
            period: { name: 'period', detail: 'งวดเวลา' },
            rate: { name: 'rate', detail: 'อัตราค่าเสื่อมราคา' },
            basis: { name: 'basis', detail: 'เกณฑ์การนับจำนวนวันต่อปีที่จะใช้' },
        },
    },
    AMORLINC: {
        description: 'ส่งกลับค่าเสื่อมราคาสำหรับแต่ละงวดบัญชี',
        abstract: 'ส่งกลับค่าเสื่อมราคาสำหรับแต่ละงวดบัญชี',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/amorlinc-function',
            },
        ],
        functionParameter: {
            cost: { name: 'cost', detail: 'ราคาทุนของสินทรัพย์' },
            datePurchased: { name: 'date_purchased', detail: 'วันที่ซื้อสินทรัพย์' },
            firstPeriod: { name: 'first_period', detail: 'วันที่สิ้นสุดงวดแรก' },
            salvage: { name: 'salvage', detail: 'มูลค่าซากเมื่อสิ้นอายุสินทรัพย์' },
            period: { name: 'period', detail: 'งวดเวลา' },
            rate: { name: 'rate', detail: 'อัตราค่าเสื่อมราคา' },
            basis: { name: 'basis', detail: 'เกณฑ์การนับจำนวนวันต่อปีที่จะใช้' },
        },
    },
    COUPDAYBS: {
        description: 'ส่งกลับจำนวนวันตั้งแต่วันที่เริ่มต้นงวดการจ่ายดอกเบี้ยถึงวันที่ชำระค่าซื้อขาย',
        abstract: 'ส่งกลับจำนวนวันตั้งแต่วันที่เริ่มต้นงวดการจ่ายดอกเบี้ยถึงวันที่ชำระค่าซื้อขาย',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/coupdaybs-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    COUPDAYS: {
        description: 'ส่งกลับจำนวนวันในงวดการจ่ายดอกเบี้ยที่รวมวันที่ชำระค่าซื้อขายอยู่',
        abstract: 'ส่งกลับจำนวนวันในงวดการจ่ายดอกเบี้ยที่รวมวันที่ชำระค่าซื้อขายอยู่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/coupdays-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    COUPDAYSNC: {
        description: 'ส่งกลับจำนวนวันตั้งแต่วันที่ชำระค่าซื้อขายถึงวันที่จ่ายดอกเบี้ยงวดถัดไป',
        abstract: 'ส่งกลับจำนวนวันตั้งแต่วันที่ชำระค่าซื้อขายถึงวันที่จ่ายดอกเบี้ยงวดถัดไป',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/coupdaysnc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    COUPNCD: {
        description: 'ส่งกลับวันจ่ายดอกเบี้ยงวดถัดไปหลังจากวันที่ชำระค่าซื้อขาย',
        abstract: 'ส่งกลับวันจ่ายดอกเบี้ยงวดถัดไปหลังจากวันที่ชำระค่าซื้อขาย',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/coupncd-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    COUPNUM: {
        description: 'ส่งกลับจำนวนครั้งในการจ่ายดอกเบี้ยระหว่างวันที่ชำระค่าซื้อขายและวันครบกำหนดไถ่ถอน',
        abstract: 'ส่งกลับจำนวนครั้งในการจ่ายดอกเบี้ยระหว่างวันที่ชำระค่าซื้อขายและวันครบกำหนดไถ่ถอน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/coupnum-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    COUPPCD: {
        description: 'ส่งกลับวันจ่ายดอกเบี้ยงวดที่ผ่านมาก่อนวันที่ชำระค่าซื้อขาย',
        abstract: 'ส่งกลับวันจ่ายดอกเบี้ยงวดที่ผ่านมาก่อนวันที่ชำระค่าซื้อขาย',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/couppcd-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    CUMIPMT: {
        description: 'ส่งกลับดอกเบี้ยสะสมที่ชำระในระหว่างสองงวด',
        abstract: 'ส่งกลับดอกเบี้ยสะสมที่ชำระในระหว่างสองงวด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cumipmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ย' },
            nper: { name: 'nper', detail: 'จำนวนงวดทั้งหมดในการผ่อนชำระ' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบัน (Present Value)' },
            startPeriod: { name: 'start_period', detail: 'งวดแรกของการคำนวณ งวดการชำระเงินจะเริ่มนับตั้งแต่ 1' },
            endPeriod: { name: 'end_period', detail: 'งวดสุดท้ายของการคำนวณ' },
            type: { name: 'type', detail: 'ชนิดของช่วงเวลาในการชำระเงิน' },
        },
    },
    CUMPRINC: {
        description: 'ส่งกลับเงินต้นสะสมที่ได้ชำระสำหรับเงินกู้ในระหว่างสองงวด',
        abstract: 'ส่งกลับเงินต้นสะสมที่ได้ชำระสำหรับเงินกู้ในระหว่างสองงวด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/cumprinc-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ย' },
            nper: { name: 'nper', detail: 'จำนวนงวดทั้งหมดในการผ่อนชำระ' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบัน (Present Value)' },
            startPeriod: { name: 'start_period', detail: 'งวดแรกของการคำนวณ งวดการชำระเงินจะเริ่มนับตั้งแต่ 1' },
            endPeriod: { name: 'end_period', detail: 'งวดสุดท้ายของการคำนวณ' },
            type: { name: 'type', detail: 'ชนิดของช่วงเวลาในการชำระเงิน' },
        },
    },
    DB: {
        description: 'ส่งกลับค่าเสื่อมราคาของสินทรัพย์สำหรับงวดที่ระบุโดยใช้วิธี fixed-declining balance',
        abstract: 'ส่งกลับค่าเสื่อมราคาของสินทรัพย์สำหรับงวดที่ระบุโดยใช้วิธี fixed-declining balance',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/db-function',
            },
        ],
        functionParameter: {
            cost: { name: 'cost', detail: 'ราคาทุนเริ่มต้นของสินทรัพย์' },
            salvage: { name: 'salvage', detail: 'มูลค่าเมื่อสิ้นสุดการคิดค่าเสื่อมราคา (บางครั้งเรียกว่ามูลค่าซากของสินทรัพย์)' },
            life: { name: 'life', detail: 'จำนวนงวดทั้งหมดที่สินทรัพย์ถูกคิดค่าเสื่อมราคา (บางครั้งเรียกว่าอายุการใช้งานของสินทรัพย์)' },
            period: { name: 'period', detail: 'งวดที่ต้องการคำนวณค่าเสื่อมราคา' },
            month: { name: 'month', detail: 'จำนวนเดือนในปีแรก หากละเว้นค่า month ระบบจะถือว่าเป็น 12' },
        },
    },
    DDB: {
        description: 'ส่งกลับค่าเสื่อมราคาของสินทรัพย์สำหรับงวดที่ระบุโดยใช้วิธี double-declining balance หรือวิธีอื่นที่คุณระบุ',
        abstract: 'ส่งกลับค่าเสื่อมราคาของสินทรัพย์สำหรับงวดที่ระบุโดยใช้วิธี double-declining balance หรือวิธีอื่นที่คุณระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ddb-function',
            },
        ],
        functionParameter: {
            cost: { name: 'cost', detail: 'ราคาทุนเริ่มต้นของสินทรัพย์' },
            salvage: { name: 'salvage', detail: 'มูลค่าเมื่อสิ้นสุดการคิดค่าเสื่อมราคา (บางครั้งเรียกว่ามูลค่าซากของสินทรัพย์)' },
            life: { name: 'life', detail: 'จำนวนงวดทั้งหมดที่สินทรัพย์ถูกคิดค่าเสื่อมราคา (บางครั้งเรียกว่าอายุการใช้งานของสินทรัพย์)' },
            period: { name: 'period', detail: 'งวดที่ต้องการคำนวณค่าเสื่อมราคา' },
            factor: { name: 'factor', detail: 'อัตราการลดลงของยอดคงเหลือ หากละเว้นค่า factor ระบบจะถือว่าเป็น 2 (วิธี double-declining balance)' },
        },
    },
    DISC: {
        description: 'ส่งกลับอัตราส่วนลดของหลักทรัพย์',
        abstract: 'ส่งกลับอัตราส่วนลดของหลักทรัพย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/disc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            pr: { name: 'pr', detail: 'ราคาของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    DOLLARDE: {
        description: 'แปลงราคาดอลลาร์ในรูปแบบเลขเศษส่วนเป็นราคาดอลลาร์ในรูปแบบเลขทศนิยม',
        abstract: 'แปลงราคาดอลลาร์ในรูปแบบเลขเศษส่วนเป็นราคาดอลลาร์ในรูปแบบเลขทศนิยม',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/dollarde-function',
            },
        ],
        functionParameter: {
            fractionalDollar: { name: 'fractional_dollar', detail: 'ตัวเลขที่แสดงเป็นส่วนจำนวนเต็มและส่วนเศษส่วน โดยคั่นด้วยจุดทศนิยม' },
            fraction: { name: 'fraction', detail: 'จำนวนเต็มที่จะใช้เป็นตัวส่วนในเลขเศษส่วน' },
        },
    },
    DOLLARFR: {
        description: 'แปลงราคาดอลลาร์ในรูปแบบเลขทศนิยมเป็นราคาดอลลาร์ในรูปแบบเลขเศษส่วน',
        abstract: 'แปลงราคาดอลลาร์ในรูปแบบเลขทศนิยมเป็นราคาดอลลาร์ในรูปแบบเลขเศษส่วน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/dollarfr-function',
            },
        ],
        functionParameter: {
            decimalDollar: { name: 'decimal_dollar', detail: 'เลขทศนิยม' },
            fraction: { name: 'fraction', detail: 'จำนวนเต็มที่จะใช้เป็นตัวส่วนในเลขเศษส่วน' },
        },
    },
    DURATION: {
        description: 'ส่งกลับระยะเวลาต่อปีของหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        abstract: 'ส่งกลับระยะเวลาต่อปีของหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/duration-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            coupon: { name: 'coupon', detail: 'อัตราดอกเบี้ยรายปีของหลักทรัพย์' },
            yld: { name: 'yld', detail: 'อัตราผลตอบแทนรายปีของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    EFFECT: {
        description: 'ส่งกลับอัตราดอกเบี้ยที่แท้จริงต่อปี เมื่อกำหนดอัตราดอกเบี้ยที่ระบุต่อปีและจำนวนงวดที่คิดทบต้นต่อปี',
        abstract: 'ส่งกลับอัตราดอกเบี้ยที่แท้จริงต่อปี เมื่อกำหนดอัตราดอกเบี้ยที่ระบุต่อปีและจำนวนงวดที่คิดทบต้นต่อปี',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/effect-function',
            },
        ],
        functionParameter: {
            nominalRate: { name: 'nominal_rate', detail: 'จำเป็น. อัตราดอกเบี้ยที่ระบุ (nominal interest rate)' },
            npery: { name: 'npery', detail: 'จำเป็น. จำนวนงวดที่คิดทบต้นต่อปี' },
        },
    },
    FV: {
        description: 'ส่งกลับมูลค่าในอนาคตของการลงทุน',
        abstract: 'ส่งกลับมูลค่าในอนาคตของการลงทุน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/fv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยต่องวด' },
            nper: { name: 'nper', detail: 'จำนวนงวดการชำระเงินทั้งหมดในเงินรายปี (annuity)' },
            pmt: { name: 'pmt', detail: 'จำนวนเงินที่ชำระในแต่ละงวด ซึ่งจะไม่เปลี่ยนแปลงตลอดอายุของเงินรายปี' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบัน หรือจำนวนเงินก้อนรวมที่ชุดการชำระเงินในอนาคตมีค่าอยู่ในปัจจุบัน' },
            type: { name: 'type', detail: 'ตัวเลข 0 หรือ 1 ซึ่งระบุว่าถึงกำหนดชำระเงินเมื่อใด' },
        },
    },
    FVSCHEDULE: {
        description: 'ส่งกลับมูลค่าในอนาคตของเงินต้นเริ่มต้นหลังจากนำชุดข้อมูลของอัตราดอกเบี้ยทบต้นมาใช้',
        abstract: 'ส่งกลับมูลค่าในอนาคตของเงินต้นเริ่มต้นหลังจากนำชุดข้อมูลของอัตราดอกเบี้ยทบต้นมาใช้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/fvschedule-function',
            },
        ],
        functionParameter: {
            principal: { name: 'principal', detail: 'มูลค่าปัจจุบัน (Present Value)' },
            schedule: { name: 'schedule', detail: 'อาร์เรย์ของอัตราดอกเบี้ยที่จะนำมาใช้' },
        },
    },
    INTRATE: {
        description: 'ส่งกลับอัตราดอกเบี้ยสำหรับหลักทรัพย์ที่ใช้เงินลงทุนเต็มจำนวน',
        abstract: 'ส่งกลับอัตราดอกเบี้ยสำหรับหลักทรัพย์ที่ใช้เงินลงทุนเต็มจำนวน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/intrate-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'จำเป็น. วันที่ชำระค่าซื้อขายหลักทรัพย์ ซึ่งเป็นวันที่หลังจากวันที่ออกจำหน่ายเมื่อมีการซื้อขายหลักทรัพย์ให้แก่ผู้ซื้อ' },
            maturity: { name: 'maturity', detail: 'จำเป็น. วันครบกำหนดไถ่ถอนของหลักทรัพย์ ซึ่งเป็นวันที่หลักทรัพย์หมดอายุ' },
            investment: { name: 'investment', detail: 'จำเป็น. จำนวนเงินที่ลงทุนในหลักทรัพย์' },
            redemption: { name: 'redemption', detail: 'จำเป็น. จำนวนเงินที่จะได้รับในวันครบกำหนดไถ่ถอน' },
            basis: { name: 'basis', detail: 'ไม่บังคับ. ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    IPMT: {
        description: 'ส่งกลับค่าดอกเบี้ยที่ต้องชำระสำหรับงวดที่ระบุของการลงทุน โดยอิงจากการชำระเงินเป็นงวดในจำนวนที่คงที่และอัตราดอกเบี้ยที่คงที่',
        abstract: 'ส่งกลับค่าดอกเบี้ยที่ต้องชำระสำหรับงวดที่ระบุของการลงทุน โดยอิงจากการชำระเงินเป็นงวดในจำนวนที่คงที่และอัตราดอกเบี้ยที่คงที่',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ipmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'จำเป็น. อัตราดอกเบี้ยต่องวด' },
            per: { name: 'per', detail: 'จำเป็น. งวดที่คุณต้องการหาค่าดอกเบี้ย และต้องอยู่ในช่วง 1 ถึง nper' },
            nper: { name: 'nper', detail: 'จำเป็น. จำนวนงวดการชำระเงินทั้งหมดในเงินรายปี (annuity)' },
            pv: { name: 'pv', detail: 'จำเป็น. มูลค่าปัจจุบัน หรือจำนวนเงินก้อนรวมที่ชุดการชำระเงินในอนาคตมีค่าอยู่ในปัจจุบัน' },
            fv: { name: 'fv', detail: 'ไม่บังคับ. มูลค่าในอนาคต หรือยอดเงินสดคงเหลือที่คุณต้องการให้มีหลังจากชำระเงินงวดสุดท้ายแล้ว หากละเว้น fv ระบบจะถือว่าเป็น 0 (ตัวอย่างเช่น มูลค่าในอนาคตของเงินกู้คือ 0)' },
            type: { name: 'type', detail: 'ไม่บังคับ. ตัวเลข 0 หรือ 1 ซึ่งระบุว่าถึงกำหนดชำระเงินเมื่อใด หากละเว้น type ระบบจะถือว่าเป็น 0' },
        },
    },
    IRR: {
        description: 'ส่งกลับอัตราผลตอบแทนภายใน (IRR) สำหรับชุดของกระแสเงินสด',
        abstract: 'ส่งกลับอัตราผลตอบแทนภายใน (IRR) สำหรับชุดของกระแสเงินสด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/irr-function',
            },
        ],
        functionParameter: {
            values: { name: 'values', detail: 'อาร์เรย์หรือการอ้างอิงไปยังเซลล์ที่มีตัวเลขที่คุณต้องการคำนวณหาอัตราผลตอบแทนภายใน\n1. values ต้องมีค่าบวกอย่างน้อยหนึ่งค่าและค่าลบอย่างน้อยหนึ่งค่าเพื่อคำนวณอัตราผลตอบแทนภายใน\n2. IRR ใช้ลำดับของ values ในการตีความลำดับของกระแสเงินสด โปรดตรวจสอบว่าคุณป้อนค่าการชำระเงินและรายได้ตามลำดับที่ต้องการ\n3. หากอาร์กิวเมนต์อาร์เรย์หรือการอ้างอิงมีข้อความ ค่าตรรกะ หรือเซลล์ว่าง ค่าเหล่านั้นจะถูกละเว้น' },
            guess: { name: 'guess', detail: 'ตัวเลขที่คุณคาดคะเนว่าใกล้เคียงกับผลลัพธ์ของ IRR' },
        },
    },
    ISPMT: {
        description: 'คำนวณดอกเบี้ยที่ชำระในระหว่างงวดหนึ่งของการลงทุน',
        abstract: 'คำนวณดอกเบี้ยที่ชำระในระหว่างงวดหนึ่งของการลงทุน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ispmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยสำหรับการลงทุน' },
            per: { name: 'per', detail: 'งวดที่คุณต้องการหาค่าดอกเบี้ย และต้องอยู่ระหว่าง 1 ถึง Nper' },
            nper: { name: 'nper', detail: 'จำนวนงวดการชำระเงินทั้งหมดสำหรับการลงทุน' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบันของการลงทุน สำหรับเงินกู้ Pv คือจำนวนเงินกู้' },
        },
    },
    MDURATION: {
        description: 'ส่งกลับระยะเวลาแมคคอลีย์แบบแปลง (Macauley modified duration) สำหรับหลักทรัพย์ที่สมมติให้มูลค่าที่ตราไว้เป็น $100',
        abstract: 'ส่งกลับระยะเวลาแมคคอลีย์แบบแปลง (Macauley modified duration) สำหรับหลักทรัพย์ที่สมมติให้มูลค่าที่ตราไว้เป็น $100',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mduration-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            coupon: { name: 'coupon', detail: 'อัตราดอกเบี้ยรายปีของหลักทรัพย์' },
            yld: { name: 'yld', detail: 'อัตราผลตอบแทนรายปีของหลักทรัพย์' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    MIRR: {
        description: 'ส่งกลับอัตราผลตอบแทนภายในที่กระแสเงินสดบวกและลบได้รับอัตราทางการเงินที่ต่างกัน',
        abstract: 'ส่งกลับอัตราผลตอบแทนภายในที่กระแสเงินสดบวกและลบได้รับอัตราทางการเงินที่ต่างกัน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/mirr-function',
            },
        ],
        functionParameter: {
            values: { name: 'values', detail: 'อาร์เรย์หรือการอ้างอิงไปยังเซลล์ที่มีตัวเลข ตัวเลขเหล่านี้แทนชุดของการชำระเงิน (ค่าลบ) และรายได้ (ค่าบวก) ที่เกิดขึ้นเป็นงวดสม่ำเสมอ\n1. values ต้องมีค่าบวกอย่างน้อยหนึ่งค่าและค่าลบอย่างน้อยหนึ่งค่าเพื่อคำนวณอัตราผลตอบแทนภายในแบบปรับปรุง มิฉะนั้น MIRR จะส่งกลับค่าข้อผิดพลาด #DIV/0!\n2. หากอาร์กิวเมนต์อาร์เรย์หรือการอ้างอิงมีข้อความ ค่าตรรกะ หรือเซลล์ว่าง ค่าเหล่านั้นจะถูกละเว้น อย่างไรก็ตาม เซลล์ที่มีค่าเป็นศูนย์จะถูกรวมไว้ด้วย' },
            financeRate: { name: 'finance_rate', detail: 'อัตราดอกเบี้ยที่คุณจ่ายสำหรับเงินที่ใช้ในกระแสเงินสด' },
            reinvestRate: { name: 'reinvest_rate', detail: 'อัตราดอกเบี้ยที่คุณได้รับจากกระแสเงินสดเมื่อนำไปลงทุนต่อ' },
        },
    },
    NOMINAL: {
        description: 'ส่งกลับอัตราดอกเบี้ยที่ระบุ (nominal interest rate) ต่อปี',
        abstract: 'ส่งกลับอัตราดอกเบี้ยที่ระบุ (nominal interest rate) ต่อปี',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/nominal-function',
            },
        ],
        functionParameter: {
            effectRate: { name: 'effect_rate', detail: 'อัตราดอกเบี้ยที่แท้จริง' },
            npery: { name: 'npery', detail: 'จำนวนงวดที่คิดทบต้นต่อปี' },
        },
    },
    NPER: {
        description: 'ส่งกลับจำนวนงวดสำหรับการลงทุน',
        abstract: 'ส่งกลับจำนวนงวดสำหรับการลงทุน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/nper-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยต่องวด' },
            pmt: { name: 'pmt', detail: 'จำนวนเงินที่ชำระในแต่ละงวด ซึ่งจะไม่เปลี่ยนแปลงตลอดอายุของเงินรายปี' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบัน หรือจำนวนเงินก้อนรวมที่ชุดการชำระเงินในอนาคตมีค่าอยู่ในปัจจุบัน' },
            fv: { name: 'fv', detail: 'มูลค่าในอนาคต หรือยอดเงินสดคงเหลือที่คุณต้องการให้มีหลังจากชำระเงินงวดสุดท้ายแล้ว' },
            type: { name: 'type', detail: 'ตัวเลข 0 หรือ 1 ซึ่งระบุว่าถึงกำหนดชำระเงินเมื่อใด' },
        },
    },
    NPV: {
        description: 'ส่งกลับมูลค่าปัจจุบันสุทธิของการลงทุนโดยอิงจากชุดกระแสเงินสดเป็นงวดและอัตราส่วนลด',
        abstract: 'ส่งกลับมูลค่าปัจจุบันสุทธิของการลงทุนโดยอิงจากชุดกระแสเงินสดเป็นงวดและอัตราส่วนลด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/npv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราส่วนลดตลอดระยะเวลาหนึ่งงวด' },
            value1: { name: 'value1', detail: 'อาร์กิวเมนต์ 1 ถึง 254 ค่าที่แทนการชำระเงินและรายได้' },
            value2: { name: 'value2', detail: 'อาร์กิวเมนต์ 1 ถึง 254 ค่าที่แทนการชำระเงินและรายได้' },
        },
    },
    ODDFPRICE: {
        description: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่มีงวดแรกสั้นหรือยาวกว่ามาตรฐาน',
        abstract: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่มีงวดแรกสั้นหรือยาวกว่ามาตรฐาน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/oddfprice-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            issue: { name: 'issue', detail: 'วันที่ออกจำหน่ายของหลักทรัพย์' },
            firstCoupon: { name: 'first_coupon', detail: 'วันที่จ่ายดอกเบี้ยครั้งแรกของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            yld: { name: 'yld', detail: 'อัตราผลตอบแทนรายปีของหลักทรัพย์' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี สำหรับการจ่ายรายปี frequency = 1; รายครึ่งปี frequency = 2; รายไตรมาส frequency = 4' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    ODDFYIELD: {
        description: 'ส่งกลับอัตราผลตอบแทนของหลักทรัพย์ที่มีงวดแรกสั้นหรือยาวกว่ามาตรฐาน',
        abstract: 'ส่งกลับอัตราผลตอบแทนของหลักทรัพย์ที่มีงวดแรกสั้นหรือยาวกว่ามาตรฐาน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/oddfyield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            issue: { name: 'issue', detail: 'วันที่ออกจำหน่ายของหลักทรัพย์' },
            firstCoupon: { name: 'first_coupon', detail: 'วันที่จ่ายดอกเบี้ยครั้งแรกของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            pr: { name: 'pr', detail: 'ราคาของหลักทรัพย์' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี สำหรับการจ่ายรายปี frequency = 1; รายครึ่งปี frequency = 2; รายไตรมาส frequency = 4' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    ODDLPRICE: {
        description: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่มีงวดสุดท้ายสั้นหรือยาวกว่ามาตรฐาน',
        abstract: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่มีงวดสุดท้ายสั้นหรือยาวกว่ามาตรฐาน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/oddlprice-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            lastInterest: { name: 'last_interest', detail: 'วันจ่ายดอกเบี้ยครั้งสุดท้ายของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            yld: { name: 'yld', detail: 'อัตราผลตอบแทนรายปีของหลักทรัพย์' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี สำหรับการจ่ายรายปี frequency = 1; รายครึ่งปี frequency = 2; รายไตรมาส frequency = 4' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    ODDLYIELD: {
        description: 'ส่งกลับอัตราผลตอบแทนของหลักทรัพย์ที่มีงวดสุดท้ายสั้นหรือยาวกว่ามาตรฐาน',
        abstract: 'ส่งกลับอัตราผลตอบแทนของหลักทรัพย์ที่มีงวดสุดท้ายสั้นหรือยาวกว่ามาตรฐาน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/oddlyield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            lastInterest: { name: 'last_interest', detail: 'วันจ่ายดอกเบี้ยครั้งสุดท้ายของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            pr: { name: 'pr', detail: 'ราคาของหลักทรัพย์' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี สำหรับการจ่ายรายปี frequency = 1; รายครึ่งปี frequency = 2; รายไตรมาส frequency = 4' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    PDURATION: {
        description: 'ส่งกลับจำนวนงวดที่ต้องใช้สำหรับการลงทุนเพื่อให้ไปถึงค่าที่ระบุไว้',
        abstract: 'ส่งกลับจำนวนงวดที่ต้องใช้สำหรับการลงทุนเพื่อให้ไปถึงค่าที่ระบุไว้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/pduration-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยต่องวด' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบันของการลงทุน' },
            fv: { name: 'fv', detail: 'มูลค่าอนาคตที่ต้องการของการลงทุน' },
        },
    },
    PMT: {
        description: 'ส่งกลับจำนวนเงินที่ต้องชำระเป็นงวดสำหรับเงินรายปี (annuity)',
        abstract: 'ส่งกลับจำนวนเงินที่ต้องชำระเป็นงวดสำหรับเงินรายปี (annuity)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/pmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยต่องวด' },
            nper: { name: 'nper', detail: 'จำนวนงวดการชำระเงินทั้งหมดในเงินรายปี (annuity)' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบัน หรือจำนวนเงินก้อนรวมที่ชุดการชำระเงินในอนาคตมีค่าอยู่ในปัจจุบัน' },
            fv: { name: 'fv', detail: 'มูลค่าในอนาคต หรือยอดเงินสดคงเหลือที่คุณต้องการให้มีหลังจากชำระเงินงวดสุดท้ายแล้ว' },
            type: { name: 'type', detail: 'ตัวเลข 0 หรือ 1 ซึ่งระบุว่าถึงกำหนดชำระเงินเมื่อใด' },
        },
    },
    PPMT: {
        description: 'ส่งกลับเงินต้นที่ชำระสำหรับการลงทุนในงวดที่กำหนด',
        abstract: 'ส่งกลับเงินต้นที่ชำระสำหรับการลงทุนในงวดที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/ppmt-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยต่องวด' },
            per: { name: 'per', detail: 'งวดที่ต้องการหาค่าเงินต้นที่ชำระ และต้องอยู่ในช่วง 1 ถึง nper' },
            nper: { name: 'nper', detail: 'จำนวนงวดการชำระเงินทั้งหมดในเงินรายปี (annuity)' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบัน หรือจำนวนเงินก้อนรวมที่ชุดการชำระเงินในอนาคตมีค่าอยู่ในปัจจุบัน' },
            fv: { name: 'fv', detail: 'มูลค่าในอนาคต หรือยอดเงินสดคงเหลือที่คุณต้องการให้มีหลังจากชำระเงินงวดสุดท้ายแล้ว' },
            type: { name: 'type', detail: 'ตัวเลข 0 หรือ 1 ซึ่งระบุว่าถึงกำหนดชำระเงินเมื่อใด' },
        },
    },
    PRICE: {
        description: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        abstract: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/price-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            yld: { name: 'yld', detail: 'อัตราผลตอบแทนรายปีของหลักทรัพย์' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี สำหรับการจ่ายรายปี frequency = 1; รายครึ่งปี frequency = 2; รายไตรมาส frequency = 4' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    PRICEDISC: {
        description: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่มีอัตราส่วนลด',
        abstract: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่มีอัตราส่วนลด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/pricedisc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            discount: { name: 'discount', detail: 'อัตราส่วนลดของหลักทรัพย์' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    PRICEMAT: {
        description: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่ชำระดอกเบี้ยในวันครบกำหนดไถ่ถอน',
        abstract: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของหลักทรัพย์ที่ชำระดอกเบี้ยในวันครบกำหนดไถ่ถอน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/pricemat-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            issue: { name: 'issue', detail: 'วันที่ออกจำหน่ายหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            yld: { name: 'yld', detail: 'อัตราผลตอบแทนรายปีของหลักทรัพย์' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    PV: {
        description: 'ส่งกลับมูลค่าปัจจุบันของการลงทุน',
        abstract: 'ส่งกลับมูลค่าปัจจุบันของการลงทุน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/pv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยต่องวด' },
            nper: { name: 'nper', detail: 'จำนวนงวดการชำระเงินทั้งหมดในเงินรายปี (annuity)' },
            pmt: { name: 'pmt', detail: 'จำนวนเงินที่ชำระในแต่ละงวด ซึ่งจะไม่เปลี่ยนแปลงตลอดอายุของเงินรายปี' },
            fv: { name: 'fv', detail: 'มูลค่าในอนาคต หรือยอดเงินสดคงเหลือที่คุณต้องการให้มีหลังจากชำระเงินงวดสุดท้ายแล้ว' },
            type: { name: 'type', detail: 'ตัวเลข 0 หรือ 1 ซึ่งระบุว่าถึงกำหนดชำระเงินเมื่อใด' },
        },
    },
    RATE: {
        description: 'ส่งกลับอัตราดอกเบี้ยต่องวดของเงินรายปี (annuity)',
        abstract: 'ส่งกลับอัตราดอกเบี้ยต่องวดของเงินรายปี (annuity)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rate-function',
            },
        ],
        functionParameter: {
            nper: { name: 'nper', detail: 'จำนวนงวดการชำระเงินทั้งหมดในเงินรายปี (annuity)' },
            pmt: { name: 'pmt', detail: 'จำนวนเงินที่ชำระในแต่ละงวด ซึ่งจะไม่เปลี่ยนแปลงตลอดอายุของเงินรายปี' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบัน หรือจำนวนเงินก้อนรวมที่ชุดการชำระเงินในอนาคตมีค่าอยู่ในปัจจุบัน' },
            fv: { name: 'fv', detail: 'มูลค่าในอนาคต หรือยอดเงินสดคงเหลือที่คุณต้องการให้มีหลังจากชำระเงินงวดสุดท้ายแล้ว' },
            type: { name: 'type', detail: 'ตัวเลข 0 หรือ 1 ซึ่งระบุว่าถึงกำหนดชำระเงินเมื่อใด' },
            guess: { name: 'guess', detail: 'ค่าที่คุณคาดคะเนว่าอัตราดอกเบี้ยจะเป็นเท่าใด' },
        },
    },
    RECEIVED: {
        description: 'ส่งกลับมูลค่าที่จะได้รับในวันครบกำหนดไถ่ถอนสำหรับหลักทรัพย์ที่ใช้เงินลงทุนเต็มจำนวน',
        abstract: 'ส่งกลับมูลค่าที่จะได้รับในวันครบกำหนดไถ่ถอนสำหรับหลักทรัพย์ที่ใช้เงินลงทุนเต็มจำนวน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/received-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            investment: { name: 'investment', detail: 'มูลค่าที่ลงทุนในหลักทรัพย์' },
            discount: { name: 'discount', detail: 'อัตราส่วนลดของหลักทรัพย์' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    RRI: {
        description: 'ส่งกลับอัตราดอกเบี้ยที่เทียบเท่าสำหรับการเติบโตของการลงทุน',
        abstract: 'ส่งกลับอัตราดอกเบี้ยที่เทียบเท่าสำหรับการเติบโตของการลงทุน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rri-function',
            },
        ],
        functionParameter: {
            nper: { name: 'nper', detail: 'จำนวนงวดสำหรับการลงทุน' },
            pv: { name: 'pv', detail: 'มูลค่าปัจจุบันของการลงทุน' },
            fv: { name: 'fv', detail: 'มูลค่าอนาคตของการลงทุน' },
        },
    },
    SLN: {
        description: 'ส่งกลับค่าเสื่อมราคาแบบเส้นตรงของสินทรัพย์สำหรับหนึ่งงวด',
        abstract: 'ส่งกลับค่าเสื่อมราคาแบบเส้นตรงของสินทรัพย์สำหรับหนึ่งงวด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sln-function',
            },
        ],
        functionParameter: {
            cost: { name: 'cost', detail: 'ราคาทุนเริ่มต้นของสินทรัพย์' },
            salvage: { name: 'salvage', detail: 'มูลค่าเมื่อสิ้นสุดการคิดค่าเสื่อมราคา (บางครั้งเรียกว่ามูลค่าซากของสินทรัพย์)' },
            life: { name: 'life', detail: 'จำนวนงวดทั้งหมดที่สินทรัพย์ถูกคิดค่าเสื่อมราคา (บางครั้งเรียกว่าอายุการใช้งานของสินทรัพย์)' },
        },
    },
    SYD: {
        description: 'ส่งกลับค่าเสื่อมราคาแบบผลรวมจำนวนปี (sum-of-years\' digits) ของสินทรัพย์สำหรับงวดที่ระบุ',
        abstract: 'ส่งกลับค่าเสื่อมราคาแบบผลรวมจำนวนปี (sum-of-years\' digits) ของสินทรัพย์สำหรับงวดที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/syd-function',
            },
        ],
        functionParameter: {
            cost: { name: 'cost', detail: 'ราคาทุนเริ่มต้นของสินทรัพย์' },
            salvage: { name: 'salvage', detail: 'มูลค่าเมื่อสิ้นสุดการคิดค่าเสื่อมราคา (บางครั้งเรียกว่ามูลค่าซากของสินทรัพย์)' },
            life: { name: 'life', detail: 'จำนวนงวดทั้งหมดที่สินทรัพย์ถูกคิดค่าเสื่อมราคา (บางครั้งเรียกว่าอายุการใช้งานของสินทรัพย์)' },
            per: { name: 'per', detail: 'งวดเวลา และต้องใช้หน่วยเดียวกับ life' },
        },
    },
    TBILLEQ: {
        description: 'ส่งกลับอัตราผลตอบแทนเทียบเท่าพันธบัตรของตั๋วเงินคลัง',
        abstract: 'ส่งกลับอัตราผลตอบแทนเทียบเท่าพันธบัตรของตั๋วเงินคลัง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/tbilleq-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายของตั๋วเงินคลัง' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของตั๋วเงินคลัง' },
            discount: { name: 'discount', detail: 'อัตราส่วนลดของตั๋วเงินคลัง' },
        },
    },
    TBILLPRICE: {
        description: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของตั๋วเงินคลัง',
        abstract: 'ส่งกลับราคาต่อมูลค่าที่ตราไว้ $100 ของตั๋วเงินคลัง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/tbillprice-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายของตั๋วเงินคลัง' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของตั๋วเงินคลัง' },
            discount: { name: 'discount', detail: 'อัตราส่วนลดของตั๋วเงินคลัง' },
        },
    },
    TBILLYIELD: {
        description: 'ส่งกลับอัตราผลตอบแทนของตั๋วเงินคลัง',
        abstract: 'ส่งกลับอัตราผลตอบแทนของตั๋วเงินคลัง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/tbillyield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายของตั๋วเงินคลัง' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของตั๋วเงินคลัง' },
            pr: { name: 'pr', detail: 'ราคาของตั๋วเงินคลังต่อมูลค่าที่ตราไว้ $100' },
        },
    },
    VDB: {
        description: 'ส่งกลับค่าเสื่อมราคาของสินทรัพย์สำหรับงวดที่ระบุหรือบางส่วนของงวดโดยใช้วิธียอดลดลง (declining balance)',
        abstract: 'ส่งกลับค่าเสื่อมราคาของสินทรัพย์สำหรับงวดที่ระบุหรือบางส่วนของงวดโดยใช้วิธียอดลดลง (declining balance)',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/vdb-function',
            },
        ],
        functionParameter: {
            cost: { name: 'cost', detail: 'ราคาทุนเริ่มต้นของสินทรัพย์' },
            salvage: { name: 'salvage', detail: 'มูลค่าเมื่อสิ้นสุดการคิดค่าเสื่อมราคา (บางครั้งเรียกว่ามูลค่าซากของสินทรัพย์)' },
            life: { name: 'life', detail: 'จำนวนงวดทั้งหมดที่สินทรัพย์ถูกคิดค่าเสื่อมราคา (บางครั้งเรียกว่าอายุการใช้งานของสินทรัพย์)' },
            startPeriod: { name: 'start_period', detail: 'งวดเริ่มต้นที่คุณต้องการคำนวณค่าเสื่อมราคา' },
            endPeriod: { name: 'end_period', detail: 'งวดสิ้นสุดที่คุณต้องการคำนวณค่าเสื่อมราคา' },
            factor: { name: 'factor', detail: 'อัตราการลดลงของยอดคงเหลือ หากละเว้นค่า factor ระบบจะถือว่าเป็น 2 (วิธี double-declining balance)' },
            noSwitch: { name: 'no_switch', detail: 'ค่าตรรกะที่ระบุว่าจะเปลี่ยนไปใช้วิธีคิดค่าเสื่อมราคาแบบเส้นตรงเมื่อค่าเสื่อมราคามากกว่าการคำนวณแบบยอดลดลงหรือไม่' },
        },
    },
    XIRR: {
        description: 'ส่งกลับอัตราผลตอบแทนภายใน (Internal Rate of Return) สำหรับตารางกระแสเงินสดที่ไม่จำเป็นต้องเกิดเป็นงวดสม่ำเสมอ',
        abstract: 'ส่งกลับอัตราผลตอบแทนภายใน (Internal Rate of Return) สำหรับตารางกระแสเงินสดที่ไม่จำเป็นต้องเกิดเป็นงวดสม่ำเสมอ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/xirr-function',
            },
        ],
        functionParameter: {
            values: { name: 'values', detail: 'ชุดของกระแสเงินสดที่สอดคล้องกับตารางการชำระเงินใน dates การชำระเงินครั้งแรกเป็นทางเลือกและสอดคล้องกับต้นทุนหรือการชำระเงินที่เกิดขึ้นเมื่อเริ่มต้นการลงทุน หากค่าแรกเป็นต้นทุนหรือการชำระเงิน จะต้องเป็นค่าลบ การชำระเงินทั้งหมดถัดมาจะถูกคิดลดโดยอิงจากปีที่มี 365 วัน ชุดของ values ต้องมีค่าบวกอย่างน้อยหนึ่งค่าและค่าลบอย่างน้อยหนึ่งค่า' },
            dates: { name: 'dates', detail: 'ตารางวันที่การชำระเงินที่สอดคล้องกับการชำระเงินของกระแสเงินสด วันที่สามารถเรียงตามลำดับใดก็ได้' },
            guess: { name: 'guess', detail: 'ตัวเลขที่คุณคาดคะเนว่าใกล้เคียงกับผลลัพธ์ของ XIRR' },
        },
    },
    XNPV: {
        description: 'ส่งกลับมูลค่าปัจจุบันสุทธิ (Net Present Value) สำหรับตารางกระแสเงินสดที่ไม่จำเป็นต้องเกิดเป็นงวดสม่ำเสมอ',
        abstract: 'ส่งกลับมูลค่าปัจจุบันสุทธิ (Net Present Value) สำหรับตารางกระแสเงินสดที่ไม่จำเป็นต้องเกิดเป็นงวดสม่ำเสมอ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/xnpv-function',
            },
        ],
        functionParameter: {
            rate: { name: 'rate', detail: 'อัตราส่วนลดที่จะนำไปใช้กับกระแสเงินสด' },
            values: { name: 'values', detail: 'ชุดของกระแสเงินสดที่สอดคล้องกับตารางการชำระเงินใน dates การชำระเงินครั้งแรกเป็นทางเลือกและสอดคล้องกับต้นทุนหรือการชำระเงินที่เกิดขึ้นเมื่อเริ่มต้นการลงทุน หากค่าแรกเป็นต้นทุนหรือการชำระเงิน จะต้องเป็นค่าลบ การชำระเงินทั้งหมดถัดมาจะถูกคิดลดโดยอิงจากปีที่มี 365 วัน ชุดของ values ต้องมีค่าบวกอย่างน้อยหนึ่งค่าและค่าลบอย่างน้อยหนึ่งค่า' },
            dates: { name: 'dates', detail: 'ตารางวันที่การชำระเงินที่สอดคล้องกับการชำระเงินของกระแสเงินสด วันที่สามารถเรียงตามลำดับใดก็ได้' },
        },
    },
    YIELD: {
        description: 'ส่งกลับผลตอบแทนของหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        abstract: 'ส่งกลับผลตอบแทนของหลักทรัพย์ที่จ่ายดอกเบี้ยเป็นงวด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/yield-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            pr: { name: 'pr', detail: 'ราคาของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            frequency: { name: 'frequency', detail: 'จำนวนครั้งในการจ่ายดอกเบี้ยในแต่ละปี สำหรับการจ่ายรายปี frequency = 1; รายครึ่งปี frequency = 2; รายไตรมาส frequency = 4' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    YIELDDISC: {
        description: 'ส่งกลับอัตราผลตอบแทนรายปีของหลักทรัพย์ที่มีอัตราส่วนลด เช่น ตั๋วเงินคลัง',
        abstract: 'ส่งกลับอัตราผลตอบแทนรายปีของหลักทรัพย์ที่มีอัตราส่วนลด เช่น ตั๋วเงินคลัง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/yielddisc-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            pr: { name: 'pr', detail: 'ราคาของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            redemption: { name: 'redemption', detail: 'มูลค่าไถ่ถอนของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
    YIELDMAT: {
        description: 'ส่งกลับผลตอบแทนรายปีของหลักทรัพย์ที่ชำระดอกเบี้ยในวันครบกำหนดไถ่ถอน',
        abstract: 'ส่งกลับผลตอบแทนรายปีของหลักทรัพย์ที่ชำระดอกเบี้ยในวันครบกำหนดไถ่ถอน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/yieldmat-function',
            },
        ],
        functionParameter: {
            settlement: { name: 'settlement', detail: 'วันที่ชำระค่าซื้อขายหลักทรัพย์' },
            maturity: { name: 'maturity', detail: 'วันครบกำหนดไถ่ถอนของหลักทรัพย์' },
            issue: { name: 'issue', detail: 'วันที่ออกจำหน่ายของหลักทรัพย์' },
            rate: { name: 'rate', detail: 'อัตราดอกเบี้ยของหลักทรัพย์' },
            pr: { name: 'pr', detail: 'ราคาของหลักทรัพย์ต่อมูลค่าที่ตราไว้ $100' },
            basis: { name: 'basis', detail: 'ชนิดของเกณฑ์ในการนับจำนวนวัน' },
        },
    },
};

export default locale;
