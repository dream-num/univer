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
    'sheets-drawing-ui': {
        title: 'รูปภาพ',
        backgroundImage: {
            title: 'ภาพพื้นหลัง',
            add: 'เพิ่มภาพพื้นหลัง',
            delete: 'ลบภาพพื้นหลัง',
        },
        uploadLoading: {
            loading: 'กำลังโหลด... เหลือ',
        },

        upload: {
            float: 'รูปภาพลอย',
            cell: 'รูปภาพในเซลล์',
        },

        panel: {
            title: 'แก้ไขรูปภาพ',
        },

        save: {
            title: 'บันทึกรูปภาพในเซลล์',
            menuLabel: 'บันทึกรูปภาพในเซลล์',
            imageCount: 'จำนวนรูปภาพ',
            fileNameConfig: 'ชื่อไฟล์',
            useRowCol: 'ใช้ที่อยู่เซลล์ (A1, B2...)',
            useColumnValue: 'ใช้ค่าในคอลัมน์',
            selectColumn: 'เลือกคอลัมน์',
            cancel: 'ยกเลิก',
            confirm: 'บันทึก',
            saving: 'กำลังบันทึก...',
            error: 'บันทึกรูปภาพในเซลล์ไม่สำเร็จ',
        },
        'image-popup': {
            delete: 'ลบ',
            edit: 'แก้ไข',
            crop: 'ครอบตัด',
            reset: 'รีเซ็ตขนาด',
            flipH: 'พลิกแนวนอน',
            flipV: 'พลิกแนวตั้ง',
        },
        'update-status': {
            exceedMaxSize: 'ขนาดรูปภาพเกินขีดจำกัด สูงสุด {0}M',
            invalidImageType: 'ประเภทรูปภาพไม่ถูกต้อง',
            exceedMaxCount: 'สามารถอัปโหลดรูปภาพได้ครั้งละไม่เกิน {0} รูป',
            invalidImage: 'รูปภาพไม่ถูกต้อง',
        },
        'image-transparency': {
            title: 'ความโปร่งใส',
        },
        'drawing-anchor': {
            title: 'คุณสมบัติการยึดตำแหน่ง',
            both: 'ย้ายและปรับขนาดตามเซลล์',
            position: 'ย้ายแต่ไม่ปรับขนาดตามเซลล์',
            none: 'ไม่ย้ายหรือปรับขนาดตามเซลล์',
        },
        'cell-image': {
            pasteTitle: 'วางเป็นรูปภาพในเซลล์',
            pasteContent: 'การวางรูปภาพในเซลล์จะเขียนทับเนื้อหาเดิมของเซลล์ ต้องการวางต่อหรือไม่',
        },
        permission: {
            dialog: {
                editErr: 'คุณไม่มีสิทธิ์แก้ไขวัตถุในแผ่นงานนี้ หากต้องการแก้ไข โปรดติดต่อผู้สร้าง',
            },
        },
        shortcut: {
            'drawing-view': 'มุมมองรูปภาพ',
            'drawing-move-down': 'เลื่อนรูปภาพลง',
            'drawing-move-up': 'เลื่อนรูปภาพขึ้น',
            'drawing-move-left': 'เลื่อนรูปภาพไปทางซ้าย',
            'drawing-move-right': 'เลื่อนรูปภาพไปทางขวา',
            'drawing-delete': 'ลบรูปภาพ',
        },
    },
};

export default locale;
