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

import type { IStudioClient } from '../api/client';
import type { IDampakKemampuan, IKemampuan } from '../api/tipe';
import type { IDaftarKelola } from './daftar-kelola';
import {
    nilaiAwalKemampuan,
    periksaFormKemampuan,
    teksAtauStrip,
    teksDampakKemampuan,
    teksKonfirmasiHapusKemampuan,
    teksKonfirmasiLampiran,
} from '../akun-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { createDaftarKelola } from './daftar-kelola';

export interface IKemampuanOpsi {
    client: Pick<IStudioClient, 'kemampuan' | 'ubahKemampuan' | 'hapusKemampuan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export const JUDUL_LAYAR_KEMAMPUAN = 'Kemampuan (CMC)';
export const PENGANTAR_LAYAR_KEMAMPUAN
    = 'Kemampuan kalibrasi lab: ketidakpastian terbaik (CMC), faktor cakupan, dan rentang per alat. Setiap perubahan butuh alasan dan tercatat. Sertifikat yang sudah terbit tidak berubah.';

const FIELD_FORM = [
    'alasan',
    'ketidakpastian_terbaik',
    'satuan_ketidakpastian',
    'faktor_cakupan',
    'satuan',
    'range_min',
    'range_max',
    'range_note',
    'metode',
    'keterangan',
];

interface FieldDialog { nama: string; label: string; jenis: 'teks'; nilai?: string; wajib?: boolean; bantuan?: string }

function fieldUbah(awal: Record<string, string>): FieldDialog[] {
    return [
        { nama: 'ketidakpastian_terbaik', label: 'Ketidakpastian terbaik (CMC)', jenis: 'teks', nilai: awal.ketidakpastian_terbaik, wajib: true },
        { nama: 'satuan_ketidakpastian', label: 'Satuan ketidakpastian', jenis: 'teks', nilai: awal.satuan_ketidakpastian, wajib: true },
        { nama: 'faktor_cakupan', label: 'Faktor cakupan (k)', jenis: 'teks', nilai: awal.faktor_cakupan, wajib: true },
        { nama: 'satuan', label: 'Satuan rentang', jenis: 'teks', nilai: awal.satuan },
        { nama: 'range_min', label: 'Rentang dari', jenis: 'teks', nilai: awal.range_min },
        { nama: 'range_max', label: 'Rentang sampai', jenis: 'teks', nilai: awal.range_max },
        { nama: 'range_note', label: 'Catatan rentang', jenis: 'teks', nilai: awal.range_note },
        { nama: 'metode', label: 'Metode', jenis: 'teks', nilai: awal.metode },
        { nama: 'keterangan', label: 'Keterangan', jenis: 'teks', nilai: awal.keterangan },
        { nama: 'alasan', label: 'Alasan perubahan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. Minimal 3 huruf.' },
    ];
}

function teksRentang(k: IKemampuan): string {
    const { range_min: dari, range_max: sampai } = k;
    if (dari === null && sampai === null) {
        return teksAtauStrip(k.range_note);
    }
    return `${dari ?? '...'} - ${sampai ?? '...'} ${k.satuan ?? ''}`.trim();
}

function teksCmc(k: IKemampuan): string {
    if (k.tanpa_cmc || k.ketidakpastian_terbaik === null) {
        return 'Tanpa CMC';
    }
    return `${k.ketidakpastian_terbaik} ${k.satuan_ketidakpastian ?? ''} (k=${k.faktor_cakupan ?? '-'})`.trim();
}

/** The "Kemampuan (CMC)" screen: the capability rows of the lab, with edit and delete. The server decides every rule. */
export function createKemampuan(opsi: IKemampuanOpsi): IDaftarKelola<IKemampuan> {
    const dialog = createPenampungDialog();

    async function ubah(k: IKemampuan): Promise<void> {
        // A row copied from the accreditation attachment needs a deliberate "yes" before its numbers change.
        if (k.dari_akreditasi) {
            const lanjut = await dialog.tanya(daftar.induk, {
                judul: 'Salinan lampiran akreditasi',
                teks: teksKonfirmasiLampiran(k.nama_alat),
                daftar: [k.nama_alat],
                labelYa: 'Lanjut ubah',
                labelBatal: 'Batal',
                bahaya: true,
            });
            if (!lanjut) {
                return;
            }
        }
        let dampak: IDampakKemampuan | null = null;
        let pesanServer = '';
        const ok = await dialog.isian(daftar.induk, {
            judul: `Ubah ${k.nama_alat}`,
            labelKirim: 'Simpan perubahan',
            fields: fieldUbah(nilaiAwalKemampuan(k)),
            kirim: async (nilai) => {
                const hasil = periksaFormKemampuan(nilai, k);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                if (hasil.tanpaPerubahan === true) {
                    return { pesan: 'Tidak ada perubahan untuk dikirim.' };
                }
                const isi = k.dari_akreditasi ? { ...hasil.isi, konfirmasi_lampiran: true } : hasil.isi;
                return cobaKirim(
                    async () => {
                        const jawab = await opsi.client.ubahKemampuan(k.id, isi);
                        dampak = jawab.dampak;
                        pesanServer = jawab.pesan;
                    },
                    opsi.tanganiKedaluwarsa,
                    FIELD_FORM
                );
            },
        });
        if (ok) {
            daftar.setSpanduk(pesanServer === '' ? teksDampakKemampuan(dampak) : `${pesanServer} ${teksDampakKemampuan(dampak)}`, 'ok');
            void daftar.muat();
        }
    }

    async function hapus(k: IKemampuan): Promise<void> {
        const ya = await dialog.tanya(daftar.induk, {
            judul: 'Hapus kemampuan?',
            teks: teksKonfirmasiHapusKemampuan(k.nama_alat),
            daftar: [k.nama_alat],
            labelYa: 'Lanjut',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (!ya) {
            return;
        }
        let pesan = '';
        const ok = await dialog.isian(daftar.induk, {
            judul: `Alasan menghapus ${k.nama_alat}`,
            labelKirim: 'Hapus kemampuan',
            fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. Minimal 3 huruf.' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                if (alasan.length < 3) {
                    return { galat: { alasan: 'Tulis alasan, minimal 3 huruf.' } };
                }
                return cobaKirim(
                    async () => {
                        pesan = await opsi.client.hapusKemampuan(k.id, alasan, k.dari_akreditasi);
                    },
                    opsi.tanganiKedaluwarsa,
                    ['alasan']
                );
            },
        });
        if (ok) {
            daftar.setSpanduk(pesan === '' ? `${k.nama_alat} dihapus.` : pesan, 'ok');
            void daftar.muat();
        }
    }

    const daftar = createDaftarKelola<IKemampuan>({
        judul: JUDUL_LAYAR_KEMAMPUAN,
        pengantar: PENGANTAR_LAYAR_KEMAMPUAN,
        satuan: 'kemampuan',
        labelCari: 'Cari nama alat atau parameter',
        nama: (k) => k.nama_alat,
        kunci: (k) => k.id,
        kolom: [
            { judul: 'Alat', sel: (k) => k.nama_alat },
            { judul: 'Parameter', sel: (k) => teksAtauStrip(k.parameter) },
            { judul: 'Rentang', sel: (k) => teksRentang(k) },
            { judul: 'CMC', sel: (k) => teksCmc(k) },
            { judul: 'Sumber', sel: (k) => (k.dari_akreditasi ? 'Lampiran akreditasi' : teksAtauStrip(k.sumber)) },
        ],
        aksi: [
            { label: 'Ubah', jalankan: (k) => ubah(k) },
            { label: 'Hapus', bahaya: true, jalankan: (k) => hapus(k) },
        ],
        ambil: ({ cari, halaman }) => opsi.client.kemampuan({ q: cari === '' ? undefined : cari, page: halaman }),
        teksKosong: 'Belum ada kemampuan di server.',
        teksGagal: 'Daftar kemampuan gagal dimuat.',
        tanganiKedaluwarsa: opsi.tanganiKedaluwarsa,
    });

    return {
        ...daftar,
        dispose() {
            dialog.batalkanSemua();
            daftar.dispose?.();
        },
    };
}
