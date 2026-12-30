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
    'drawing-ui': {
        ole: {
            progressReading: 'กำลังอ่านไฟล์แนบ…',
            progressUploading: 'กำลังอัปโหลดไฟล์แนบ…',
            progressCreating: 'กำลังสร้างไฟล์ออนไลน์…',
            progressSaving: 'กำลังบันทึกลิงก์…',
            externalAttachment: 'ไฟล์แนบแบบลิงก์',
            externalHint: 'ไฟล์ต้นฉบับที่ไฟล์แนบนี้ใช้อ้างอิงไม่ได้ฝังอยู่ในเอกสารนี้ ไม่สามารถแสดงตัวอย่างและดาวน์โหลดได้',
            missingHint: 'เอกสารนี้ไม่มีข้อมูลไฟล์แนบ ไม่สามารถแสดงตัวอย่างและดาวน์โหลดได้',
            unavailableSummary: 'เอกสารนี้มีไฟล์แนบที่ใช้ไม่ได้ {0} รายการ ระบบได้เก็บตัวยึดตำแหน่งไว้แล้ว วางเมาส์เหนือไอคอนคำเตือนเพื่อดูรายละเอียด',
            rename: 'เปลี่ยนชื่อ',
            saveName: 'บันทึกชื่อ',
            cancel: 'ยกเลิก',
            invalidName: 'ป้อนชื่อไฟล์ที่ถูกต้องซึ่งมีความยาวไม่เกิน 255 อักขระ',
            renameFailed: 'ไม่สามารถเปลี่ยนชื่อไฟล์แนบนี้ได้ กรุณาลองอีกครั้ง',
            actions: 'การทำงานกับไฟล์แนบ',
            linkSaveFailed: 'สร้างไฟล์ออนไลน์แล้ว แต่ไม่สามารถบันทึกลิงก์ได้ ลองอีกครั้งเพื่อบันทึกลิงก์',
            conversionFailed: 'ไม่สามารถแปลงไฟล์แนบนี้ได้ กรุณาลองอีกครั้ง',
            converted: 'แปลงเสร็จสิ้น',
            open: 'เปิด',
            converting: 'กำลังแปลง…',
            openSlide: 'เปิดงานนำเสนอออนไลน์ในแท็บใหม่',
            openDoc: 'เปิดเอกสารออนไลน์ในแท็บใหม่',
            openSheet: 'เปิดสเปรดชีตออนไลน์ในแท็บใหม่',
            convertSlide: 'แปลงเป็นงานนำเสนอออนไลน์',
            convertDoc: 'แปลงเป็นเอกสารออนไลน์',
            convertSheet: 'แปลงเป็นสเปรดชีตออนไลน์',
            nativePreviewHint: 'หากเบราว์เซอร์ไม่สามารถแสดงไฟล์นี้ได้ ให้ดาวน์โหลดไฟล์ต้นฉบับ',
            attachment: 'ไฟล์แนบ OLE',
            external: 'ไฟล์ภายนอกไม่สามารถใช้งานได้',
            missing: 'ข้อมูลไฟล์แนบไม่สามารถใช้งานได้',
            opaque: 'ไฟล์ไบนารี OLE ต้นฉบับ (ดาวน์โหลดได้)',
            download: 'ดาวน์โหลด',
            preview: 'ตัวอย่าง',
            remove: 'ลบ',
            failed: 'ไม่สามารถอ่านไฟล์แนบต้นฉบับได้ กรุณาลองอีกครั้ง',
            unsupported: 'ไม่สามารถแสดงตัวอย่างออนไลน์สำหรับไฟล์นี้ได้ คุณสามารถดาวน์โหลดไฟล์ต้นฉบับได้',
        },
        mobile: { close: 'ปิด', more: 'เพิ่มเติม' },
        'image-cropper': {
            error: 'ไม่สามารถครอบตัดวัตถุที่ไม่ใช่รูปภาพได้',
        },
        objectListPanel: {
            title: 'เลเยอร์',
            empty: 'ไม่มีวัตถุ',
            showAll: 'แสดงทั้งหมด',
            hideAll: 'ซ่อนทั้งหมด',
            lockAll: 'ล็อกทั้งหมด',
            unlockAll: 'ปลดล็อกทั้งหมด',
            moveForward: 'นำมาข้างหน้า',
            moveBackward: 'ส่งไปข้างหลัง',
            close: 'ปิด',
            show: 'แสดง',
            hide: 'ซ่อน',
            lock: 'ล็อก',
            unlock: 'ปลดล็อก',
            lockHint: 'ล็อกเพื่อป้องกันการเลือกโดยไม่ตั้งใจ',
            unlockHint: 'ล็อกอยู่ คลิกเพื่อปลดล็อก',
            name: 'ชื่อ',
            nameInput: 'ชื่อวัตถุ',
            description: 'คำอธิบาย',
            descriptionPlaceholder: 'เพิ่มคำอธิบาย',
            details: 'รายละเอียด',
            locate: 'ค้นหาตำแหน่ง',
            expand: 'ขยาย',
            collapse: 'ยุบ',
            dragToReorder: 'ลากเพื่อจัดลำดับใหม่',
            search: 'ค้นหาวัตถุ',
            filterAll: 'ทั้งหมด',
            filterHidden: 'ที่ซ่อน',
            filterLocked: 'ที่ล็อก',
            sectionCanvas: 'เลเยอร์แคนวาส',
            sectionFloating: 'เลเยอร์ลอย',
            typeNames: {
                object: 'วัตถุ',
                shape: 'รูปร่าง',
                connector: 'ตัวเชื่อมต่อ',
                image: 'รูปภาพ',
                chart: 'แผนภูมิ',
                table: 'ตาราง',
                smartArt: 'SmartArt',
                video: 'วิดีโอ',
                group: 'กลุ่ม',
                unit: 'หน่วย',
                dom: 'DOM',
                text: 'ข้อความ',
                placeholder: 'ตัวยึดตำแหน่ง',
                container: 'คอนเทนเนอร์',
            },
            noSelection: 'เลือกวัตถุเพื่อแก้ไขรายละเอียด',
        },
        'image-panel': {
            arrange: {
                title: 'จัดเรียง',
                forward: 'นำมาข้างหน้า',
                backward: 'ส่งไปข้างหลัง',
                front: 'นำมาไว้ข้างหน้าสุด',
                back: 'ส่งไปไว้ข้างหลังสุด',
            },
            transform: {
                title: 'การแปลง',
                rotate: 'หมุน (°)',
                x: 'X (px)',
                y: 'Y (px)',
                width: 'ความกว้าง (px)',
                height: 'ความสูง (px)',
                lock: 'ล็อกอัตราส่วน (%)',
            },
            crop: {
                cancel: 'ยกเลิก',
                apply: 'เสร็จสิ้น',
                title: 'ครอบตัด',
                start: 'เริ่มครอบตัด',
                mode: 'อิสระ',
            },
            group: {
                title: 'จัดกลุ่ม',
                group: 'จัดกลุ่ม',
                unGroup: 'ยกเลิกการจัดกลุ่ม',
            },
            align: {
                title: 'จัดแนว',
                default: 'เลือกประเภทการจัดแนว',
                left: 'จัดชิดซ้าย',
                center: 'จัดกึ่งกลาง',
                right: 'จัดชิดขวา',
                top: 'จัดชิดบน',
                middle: 'จัดกึ่งกลางแนวตั้ง',
                bottom: 'จัดชิดล่าง',
                horizon: 'กระจายในแนวนอน',
                vertical: 'กระจายในแนวตั้ง',
            },
            null: 'ไม่ได้เลือกวัตถุ',
        },
        'image-text-wrap': {
            title: 'การตัดข้อความ',
            square: 'สี่เหลี่ยมจัตุรัส',
            topAndBottom: 'บนและล่าง',
            inline: 'แนวเดียวกับข้อความ',
            behindText: 'หลังข้อความ',
            inFrontText: 'หน้าข้อความ',
            tight: 'ล้อมรอบ',
            through: 'ทะลุ',
        },
    },
};

export default locale;
