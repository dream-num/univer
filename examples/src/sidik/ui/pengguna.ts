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
import type { IPengguna } from '../api/tipe';
import type { IDaftarKelola } from './daftar-kelola';
import {
    bisaAktifkanPengguna,
    bisaNonaktifkanPengguna,
    bisaPutuskanPengguna,
    labelStatusAkun,
    nilaiAwalPengguna,
    periksaFormPengguna,
    periksaSandiBaru,
    TEKS_SANDI_BERHASIL,
    teksAtauStrip,
    teksKonfirmasiNonaktif,
    teksKonfirmasiTolakPengguna,
} from '../akun-logika';
import { PERAN_AKUN_BARU, PERAN_PENGGUNA, STATUS_PENGGUNA } from '../api/jalur';
import { labelPeran } from '../bagian';
import { badge } from '../dom';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { createDaftarKelola } from './daftar-kelola';

export interface IPenggunaOpsi {
    client: Pick<IStudioClient, 'pengguna' | 'tambahPengguna' | 'ubahPengguna' | 'nonaktifkanPengguna' | 'aktifkanPengguna'
        | 'setujuiPengguna' | 'tolakPengguna' | 'resetSandiPengguna'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export const JUDUL_LAYAR_PENGGUNA = 'Pengguna';
export const PENGANTAR_LAYAR_PENGGUNA
    = 'Akun lab: tambah, ubah, nonaktifkan atau aktifkan, setujui atau tolak pendaftar, dan setel ulang sandi. Server yang memutuskan dan menolak isian yang salah. Pendaftar mandiri ada di Akun Menunggu.';

const FIELD_FORM = ['nama', 'email', 'employee_id', 'department', 'role', 'password'];

const PILIHAN_PERAN = PERAN_PENGGUNA.map((nilai) => ({ nilai, label: labelPeran(nilai) }));
/** A NEW account is never a viewer (owner decision 20 Oct 2026). */
const PILIHAN_PERAN_BARU = PERAN_AKUN_BARU.map((nilai) => ({ nilai, label: labelPeran(nilai) }));

/** The "Pengguna" screen: the lab accounts and what a Super Admin may do to each. */
export function createPengguna(opsi: IPenggunaOpsi): IDaftarKelola<IPengguna> {
    const dialog = createPenampungDialog();

    function selesai(teks: string): void {
        daftar.setSpanduk(teks, 'ok');
        void daftar.muat();
    }

    /** A call from a row button: the answer of the server becomes the banner, an error becomes the banner too. */
    async function jalankan(kerja: () => Promise<string>, cadangan: string): Promise<void> {
        const pesan = await kerja();
        selesai(pesan === '' ? cadangan : pesan);
    }

    async function tambah(): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: 'Tambah pengguna',
            pengantar: 'Akun lab baru langsung aktif. Sampaikan sandi awal langsung ke orangnya.',
            labelKirim: 'Tambah pengguna',
            fields: [
                { nama: 'nama', label: 'Nama', jenis: 'teks', wajib: true },
                { nama: 'email', label: 'Email', jenis: 'email', wajib: true },
                { nama: 'employee_id', label: 'ID pegawai', jenis: 'teks', wajib: true },
                { nama: 'department', label: 'Departemen', jenis: 'teks' },
                { nama: 'role', label: 'Peran', jenis: 'pilih', pilihan: PILIHAN_PERAN_BARU, nilai: 'teknisi', wajib: true },
                { nama: 'password', label: 'Sandi awal', jenis: 'sandi', wajib: true, bantuan: 'Dikirim ke server sekali dan tidak disimpan di Studio.' },
            ],
            kirim: async (nilai) => {
                const hasil = periksaFormPengguna(nilai, null);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.tambahPengguna(isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            selesai('Pengguna ditambahkan.');
        }
    }

    async function ubah(p: IPengguna): Promise<void> {
        const awal = nilaiAwalPengguna(p);
        const ok = await dialog.isian(daftar.induk, {
            judul: `Ubah ${p.nama}`,
            labelKirim: 'Simpan perubahan',
            fields: [
                { nama: 'nama', label: 'Nama', jenis: 'teks', nilai: awal.nama, wajib: true },
                { nama: 'email', label: 'Email', jenis: 'email', nilai: awal.email, wajib: true },
                { nama: 'employee_id', label: 'ID pegawai', jenis: 'teks', nilai: awal.employee_id, wajib: true },
                { nama: 'department', label: 'Departemen', jenis: 'teks', nilai: awal.department },
                { nama: 'role', label: 'Peran', jenis: 'pilih', pilihan: PILIHAN_PERAN, nilai: awal.role, wajib: true },
            ],
            kirim: async (nilai) => {
                const hasil = periksaFormPengguna(nilai, p);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                if (hasil.tanpaPerubahan === true) {
                    return { pesan: 'Tidak ada perubahan untuk dikirim.' };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.ubahPengguna(p.id, isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            selesai(`Data ${p.nama} diperbarui.`);
        }
    }

    async function nonaktifkan(p: IPengguna): Promise<void> {
        const ya = await dialog.tanya(daftar.induk, {
            judul: 'Nonaktifkan akun?',
            teks: teksKonfirmasiNonaktif(p.nama),
            daftar: [p.email === null ? p.nama : `${p.nama} (${p.email})`],
            labelYa: 'Nonaktifkan',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (ya) {
            await jalankan(() => opsi.client.nonaktifkanPengguna(p.id), `${p.nama} dinonaktifkan.`);
        }
    }

    async function setujui(p: IPengguna): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: `Setujui ${p.nama}`,
            pengantar: 'Pilih peran akun ini. Akun langsung aktif setelah disetujui.',
            labelKirim: 'Setujui akun',
            fields: [{ nama: 'role', label: 'Peran', jenis: 'pilih', pilihan: PILIHAN_PERAN, wajib: true }],
            kirim: async (nilai) => {
                const role = (nilai.role ?? '').trim();
                if (role === '') {
                    return { galat: { role: 'Pilih peran lebih dulu.' } };
                }
                return cobaKirim(() => opsi.client.setujuiPengguna(p.id, role).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            selesai(`${p.nama} disetujui.`);
        }
    }

    async function tolak(p: IPengguna): Promise<void> {
        const ya = await dialog.tanya(daftar.induk, {
            judul: 'Tolak pendaftaran?',
            teks: teksKonfirmasiTolakPengguna(p.nama),
            daftar: [p.email === null ? p.nama : `${p.nama} (${p.email})`],
            labelYa: 'Tolak',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (ya) {
            await jalankan(() => opsi.client.tolakPengguna(p.id), `Pendaftaran ${p.nama} ditolak.`);
        }
    }

    async function resetSandi(p: IPengguna): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: `Setel ulang sandi ${p.nama}`,
            pengantar: 'Semua sesi akun ini dicabut dan sandi lama tidak berlaku lagi.',
            labelKirim: 'Setel ulang sandi',
            bahaya: true,
            fields: [{ nama: 'password', label: 'Sandi baru', jenis: 'sandi', wajib: true, bantuan: 'Dikirim ke server sekali. Studio tidak menyimpannya dan tidak menampilkannya lagi.' }],
            kirim: async (nilai) => {
                const hasil = periksaSandiBaru(nilai);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const sandi = hasil.isi.sandi;
                return cobaKirim(() => opsi.client.resetSandiPengguna(p.id, sandi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            selesai(TEKS_SANDI_BERHASIL);
        }
    }

    const daftar = createDaftarKelola<IPengguna>({
        judul: JUDUL_LAYAR_PENGGUNA,
        pengantar: PENGANTAR_LAYAR_PENGGUNA,
        satuan: 'pengguna',
        labelCari: 'Cari nama, email, atau ID pegawai',
        penyaring: { label: 'Status', semua: 'Semua status', pilihan: STATUS_PENGGUNA },
        tombolUtama: { label: 'Tambah pengguna', jalankan: () => void tambah() },
        nama: (p) => p.nama,
        kunci: (p) => p.id,
        kolom: [
            { judul: 'Nama', sel: (p) => p.nama },
            { judul: 'Email', sel: (p) => teksAtauStrip(p.email) },
            { judul: 'Peran', sel: (p) => labelPeran(p.role) },
            {
                judul: 'Status',
                sel: (p) => {
                    const s = labelStatusAkun(p.status);
                    return badge(s.label, s.nada);
                },
            },
            { judul: 'ID pegawai', sel: (p) => teksAtauStrip(p.employee_id) },
            { judul: 'Departemen', sel: (p) => teksAtauStrip(p.department) },
        ],
        aksi: [
            { label: 'Ubah', jalankan: (p) => ubah(p) },
            { label: 'Setujui', tampil: bisaPutuskanPengguna, jalankan: (p) => setujui(p) },
            { label: 'Tolak', bahaya: true, tampil: bisaPutuskanPengguna, jalankan: (p) => tolak(p) },
            { label: 'Aktifkan', tampil: bisaAktifkanPengguna, jalankan: (p) => jalankan(() => opsi.client.aktifkanPengguna(p.id), `${p.nama} diaktifkan.`) },
            { label: 'Nonaktifkan', bahaya: true, tampil: bisaNonaktifkanPengguna, jalankan: (p) => nonaktifkan(p) },
            { label: 'Setel ulang sandi', jalankan: (p) => resetSandi(p) },
        ],
        ambil: ({ cari, saring, halaman }) => opsi.client.pengguna({ status: saring === '' ? undefined : saring, search: cari === '' ? undefined : cari, page: halaman }),
        teksKosong: 'Belum ada pengguna di server.',
        teksGagal: 'Daftar pengguna gagal dimuat.',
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
