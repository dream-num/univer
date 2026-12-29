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
    'sheets-sort-ui': {
        general: {
            sort: 'เรียงลำดับ',
            'sort-asc': 'จากน้อยไปหามาก',
            'sort-desc': 'จากมากไปหาน้อย',
            'sort-custom': 'เรียงลำดับแบบกำหนดเอง',
            'sort-asc-ext': 'ขยายช่วงและเรียงจากน้อยไปหามาก',
            'sort-desc-ext': 'ขยายช่วงและเรียงจากมากไปหาน้อย',
            'sort-asc-cur': 'จากน้อยไปหามาก',
            'sort-desc-cur': 'จากมากไปหาน้อย',
        },
        error: {
            'merge-size': 'ช่วงที่เลือกมีเซลล์ที่ผสานซึ่งมีขนาดไม่เท่ากัน จึงไม่สามารถเรียงลำดับได้',
            empty: 'ช่วงที่เลือกไม่มีเนื้อหา จึงไม่สามารถเรียงลำดับได้',
            single: 'ช่วงที่เลือกมีเพียงแถวเดียว จึงไม่สามารถเรียงลำดับได้',
            'formula-array': 'ช่วงที่เลือกมีสูตรอาร์เรย์ จึงไม่สามารถเรียงลำดับได้',
        },
        dialog: {
            'sort-reminder': 'การแจ้งเตือนการเรียงลำดับ',
            'sort-reminder-desc': 'ต้องการขยายช่วงการเรียงลำดับหรือคงช่วงที่เลือกไว้?',
            'sort-reminder-ext': 'ขยายช่วงการเรียงลำดับ',
            'sort-reminder-no': 'คงช่วงการเรียงลำดับเดิม',
            'first-row-check': 'แถวแรกไม่ร่วมในการเรียงลำดับ',
            'add-condition': 'เพิ่มเงื่อนไข',
            'delete-condition': 'ลบเงื่อนไข',
            cancel: 'ยกเลิก',
            confirm: 'ยืนยัน',
        },
        info: {
            tooltip: 'คำแนะนำเครื่องมือ',
        },
    },
};

export default locale;
