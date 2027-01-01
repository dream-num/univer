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

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { IKetukPointer } from '../sidik/ketuk-ganda';
import { JARAK_GESER_PX, JEDA_KETUK_GANDA_MS, pasangKetukGanda } from '../sidik/ketuk-ganda';

type Penangan = (e: any) => void;

const KANVAS = { jenis: 'kanvas' };
const TOOLBAR = { jenis: 'toolbar' };
const EDITOR = { jenis: 'editor' };

function siapkan(opsi: { sentuh?: boolean; dalamEditor?: (t: unknown) => boolean; sel?: () => string } = {}) {
    const penangan = new Map<string, Penangan>();
    const log: string[] = [];
    let akhirEdit: (() => void) | undefined;
    let flag = false;
    let sedangEdit = false;
    const gulir: Array<[number, number]> = [];
    const lepas = pasangKetukGanda({
        host: {
            addEventListener: (tipe, fn) => penangan.set(tipe, fn),
            removeEventListener: (tipe) => penangan.delete(tipe),
        },
        setTanpaFokusOtomatis: (n) => {
            flag = n;
            log.push(`flag:${n}`);
        },
        gulir: (x, y) => {
            gulir.push([x, y]);
        },
        fokusInput: () => {
            log.push('fokus-input');
        },
        mulaiEdit: () => {
            // The editor only takes focus (keyboard) when the flag is off at this moment.
            sedangEdit = true;
            log.push(flag ? 'edit:tanpa-fokus' : 'edit:fokus');
        },
        layarSentuh: () => opsi.sentuh ?? false,
        kanvasSheet: (t) => t === KANVAS,
        selTerpilih: opsi.sel,
        dalamEditor: opsi.dalamEditor ?? ((t) => t === EDITOR),
        saatEditSelesai: (panggil) => {
            akhirEdit = panggil;
            return () => {
                akhirEdit = undefined;
            };
        },
    });
    const kirim = (tipe: string, e: Partial<IKetukPointer> & { pointerType: string }) => {
        penangan.get(tipe)?.({ clientX: 100, clientY: 100, timeStamp: 0, target: KANVAS, ...e });
    };
    return {
        kirim,
        gulir,
        log,
        lepas,
        penangan,
        get flag() { return flag; },
        get sedangEdit() { return sedangEdit; },
        selesaiEdit: () => {
            sedangEdit = false;
            akhirEdit?.();
        },
    };
}

function ketuk(s: ReturnType<typeof siapkan>, t: number, x = 100, y = 100, jenis = 'touch') {
    s.kirim('pointerdown', { pointerType: jenis, timeStamp: t, clientX: x, clientY: y });
    s.kirim('pointerup', { pointerType: jenis, timeStamp: t + 40, clientX: x, clientY: y });
}

