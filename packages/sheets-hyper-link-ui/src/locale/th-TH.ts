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
    'sheets-hyper-link-ui': {
        form: {
            tooltip: 'คำแนะนำบนหน้าจอ',
            addTitle: 'แทรกลิงก์',
            label: 'ป้ายชื่อ',
            type: 'ประเภท',
            link: 'ลิงก์',
            linkPlaceholder: 'ป้อนลิงก์',
            range: 'ช่วง',
            worksheet: 'แผ่นงาน',
            definedName: 'ชื่อที่กำหนด',
            ok: 'ยืนยัน',
            cancel: 'ยกเลิก',
            labelPlaceholder: 'ป้อนป้ายชื่อ',
            inputError: 'โปรดป้อนข้อมูล',
            selectError: 'โปรดเลือก',
            linkError: 'โปรดป้อนลิงก์ที่ถูกต้อง',
        },
        menu: {
            add: 'แทรกลิงก์',
        },
        permission: {
            editErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์แก้ไข หากต้องการแก้ไข โปรดติดต่อผู้สร้าง',
        },
        message: {
            noSheet: 'แผ่นงานเป้าหมายถูกลบแล้ว',
            refError: 'ช่วงไม่ถูกต้อง',
            hiddenSheet: 'ไม่สามารถเปิดลิงก์ได้เนื่องจากแผ่นงานที่เชื่อมโยงถูกซ่อนอยู่',
            coped: 'คัดลอกลิงก์ไปยังคลิปบอร์ดแล้ว',
        },
        popup: {
            title: 'ไฮเปอร์ลิงก์',
            open: 'เปิดลิงก์',
            copy: 'คัดลอกลิงก์',
            edit: 'แก้ไขลิงก์',
            cancel: 'ยกเลิกลิงก์',
        },
    },
};

export default locale;
