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
import type { IStandar } from '../api/tipe';
import type { IDaftarKelola } from './daftar-kelola';
import {
    nilaiAwalStandar,
    periksaFormStandar,
    pesanGalatAkun,
    saringStandar,
    teksAtauStrip,
    teksBerlakuStandar,
    teksKonfirmasiHapusStandar,
} from '../akun-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { createDaftarKelola } from './daftar-kelola';

export interface IStandarOpsi {
    client: Pick<IStudioClient, 'standar' | 'tambahStandar' | 'ubahStandar' | 'hapusStandar' | 'pulihkanStandar'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export const JUDUL_LAYAR_STANDAR = 'Standar acuan';
export const PENGANTAR_LAYAR_STANDAR
    = 'Alat standar lab: sertifikat, masa berlaku, ketidakpastian, dan faktor cakupan. Mengubah angka tidak mengubah sertifikat yang sudah terbit. Persamaan suhu dan data thermohygro belum bisa diubah di sini.';

const FIELD_FORM = [
    'nama',
    'merk',
    'model',
    'serial_number',
    'no_sertifikat',
    'tertelusur_ke',
    'berlaku_sampai',
    'ketidakpastian',
    'satuan_ketidakpastian',
    'faktor_cakupan',
    'drift',
];

interface FieldDialog { nama: string; label: string; jenis: 'teks'; nilai?: string; wajib?: boolean; bantuan?: string }

function fieldStandar(awal: Record<string, string> = {}): FieldDialog[] {
    return [
        { nama: 'nama', label: 'Nama standar', jenis: 'teks', nilai: awal.nama, wajib: true },
        { nama: 'merk', label: 'Merk', jenis: 'teks', nilai: awal.merk },
        { nama: 'model', label: 'Model', jenis: 'teks', nilai: awal.model },
        { nama: 'serial_number', label: 'Nomor seri', jenis: 'teks', nilai: awal.serial_number, bantuan: 'Tidak boleh kembar di lab ini.' },
        { nama: 'no_sertifikat', label: 'Nomor sertifikat standar', jenis: 'teks', nilai: awal.no_sertifikat },
        { nama: 'tertelusur_ke', label: 'Tertelusur ke', jenis: 'teks', nilai: awal.tertelusur_ke },
        { nama: 'berlaku_sampai', label: 'Berlaku sampai', jenis: 'teks', nilai: awal.berlaku_sampai, bantuan: 'Tahun-bulan-hari, mis. 2027-03-31.' },
        { nama: 'ketidakpastian', label: 'Ketidakpastian (diperluas)', jenis: 'teks', nilai: awal.ketidakpastian },
        { nama: 'satuan_ketidakpastian', label: 'Satuan ketidakpastian', jenis: 'teks', nilai: awal.satuan_ketidakpastian },
        { nama: 'faktor_cakupan', label: 'Faktor cakupan (k)', jenis: 'teks', nilai: awal.faktor_cakupan, bantuan: 'Antara 1 dan 5.' },
        { nama: 'drift', label: 'Drift', jenis: 'teks', nilai: awal.drift },
    ];
}

/** The "Standar acuan" screen: the reference standards of the lab, with create, edit, delete and restore. */
export function createStandar(opsi: IStandarOpsi): IDaftarKelola<IStandar> {
    const dialog = createPenampungDialog();

    async function tambah(): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: 'Tambah standar',
            labelKirim: 'Tambah standar',
            fields: fieldStandar(),
            kirim: async (nilai) => {
                const hasil = periksaFormStandar(nilai, null);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.tambahStandar(isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            daftar.setSpanduk('Standar ditambahkan.', 'ok');
            void daftar.muat();
        }
    }

    async function ubah(s: IStandar): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: `Ubah ${s.nama}`,
            labelKirim: 'Simpan perubahan',
            fields: fieldStandar(nilaiAwalStandar(s)),
            kirim: async (nilai) => {
                const hasil = periksaFormStandar(nilai, s);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                if (hasil.tanpaPerubahan === true) {
                    return { pesan: 'Tidak ada perubahan untuk dikirim.' };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.ubahStandar(s.id, isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            daftar.setSpanduk(`${s.nama} diperbarui. Sertifikat yang sudah terbit tidak berubah.`, 'ok');
            void daftar.muat();
        }
    }

    async function pulihkan(s: IStandar): Promise<void> {
        try {
            await opsi.client.pulihkanStandar(s.id);
            daftar.setSpanduk(`${s.nama} dipulihkan.`, 'ok');
            void daftar.muat();
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error)) {
                daftar.setSpanduk(pesanGalatAkun(error));
            }
        }
    }

    async function hapus(s: IStandar): Promise<void> {
        const ya = await dialog.tanya(daftar.induk, {
            judul: 'Hapus standar?',
            teks: teksKonfirmasiHapusStandar(s.nama),
            daftar: [s.nama],
            labelYa: 'Hapus standar',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (!ya) {
            return;
        }
        try {
            const pesan = await opsi.client.hapusStandar(s.id);
            daftar.setSpanduk(pesan === '' ? `${s.nama} dihapus.` : pesan, 'ok', { label: 'Pulihkan', jalankan: () => void pulihkan(s) });
            void daftar.muat();
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error)) {
                daftar.setSpanduk(pesanGalatAkun(error));
            }
        }
    }

    const daftar = createDaftarKelola<IStandar>({
        judul: JUDUL_LAYAR_STANDAR,
        pengantar: PENGANTAR_LAYAR_STANDAR,
        satuan: 'standar',
        labelCari: 'Cari nama, merk, model, atau nomor seri',
        tombolUtama: { label: 'Tambah standar', jalankan: () => void tambah() },
        nama: (s) => s.nama,
        kunci: (s) => s.id,
        kolom: [
            { judul: 'Nama', sel: (s) => s.nama },
            { judul: 'Merk / model', sel: (s) => teksAtauStrip([s.merk, s.model].filter((t) => t !== null && t !== '').join(' ')) },
            { judul: 'Nomor seri', sel: (s) => teksAtauStrip(s.serial_number) },
            { judul: 'Berlaku', sel: (s) => teksBerlakuStandar(s) },
            { judul: 'Ketidakpastian', sel: (s) => (s.ketidakpastian === null ? '-' : `${s.ketidakpastian} ${s.satuan_ketidakpastian ?? ''}`.trim()) },
        ],
        aksi: [
            { label: 'Ubah', jalankan: (s) => ubah(s) },
            { label: 'Hapus', bahaya: true, jalankan: (s) => hapus(s) },
        ],
        // The server answers every standard at once, so the search runs here and the list never has a second page.
        ambil: async ({ cari }) => {
            const semua = await opsi.client.standar();
            return { ...semua, data: saringStandar(semua.data, cari), adaBerikut: false, terakhir: 1, total: null, perHalaman: null };
        },
        teksKosong: 'Belum ada standar di server.',
        teksGagal: 'Daftar standar gagal dimuat.',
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