describe('ketuk ganda (sentuh)', () => {
    it('layar sentuh: kunci fokus otomatis menyala dari awal, tidak ada edit', () => {
        const s = siapkan({ sentuh: true });
        expect(s.flag).toBe(true);
        expect(s.log).toEqual(['flag:true']);
    });

    it('satu ketukan sentuh: fokus otomatis mati, editor tidak dibuka', () => {
        const s = siapkan();
        ketuk(s, 1000);
        expect(s.flag).toBe(true);
        expect(s.sedangEdit).toBe(false);
        expect(s.log).toEqual(['flag:true']);
    });

    it('ketukan terlalu lambat atau terlalu jauh bukan ketuk ganda', () => {
        const s = siapkan();
        ketuk(s, 1000);
        ketuk(s, 1000 + JEDA_KETUK_GANDA_MS + 200);
        ketuk(s, 3000, 300, 300);
        expect(s.sedangEdit).toBe(false);
    });

    it('seret 100 px menggulir sebesar selisih, tidak sampai ke kanvas, tidak ada edit', () => {
        const s = siapkan();
        const diteruskan: string[] = [];
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1000, clientY: 300 });
        for (let y = 290; y >= 200; y -= 10) {
            s.kirim('pointermove', {
                pointerType: 'touch',
                timeStamp: 1000 + (300 - y),
                clientY: y,
                stopPropagation: () => diteruskan.push('stop'),
                stopImmediatePropagation: () => diteruskan.push('stopImm'),
            });
        }
        s.kirim('pointerup', { pointerType: 'touch', timeStamp: 1200, clientY: 200 });
        // Finger up 100 px: the sheet moves 100 px (offsetY +100), counted from the first touch.
        const jumlahY = s.gulir.reduce((a, [, y]) => a + y, 0);
        expect(jumlahY).toBe(100);
        expect(s.gulir.every(([x]) => x === 0)).toBe(true);
        expect(s.sedangEdit).toBe(false);
        expect(diteruskan.length).toBeGreaterThan(0);
    });

    it('seret yang mulai di dalam editor tidak dicegat dan tidak menggulir (kursor/seleksi teks)', () => {
        const s = siapkan();
        let dicegat = 0;
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1000, target: EDITOR });
        s.kirim('pointermove', { pointerType: 'touch', timeStamp: 1010, target: EDITOR, clientY: 250, stopPropagation: () => dicegat++, stopImmediatePropagation: () => dicegat++ });
        s.kirim('pointerup', { pointerType: 'touch', timeStamp: 1020, target: EDITOR, clientY: 250 });
        expect(s.gulir).toEqual([]);
        expect(dicegat).toBe(0);
    });

    it('seret yang mulai di toolbar tidak dicegat dan tidak menggulir', () => {
        const s = siapkan();
        let dicegat = 0;
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1000, target: TOOLBAR });
        s.kirim('pointermove', { pointerType: 'touch', timeStamp: 1010, target: TOOLBAR, clientY: 250, stopPropagation: () => dicegat++ });
        expect(s.gulir).toEqual([]);
        expect(dicegat).toBe(0);
    });

    it('dua ketukan di dua sel bersebelahan berjarak 15-20 px bukan ketuk ganda', () => {
        let sel = 'S:1:1';
        const s = siapkan({ sel: () => sel });
        ketuk(s, 1000, 100, 100);
        sel = 'S:2:1';
        ketuk(s, 1150, 100, 118);
        expect(s.sedangEdit).toBe(false);
    });

    it('dua ketukan di sel yang sama (jarak kecil) adalah ketuk ganda', () => {
        const s = siapkan({ sel: () => 'S:1:1' });
        ketuk(s, 1000, 100, 100);
        ketuk(s, 1150, 103, 105);
        expect(s.sedangEdit).toBe(true);
    });

    it('seret kecil (<= batas) tidak menggulir', () => {
        const s = siapkan();
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1000 });
        s.kirim('pointermove', { pointerType: 'touch', timeStamp: 1010, clientY: 105 });
        expect(s.gulir).toEqual([]);
    });

    it('jari kedua (cubit) membatalkan gulir dan ketuk', () => {
        const s = siapkan();
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1000 });
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1010, isPrimary: false });
        s.kirim('pointermove', { pointerType: 'touch', timeStamp: 1020, clientY: 200 });
        expect(s.gulir).toEqual([]);
    });

    it('mouse yang menyeret tidak menggulir lewat kode ini', () => {
        const s = siapkan();
        s.kirim('pointerdown', { pointerType: 'mouse', timeStamp: 1000 });
        s.kirim('pointermove', { pointerType: 'mouse', timeStamp: 1010, clientY: 300 });
        expect(s.gulir).toEqual([]);
    });

    it('fokus input dipanggil sinkron di dalam handler pointerup ketukan kedua, sebelum edit', () => {
        const s = siapkan();
        ketuk(s, 1000);
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1150 });
        s.log.length = 0;
        s.kirim('pointerup', { pointerType: 'touch', timeStamp: 1190 });
        // Everything happened before kirim() returned, i.e. inside the handler.
        expect(s.log).toEqual(['flag:false', 'fokus-input', 'edit:fokus']);
    });

    it('seret jari (lebih dari batas) tidak pernah membuka editor, juga bukan setengah ketuk ganda', () => {
        const s = siapkan();
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1000 });
        s.kirim('pointermove', { pointerType: 'touch', timeStamp: 1050, clientX: 100 + JARAK_GESER_PX + 5 });
        s.kirim('pointerup', { pointerType: 'touch', timeStamp: 1100, clientX: 130 });
        ketuk(s, 1150, 130, 100);
        expect(s.sedangEdit).toBe(false);
        expect(s.flag).toBe(true);
    });

    it('ketuk ganda: editor dibuka SAAT fokus otomatis mati (keyboard muncul), lalu kunci kembali menyala setelah edit', () => {
        const s = siapkan();
        ketuk(s, 1000);
        ketuk(s, 1150, 104, 103);
        expect(s.log).toEqual(['flag:true', 'flag:false', 'fokus-input', 'edit:fokus']);
        expect(s.sedangEdit).toBe(true);
        s.selesaiEdit();
        expect(s.flag).toBe(true);
    });

    it('ketukan ketiga setelah ketuk ganda dimulai dari awal (bukan ketuk ganda lagi)', () => {
        const s = siapkan();
        ketuk(s, 1000);
        ketuk(s, 1150);
        s.selesaiEdit();
        s.log.length = 0;
        ketuk(s, 1300);
        expect(s.log).toEqual([]);
        expect(s.flag).toBe(true);
        expect(s.sedangEdit).toBe(false);
    });

    it('ketukan di dalam editor tidak menyentuh kunci dan tidak memulai edit', () => {
        const s = siapkan({ dalamEditor: () => true });
        s.kirim('pointerdown', { pointerType: 'touch', timeStamp: 1000 });
        expect(s.log).toEqual([]);
        s.kirim('pointerup', { pointerType: 'touch', timeStamp: 1040 });
        ketuk(s, 1100);
        expect(s.sedangEdit).toBe(false);
        expect(s.log).toEqual([]);
    });

    it('dblclick asli yang menyusul ketuk ganda ditelan; dblclick mouse tidak', () => {
        const s = siapkan();
        ketuk(s, 1000);
        ketuk(s, 1150);
        let berhenti = 0;
        s.penangan.get('dblclick')?.({ timeStamp: 1250, stopPropagation: () => berhenti++ });
        expect(berhenti).toBe(1);

        const m = siapkan();
        ketuk(m, 1000, 100, 100, 'mouse');
        ketuk(m, 1100, 100, 100, 'mouse');
        m.penangan.get('dblclick')?.({ timeStamp: 1200, stopPropagation: () => berhenti++ });
        expect(berhenti).toBe(1);
    });
});

