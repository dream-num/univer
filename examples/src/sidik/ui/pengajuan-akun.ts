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
import type { IPengajuanAkun } from '../api/tipe';
import type { IDaftarKelola } from './daftar-kelola';
import {
    bisaPutuskanPengajuan,
    labelStatusPengajuan,
    PENGANTAR_PENGAJUAN_AKUN,
    periksaSetujuiPengajuan,
    periksaTolakPengajuan,
    TEKS_TOLAK_PENGAJUAN,
    teksAtauStrip,
    teksKeputusanPengajuan,
    teksSaranPelanggan,
} from '../akun-logika';
import { STATUS_PENGAJUAN } from '../api/jalur';
import { badge, el, formatTanggal } from '../dom';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { createDaftarKelola } from './daftar-kelola';

export interface IPengajuanAkunOpsi {
    client: Pick<IStudioClient, 'pengajuanAkun' | 'setujuiPengajuanAkun' | 'tolakPengajuanAkun' | 'pelanggan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** The count of waiting requests may have changed (a decision was made, or the list was read again). */
    onBerubah?: () => void;
}

export const JUDUL_LAYAR_PENGAJUAN_AKUN = 'Pengajuan akun';

/** The field names of the dialogs are the API field names, so a 422 lands under its field. */
const FIELD_SETUJUI = [
    'customer_id',
    'pelanggan_baru',
    'pelanggan_baru.nama',
    'pelanggan_baru.alamat',
    'pelanggan_baru.contact_person',
    'pelanggan_baru.telepon',
    'pelanggan_baru.email',
];
const FIELD_TOLAK = ['alasan'];

/** The "Pengajuan akun" screen: the old customer-account requests, approved to a customer or rejected with a reason. */
export function createPengajuanAkun(opsi: IPengajuanAkunOpsi): IDaftarKelola<IPengajuanAkun> {
    const dialog = createPenampungDialog();

    function selesai(teks: string): void {
        daftar.setSpanduk(teks, 'ok');
        void daftar.muat();
        opsi.onBerubah?.();
    }

    async function cariPerusahaan(teks: string): Promise<ReadonlyArray<{ nilai: string; label: string }>> {
        try {
            const halaman = await opsi.client.pelanggan({ search: teks });
            return halaman.data.map((p) => ({ nilai: String(p.id), label: p.nama }));
        } catch (error) {
            opsi.tanganiKedaluwarsa(error);
            throw error;
        }
    }

    async function setujui(p: IPengajuanAkun): Promise<void> {
        const nama = p.pemohon?.nama ?? `pengajuan ${p.id}`;
        const klaim = teksAtauStrip(p.nama_perusahaan);
        const ok = await dialog.isian(daftar.induk, {
            judul: `Setujui ${nama}`,
            pengantar: `Perusahaan yang diklaim: ${klaim}. Pelanggan mirip: ${p.saran_pelanggan.length === 0 ? 'tidak ada' : teksSaranPelanggan(p)}. Pilih pelanggan yang sudah ada ATAU isi nama pelanggan baru, jangan dua-duanya.`,
            labelKirim: 'Setujui pengajuan',
            fields: [
                { nama: 'customer_id', label: 'Pelanggan yang sudah ada', jenis: 'cariPilih', cari: cariPerusahaan },
                { nama: 'pelanggan_baru.nama', label: 'Atau pelanggan baru: nama', jenis: 'teks' },
                { nama: 'pelanggan_baru.alamat', label: 'Alamat', jenis: 'teks' },
                { nama: 'pelanggan_baru.contact_person', label: 'Contact person', jenis: 'teks' },
                { nama: 'pelanggan_baru.telepon', label: 'Telepon', jenis: 'teks' },
                { nama: 'pelanggan_baru.email', label: 'Email', jenis: 'email' },
            ],
            kirim: async (nilai) => {
                const hasil = periksaSetujuiPengajuan(nilai);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.setujuiPengajuanAkun(p.id, isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_SETUJUI);
            },
        });
        if (ok) {
            selesai(`Pengajuan ${nama} disetujui.`);
        }
    }

    async function tolak(p: IPengajuanAkun): Promise<void> {
        const nama = p.pemohon?.nama ?? `pengajuan ${p.id}`;
        const ok = await dialog.isian(daftar.induk, {
            judul: `Tolak ${nama}?`,
            pengantar: TEKS_TOLAK_PENGAJUAN,
            labelKirim: 'Tolak pengajuan',
            bahaya: true,
            fields: [{ nama: 'alasan', label: 'Alasan penolakan', jenis: 'teks', wajib: true }],
            kirim: async (nilai) => {
                const hasil = periksaTolakPengajuan(nilai);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.tolakPengajuanAkun(p.id, isi.alasan).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_TOLAK);
            },
        });
        if (ok) {
            selesai(`Pengajuan ${nama} ditolak.`);
        }
    }

    const daftar = createDaftarKelola<IPengajuanAkun>({
        judul: JUDUL_LAYAR_PENGAJUAN_AKUN,
        pengantar: PENGANTAR_PENGAJUAN_AKUN,
        satuan: 'pengajuan',
        // The server reads an absent status as "menunggu", so the first choice says so and sends it explicitly.
        penyaring: { label: 'Status', semua: 'Menunggu', pilihan: STATUS_PENGAJUAN.filter((s) => s.nilai !== 'menunggu') },
        nama: (p) => p.pemohon?.nama ?? `pengajuan ${p.id}`,
        kunci: (p) => p.id,
        kolom: [
            {
                judul: 'Pemohon',
                sel: (p) => {
                    const sel = el('div');
                    sel.append(el('div', undefined, teksAtauStrip(p.pemohon?.nama)), el('div', 'sidik-kecil sidik-teks2', teksAtauStrip(p.pemohon?.email)));
                    return sel;
                },
            },
            {
                judul: 'Perusahaan diklaim',
                sel: (p) => {
                    const sel = el('div');
                    sel.append(
                        el('div', undefined, teksAtauStrip(p.nama_perusahaan)),
                        el('div', 'sidik-kecil sidik-teks2', [p.alamat_perusahaan, p.jabatan].filter((x) => x !== null && x.trim() !== '').join(' · ') || '-')
                    );
                    return sel;
                },
            },
            { judul: 'Pelanggan mirip', sel: (p) => teksSaranPelanggan(p) },
            {
                judul: 'Status',
                sel: (p) => {
                    const s = labelStatusPengajuan(p.status);
                    return badge(s.label, s.nada);
                },
            },
            { judul: 'Diajukan', sel: (p) => formatTanggal(p.diajukan_pada) ?? teksAtauStrip(p.diajukan_pada) },
            { judul: 'Keputusan', sel: (p) => teksKeputusanPengajuan(p) },
        ],
        aksi: [
            { label: 'Setujui', tampil: bisaPutuskanPengajuan, jalankan: (p) => setujui(p) },
            { label: 'Tolak', bahaya: true, tampil: bisaPutuskanPengajuan, jalankan: (p) => tolak(p) },
        ],
        ambil: ({ saring, halaman }) => opsi.client.pengajuanAkun({
            status: saring === '' ? 'menunggu' : saring,
            page: halaman,
        }),
        teksKosong: 'Tidak ada pengajuan akun dengan status ini.',
        teksGagal: 'Daftar pengajuan akun gagal dimuat.',
        tanganiKedaluwarsa: opsi.tanganiKedaluwarsa,
        onMuatUlang: opsi.onBerubah,
    });

    return {
        ...daftar,
        dispose() {
            dialog.batalkanSemua();
            daftar.dispose?.();
        },
    };
}
