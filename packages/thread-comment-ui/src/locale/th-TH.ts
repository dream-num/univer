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
    'thread-comment-ui': {
        mobile: { back: 'ย้อนกลับ' },
        panel: {
            title: 'จัดการความคิดเห็น',
            empty: 'ยังไม่มีความคิดเห็น',
            reset: 'รีเซ็ตตัวกรอง',
            addComment: 'เพิ่มความคิดเห็น',
            solved: 'แก้ไขปัญหาแล้ว',
        },
        editor: {
            placeholder: 'ตอบกลับหรือกล่าวถึงผู้อื่นด้วย @',
            reply: 'ความคิดเห็น',
            cancelReply: 'ยกเลิกการตอบกลับเป้าหมาย',
            cancel: 'ยกเลิก',
            save: 'บันทึก',
            saveUnconfirmed: 'ไม่สามารถยืนยันการบันทึกได้ ฉบับร่างของคุณยังคงอยู่ ระบบจะไม่ลองใหม่อัตโนมัติ กรุณาตรวจสอบเธรดความคิดเห็นก่อนลองอีกครั้ง',
        },
        item: {
            reply: 'ตอบกลับ',
            showOriginal: 'แสดงความคิดเห็นต้นฉบับ',
            backToReply: 'กลับไปยังคำตอบกลับ',
            deletedComment: 'ความคิดเห็นที่ถูกลบ',
            markResolved: 'ทำเครื่องหมายว่าแก้ไขปัญหาแล้ว',
            markUnresolved: 'ทำเครื่องหมายว่ายังไม่แก้ไขปัญหา',
            edit: 'แก้ไข',
            delete: 'ลบความคิดเห็นนี้',
            more: 'เพิ่มเติม',
        },
        filter: {
            sheet: {
                all: 'ทุกแผ่นงาน',
                current: 'แผ่นงานปัจจุบัน',
            },
            status: {
                all: 'ความคิดเห็นทั้งหมด',
                resolved: 'แก้ไขปัญหาแล้ว',
                unsolved: 'ยังไม่แก้ไขปัญหา',
                concernMe: 'ที่เกี่ยวข้องกับฉัน',
            },
        },
    },
};

export default locale;
