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
import type { IPelanggan } from '../api/tipe';
import type { IDaftarKelola } from './daftar-kelola';
import {
    nilaiAwalPelanggan,
    periksaFormPelanggan,
    pesanGalatAkun,
    teksAtauStrip,
    teksKonfirmasiHapusPelanggan,
} from '../akun-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { createDaftarKelola } from './daftar-kelola';

export interface IPelangganOpsi {
    client: Pick<IStudioClient, 'pelanggan' | 'tambahPelanggan' | 'ubahPelanggan' | 'hapusPelanggan' | 'pulihkanPelanggan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export const JUDUL_LAYAR_PELANGGAN = 'Pelanggan';
export const PENGANTAR_LAYAR_PELANGGAN
    = 'Perusahaan pelanggan: tambah, ubah, hapus. Nama perusahaan tidak boleh kembar, dan perusahaan yang masih punya alat tidak bisa dihapus. Server yang memutuskan.';

const FIELD_FORM = ['nama', 'alamat', 'contact_person', 'telepon', 'email'];

function fieldPelanggan(awal: Record<string, string> = {}): Array<{ nama: string; label: string; jenis: 'teks' | 'email'; nilai?: string; wajib?: boolean }> {
    return [
        { nama: 'nama', label: 'Nama perusahaan', jenis: 'teks', nilai: awal.nama, wajib: true },
        { nama: 'alamat', label: 'Alamat', jenis: 'teks', nilai: awal.alamat },
        { nama: 'contact_person', label: 'Kontak (PIC)', jenis: 'teks', nilai: awal.contact_person },
        { nama: 'telepon', label: 'Telepon', jenis: 'teks', nilai: awal.telepon },
        { nama: 'email', label: 'Email', jenis: 'email', nilai: awal.email },
    ];
}

/** The "Pelanggan" screen: the customer companies, with create, edit, delete and restore. */
export function createPelanggan(opsi: IPelangganOpsi): IDaftarKelola<IPelanggan> {
    const dialog = createPenampungDialog();

    async function tambah(): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: 'Tambah pelanggan',
            labelKirim: 'Tambah pelanggan',
            fields: fieldPelanggan(),
            kirim: async (nilai) => {
                const hasil = periksaFormPelanggan(nilai, null);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.tambahPelanggan(isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            daftar.setSpanduk('Pelanggan ditambahkan.', 'ok');
            void daftar.muat();
        }
    }

    async function ubah(p: IPelanggan): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: `Ubah ${p.nama}`,
            labelKirim: 'Simpan perubahan',
            fields: fieldPelanggan(nilaiAwalPelanggan(p)),
            kirim: async (nilai) => {
                const hasil = periksaFormPelanggan(nilai, p);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                if (hasil.tanpaPerubahan === true) {
                    return { pesan: 'Tidak ada perubahan untuk dikirim.' };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.ubahPelanggan(p.id, isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            daftar.setSpanduk(`Data ${p.nama} diperbarui.`, 'ok');
            void daftar.muat();
        }
    }

    async function pulihkan(p: IPelanggan): Promise<void> {
        try {
            await opsi.client.pulihkanPelanggan(p.id);
            daftar.setSpanduk(`${p.nama} dipulihkan.`, 'ok');
            void daftar.muat();
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error)) {
                daftar.setSpanduk(pesanGalatAkun(error));
            }
        }
    }

    async function hapus(p: IPelanggan): Promise<void> {
        const ya = await dialog.tanya(daftar.induk, {
            judul: 'Hapus pelanggan?',
            teks: teksKonfirmasiHapusPelanggan(p.nama),
            daftar: [p.nama],
            labelYa: 'Hapus pelanggan',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (!ya) {
            return;
        }
        const pesan = await opsi.client.hapusPelanggan(p.id);
        daftar.setSpanduk(pesan === '' ? `${p.nama} dihapus.` : pesan, 'ok', { label: 'Pulihkan', jalankan: () => void pulihkan(p) });
        void daftar.muat();
    }

    const daftar = createDaftarKelola<IPelanggan>({
        judul: JUDUL_LAYAR_PELANGGAN,
        pengantar: PENGANTAR_LAYAR_PELANGGAN,
        satuan: 'pelanggan',
        labelCari: 'Cari nama perusahaan',
        tombolUtama: { label: 'Tambah pelanggan', jalankan: () => void tambah() },
        nama: (p) => p.nama,
        kunci: (p) => p.id,
        kolom: [
            { judul: 'Nama', sel: (p) => p.nama },
            { judul: 'Alamat', sel: (p) => teksAtauStrip(p.alamat) },
            { judul: 'Kontak', sel: (p) => teksAtauStrip(p.contact_person) },
            { judul: 'Telepon', sel: (p) => teksAtauStrip(p.telepon) },
            { judul: 'Email', sel: (p) => teksAtauStrip(p.email) },
            { judul: 'Alat', sel: (p) => (p.jumlah_alat === null ? '-' : String(p.jumlah_alat)) },
        ],
        aksi: [
            { label: 'Ubah', jalankan: (p) => ubah(p) },
            { label: 'Hapus', bahaya: true, jalankan: (p) => hapus(p) },
        ],
        ambil: ({ cari, halaman }) => opsi.client.pelanggan({ search: cari === '' ? undefined : cari, page: halaman }),
        teksKosong: 'Belum ada pelanggan di server.',
        teksGagal: 'Daftar pelanggan gagal dimuat.',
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
