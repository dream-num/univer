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
    ARRAY_CONSTRAIN: {
        description: 'จำกัดขนาดของผลลัพธ์อาร์เรย์ให้อยู่ในขนาดที่กำหนด',
        abstract: 'จำกัดขนาดของผลลัพธ์อาร์เรย์ให้อยู่ในขนาดที่กำหนด',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/3267036?hl=th',
            },
        ],
        functionParameter: {
            inputRange: { name: 'ช่วงอินพุต', detail: 'ช่วงที่ต้องการจำกัดขนาด' },
            numRows: { name: 'จำนวนแถว', detail: 'จำนวนแถวที่ผลลัพธ์ควรมี' },
            numCols: { name: 'จำนวนคอลัมน์', detail: 'จำนวนคอลัมน์ที่ผลลัพธ์ควรมี' },
        },
    },
    FLATTEN: {
        description: 'รวมค่าทั้งหมดจากช่วงหนึ่งช่วงหรือหลายช่วงให้เป็นคอลัมน์เดียว',
        abstract: 'รวมค่าทั้งหมดจากช่วงหนึ่งช่วงหรือหลายช่วงให้เป็นคอลัมน์เดียว',
        links: [
            {
                title: 'คำแนะนำ',
                url: 'https://support.google.com/docs/answer/10307761?hl=th',
            },
        ],
        functionParameter: {
            range1: { name: 'ช่วง1', detail: 'ช่วงแรกที่ต้องการรวมให้เป็นคอลัมน์เดียว' },
            range2: { name: 'ช่วง2', detail: '[ไม่บังคับ] ทำซ้ำได้ ช่วงเพิ่มเติมที่ต้องการรวมให้เป็นคอลัมน์เดียว' },
        },
    },
};

export default locale;
