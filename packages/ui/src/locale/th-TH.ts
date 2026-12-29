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
import emojiLocale from './emoji-locale/th-TH.generated';

const locale: typeof enUS = {
    ui: {
        clearFormatting: 'ล้างการจัดรูปแบบ',
        formatPainter: 'ตัวคัดวางรูปแบบ',
        accessibility: {
            menu: 'เมนู',
            zoom: 'ซูม',
            zoomIn: 'ขยายเข้า',
            zoomOut: 'ย่อออก',
            resetZoom: 'รีเซ็ตการซูม',
        },
        objectPermission: {
            operationDenied: 'เนื้อหานี้ได้รับการป้องกัน ไม่อนุญาตให้ดำเนินการนี้',
            remove: 'นำการป้องกันออก',
            roleOwner: 'เจ้าของไฟล์',
            roleEditor: 'ผู้แก้ไขไฟล์',
            selectedCount: 'เลือกแล้ว: {0}',
            searchPeople: 'ค้นหาบุคคล',
            noMatchingPeople: 'ไม่พบบุคคลที่ตรงกัน',
            loadMore: 'โหลดเพิ่มเติม',
            fileHint: 'การแชร์ไฟล์ควบคุมสิทธิ์การเป็นสมาชิก การตั้งค่าเหล่านี้จำกัดการทำงานภายในสมาชิกกลุ่มนั้น',
            documentParent: 'ข้อจำกัดการแก้ไขเอกสารมีผลกับส่วนนี้ด้วย',
            paragraphParent: 'ข้อจำกัดการแก้ไขเอกสารและส่วนที่ครอบอยู่มีผลกับย่อหน้านี้ด้วย',
            documentObjectParent: 'เอกสาร รวมถึงส่วนและย่อหน้าที่ครอบหรือยึดวัตถุนี้ไว้อาจจำกัดการแก้ไขด้วย',
            slideParent: 'ข้อจำกัดการแก้ไขงานนำเสนอมีผลด้วย',
            slideObjectParent: 'ข้อจำกัดการแก้ไขงานนำเสนอและหน้าหรือต้นแบบที่ครอบอยู่มีผลด้วย',
            baseParent: 'ข้อจำกัดการแก้ไข Base มีผลด้วย',
            baseObjectParent: 'ข้อจำกัดการแก้ไข Base และตารางที่ครอบอยู่มีผลด้วย',
            recordParent: 'ข้อจำกัดของ Base และตารางยังคงมีผล การแก้ไขค่ายังต้องมีสิทธิ์สำหรับเขตข้อมูลนั้นด้วย',
            boardParent: 'ข้อจำกัดการแก้ไขบอร์ดมีผลกับวัตถุนี้ด้วย',
            ownerInherit: 'เจ้าของไฟล์ สิทธิ์ที่สืบทอด',
            peopleError: 'ไม่สามารถโหลดรายชื่อบุคคลได้ กรุณาลองอีกครั้ง',
            document: 'เอกสาร',
            section: 'ส่วน',
            paragraph: 'ย่อหน้า',
            entity: 'วัตถุ',
            presentation: 'งานนำเสนอ',
            page: 'สไลด์',
            master: 'มุมมองต้นแบบ',
            base: 'Base',
            table: 'ตาราง',
            field: 'เขตข้อมูล',
            record: 'ระเบียน',
            view: 'มุมมอง',
            board: 'บอร์ด',
            objectName: '{0}: {1}',

            search: 'ค้นหาวัตถุ',
            empty: 'ไม่พบวัตถุที่ตรงกัน',
            more: 'กำลังแสดง 100 วัตถุแรก ค้นหาเพื่อกรองรายการให้แคบลง',
            title: 'สิทธิ์',
            cancel: 'ยกเลิก',
            save: 'บันทึก',
            saving: 'กำลังบันทึก…',
            loading: 'กำลังโหลด…',
            conflict: 'สิทธิ์มีการเปลี่ยนแปลง โหลดซ้ำก่อนบันทึก',
            error: 'ไม่สามารถโหลดหรือบันทึกสิทธิ์ได้ ระบบได้เก็บการเปลี่ยนแปลงของคุณไว้แล้ว',
            reload: 'โหลดซ้ำ',
            denied: 'คุณไม่สามารถจัดการสิทธิ์สำหรับวัตถุนี้ได้',
            edit: 'ผู้ที่แก้ไขได้',
            all: 'ผู้แก้ไขไฟล์ทั้งหมด',
            owner: 'เจ้าของวัตถุเท่านั้น',
            members: 'สมาชิกที่เลือก',
            copy: 'อนุญาตให้ผู้แก้ไขคัดลอก',
            print: 'อนุญาตให้ผู้แก้ไขพิมพ์',
            export: 'อนุญาตให้ผู้แก้ไขส่งออก',
            comment: 'อนุญาตให้ผู้แก้ไขแสดงความคิดเห็น',
            parentHint: 'ข้อจำกัดของไฟล์และวัตถุหลักยังคงมีผล',
        },
        featureSearch: {
            title: 'ค้นหาฟีเจอร์',
            placeholder: 'พิมพ์ชื่อฟีเจอร์หรือเมนู...',
            empty: 'ไม่พบฟีเจอร์ที่ใช้งานได้',
            ribbon: 'ริบบอน',
            contextMenu: 'เมนูบริบท',
        },
        emojiPicker: {
            search: 'ค้นหา',
            random: 'สุ่มอีโมจิ',
            recents: 'ล่าสุด',
            emojis: 'อีโมจิ',
            animals: 'สัตว์',
            food: 'อาหาร',
            activities: 'กิจกรรม',
            places: 'สถานที่',
            objects: 'วัตถุ',
            symbols: 'สัญลักษณ์',
            searchResults: 'ผลการค้นหา',
            noResults: 'ไม่พบอีโมจิ',
            ...emojiLocale,
        },
        symbolPicker: {
            mathematics: 'คณิตศาสตร์',
            greek: 'กรีก',
            common: 'ทั่วไป',
        },
        toolbar: {
            heading: {
                normal: 'ปกติ',
                title: 'ชื่อเรื่อง',
                subTitle: 'ชื่อเรื่องรอง',
                1: 'หัวเรื่อง 1',
                2: 'หัวเรื่อง 2',
                3: 'หัวเรื่อง 3',
                4: 'หัวเรื่อง 4',
                5: 'หัวเรื่อง 5',
            },
        },
        ribbon: {
            start: 'เริ่มต้น',
            startDesc: 'เริ่มต้นแผ่นงานและตั้งค่าพารามิเตอร์พื้นฐาน',
            insert: 'แทรก',
            insertDesc: 'แทรกแถว คอลัมน์ แผนภูมิ และองค์ประกอบอื่นๆ',
            formulas: 'สูตร',
            formulasDesc: 'ใช้ฟังก์ชันและสูตรเพื่อคำนวณข้อมูล',
            data: 'ข้อมูล',
            dataDesc: 'จัดการข้อมูล รวมถึงการนำเข้า การเรียงลำดับ และการกรอง',
            view: 'มุมมอง',
            viewDesc: 'สลับโหมดมุมมองและปรับเอฟเฟกต์การแสดงผล',
            others: 'อื่นๆ',
            othersDesc: 'ฟังก์ชันและการตั้งค่าอื่นๆ',
            more: 'เพิ่มเติม',
            groups: {
                clipboard: 'คลิปบอร์ด',
                font: 'ฟอนต์',
                layout: 'การจัดแนวและเค้าโครง',
                number: 'รูปแบบตัวเลข',
                tools: 'เครื่องมือ',
                editing: 'การแก้ไข',
                media: 'สื่อ',
                cells: 'เซลล์',
                formulas: 'สูตร',
                rules: 'กฎ',
                organization: 'การจัดระเบียบข้อมูล',
                analysis: 'การวิเคราะห์ข้อมูล',
                display: 'การแสดงผล',
                visibility: 'การมองเห็น',
            },
        },
        fontFamily: {
            'not-supported': 'ไม่พบฟอนต์นี้ในระบบ กำลังใช้ฟอนต์เริ่มต้น',
        },
        'shortcut-panel': {
            title: 'แป้นพิมพ์ลัด',
        },
        shortcut: {
            undo: 'เลิกทำ',
            redo: 'ทำซ้ำ',
            cut: 'ตัด',
            copy: 'คัดลอก',
            paste: 'วาง',
            'shortcut-panel': 'สลับแผงแป้นพิมพ์ลัด',
        },
        'common-edit': 'แป้นพิมพ์ลัดการแก้ไขทั่วไป',
        'toggle-shortcut-panel': 'สลับแผงแป้นพิมพ์ลัด',
        navigation: {
            back: 'ย้อนกลับ',
            previous: 'ก่อนหน้า',
            next: 'ถัดไป',
        },
        sidebar: {
            panel: 'แผงด้านข้าง',
            resize: 'ปรับขนาดแผงด้านข้าง',
            close: 'ปิดแผงด้านข้าง',
        },
        beforeClose: {
            title: 'การเปลี่ยนแปลงบางรายการยังไม่ได้บันทึก',
        },
        clipboard: {
            authentication: {
                title: 'ถูกปฏิเสธสิทธิ์',
                content: 'กรุณาอนุญาตให้ Univer เข้าถึงคลิปบอร์ดของคุณ',
            },
        },
        rangeSelector: {
            cancel: 'ยกเลิก',
        },
        'global-shortcut': 'แป้นพิมพ์ลัดส่วนกลาง',
        row: 'แถว',
        column: 'คอลัมน์',
    },
};

export default locale;
