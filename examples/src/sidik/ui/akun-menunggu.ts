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
import type { IAkunMenunggu } from '../api/tipe';
import type { IDaftarKelola } from './daftar-kelola';
import { labelJenisAkun, periksaSetujuiAkun, TEKS_TOLAK_AKUN, teksAtauStrip } from '../akun-logika';
import { JENIS_AKUN, PERAN_AKUN_BARU } from '../api/jalur';
import { labelPeran } from '../bagian';
import { badge, formatTanggal } from '../dom';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { createDaftarKelola } from './daftar-kelola';

export interface IAkunMenungguOpsi {
    client: Pick<IStudioClient, 'akunMenunggu' | 'setujuiAkunMenunggu' | 'tolakAkunMenunggu' | 'pelanggan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** The count of waiting accounts may have changed (a decision was made, or the list was read again). */
    onBerubah?: () => void;
}

export const JUDUL_LAYAR_AKUN_MENUNGGU = 'Akun Menunggu';
export const PENGANTAR_LAYAR_AKUN_MENUNGGU
    = 'Pendaftar mandiri yang menunggu keputusan, yang terbaru di atas. Akun pelanggan disetujui dengan memilih perusahaannya, akun lab dengan memilih perannya. Setiap keputusan tercatat di audit.';

const FIELD_FORM = ['role', 'customer_id', 'alasan'];

/** The "Akun Menunggu" screen: self-registered accounts and the decision on each. */
export function createAkunMenunggu(opsi: IAkunMenungguOpsi): IDaftarKelola<IAkunMenunggu> {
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
            // A 401 or a 426 moves the whole Studio away; the dialog then shows the sentence of the error.
            opsi.tanganiKedaluwarsa(error);
            throw error;
        }
    }

    async function setujui(a: IAkunMenunggu): Promise<void> {
        const pelanggan = a.jenis === 'pelanggan';
        const ok = await dialog.isian(daftar.induk, {
            judul: `Setujui ${a.name}`,
            pengantar: pelanggan
                ? 'Cari dan pilih perusahaan akun ini. Akun baru melihat data perusahaan itu setelah disetujui.'
                : 'Pilih peran akun lab ini. Akun langsung aktif setelah disetujui.',
            labelKirim: 'Setujui akun',
            fields: pelanggan
                ? [{ nama: 'customer_id', label: 'Perusahaan', jenis: 'cariPilih', wajib: true, cari: cariPerusahaan }]
                : [{ nama: 'role', label: 'Peran', jenis: 'pilih', wajib: true, pilihan: PERAN_AKUN_BARU.map((nilai) => ({ nilai, label: labelPeran(nilai) })) }],
            kirim: async (nilai) => {
                const hasil = periksaSetujuiAkun(a.jenis, nilai);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.setujuiAkunMenunggu(a.id, isi).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM);
            },
        });
        if (ok) {
            selesai(`${a.name} disetujui.`);
        }
    }

    async function tolak(a: IAkunMenunggu): Promise<void> {
        const ok = await dialog.isian(daftar.induk, {
            judul: `Tolak ${a.name}?`,
            pengantar: TEKS_TOLAK_AKUN,
            labelKirim: 'Tolak akun',
            bahaya: true,
            fields: [{ nama: 'alasan', label: 'Alasan (boleh kosong)', jenis: 'teks' }],
            kirim: (nilai) => cobaKirim(() => opsi.client.tolakAkunMenunggu(a.id, nilai.alasan).then(() => undefined), opsi.tanganiKedaluwarsa, FIELD_FORM),
        });
        if (ok) {
            selesai(`Pendaftaran ${a.name} ditolak.`);
        }
    }

    const daftar = createDaftarKelola<IAkunMenunggu>({
        judul: JUDUL_LAYAR_AKUN_MENUNGGU,
        pengantar: PENGANTAR_LAYAR_AKUN_MENUNGGU,
        satuan: 'akun',
        labelCari: 'Cari nama atau email',
        penyaring: { label: 'Jenis', semua: 'Semua jenis', pilihan: JENIS_AKUN },
        nama: (a) => a.name,
        kunci: (a) => a.id,
        kolom: [
            { judul: 'Nama', sel: (a) => a.name },
            { judul: 'Email', sel: (a) => teksAtauStrip(a.email) },
            {
                judul: 'Jenis',
                sel: (a) => {
                    const j = labelJenisAkun(a.jenis);
                    return badge(j.label, j.nada);
                },
            },
            { judul: 'ID pegawai', sel: (a) => teksAtauStrip(a.employee_id) },
            { judul: 'Departemen', sel: (a) => teksAtauStrip(a.departemen) },
            { judul: 'Didaftarkan', sel: (a) => formatTanggal(a.created_at) ?? teksAtauStrip(a.created_at) },
        ],
        aksi: [
            { label: 'Setujui', jalankan: (a) => setujui(a) },
            { label: 'Tolak', bahaya: true, jalankan: (a) => tolak(a) },
        ],
        ambil: ({ cari, saring, halaman }) => opsi.client.akunMenunggu({
            q: cari === '' ? undefined : cari,
            jenis: saring === '' ? undefined : saring,
            page: halaman,
        }),
        teksKosong: 'Tidak ada akun yang menunggu keputusan.',
        teksGagal: 'Daftar akun menunggu gagal dimuat.',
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
