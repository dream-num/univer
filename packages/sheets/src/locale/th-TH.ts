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
    sheets: {
        tabs: {
            sheetCopy: '(สำเนา{0})',
            sheet: 'แผ่นงาน',
        },
        info: {
            overlappingSelections: 'ไม่สามารถใช้คำสั่งนั้นกับส่วนที่เลือกที่ทับซ้อนกันได้',
            acrossMergedCell: 'ข้ามเซลล์ที่ผสาน',
            partOfCell: 'เลือกเพียงบางส่วนของเซลล์ที่ผสาน',
            hideSheet: 'จะไม่มีแผ่นงานที่มองเห็นได้หลังจากซ่อนแผ่นงานนี้',
        },
        definedName: {
            nameEmpty: 'ชื่อต้องไม่ว่างเปล่า',
            nameDuplicate: 'มีชื่อนี้อยู่แล้ว',
            nameInvalid: 'ชื่อไม่ถูกต้อง',
            nameSheetConflict: 'ชื่อขัดแย้งกับชื่อแผ่นงาน',
            formulaOrRefStringEmpty: 'สูตรหรือสตริงอ้างอิงต้องไม่ว่างเปล่า',
            nameConflict: 'ชื่อขัดแย้งกับชื่อฟังก์ชัน',
            defaultName: 'ชื่อที่กำหนด',
        },
        permission: {
            dialog: {
                autoFillErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์เติมอัตโนมัติ หากต้องการเติมอัตโนมัติ โปรดติดต่อผู้สร้าง',
                editErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์แก้ไข หากต้องการแก้ไข โปรดติดต่อผู้สร้าง',
                formulaErr: 'ช่วงนี้หรือช่วงที่อ้างอิงได้รับการป้องกัน และคุณไม่มีสิทธิ์แก้ไข หากต้องการแก้ไข โปรดติดต่อผู้สร้าง',
                insertOrDeleteMoveRangeErr: 'ช่วงที่แทรกหรือลบตัดกับช่วงที่ป้องกัน และยังไม่รองรับการดำเนินการนี้ในขณะนี้',
                insertRowColErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์แทรกแถวและคอลัมน์ หากต้องการแทรกแถวและคอลัมน์ โปรดติดต่อผู้สร้าง',
                manageProtectionErr: 'คุณไม่มีสิทธิ์จัดการการป้องกันแผ่นงานหรือช่วง หากต้องการจัดการการป้องกัน โปรดติดต่อผู้สร้าง',
                moveRangeErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์ย้ายส่วนที่เลือก หากต้องการย้ายส่วนที่เลือก โปรดติดต่อผู้สร้าง',
                moveRowColErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์ย้ายแถวและคอลัมน์ หากต้องการย้ายแถวและคอลัมน์ โปรดติดต่อผู้สร้าง',
                operatorSheetErr: 'คุณไม่มีสิทธิ์ดำเนินการกับแผ่นงาน หากต้องการดำเนินการกับแผ่นงาน โปรดติดต่อผู้สร้าง',
                removeRowColErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์ลบแถวและคอลัมน์ หากต้องการลบแถวและคอลัมน์ โปรดติดต่อผู้สร้าง',
                setRowColStyleErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์กำหนดสไตล์แถวและคอลัมน์ หากต้องการกำหนดสไตล์แถวและคอลัมน์ โปรดติดต่อผู้สร้าง',
                setStyleErr: 'ช่วงนี้ได้รับการป้องกัน และคุณไม่มีสิทธิ์กำหนดสไตล์ หากต้องการกำหนดสไตล์ โปรดติดต่อผู้สร้าง',
                workbookEditErr: 'คุณไม่มีสิทธิ์แก้ไขเวิร์กบุ๊ก หากต้องการแก้ไขเวิร์กบุ๊ก โปรดติดต่อผู้สร้าง',
            },
        },
        autoFill: {
            copy: 'คัดลอกเซลล์',
            series: 'เติมชุดข้อมูล',
            formatOnly: 'รูปแบบเท่านั้น',
            noFormat: 'ไม่มีรูปแบบ',
        },
        merge: {
            confirm: {
                title: 'การผสานต่อจะเก็บไว้เฉพาะค่าในเซลล์บนซ้ายและทิ้งค่าอื่นทั้งหมด คุณแน่ใจหรือไม่ว่าต้องการดำเนินการต่อ?',
                cancel: 'ยกเลิกการผสาน',
                confirm: 'ผสานต่อ',
                warning: 'คำเตือน',
            },
        },
    },
};

export default locale;
