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
    ADDRESS: {
        description: 'รับที่อยู่ของเซลล์ในเวิร์กชีตตามหมายเลขแถวและหมายเลขคอลัมน์ที่ระบุ ตัวอย่างเช่น ADDRESS(2,3) จะส่งกลับ $C$2 อีกตัวอย่างหนึ่ง ADDRESS(77,300) จะส่งกลับ $KN$77 คุณสามารถใช้ฟังก์ชันอื่น เช่น ฟังก์ชัน ROW และ COLUMN เพื่อกำหนดอาร์กิวเมนต์หมายเลขแถวและหมายเลขคอลัมน์ให้กับฟังก์ชัน ADDRESS',
        abstract: 'ส่งกลับการอ้างอิงไปยังเซลล์เดียวในเวิร์กชีตเป็นข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/address-function',
            },
        ],
        functionParameter: {
            row_num: {
                name: 'หมายเลขแถว',
                detail: 'ค่าตัวเลขที่ระบุหมายเลขแถวที่จะใช้ในการอ้างอิงเซลล์',
            },
            column_num: {
                name: 'หมายเลขคอลัมน์',
                detail: 'ค่าตัวเลขที่ระบุหมายเลขคอลัมน์ที่จะใช้ในการอ้างอิงเซลล์',
            },
            abs_num: {
                name: 'ชนิดของการอ้างอิง',
                detail: 'ค่าตัวเลขที่ระบุชนิดของการอ้างอิงที่จะส่งกลับ',
            },
            a1: {
                name: 'รูปแบบของการอ้างอิง',
                detail: 'ค่าตรรกะที่ระบุรูปแบบการอ้างอิงแบบ A1 หรือ R1C1 ในรูปแบบ A1 คอลัมน์จะกำกับด้วยตัวอักษรและแถวจะกำกับด้วยตัวเลข ในรูปแบบการอ้างอิง R1C1 ทั้งคอลัมน์และแถวจะกำกับด้วยตัวเลข หากอาร์กิวเมนต์ A1 เป็น TRUE หรือละไว้ ฟังก์ชัน ADDRESS จะส่งกลับการอ้างอิงรูปแบบ A1 หากเป็น FALSE ฟังก์ชัน ADDRESS จะส่งกลับการอ้างอิงรูปแบบ R1C1',
            },
            sheet_text: {
                name: 'ชื่อเวิร์กชีต',
                detail: 'ค่าข้อความที่ระบุชื่อของเวิร์กชีตที่จะใช้เป็นการอ้างอิงภายนอก ตัวอย่างเช่น สูตร =ADDRESS(1,1,,,"Sheet2") จะส่งกลับ Sheet2!$A$1 หากละอาร์กิวเมนต์ sheet_text ไว้ จะไม่ใช้ชื่อชีต และที่อยู่ที่ฟังก์ชันส่งกลับจะอ้างอิงไปยังเซลล์ในชีตปัจจุบัน',
            },
        },
    },
    AREAS: {
        description: 'ส่งกลับจำนวนของพื้นที่ในการอ้างอิง',
        abstract: 'ส่งกลับจำนวนของพื้นที่ในการอ้างอิง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/areas-function',
            },
        ],
        functionParameter: {
            reference: { name: 'reference', detail: 'การอ้างอิงไปยังเซลล์หรือช่วงของเซลล์ และสามารถอ้างอิงไปยังหลายพื้นที่ได้' },
        },
    },
    CHOOSE: {
        description: 'เลือกค่าจากรายการของค่า',
        abstract: 'เลือกค่าจากรายการของค่า',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/choose-function',
            },
        ],
        functionParameter: {
            indexNum: { name: 'index_num', detail: 'ระบุว่าอาร์กิวเมนต์ค่าตัวใดที่จะถูกเลือก โดย index_num ต้องเป็นตัวเลขระหว่าง 1 ถึง 254 หรือเป็นสูตรหรือการอ้างอิงไปยังเซลล์ที่มีตัวเลขระหว่าง 1 ถึง 254\nหาก index_num เป็น 1 ฟังก์ชัน CHOOSE จะส่งกลับ value1 หากเป็น 2 จะส่งกลับ value2 เป็นต้น\nหาก index_num น้อยกว่า 1 หรือมากกว่าจำนวนค่าสุดท้ายในรายการ ฟังก์ชัน CHOOSE จะส่งกลับค่าข้อผิดพลาด #VALUE!\nหาก index_num เป็นเศษส่วน ค่าจะถูกปัดเศษทิ้งให้เป็นจำนวนเต็มที่น้อยที่สุดก่อนนำไปใช้' },
            value1: { name: 'value1', detail: 'CHOOSE จะเลือกค่าหรือการกระทำที่จะดำเนินการตาม index_num อาร์กิวเมนต์อาจเป็นตัวเลข การอ้างอิงเซลล์ ชื่อที่กำหนด สูตร ฟังก์ชัน หรือข้อความ' },
            value2: { name: 'value2', detail: 'อาร์กิวเมนต์ค่าจำนวน 1 ถึง 254 รายการ' },
        },
    },
    CHOOSECOLS: {
        description: 'ส่งกลับคอลัมน์ที่ระบุจากอาร์เรย์',
        abstract: 'ส่งกลับคอลัมน์ที่ระบุจากอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/choosecols-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ที่มีคอลัมน์ที่จะส่งกลับในอาร์เรย์ใหม่' },
            colNum1: { name: 'col_num1', detail: 'คอลัมน์แรกที่จะส่งกลับ' },
            colNum2: { name: 'col_num2', detail: 'คอลัมน์เพิ่มเติมที่จะส่งกลับ' },
        },
    },
    CHOOSEROWS: {
        description: 'ส่งกลับแถวที่ระบุจากอาร์เรย์',
        abstract: 'ส่งกลับแถวที่ระบุจากอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/chooserows-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ที่มีแถวที่จะส่งกลับในอาร์เรย์ใหม่' },
            rowNum1: { name: 'row_num1', detail: 'หมายเลขแถวแรกที่จะส่งกลับ' },
            rowNum2: { name: 'row_num2', detail: 'หมายเลขแถวเพิ่มเติมที่จะส่งกลับ' },
        },
    },
    COLUMN: {
        description: 'ส่งกลับหมายเลขคอลัมน์ของการอ้างอิงเซลล์ที่ระบุ',
        abstract: 'ส่งกลับหมายเลขคอลัมน์ของการอ้างอิง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/column-function',
            },
        ],
        functionParameter: {
            reference: { name: 'reference', detail: 'เซลล์หรือช่วงของเซลล์ที่คุณต้องการทราบหมายเลขคอลัมน์' },
        },
    },
    COLUMNS: {
        description: 'ส่งกลับจำนวนของคอลัมน์ในอาร์เรย์หรือการอ้างอิง',
        abstract: 'ส่งกลับจำนวนของคอลัมน์ในการอ้างอิง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/columns-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์หรือสูตรอาร์เรย์ หรือการอ้างอิงไปยังช่วงของเซลล์ที่คุณต้องการทราบจำนวนคอลัมน์' },
        },
    },
    DROP: {
        description: 'ไม่รวมแถวหรือคอลัมน์ตามจำนวนที่ระบุจากจุดเริ่มต้นหรือจุดสิ้นสุดของอาร์เรย์',
        abstract: 'ไม่รวมแถวหรือคอลัมน์ตามจำนวนที่ระบุจากจุดเริ่มต้นหรือจุดสิ้นสุดของอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/drop-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ที่จะตัดแถวหรือคอลัมน์ออก' },
            rows: { name: 'rows', detail: 'จำนวนแถวที่จะตัดออก ค่าลบจะตัดออกจากจุดสิ้นสุดของอาร์เรย์' },
            columns: { name: 'columns', detail: 'จำนวนคอลัมน์ที่จะไม่รวม ค่าลบจะตัดออกจากจุดสิ้นสุดของอาร์เรย์' },
        },
    },
    EXPAND: {
        description: 'ขยายหรือเติมค่าให้อาร์เรย์ตามขนาดแถวและคอลัมน์ที่ระบุ',
        abstract: 'ขยายหรือเติมค่าให้อาร์เรย์ตามขนาดแถวและคอลัมน์ที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/expand-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ที่จะขยาย' },
            rows: { name: 'rows', detail: 'จำนวนแถวในอาร์เรย์ที่ขยาย หากไม่ระบุจะไม่มีการขยายแถว' },
            columns: { name: 'columns', detail: 'จำนวนคอลัมน์ในอาร์เรย์ที่ขยาย หากไม่ระบุจะไม่มีการขยายคอลัมน์' },
            padWith: { name: 'pad_with', detail: 'ค่าที่ใช้เติม ค่าเริ่มต้นคือ #N/A' },
        },
    },
    FILTER: {
        description: 'ฟังก์ชัน FILTER ช่วยให้คุณกรองช่วงของข้อมูลตามเกณฑ์ที่คุณกำหนดได้',
        abstract: 'ฟังก์ชัน FILTER ช่วยให้คุณกรองช่วงของข้อมูลตามเกณฑ์ที่คุณกำหนดได้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/filter-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'ช่วงหรืออาร์เรย์ที่จะกรอง' },
            include: { name: 'include', detail: 'อาร์เรย์ของค่าบูลีน โดยที่ TRUE ระบุว่าให้เก็บแถวหรือคอลัมน์นั้นไว้' },
            ifEmpty: { name: 'if_empty', detail: 'ค่าที่จะส่งกลับหากไม่มีรายการที่ถูกเก็บไว้' },
        },
    },
    FORMULATEXT: {
        description: 'ส่งกลับสูตรที่การอ้างอิงที่ระบุในรูปแบบข้อความ',
        abstract: 'ส่งกลับสูตรที่การอ้างอิงที่ระบุในรูปแบบข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/formulatext-function',
            },
        ],
        functionParameter: {
            reference: { name: 'reference', detail: 'การอ้างอิงไปยังเซลล์หรือช่วงของเซลล์' },
        },
    },
    GETPIVOTDATA: {
        description: 'ส่งกลับข้อมูลที่จัดเก็บอยู่ในรายงาน PivotTable',
        abstract: 'ส่งกลับข้อมูลที่จัดเก็บอยู่ในรายงาน PivotTable',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/getpivotdata-function',
            },
        ],
        functionParameter: {
            dataField: { name: 'dataField', detail: 'ชื่อของเขตข้อมูล PivotTable ที่มีข้อมูลที่คุณต้องการดึง ต้องใส่ในเครื่องหมายอัญประกาศ ตัวอย่าง: =GETPIVOTDATA("Sales", A3) ในที่นี้ "Sales" คือเขตข้อมูลค่าที่ต้องการดึง เนื่องจากไม่ได้ระบุเขตข้อมูลอื่น GETPIVOTDATA จึงส่งกลับยอดขายรวม' },
            pivotTable: { name: 'pivotTable', detail: 'การอ้างอิงไปยังเซลล์ใดเซลล์หนึ่ง ช่วงของเซลล์ หรือช่วงที่มีชื่อใน PivotTable ข้อมูลนี้ใช้ระบุว่า PivotTable ใดมีข้อมูลที่คุณต้องการดึง ตัวอย่าง: =GETPIVOTDATA("Sales", A3) ในที่นี้ A3 คือการอ้างอิงภายใน PivotTable และบอกสูตรว่าจะใช้ PivotTable ใด' },
            field1: { name: 'field1', detail: 'คู่ชื่อเขตข้อมูลและชื่อรายการจำนวน 1 ถึง 126 คู่ที่อธิบายข้อมูลที่คุณต้องการดึง คู่เหล่านี้จะเรียงลำดับอย่างไรก็ได้ ชื่อเขตข้อมูลและชื่อรายการที่ไม่ใช่วันที่และตัวเลขต้องอยู่ในเครื่องหมายอัญประกาศ ตัวอย่าง: =GETPIVOTDATA("Sales", A3, "Month", "Mar") ในที่นี้ "Month" คือเขตข้อมูลและ "Mar" คือรายการ หากต้องการระบุหลายรายการสำหรับเขตข้อมูลหนึ่ง ให้ครอบด้วยเครื่องหมายวงเล็บปีกกา (เช่น {"Mar", "Apr"}) สำหรับ OLAP PivotTable รายการอาจมีชื่อต้นทางของมิติและชื่อต้นทางของรายการ คู่เขตข้อมูลและรายการสำหรับ OLAP PivotTable อาจมีลักษณะดังนี้ "[Product]","[Product].[All Products].[Foods].[Baked Goods]"' },
            item1: { name: 'item1', detail: 'คู่ชื่อเขตข้อมูลและชื่อรายการจำนวน 1 ถึง 126 คู่ที่อธิบายข้อมูลที่คุณต้องการดึง คู่เหล่านี้จะเรียงลำดับอย่างไรก็ได้ ชื่อเขตข้อมูลและชื่อรายการที่ไม่ใช่วันที่และตัวเลขต้องอยู่ในเครื่องหมายอัญประกาศ ตัวอย่าง: =GETPIVOTDATA("Sales", A3, "Month", "Mar") ในที่นี้ "Month" คือเขตข้อมูลและ "Mar" คือรายการ หากต้องการระบุหลายรายการสำหรับเขตข้อมูลหนึ่ง ให้ครอบด้วยเครื่องหมายวงเล็บปีกกา (เช่น {"Mar", "Apr"}) สำหรับ OLAP PivotTable รายการอาจมีชื่อต้นทางของมิติและชื่อต้นทางของรายการ คู่เขตข้อมูลและรายการสำหรับ OLAP PivotTable อาจมีลักษณะดังนี้ "[Product]","[Product].[All Products].[Foods].[Baked Goods]"' },
        },
    },
    HLOOKUP: {
        description: 'ค้นหาค่าในแถวบนสุดของตารางหรืออาร์เรย์ของค่า แล้วส่งกลับค่าในคอลัมน์เดียวกันจากแถวที่คุณระบุในตารางหรืออาร์เรย์ ใช้ HLOOKUP เมื่อค่าเปรียบเทียบของคุณอยู่ในแถวด้านบนสุดของตารางข้อมูล และคุณต้องการค้นหาลงไปตามจำนวนแถวที่ระบุ ใช้ VLOOKUP เมื่อค่าเปรียบเทียบของคุณอยู่ในคอลัมน์ทางด้านซ้ายของข้อมูลที่คุณต้องการค้นหา',
        abstract: 'ค้นหาค่าในแถวบนสุดของตารางหรืออาร์เรย์ของค่า แล้วส่งกลับค่าในคอลัมน์เดียวกันจากแถวที่คุณระบุในตารางหรืออาร์เรย์ ใช้ HLOOKUP เมื่อค่าเปรียบเทียบของคุณอยู่ในแถวด้านบนสุดของตารางข้อมูล และคุณต้องการค้นหาลงไปตามจำนวนแถวที่ระบุ ใช้ VLOOKUP เมื่อค่าเปรียบเทียบของคุณอยู่ในคอลัมน์ทางด้านซ้ายของข้อมูลที่คุณต้องการค้นหา',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/hlookup-function',
            },
        ],
        functionParameter: {
            lookupValue: { name: 'lookup_value', detail: 'จำเป็น. ค่าที่ต้องการค้นหาในแถวแรกของตาราง โดย lookup_value สามารถเป็นได้ทั้งค่า การอ้างอิง หรือสายอักขระข้อความ' },
            tableArray: { name: 'table_array', detail: 'จำเป็น. ตารางข้อมูลที่ใช้ค้นหา สามารถใช้การอ้างอิงไปยังช่วงหรือชื่อช่วงได้ ค่าในแถวแรกของ table_array สามารถเป็นข้อความ ตัวเลข หรือค่าตรรกะ หาก range_lookup เป็น TRUE ค่าในแถวแรกของ table_array ต้องเรียงลำดับจากน้อยไปมาก: ...-2, -1, 0, 1, 2,..., A-Z, FALSE, TRUE มิฉะนั้น HLOOKUP อาจส่งกลับค่าที่ไม่ถูกต้อง หาก range_lookup เป็น FALSE ไม่จำเป็นต้องเรียงลำดับ table_array ตัวพิมพ์ใหญ่และตัวพิมพ์เล็กถือว่าเหมือนกัน โดยเรียงลำดับค่าจากน้อยไปมากจากซ้ายไปขวา สำหรับข้อมูลเพิ่มเติม โปรดดูที่ เรียงลำดับข้อมูลในช่วงหรือตาราง' },
            rowIndexNum: { name: 'row_index_num', detail: 'จำเป็น. หมายเลขแถวใน table_array ซึ่งจะส่งกลับค่าที่ตรงกัน หาก row_index_num เป็น 1 จะส่งกลับค่าในแถวแรกของ table_array หากเป็น 2 จะส่งกลับค่าในแถวที่สอง เป็นต้น หาก row_index_num น้อยกว่า 1 ฟังก์ชัน HLOOKUP จะส่งกลับค่าข้อผิดพลาด #VALUE! หาก row_index_num มากกว่าจำนวนแถวใน table_array จะส่งกลับค่าข้อผิดพลาด #REF!' },
            rangeLookup: { name: 'range_lookup', detail: 'ไม่บังคับ. ค่าตรรกะที่ระบุว่าคุณต้องการให้ HLOOKUP ค้นหาค่าที่ตรงกันทุกประการหรือค่าที่ใกล้เคียงที่สุด หากเป็น TRUE หรือละไว้ ระบบจะส่งกลับค่าที่ใกล้เคียงที่สุด กล่าวคือ หากไม่พบค่าที่ตรงกันทุกประการ จะส่งกลับค่าที่มากที่สุดถัดไปซึ่งน้อยกว่า lookup_value หากเป็น FALSE ฟังก์ชัน HLOOKUP จะค้นหาค่าที่ตรงกันทุกประการ หากไม่พบจะส่งกลับค่าข้อผิดพลาด #N/A' },
        },
    },
    HSTACK: {
        description: 'ต่ออาร์เรย์ในแนวนอนตามลำดับเพื่อส่งกลับอาร์เรย์ที่มีขนาดใหญ่ขึ้น',
        abstract: 'ต่ออาร์เรย์ในแนวนอนตามลำดับเพื่อส่งกลับอาร์เรย์ที่มีขนาดใหญ่ขึ้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/hstack-function',
            },
        ],
        functionParameter: {
            array1: { name: 'array', detail: 'อาร์เรย์ที่จะนำมาต่อกัน' },
            array2: { name: 'array', detail: 'อาร์เรย์ที่จะนำมาต่อกัน' },
        },
    },
    HYPERLINK: {
        description: 'สร้างไฮเปอร์ลิงก์ภายในเซลล์',
        abstract: 'สร้างไฮเปอร์ลิงก์ภายในเซลล์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/3093313?hl=th',
            },
        ],
        functionParameter: {
            url: { name: 'url', detail: 'URL เต็มของตำแหน่งลิงก์ที่อยู่ในเครื่องหมายอัญประกาศ หรือการอ้างอิงไปยังเซลล์ที่มี URL ดังกล่าว อนุญาตเฉพาะลิงก์บางประเภทเท่านั้น ได้แก่ http://, https://, mailto:, aim:, ftp://, gopher://, telnet:// และ news:// ส่วนโปรโตคอลอื่นไม่อนุญาตโดยชัดแจ้ง หากระบุโปรโตคอลอื่น ระบบจะแสดง link_label ในเซลล์แต่จะไม่เป็นไฮเปอร์ลิงก์ หากไม่ระบุโปรโตคอล ระบบจะถือว่าเป็น http:// และเติมไว้หน้า url' },
            linkLabel: { name: 'link_label', detail: '[ ไม่บังคับ - ค่าเริ่มต้นคือ url ] - ข้อความที่จะแสดงในเซลล์เป็นลิงก์โดยอยู่ในเครื่องหมายอัญประกาศ หรือการอ้างอิงไปยังเซลล์ที่มีป้ายชื่อดังกล่าว หาก link_label เป็นการอ้างอิงไปยังเซลล์ว่าง ระบบจะแสดง url เป็นลิงก์หากถูกต้อง หรือแสดงเป็นข้อความธรรมดาหากไม่ถูกต้อง หาก link_label เป็นสตริงว่าง ("") เซลล์จะแสดงผลเป็นเซลล์ว่าง แต่ยังสามารถเข้าถึงลิงก์ได้ด้วยการคลิกหรือเลื่อนไปยังเซลล์นั้น' },
        },
    },
    IMAGE: {
        description: 'แทรกรูปภาพลงในเซลล์จากตำแหน่งต้นทางพร้อมข้อความแสดงแทน',
        abstract: 'ส่งกลับรูปภาพจากแหล่งที่ระบุ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/image-function',
            },
        ],
        functionParameter: {
            source: { name: 'source', detail: 'เส้นทาง URL ของไฟล์รูปภาพโดยใช้โปรโตคอล "https"' },
            altText: { name: 'alt_text', detail: 'ข้อความแสดงแทนที่อธิบายรูปภาพสำหรับการช่วยสำหรับการเข้าถึง' },
            sizing: { name: 'sizing', detail: 'ระบุขนาดของรูปภาพ' },
            height: { name: 'height', detail: 'ความสูงแบบกำหนดเองของรูปภาพเป็นพิกเซล' },
            width: { name: 'width', detail: 'ความกว้างแบบกำหนดเองของรูปภาพเป็นพิกเซล' },
        },
    },
    INDEX: {
        description: 'ฟังก์ชัน INDEX ส่งกลับค่าหรือการอ้างอิงไปยังค่าจากภายในตารางหรือช่วง',
        abstract: 'ฟังก์ชัน INDEX ส่งกลับค่าหรือการอ้างอิงไปยังค่าจากภายในตารางหรือช่วง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/index-function',
            },
        ],
        functionParameter: {
            reference: { name: 'reference', detail: 'การอ้างอิงไปยังช่วงเซลล์อย่างน้อยหนึ่งช่วง' },
            rowNum: { name: 'row_num', detail: 'หมายเลขแถวใน reference ที่ต้องการส่งกลับการอ้างอิง' },
            columnNum: { name: 'column_num', detail: 'หมายเลขคอลัมน์ใน reference ที่ต้องการส่งกลับการอ้างอิง' },
            areaNum: { name: 'area_num', detail: 'เลือกช่วงใน reference ที่ต้องการส่งกลับจุดตัดของ row_num และ column_num' },
        },
    },
    INDIRECT: {
        description: 'ส่งกลับการอ้างอิงที่ระบุด้วยสายอักขระข้อความ โดยการอ้างอิงจะถูกประเมินผลทันทีเพื่อแสดงเนื้อหาภายใน',
        abstract: 'ส่งกลับการอ้างอิงที่ระบุด้วยค่าข้อความ',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/indirect-function',
            },
        ],
        functionParameter: {
            refText: { name: 'ref_text', detail: 'การอ้างอิงไปยังเซลล์ที่มีการอ้างอิงรูปแบบ A1 การอ้างอิงรูปแบบ R1C1 ชื่อที่กำหนดเป็นการอ้างอิง หรือการอ้างอิงไปยังเซลล์ในรูปแบบสายอักขระข้อความ' },
            a1: { name: 'a1', detail: 'ค่าตรรกะที่ระบุชนิดของการอ้างอิงที่มีอยู่ในเซลล์ ref_text' },
        },
    },
    LOOKUP: {
        description: 'ใช้เมื่อคุณต้องการค้นหาในแถวเดียวหรือคอลัมน์เดียว แล้วส่งกลับค่าจากตำแหน่งเดียวกันในแถวหรือคอลัมน์ที่สอง',
        abstract: 'ค้นหาค่าในเวกเตอร์หรืออาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/lookup-function',
            },
        ],
        functionParameter: {
            lookupValue: {
                name: 'lookup_value',
                detail: 'ค่าที่ฟังก์ชัน LOOKUP ค้นหาในเวกเตอร์แรก โดย lookup_value สามารถเป็นตัวเลข ข้อความ ค่าตรรกะ หรือชื่อหรือการอ้างอิงที่อ้างไปยังค่า',
            },
            lookupVectorOrArray: {
                name: 'lookup_vectorOrArray',
                detail: 'ช่วงที่มีเพียงแถวเดียวหรือคอลัมน์เดียว',
            },
            resultVector: {
                name: 'result_vector',
                detail: 'ช่วงที่มีเพียงแถวเดียวหรือคอลัมน์เดียว โดยอาร์กิวเมนต์ result_vector ต้องมีขนาดเท่ากับ lookup_vector',
            },
        },
    },
    MATCH: {
        description: 'ฟังก์ชัน MATCH ค้นหารายการที่ระบุในช่วงของเซลล์ แล้วส่งกลับตำแหน่งสัมพัทธ์ของรายการนั้นในช่วง',
        abstract: 'ค้นหาค่าในการอ้างอิงหรืออาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/match-function',
            },
        ],
        functionParameter: {
            lookupValue: { name: 'lookup_value', detail: 'ค่าที่คุณต้องการจับคู่ใน lookup_array' },
            lookupArray: { name: 'lookup_array', detail: 'ช่วงของเซลล์ที่ใช้ค้นหา' },
            matchType: { name: 'match_type', detail: 'ตัวเลข -1, 0 หรือ 1' },
        },
    },
    OFFSET: {
        description: 'ส่งกลับการอ้างอิงที่เลื่อนระยะไปจากการอ้างอิงที่กำหนด',
        abstract: 'ส่งกลับการอ้างอิงที่เลื่อนระยะไปจากการอ้างอิงที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/offset-function',
            },
        ],
        functionParameter: {
            reference: { name: 'reference', detail: 'การอ้างอิงที่คุณต้องการใช้เป็นฐานสำหรับการออฟเซต' },
            rows: { name: 'rows', detail: 'จำนวนแถวขึ้นหรือลงที่คุณต้องการให้เซลล์มุมบนซ้ายอ้างอิงไป' },
            cols: { name: 'columns', detail: 'จำนวนคอลัมน์ไปทางซ้ายหรือขวาที่คุณต้องการให้เซลล์มุมบนซ้ายของผลลัพธ์อ้างอิงไป' },
            height: { name: 'height', detail: 'ความสูงเป็นจำนวนแถวที่คุณต้องการให้การอ้างอิงที่ส่งกลับมี โดย height ต้องเป็นจำนวนบวก' },
            width: { name: 'width', detail: 'ความกว้างเป็นจำนวนคอลัมน์ที่คุณต้องการให้การอ้างอิงที่ส่งกลับมี โดย width ต้องเป็นจำนวนบวก' },
        },
    },
    ROW: {
        description: 'ส่งกลับหมายเลขแถวของการอ้างอิง',
        abstract: 'ส่งกลับหมายเลขแถวของการอ้างอิง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/row-function',
            },
        ],
        functionParameter: {
            reference: { name: 'reference', detail: 'เซลล์หรือช่วงของเซลล์ที่คุณต้องการทราบหมายเลขแถว' },
        },
    },
    ROWS: {
        description: 'ส่งกลับจำนวนของแถวในอาร์เรย์หรือการอ้างอิง',
        abstract: 'ส่งกลับจำนวนของแถวในการอ้างอิง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rows-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ สูตรอาร์เรย์ หรือการอ้างอิงไปยังช่วงของเซลล์ที่คุณต้องการทราบจำนวนแถว' },
        },
    },
    RTD: {
        description: 'รับข้อมูลแบบเวลาจริงจากโปรแกรมที่สนับสนุน COM automation',
        abstract: 'รับข้อมูลแบบเวลาจริงจากโปรแกรมที่สนับสนุน COM automation',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/rtd-function',
            },
        ],
        functionParameter: {
            progId: { name: 'progId', detail: 'จำเป็น. ชื่อ ProgID ของ Add-in แบบ COM automation ที่ลงทะเบียนและติดตั้งไว้บนเครื่องคอมพิวเตอร์นี้ ให้ใส่ชื่อไว้ในเครื่องหมายอัญประกาศ' },
            server: { name: 'server', detail: 'จำเป็น. ชื่อของเซิร์ฟเวอร์ที่จะเรียกใช้ Add-in หากไม่มีเซิร์ฟเวอร์และโปรแกรมทำงานในเครื่องของคุณ ให้เว้นอาร์กิวเมนต์นี้ว่างไว้ มิฉะนั้นให้ใส่เครื่องหมายอัญประกาศ ("") ครอบชื่อเซิร์ฟเวอร์ เมื่อใช้ RTD ภายใน Visual Basic for Applications (VBA) จำเป็นต้องใช้เครื่องหมายอัญประกาศคู่หรือคุณสมบัติ VBA NullString สำหรับ server แม้ว่าเซิร์ฟเวอร์จะทำงานในเครื่องก็ตาม' },
            topic1: { name: 'topic1', detail: 'topic1 เป็นค่าจำเป็น ส่วน topic ถัดไปเป็นค่าไม่บังคับ พารามิเตอร์ 1 ถึง 253 ตัวที่ประกอบกันเป็นข้อมูลแบบเวลาจริงรายการเดียวที่ไม่ซ้ำกัน' },
            topic2: { name: 'topic2', detail: 'topic1 เป็นค่าจำเป็น ส่วน topic ถัดไปเป็นค่าไม่บังคับ พารามิเตอร์ 1 ถึง 253 ตัวที่ประกอบกันเป็นข้อมูลแบบเวลาจริงรายการเดียวที่ไม่ซ้ำกัน' },
        },
    },
    SORT: {
        description: 'เรียงลำดับเนื้อหาในช่วงหรืออาร์เรย์',
        abstract: 'เรียงลำดับเนื้อหาในช่วงหรืออาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sort-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'ช่วงหรืออาร์เรย์ที่จะเรียงลำดับ' },
            sortIndex: { name: 'sort_index', detail: 'ตัวเลขที่บ่งชี้ลำดับที่จะใช้เรียงลำดับ (ตามแถวหรือตามคอลัมน์)' },
            sortOrder: { name: 'sort_order', detail: 'ตัวเลขที่แสดงลำดับการจัดเรียงที่ต้องการ 1 สำหรับเรียงจากน้อยไปมาก (ค่าเริ่มต้น), -1 สำหรับเรียงจากมากไปน้อย' },
            byCol: { name: 'by_col', detail: 'ค่าตรรกะที่บ่งชี้ทิศทางการเรียงลำดับที่ต้องการ FALSE เรียงลำดับตามแถว (ค่าเริ่มต้น), TRUE เรียงลำดับตามคอลัมน์' },
        },
    },
    SORTBY: {
        description: 'เรียงลำดับเนื้อหาในช่วงหรืออาร์เรย์ตามค่าในช่วงหรืออาร์เรย์ที่สอดคล้องกัน',
        abstract: 'เรียงลำดับเนื้อหาในช่วงหรืออาร์เรย์ตามค่าในช่วงหรืออาร์เรย์ที่สอดคล้องกัน',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/sortby-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'ช่วงหรืออาร์เรย์ที่จะเรียงลำดับ' },
            byArray1: { name: 'by_array1', detail: 'ช่วงหรืออาร์เรย์ที่ใช้เป็นเกณฑ์ในการเรียงลำดับ' },
            sortOrder1: { name: 'sort_order1', detail: 'ตัวเลขที่แสดงลำดับการจัดเรียงที่ต้องการ 1 สำหรับเรียงจากน้อยไปมาก (ค่าเริ่มต้น), -1 สำหรับเรียงจากมากไปน้อย' },
            byArray2: { name: 'by_array2', detail: 'ช่วงหรืออาร์เรย์ที่ใช้เป็นเกณฑ์ในการเรียงลำดับ' },
            sortOrder2: { name: 'sort_order2', detail: 'ตัวเลขที่แสดงลำดับการจัดเรียงที่ต้องการ 1 สำหรับเรียงจากน้อยไปมาก (ค่าเริ่มต้น), -1 สำหรับเรียงจากมากไปน้อย' },
        },
    },
    TAKE: {
        description: 'ส่งกลับแถวหรือคอลัมน์ที่ต่อเนื่องกันตามจำนวนที่ระบุจากจุดเริ่มต้นหรือจุดสิ้นสุดของอาร์เรย์',
        abstract: 'ส่งกลับแถวหรือคอลัมน์ที่ต่อเนื่องกันตามจำนวนที่ระบุจากจุดเริ่มต้นหรือจุดสิ้นสุดของอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/take-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์ที่จะนำแถวหรือคอลัมน์มา' },
            rows: { name: 'rows', detail: 'จำนวนแถวที่จะนำมา ค่าลบจะนำมาจากจุดสิ้นสุดของอาร์เรย์' },
            columns: { name: 'columns', detail: 'จำนวนคอลัมน์ที่จะนำมา ค่าลบจะนำมาจากจุดสิ้นสุดของอาร์เรย์' },
        },
    },
    TOCOL: {
        description: 'ส่งกลับอาร์เรย์เป็นคอลัมน์เดียว',
        abstract: 'ส่งกลับอาร์เรย์เป็นคอลัมน์เดียว',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/tocol-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์หรือการอ้างอิงที่จะส่งกลับเป็นคอลัมน์' },
            ignore: { name: 'ignore', detail: 'ระบุว่าจะละเว้นค่าบางชนิดหรือไม่ โดยค่าเริ่มต้นจะไม่มีการละเว้นค่าใดๆ ให้ระบุอย่างใดอย่างหนึ่งต่อไปนี้:\n0 คงค่าทั้งหมดไว้ (ค่าเริ่มต้น)\n1 ละเว้นเซลล์ว่าง\n2 ละเว้นข้อผิดพลาด\n3 ละเว้นเซลล์ว่างและข้อผิดพลาด' },
            scanByColumn: { name: 'scan_by_column', detail: 'สแกนอาร์เรย์ตามคอลัมน์ โดยค่าเริ่มต้นอาร์เรย์จะถูกสแกนตามแถว การสแกนจะกำหนดลำดับของค่าว่าจะเรียงตามแถวหรือตามคอลัมน์' },
        },
    },
    TOROW: {
        description: 'ส่งกลับอาร์เรย์เป็นแถวเดียว',
        abstract: 'ส่งกลับอาร์เรย์เป็นแถวเดียว',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/torow-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'อาร์เรย์หรือการอ้างอิงที่จะส่งกลับเป็นแถว' },
            ignore: { name: 'ignore', detail: 'ระบุว่าจะละเว้นค่าบางชนิดหรือไม่ โดยค่าเริ่มต้นจะไม่มีการละเว้นค่าใดๆ ให้ระบุอย่างใดอย่างหนึ่งต่อไปนี้:\n0 คงค่าทั้งหมดไว้ (ค่าเริ่มต้น)\n1 ละเว้นเซลล์ว่าง\n2 ละเว้นข้อผิดพลาด\n3 ละเว้นเซลล์ว่างและข้อผิดพลาด' },
            scanByColumn: { name: 'scan_by_column', detail: 'สแกนอาร์เรย์ตามคอลัมน์ โดยค่าเริ่มต้นอาร์เรย์จะถูกสแกนตามแถว การสแกนจะกำหนดลำดับของค่าว่าจะเรียงตามแถวหรือตามคอลัมน์' },
        },
    },
    TRANSPOSE: {
        description: 'ส่งกลับค่าสลับเปลี่ยนแถวกับคอลัมน์ของอาร์เรย์',
        abstract: 'ส่งกลับค่าสลับเปลี่ยนแถวกับคอลัมน์ของอาร์เรย์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/transpose-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'ช่วงของเซลล์หรืออาร์เรย์ในเวิร์กชีต' },
        },
    },
    UNIQUE: {
        description: 'ส่งกลับรายการค่าที่ไม่ซ้ำกันในรายการหรือช่วง',
        abstract: 'ส่งกลับรายการค่าที่ไม่ซ้ำกันในรายการหรือช่วง',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/unique-function',
            },
        ],
        functionParameter: {
            array: { name: 'array', detail: 'ช่วงหรืออาร์เรย์ที่จะส่งกลับแถวหรือคอลัมน์ที่ไม่ซ้ำกัน' },
            byCol: { name: 'by_col', detail: 'ค่าตรรกะ: เปรียบเทียบแถวต่อกันและส่งกลับค่าที่ไม่ซ้ำกัน = FALSE หรือละไว้; เปรียบเทียบคอลัมน์ต่อกันและส่งกลับค่าที่ไม่ซ้ำกัน = TRUE' },
            exactlyOnce: { name: 'exactly_once', detail: 'ค่าตรรกะ: ส่งกลับแถวหรือคอลัมน์จากอาร์เรย์ที่ปรากฏเพียงครั้งเดียว = TRUE; ส่งกลับแถวหรือคอลัมน์ที่แตกต่างกันทั้งหมดจากอาร์เรย์ = FALSE หรือละไว้' },
        },
    },
    VLOOKUP: {
        description: 'ใช้ VLOOKUP เมื่อคุณต้องการค้นหาสิ่งต่างๆ ในตารางหรือช่วงตามแถว ตัวอย่างเช่น ค้นหาราคาอะไหล่รถยนต์ตามหมายเลขชิ้นส่วน หรือค้นหาชื่อพนักงานตามรหัสพนักงาน',
        abstract: 'ค้นหาในคอลัมน์แรกของอาร์เรย์แล้วเลื่อนไปตามแถวเพื่อส่งกลับค่าของเซลล์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/vlookup-function',
            },
        ],
        functionParameter: {
            lookupValue: {
                name: 'lookup_value',
                detail: 'ค่าที่คุณต้องการค้นหา โดยค่าที่คุณต้องการค้นหาต้องอยู่ในคอลัมน์แรกของช่วงเซลล์ที่คุณระบุในอาร์กิวเมนต์ table_array',
            },
            tableArray: {
                name: 'table_array',
                detail: 'ช่วงของเซลล์ที่ VLOOKUP จะใช้ค้นหา lookup_value และค่าที่ส่งกลับ คุณสามารถใช้ช่วงที่มีชื่อหรือตาราง และสามารถใช้ชื่อในอาร์กิวเมนต์แทนการอ้างอิงเซลล์ได้',
            },
            colIndexNum: {
                name: 'col_index_num',
                detail: 'หมายเลขคอลัมน์ (เริ่มนับจาก 1 สำหรับคอลัมน์ซ้ายสุดของ table_array) ที่มีค่าที่ต้องการส่งกลับ',
            },
            rangeLookup: {
                name: 'range_lookup',
                detail: 'ค่าตรรกะที่ระบุว่าคุณต้องการให้ VLOOKUP ค้นหาค่าที่ใกล้เคียงที่สุดหรือตรงกันทุกประการ: ค่าใกล้เคียงที่สุด - 1/TRUE, ตรงกันทุกประการ - 0/FALSE',
            },
        },
    },
    VSTACK: {
        description: 'ต่ออาร์เรย์ในแนวตั้งตามลำดับเพื่อส่งกลับอาร์เรย์ที่มีขนาดใหญ่ขึ้น',
        abstract: 'ต่ออาร์เรย์ในแนวตั้งตามลำดับเพื่อส่งกลับอาร์เรย์ที่มีขนาดใหญ่ขึ้น',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/vstack-function',
            },
        ],
        functionParameter: {
            array1: { name: 'array', detail: 'อาร์เรย์ที่จะนำมาต่อกัน' },
            array2: { name: 'array', detail: 'อาร์เรย์ที่จะนำมาต่อกัน' },
        },
    },
    WRAPCOLS: {
        description: 'ตัดแถวหรือคอลัมน์ของค่าที่ระบุตามคอลัมน์หลังจากครบจำนวนสมาชิกที่กำหนด',
        abstract: 'ตัดแถวหรือคอลัมน์ของค่าที่ระบุตามคอลัมน์หลังจากครบจำนวนสมาชิกที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/wrapcols-function',
            },
        ],
        functionParameter: {
            vector: { name: 'vector', detail: 'เวกเตอร์หรือการอ้างอิงที่จะตัด' },
            wrapCount: { name: 'wrap_count', detail: 'จำนวนค่าสูงสุดสำหรับแต่ละคอลัมน์' },
            padWith: { name: 'pad_with', detail: 'ค่าที่ใช้เติม ค่าเริ่มต้นคือ #N/A' },
        },
    },
    WRAPROWS: {
        description: 'ตัดแถวหรือคอลัมน์ของค่าที่ระบุตามแถวหลังจากครบจำนวนสมาชิกที่กำหนด',
        abstract: 'ตัดแถวหรือคอลัมน์ของค่าที่ระบุตามแถวหลังจากครบจำนวนสมาชิกที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/wraprows-function',
            },
        ],
        functionParameter: {
            vector: { name: 'vector', detail: 'เวกเตอร์หรือการอ้างอิงที่จะตัด' },
            wrapCount: { name: 'wrap_count', detail: 'จำนวนค่าสูงสุดสำหรับแต่ละแถว' },
            padWith: { name: 'pad_with', detail: 'ค่าที่ใช้เติม ค่าเริ่มต้นคือ #N/A' },
        },
    },
    XLOOKUP: {
        description: 'ค้นหาช่วงหรืออาร์เรย์ และส่งกลับรายการที่สอดคล้องกับรายการแรกที่ตรงกัน หากไม่พบรายการที่ตรงกัน XLOOKUP สามารถส่งกลับรายการที่ใกล้เคียงที่สุดได้',
        abstract: 'ค้นหาช่วงหรืออาร์เรย์ และส่งกลับรายการที่สอดคล้องกับรายการแรกที่ตรงกัน หากไม่พบรายการที่ตรงกัน XLOOKUP สามารถส่งกลับรายการที่ใกล้เคียงที่สุดได้',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/xlookup-function',
            },
        ],
        functionParameter: {
            lookupValue: {
                name: 'lookup_value',
                detail: 'ค่าที่จะค้นหา หากละไว้ XLOOKUP จะส่งกลับเซลล์ว่างที่พบใน lookup_array',
            },
            lookupArray: { name: 'lookup_array', detail: 'อาร์เรย์หรือช่วงที่จะค้นหา' },
            returnArray: { name: 'return_array', detail: 'อาร์เรย์หรือช่วงที่จะส่งกลับ' },
            ifNotFound: {
                name: 'if_not_found',
                detail: 'หากไม่พบรายการที่ตรงกัน ให้ส่งกลับข้อความ [if_not_found] ที่คุณระบุ หากไม่พบรายการที่ตรงกันและไม่ได้ระบุ [if_not_found] ระบบจะส่งกลับ #N/A',
            },
            matchMode: {
                name: 'match_mode',
                detail: 'ระบุชนิดการจับคู่: 0 - ตรงกันทุกประการ หากไม่พบจะส่งกลับ #N/A (ค่าเริ่มต้น) -1 - ตรงกันทุกประการ หากไม่พบจะส่งกลับรายการที่เล็กกว่าถัดไป 1 - ตรงกันทุกประการ หากไม่พบจะส่งกลับรายการที่ใหญ่กว่าถัดไป 2 - การจับคู่ด้วยอักขระตัวแทนโดยที่ *, ? และ ~ มีความหมายพิเศษ',
            },
            searchMode: {
                name: 'search_mode',
                detail: 'ระบุโหมดการค้นหาที่จะใช้: 1 - ค้นหาโดยเริ่มจากรายการแรก (ค่าเริ่มต้น) -1 - ค้นหาย้อนกลับโดยเริ่มจากรายการสุดท้าย 2 - ค้นหาแบบไบนารีซึ่งต้องให้ lookup_array เรียงลำดับจากน้อยไปมาก หากไม่ได้เรียงลำดับจะส่งกลับผลลัพธ์ที่ไม่ถูกต้อง -2 - ค้นหาแบบไบนารีซึ่งต้องให้ lookup_array เรียงลำดับจากมากไปน้อย หากไม่ได้เรียงลำดับจะส่งกลับผลลัพธ์ที่ไม่ถูกต้อง',
            },
        },
    },
    XMATCH: {
        description: 'ค้นหารายการที่ระบุในอาร์เรย์หรือช่วงของเซลล์ แล้วส่งกลับตำแหน่งสัมพัทธ์ของรายการนั้น',
        abstract: 'ส่งกลับตำแหน่งสัมพัทธ์ของรายการในอาร์เรย์หรือช่วงของเซลล์',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.microsoft.com/th-th/excel/functions/xmatch-function',
            },
        ],
        functionParameter: {
            lookupValue: { name: 'lookup_value', detail: 'ค่าที่ต้องการค้นหา' },
            lookupArray: { name: 'lookup_array', detail: 'อาร์เรย์หรือช่วงที่จะค้นหา' },
            matchMode: { name: 'match_mode', detail: 'ระบุชนิดการจับคู่:\n0 - ตรงกันทุกประการ (ค่าเริ่มต้น)\n-1 - ตรงกันทุกประการหรือรายการที่เล็กกว่าถัดไป\n1 - ตรงกันทุกประการหรือรายการที่ใหญ่กว่าถัดไป\n2 - การจับคู่ด้วยอักขระตัวแทนโดยที่ *, ? และ ~ มีความหมายพิเศษ' },
            searchMode: { name: 'search_mode', detail: 'ระบุชนิดการค้นหา:\n1 - ค้นหาจากแรกไปสุดท้าย (ค่าเริ่มต้น)\n-1 - ค้นหาจากสุดท้ายไปแรก (ค้นหาย้อนกลับ)\n2 - ค้นหาแบบไบนารีซึ่งต้องให้ lookup_array เรียงลำดับจากน้อยไปมาก หากไม่ได้เรียงลำดับจะส่งกลับผลลัพธ์ที่ไม่ถูกต้อง\n-2 - ค้นหาแบบไบนารีซึ่งต้องให้ lookup_array เรียงลำดับจากมากไปน้อย หากไม่ได้เรียงลำดับจะส่งกลับผลลัพธ์ที่ไม่ถูกต้อง' },
        },
    },
};

export default locale;
