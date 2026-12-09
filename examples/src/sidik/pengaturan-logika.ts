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
import type { IIsiGantiSandi, IIsiOrganisasi, IOrganisasi } from './api/tipe';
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
        galat.sandi_lama = 'Isi sandi yang sekarang.';
    }
    if ([...baru].length < MIN_SANDI_BARU) {
        galat.sandi = `Sandi baru minimal ${MIN_SANDI_BARU} karakter.`;
    } else if (new TextEncoder().encode(baru).length > MAKS_BYTE_SANDI) {
        galat.sandi = `Sandi baru terlalu panjang (maksimal ${MAKS_BYTE_SANDI} byte).`;
    } else if (baru === lama) {
        galat.sandi = 'Sandi baru harus berbeda dari yang sekarang.';
    }
    if (galat.sandi === undefined && ulang !== baru) {
        galat.sandi_confirmation = 'Ulangi sandi baru dengan sama persis.';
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

// TODO(api): `settings` of the organisation (a per-key PATCH, `SETTINGS_API` on the server) and the logo
// (`POST|DELETE /studio/organisasi/logo`) are in the contract but have no form here yet.
