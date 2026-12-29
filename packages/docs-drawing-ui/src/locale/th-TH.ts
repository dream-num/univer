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
    'docs-drawing-ui': {
        title: 'รูปภาพ',
        upload: {
            float: 'แทรกรูปภาพ',
        },
        shape: {
            insert: {
                title: 'แทรกรูปร่าง',
                rectangle: 'แทรกสี่เหลี่ยมผืนผ้า',
                ellipse: 'แทรกวงรี',
            },
        },
        panel: {
            title: 'แก้ไขรูปภาพ',
        },
        'image-popup': {
            delete: 'ลบ',
            edit: 'แก้ไข',
            crop: 'ครอบตัด',
            reset: 'รีเซ็ตขนาด',
        },
        'image-text-wrap': {
            title: 'การตัดข้อความ',
            wrappingStyle: 'รูปแบบการตัดข้อความ',
            square: 'สี่เหลี่ยมจัตุรัส',
            topAndBottom: 'บนและล่าง',
            inline: 'แนวเดียวกับข้อความ',
            behindText: 'หลังข้อความ',
            inFrontText: 'หน้าข้อความ',
            tight: 'ล้อมรอบ',
            through: 'ทะลุ',
            wrapText: 'ตัดข้อความ',
            bothSide: 'ทั้งสองด้าน',
            leftOnly: 'ด้านซ้ายเท่านั้น',
            rightOnly: 'ด้านขวาเท่านั้น',
            distanceFromText: 'ระยะห่างจากข้อความ',
            top: 'บน (px)',
            left: 'ซ้าย (px)',
            bottom: 'ล่าง (px)',
            right: 'ขวา (px)',
        },
        'image-position': {
            title: 'ตำแหน่ง',
            horizontal: 'แนวนอน',
            vertical: 'แนวตั้ง',
            absolutePosition: 'ตำแหน่งสัมบูรณ์ (px)',
            toTheRightOf: 'ทางขวาของ',
            below: 'ด้านล่างของ',
            options: 'ตัวเลือก',
            moveObjectWithText: 'ย้ายวัตถุตามข้อความ',
            column: 'คอลัมน์',
            margin: 'ระยะขอบ',
            page: 'หน้า',
            line: 'บรรทัด',
            paragraph: 'ย่อหน้า',
        },
        'update-status': {
            exceedMaxSize: 'ขนาดรูปภาพเกินขีดจำกัด สูงสุด {0}M',
            invalidImageType: 'ประเภทรูปภาพไม่ถูกต้อง',
            exceedMaxCount: 'อัปโหลดได้สูงสุด {0} รูปต่อครั้ง',
            invalidImage: 'รูปภาพไม่ถูกต้อง',
        },
        shortcut: {
            'drawing-view': 'มุมมองภาพวาด',
            'drawing-move-down': 'เลื่อนภาพวาดลง',
            'drawing-move-up': 'เลื่อนภาพวาดขึ้น',
            'drawing-move-left': 'เลื่อนภาพวาดไปทางซ้าย',
            'drawing-move-right': 'เลื่อนภาพวาดไปทางขวา',
            'drawing-delete': 'ลบภาพวาด',
        },
    },
};

export default locale;
