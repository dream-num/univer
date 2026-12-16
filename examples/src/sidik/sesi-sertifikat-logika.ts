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

import type { IIsiKoreksiSesi, IPembacaanMentah, ISesiDetail } from './api/tipe';
import type { NadaBadge } from './dom';

/** Words and rules of the "Sesi & sertifikat" screen. Pure, no DOM. The server decides; this only prepares and words. */

export const MIN_ALASAN_KOREKSI = 10;

export function labelStatusSesi(status: string): { label: string; nada: NadaBadge } {
    switch (status) {
        case 'draft':
            return { label: 'Draft', nada: 'redup' };
        case 'menunggu_approval':
            return { label: 'Menunggu approval', nada: 'awas' };
        case 'perlu_revisi':
            return { label: 'Perlu revisi', nada: 'awas' };
        case 'disetujui':
            return { label: 'Disetujui', nada: 'lulus' };
        default:
            return { label: status, nada: 'netral' };
    }
}

export function labelStatusSertifikat(status: string): { label: string; nada: NadaBadge } {
    switch (status) {
        case 'terbit':
            return { label: 'Terbit', nada: 'lulus' };
        case 'menunggu_generate':
            return { label: 'Sedang dibuat', nada: 'info' };
        case 'gagal':
            return { label: 'Gagal terbit', nada: 'awas' };
        case 'ditarik':
            return { label: 'Ditarik', nada: 'redup' };
        case 'dibatalkan':
            return { label: 'Dibatalkan', nada: 'redup' };
        default:
            return { label: status, nada: 'netral' };
    }
}

/** A session may be corrected before it is approved. An approved one is pulled back through its certificate first. */
export function bisaKoreksiSesi(status: string): boolean {
    return status === 'draft' || status === 'perlu_revisi' || status === 'menunggu_approval';
}

export function bisaSetujuiSesi(status: string): boolean {
    return status === 'menunggu_approval';
}

/** Actions of a certificate by its status. The server checks them again. */
export function aksiSertifikatBoleh(status: string): { tarik: boolean; batalkan: boolean; revisi: boolean; terbitUlang: boolean; ubahNomor: boolean; cetakUlang: boolean } {
    const terbit = status === 'terbit';
    return {
        tarik: terbit,
        batalkan: terbit,
        revisi: terbit,
        terbitUlang: status === 'gagal',
        ubahNomor: status === 'gagal',
        cetakUlang: terbit,
    };
}

/**
 * Readings of a plain worksheet are one number per box of a point. A session with sensor, role or stage columns
 * (enclosure, multi-sensor, two-stage worksheets) has a profile specific shape that this screen cannot rebuild safely.
 */
export function bisaSuntingPembacaan(pembacaan: readonly IPembacaanMentah[]): boolean {
    return pembacaan.length > 0 && pembacaan.every((p) => p.sensor_ke === null && p.peran_sensor === null && p.tahap === null && p.titik_ukur !== null);
}

export const TEKS_PEMBACAAN_KHUSUS = 'Lembar alat ini punya bentuk khusus (banyak sensor atau tahap), jadi angkanya hanya bisa dilihat di sini.';

/** The text of a box to a number: comma or dot, empty is empty (null), anything else is an error (undefined). */
export function bacaAngkaPembacaan(teks: string): number | null | undefined {
    const t = teks.trim().replace(',', '.');
    if (t === '') {
        return null;
    }
    if (!/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t)) {
        return undefined;
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : undefined;
}

export interface IHasilSusunKoreksi {
    isi?: IIsiKoreksiSesi;
    galat?: string;
    /** Number of readings that differ from the stored ones. */
    berubah: number;
}

/**
 * Builds the body of the correction from the stored readings and the typed texts (by reading id). Untouched boxes keep
 * their stored number; nothing is rounded. Nothing to send when no number changed.
 */
export function susunKoreksi(sesi: ISesiDetail, teks: ReadonlyMap<number, string>, alasan: string): IHasilSusunKoreksi {
    if (sesi.equipment_id === null) {
        return { galat: 'Sesi ini tidak punya alat; tidak bisa dikoreksi dari sini.', berubah: 0 };
    }
    if (sesi.tanggal_kalibrasi === null) {
        return { galat: 'Sesi ini tidak punya tanggal kalibrasi.', berubah: 0 };
    }
    if (!bisaSuntingPembacaan(sesi.pembacaan)) {
        return { galat: TEKS_PEMBACAAN_KHUSUS, berubah: 0 };
    }
    let berubah = 0;
    const perTitik = new Map<number, IPembacaanMentah[]>();
    for (const p of sesi.pembacaan) {
        perTitik.set(p.titik_ke, [...(perTitik.get(p.titik_ke) ?? []), p]);
    }
    const measurements: IIsiKoreksiSesi['measurements'] = [];
    for (const baris of [...perTitik.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1])) {
        const urut = [...baris].sort((a, b) => a.pembacaan_ke - b.pembacaan_ke);
        const nilai: Array<number | null> = [];
        for (const p of urut) {
            const diketik = teks.get(p.id);
            if (diketik === undefined) {
                nilai.push(p.pembacaan);
                continue;
            }
            const angka = bacaAngkaPembacaan(diketik);
            if (angka === undefined) {
                return { galat: `Titik ${p.titik_ukur ?? p.titik_ke}, pembacaan ${p.pembacaan_ke}: “${diketik}” bukan angka.`, berubah: 0 };
            }
            if (angka !== p.pembacaan) {
                berubah += 1;
            }
            nilai.push(angka);
        }
        measurements.push({ titik_ukur: urut[0].titik_ukur as number, satuan: urut[0].satuan, pembacaan: nilai });
    }
    if (berubah === 0) {
        return { galat: 'Belum ada angka yang diubah.', berubah: 0 };
    }
    const catatan = alasan.trim();
    if (catatan.length < MIN_ALASAN_KOREKSI) {
        return { galat: `Alasan koreksi wajib, minimal ${MIN_ALASAN_KOREKSI} huruf. Tulis apa yang salah dan dari mana angka benarnya.`, berubah };
    }
    return {
        berubah,
        isi: {
            equipment_id: sesi.equipment_id,
            standard_id: sesi.standard_id,
            tanggal_kalibrasi: sesi.tanggal_kalibrasi,
            measurements,
            alasan_koreksi: catatan,
        },
    };
}

/** "dd" of a date ("2026-12-11" stays as is): the screen shows the server date without a time zone shift. */
export function teksTanggal(tanggal: string | null): string {
    return tanggal === null || tanggal === '' ? '-' : tanggal.slice(0, 10);
}
