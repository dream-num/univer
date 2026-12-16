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

/** Pure rows of the Pengaturan screen. No DOM, so the tests run in node. */

import type { NilaiForm } from './akun-logika';
import type { IKesehatanLengkap } from './api/kesehatan';
import type { IIsiGantiSandi, IIsiOrganisasi, IOrganisasi, NilaiSettingOrganisasi } from './api/tipe';
import type { NadaBadge } from './dom';
import { ringkasVersiApi } from './api/kesehatan';
import { tanggalSah } from './pengesahan-logika';

export interface IBarisPengaturan {
    label: string;
    nilai: string;
    nada: NadaBadge;
}

function nyalaMati(nilai: boolean | null, nyala = 'Nyala', mati = 'Mati'): Pick<IBarisPengaturan, 'nilai' | 'nada'> {
    if (nilai === null) {
        return { nilai: 'Tidak dilaporkan', nada: 'redup' };
    }
    return nilai ? { nilai: nyala, nada: 'lulus' } : { nilai: mati, nada: 'redup' };
}

function angka(nilai: number | null): string {
    return nilai === null ? 'Tidak dilaporkan' : String(nilai);
}

export const TEKS_SERVER_TAK_TERJANGKAU = 'Server tidak bisa dijangkau.';

/** Rows about the server itself: status, environment, version, storage and database. */
export function barisServer(h: IKesehatanLengkap): IBarisPengaturan[] {
    const baik = h.status === 'ok';
    const baris: IBarisPengaturan[] = [
        { label: 'Status', nilai: baik ? 'Sehat' : 'Terganggu (degraded)', nada: baik ? 'lulus' : 'awas' },
        { label: 'Lingkungan', nilai: h.lingkungan ?? 'Tidak dilaporkan', nada: 'netral' },
        { label: 'Versi API', nilai: ringkasVersiApi(h.versi) ?? 'Tidak dilaporkan', nada: 'netral' },
        { label: 'Versi PHP', nilai: h.phpVersi ?? 'Tidak dilaporkan', nada: 'netral' },
    ];
    if (h.db !== null) {
        baris.push({ label: 'Database', nilai: h.db === 'ok' ? 'Baik' : h.db, nada: h.db === 'ok' ? 'lulus' : 'awas' });
    }
    if (h.penyimpanan !== null) {
        baris.push({ label: 'Penyimpanan', nilai: h.penyimpanan === 'ok' ? 'Baik' : h.penyimpanan, nada: h.penyimpanan === 'ok' ? 'lulus' : 'awas' });
    }
    baris.push(
        { label: 'Antrean menunggu', nilai: angka(h.antreanMenunggu), nada: 'netral' },
        { label: 'Antrean gagal', nilai: angka(h.antreanGagal), nada: h.antreanGagal !== null && h.antreanGagal > 0 ? 'awas' : 'netral' },
        { label: 'Sertifikat tertunda', nilai: angka(h.sertifikatTertunda), nada: h.sertifikatTertunda !== null && h.sertifikatTertunda > 0 ? 'awas' : 'netral' }
    );
    return baris;
}

/** Rows about the optional services the server reports. */
export function barisLayanan(h: IKesehatanLengkap): IBarisPengaturan[] {
    const baris: IBarisPengaturan[] = [
        { label: 'Realtime', ...nyalaMati(h.realtimeNyala) },
        { label: 'Notifikasi push', ...nyalaMati(h.pushSiap, 'Siap', 'Belum siap') },
        { label: 'Surel', ...nyalaMati(h.surelSiap, 'Siap', 'Belum siap') },
        { label: 'Modul pelanggan', ...nyalaMati(h.pelangganNyala) },
    ];
    if (h.pelangganPemeliharaan === true) {
        baris.push({ label: 'Pemeliharaan pelanggan', nilai: 'Aktif', nada: 'awas' });
    }
    baris.push(
        { label: 'Sumber data acuan', nilai: h.sumberAcuan ?? 'Tidak dilaporkan', nada: 'netral' },
        {
            label: 'Cek dry-run acuan',
            nilai: h.acuanDryRunAda === null ? 'Tidak dilaporkan' : h.acuanDryRunAda ? `Ada${h.acuanDryRunKode === null ? '' : ` (${h.acuanDryRunKode})`}` : 'Belum ada hasil',
            nada: 'netral',
        },
        { label: 'Pindai lembar hari ini', nilai: angka(h.pindaiHariIni), nada: 'netral' }
    );
    return baris;
}

