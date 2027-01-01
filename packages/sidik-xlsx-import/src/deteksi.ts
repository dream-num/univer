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

import { bacaDaftarZip } from './zip';

export type JenisBerkas = 'xlsx' | 'terenkripsi' | 'ole-lama' | 'kunci-office' | 'bukan-excel';

const OLE = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

/** Nama aliran OLE ditulis UTF-16LE di direktori. */
const ENCRYPTED_PACKAGE = (() => {
    const nama = 'EncryptedPackage';
    const b = new Uint8Array(nama.length * 2);
    for (let i = 0; i < nama.length; i++) b[i * 2] = nama.charCodeAt(i);
    return b;
})();

function mengandung(bytes: Uint8Array, cari: Uint8Array): boolean {
    const awal = cari[0];
    const batas = bytes.length - cari.length;
    for (let i = 0; i <= batas; i++) {
        if (bytes[i] !== awal) continue;
        let cocok = true;
        for (let j = 1; j < cari.length; j++) {
            if (bytes[i + j] !== cari[j]) {
                cocok = false;
                break;
            }
        }
        if (cocok) return true;
    }
    return false;
}

export function deteksiBerkas(bytes: Uint8Array): JenisBerkas {
    if (bytes.length >= 8 && OLE.every((b, i) => bytes[i] === b)) {
        return mengandung(bytes, ENCRYPTED_PACKAGE) ? 'terenkripsi' : 'ole-lama';
    }
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04) {
        const daftar = bacaDaftarZip(bytes);
        if (daftar === null) return 'xlsx'; // ZIP tak terbaca direktorinya: biarkan ExcelJS memutuskan
        return daftar.some((e) => e.nama === 'xl/workbook.xml') ? 'xlsx' : 'bukan-excel';
    }
    if (bytes.length >= 4 && bytes[0] === 0x04 && bytes[1] === 0x55 && bytes[2] === 0x53 && bytes[3] === 0x45) return 'kunci-office';
    return 'bukan-excel';
}

export const PESAN_JENIS: Record<Exclude<JenisBerkas, 'xlsx'>, string> = {
    terenkripsi: 'Terenkripsi, butuh pembuka lokal. Studio tidak meminta dan tidak membaca sandi; buka berkas ini di Excel di komputer Anda.',
    'ole-lama': 'Format Excel lama (.xls) atau kontainer OLE lain. Tidak dibuka di Studio; simpan ulang sebagai .xlsx di Excel.',
    'kunci-office': 'Ini berkas kunci sementara Office (~$...), bukan buku kerja. Abaikan.',
    'bukan-excel': 'Bukan buku kerja .xlsx yang dikenali.',
};
