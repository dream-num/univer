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
    'docs-toc-ui': {
        tableOfContents: {
            title: 'สารบัญ',
            insertTitle: 'สารบัญ',
            automaticTitle: 'สารบัญอัตโนมัติ',
            customTitle: 'สารบัญแบบกำหนดเอง…',
            contentsTitle: 'สารบัญ',
            levels: 'แสดงระดับ',
            showPageNumbers: 'แสดงหมายเลขหน้า',
            rightAlignPageNumbers: 'จัดหมายเลขหน้าชิดขวา',
            tabLeader: 'เส้นนำแท็บ',
            leaderNone: 'ไม่มี',
            leaderDots: 'จุด',
            leaderDashes: 'ขีด',
            leaderUnderline: 'ขีดเส้นใต้',
            format: 'รูปแบบ',
            formatFromTemplate: 'จากเทมเพลต',
            formatClassic: 'คลาสสิก',
            formatModern: 'ทันสมัย',
            formatSimple: 'เรียบง่าย',
            preview: 'แสดงตัวอย่างก่อนพิมพ์',
            previewHeading: 'หัวเรื่อง',
            noHeadings: 'ไม่พบหัวเรื่อง กรุณาใช้สไตล์หัวเรื่อง 1–3 ก่อน หรือเลือกระดับที่ตรงกัน',
            updateTitle: 'อัปเดตสารบัญ',
            removeTitle: 'นำสารบัญออก',
            updatePageNumbersOnly: 'อัปเดตเฉพาะหมายเลขหน้า',
            updateEntireTable: 'อัปเดตทั้งสารบัญ',
            updateHint: 'เลือกวิธีที่ต้องการให้ Univer รีเฟรชสารบัญนี้',
        },
    },
};

export default locale;