// ---------- own password and organisation profile (the forms) ----------

export const MIN_SANDI_BARU = 10;
/** The server counts bytes: bcrypt stops at 72. */
export const MAKS_BYTE_SANDI = 72;

export interface IHasilFormGantiSandi {
    isi?: IIsiGantiSandi;
    galat: Record<string, string>;
}

/** Checks only what saves a round trip (empty, too short, not the same twice); the server decides the rest, such as a leaked password. */
export function periksaFormGantiSandi(nilai: NilaiForm): IHasilFormGantiSandi {
    const galat: Record<string, string> = {};
    const lama = nilai.sandi_lama ?? '';
    const baru = nilai.sandi ?? '';
    const ulang = nilai.sandi_confirmation ?? '';
    if (lama === '') {
        galat.sandi_lama = 'Isi password yang sekarang.';
    }
    if ([...baru].length < MIN_SANDI_BARU) {
        galat.sandi = `New password minimal ${MIN_SANDI_BARU} karakter.`;
    } else if (new TextEncoder().encode(baru).length > MAKS_BYTE_SANDI) {
        galat.sandi = `New password terlalu panjang (maksimal ${MAKS_BYTE_SANDI} byte).`;
    } else if (baru === lama) {
        galat.sandi = 'New password harus berbeda dari yang sekarang.';
    }
    if (galat.sandi === undefined && ulang !== baru) {
        galat.sandi_confirmation = 'Repeat new password dengan sama persis.';
    }
    return Object.keys(galat).length > 0 ? { galat } : { galat, isi: { sandi_lama: lama, sandi: baru, sandi_confirmation: ulang } };
}

export const KUNCI_ORGANISASI = ['nama', 'alamat', 'telepon', 'email', 'no_akreditasi', 'standar_akreditasi', 'akreditasi_mulai', 'akreditasi_berakhir'] as const;
export type KunciOrganisasi = (typeof KUNCI_ORGANISASI)[number];

/** The fields of the form with the value the server holds now (null is shown as an empty field). */
export function nilaiAwalOrganisasi(o: IOrganisasi): Record<KunciOrganisasi, string> {
    return Object.fromEntries(KUNCI_ORGANISASI.map((k) => [k, o[k] ?? ''])) as Record<KunciOrganisasi, string>;
}

export interface IHasilFormOrganisasi {
    /** Only the fields that changed; an emptied optional field goes as `null`. Undefined when something is wrong. */
    isi?: IIsiOrganisasi;
    galat: Record<string, string>;
    tanpaPerubahan?: boolean;
}

function tanggalKosongAtauSah(teks: string): boolean {
    return teks === '' || tanggalSah(teks);
}

export function periksaFormOrganisasi(nilai: NilaiForm, awal: IOrganisasi): IHasilFormOrganisasi {
    const galat: Record<string, string> = {};
    const semula = nilaiAwalOrganisasi(awal);
    const isi: Record<string, string | null> = {};
    for (const kunci of KUNCI_ORGANISASI) {
        const baru = (nilai[kunci] ?? '').trim();
        if (baru === semula[kunci]) {
            continue;
        }
        if (kunci === 'nama' && baru === '') {
            galat.nama = 'Nama organisasi tidak boleh kosong.';
        } else if ((kunci === 'akreditasi_mulai' || kunci === 'akreditasi_berakhir') && !tanggalKosongAtauSah(baru)) {
            galat[kunci] = 'Tulis tanggal: TTTT-BB-HH.';
        } else {
            isi[kunci] = baru === '' ? null : baru;
        }
    }
    if (Object.keys(galat).length > 0) {
        return { galat };
    }
    return Object.keys(isi).length === 0 ? { galat, isi: {}, tanpaPerubahan: true } : { galat, isi: isi as IIsiOrganisasi };
}