describe('mouse tidak berubah', () => {
    it('klik dan klik ganda mouse tidak menyalakan kunci dan tidak memanggil edit dari kode ini', () => {
        const s = siapkan();
        ketuk(s, 1000, 100, 100, 'mouse');
        ketuk(s, 1100, 100, 100, 'mouse');
        expect(s.flag).toBe(false);
        expect(s.sedangEdit).toBe(false);
        expect(s.log).toEqual([]);
    });

    it('perangkat sentuh dengan mouse: klik mouse mematikan kunci lagi', () => {
        const s = siapkan({ sentuh: true });
        expect(s.flag).toBe(true);
        ketuk(s, 1000, 100, 100, 'mouse');
        expect(s.flag).toBe(false);
    });

    it('setelah dilepas, tidak ada pendengar tersisa', () => {
        const s = siapkan();
        s.lepas();
        expect(s.penangan.size).toBe(0);
    });
});

describe('hasil pencarian di layar sentuh', () => {
    it('pencarian hanya memilih sel: telusur-sel tidak memulai edit, dan kunci fokus sudah menyala setelah sentuhan', () => {
        const s = siapkan();
        ketuk(s, 1000); // the finger that tapped the result row
        expect(s.flag).toBe(true);
        const sumber = readFileSync(new URL('../sidik/ui/telusur-sel.ts', import.meta.url), 'utf8');
        expect(sumber).not.toMatch(/startEditing|SetCellEditVisible|\.focus\(\)\s*;?\s*\/\/ cell/);
        expect(sumber).toMatch(/getRange\([^)]*\)\.activate\(\)/);
    });
});