// ---------- certificate settings (`settings` of the organisation, a per-key PATCH) and the logo ----------

export type JenisSetting = 'teks' | 'bulat' | 'angka' | 'ya-tidak';

export interface ISettingOrganisasi {
    kunci: string;
    label: string;
    jenis: JenisSetting;
    min?: number;
    maks?: number;
    /** Longest text, in characters (the server's `max:`). */
    panjang?: number;
    bantuan?: string;
}

/** The keys the server accepts (`OrganizationController::SETTINGS_API`) with its ranges. A key outside this list is a 422. */
export const SETTINGS_ORGANISASI: readonly ISettingOrganisasi[] = [
    { kunci: 'prefix_sertifikat', label: 'Awalan nomor sertifikat', jenis: 'teks', panjang: 20 },
    { kunci: 'masa_berlaku_sertifikat_bulan', label: 'Masa berlaku sertifikat (bulan)', jenis: 'bulat', min: 1, maks: 120 },
    { kunci: 'faktor_cakupan_default', label: 'Faktor cakupan bawaan (k)', jenis: 'angka', min: 1, maks: 10 },
    { kunci: 'tampilkan_qr_di_pdf', label: 'Tampilkan QR di PDF', jenis: 'ya-tidak' },
    { kunci: 'tampilkan_keputusan_di_pdf', label: 'Tampilkan keputusan di PDF', jenis: 'ya-tidak' },
    { kunci: 'penandatangan_nama', label: 'Nama penandatangan', jenis: 'teks', panjang: 255 },
    { kunci: 'penandatangan_jabatan', label: 'Jabatan penandatangan', jenis: 'teks', panjang: 255 },
    { kunci: 'kode_dokumen_form', label: 'Kode dokumen form', jenis: 'teks', panjang: 255 },
    { kunci: 'catatan_ketidakpastian', label: 'Catatan ketidakpastian', jenis: 'teks', panjang: 1000 },
    { kunci: 'catatan_penggandaan', label: 'Catatan penggandaan', jenis: 'teks', panjang: 1000 },
    { kunci: 'reminder_hari_sebelum', label: 'Pengingat (hari sebelum jatuh tempo)', jenis: 'bulat', min: 1, maks: 3650 },
    { kunci: 'desimal_sertifikat', label: 'Desimal di sertifikat', jenis: 'bulat', min: 0, maks: 6 },
    { kunci: 'ttd_geser_x_mm', label: 'Tanda tangan: geser X (mm)', jenis: 'angka' },
    { kunci: 'ttd_geser_y_mm', label: 'Tanda tangan: geser Y (mm)', jenis: 'angka' },
    { kunci: 'ttd_lebar_mm', label: 'Tanda tangan: lebar (mm)', jenis: 'angka' },
];

export const BAWAAN_SETTING = 'Bawaan server';

/** The text of a setting as the form shows it. A key the lab never set is empty (the server default applies). */
export function teksSetting(def: ISettingOrganisasi, nilai: string | number | boolean | undefined): string {
    if (nilai === undefined) {
        return '';
    }
    if (def.jenis === 'ya-tidak') {
        return nilai === true || nilai === 'true' || nilai === 1 ? 'ya' : 'tidak';
    }
    return String(nilai);
}

export function nilaiAwalSettings(o: IOrganisasi): Record<string, string> {
    return Object.fromEntries(SETTINGS_ORGANISASI.map((d) => [d.kunci, teksSetting(d, o.settings[d.kunci])]));
}

/** What the table of the screen shows for a setting. */
export function tampilSetting(def: ISettingOrganisasi, nilai: string | number | boolean | undefined): string {
    const teks = teksSetting(def, nilai);
    if (teks === '') {
        return BAWAAN_SETTING;
    }
    return def.jenis === 'ya-tidak' ? (teks === 'ya' ? 'Ya' : 'Tidak') : teks;
}

export interface IHasilFormSettings {
    /** Only the keys that changed. An emptied key goes as `null` (the server drops it). Undefined when something is wrong. */
    isi?: Record<string, NilaiSettingOrganisasi>;
    galat: Record<string, string>;
    tanpaPerubahan?: boolean;
}

const ANGKA_DESIMAL = /^-?\d+(?:\.\d+)?$/;

function periksaSatuSetting(def: ISettingOrganisasi, baru: string): { nilai?: NilaiSettingOrganisasi; galat?: string } {
    switch (def.jenis) {
        case 'ya-tidak':
            return baru === 'ya' || baru === 'tidak' ? { nilai: baru === 'ya' } : { galat: 'Pilih Ya, Tidak, atau kosongkan.' };
        case 'teks':
            return def.panjang !== undefined && [...baru].length > def.panjang ? { galat: `Maksimal ${def.panjang} karakter.` } : { nilai: baru };
        case 'bulat':
        case 'angka': {
            if (baru.includes(',')) {
                return { galat: 'Pakai titik untuk desimal (0.5), bukan koma.' };
            }
            if (!ANGKA_DESIMAL.test(baru)) {
                return { galat: def.jenis === 'bulat' ? 'Isi dengan bilangan bulat.' : 'Isi dengan angka.' };
            }
            const n = Number(baru);
            if (!Number.isFinite(n) || (def.jenis === 'bulat' && !Number.isInteger(n))) {
                return { galat: def.jenis === 'bulat' ? 'Isi dengan bilangan bulat.' : 'Isi dengan angka.' };
            }
            if ((def.min !== undefined && n < def.min) || (def.maks !== undefined && n > def.maks)) {
                return { galat: `Isi antara ${def.min ?? '-'} dan ${def.maks ?? '-'}.` };
            }
            // The number goes as typed to the server; nothing is rounded.
            return { nilai: n };
        }
    }
}

/**
 * Checks the settings form against what the server holds. Only a key that differs is sent; a key emptied goes as `null`
 * when the lab had set it, and is skipped when it was already unset. The server judges the ranges again.
 */
export function periksaFormSettings(nilai: NilaiForm, awal: IOrganisasi): IHasilFormSettings {
    const galat: Record<string, string> = {};
    const isi: Record<string, NilaiSettingOrganisasi> = {};
    for (const def of SETTINGS_ORGANISASI) {
        const baru = (nilai[def.kunci] ?? '').trim();
        const ada = awal.settings[def.kunci];
        const semula = teksSetting(def, ada);
        if (baru === semula) {
            continue;
        }
        if (baru === '') {
            if (ada !== undefined) {
                isi[def.kunci] = null;
            }
            continue;
        }
        const hasil = periksaSatuSetting(def, baru);
        if (hasil.galat !== undefined) {
            galat[def.kunci] = hasil.galat;
            continue;
        }
        // A number typed differently but equal (12 and 12.0) is not a change.
        if (typeof hasil.nilai === 'number' && typeof ada === 'number' && hasil.nilai === ada) {
            continue;
        }
        isi[def.kunci] = hasil.nilai as NilaiSettingOrganisasi;
    }
    if (Object.keys(galat).length > 0) {
        return { galat };
    }
    return Object.keys(isi).length === 0 ? { galat, isi: {}, tanpaPerubahan: true } : { galat, isi };
}

export const MAKS_BYTE_LOGO = 2 * 1024 * 1024;
export const TIPE_LOGO: readonly string[] = ['image/png', 'image/jpeg'];

/** Checks a chosen logo file before it travels: PNG or JPG, at most 2 MB. The server checks again. Null when fine. */
export function periksaBerkasLogo(berkas: { type: string; size: number }): string | null {
    if (!TIPE_LOGO.includes(berkas.type)) {
        return 'Logo harus berkas PNG atau JPG.';
    }
    if (berkas.size <= 0) {
        return 'Berkas logo kosong.';
    }
    return berkas.size > MAKS_BYTE_LOGO ? 'Logo terlalu besar. Maksimal 2 MB.' : null;
}
