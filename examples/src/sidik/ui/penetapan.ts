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
import type { IParameterMetode } from '../api/tipe';
import type { IBarisPenetapan } from '../penetapan-logika';
import { labelStatusPenetapan } from '../data-grid';
import { badge, button, el } from '../dom';
import {
    aksiBaris,
    jelaskanGalatPenetapan,
    jumlahMenunggu,
    periksaFormSetuju,
    periksaFormTarik,
    STATUS_DISETUJUI,
    STATUS_DITARIK,
    susunBaris,
    tanggalHariIni,
    teksBerlaku,
    teksSetelahSetuju,
} from '../penetapan-logika';
import { createPenampungDialog } from './aksi-akun';

export interface IPanelPenetapanOpsi {
    client: Pick<IStudioClient, 'setujuiPenetapan' | 'tarikPenetapan'>;
    /** A 401 or a 426 moves the whole Studio to another screen. Returns true when it did. */
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** The list on the server changed: the screen reads it again and calls `isi` with it. */
    muatUlang: () => Promise<void>;
    /** Says a sentence in the status line of the screen. */
    lapor: (teks: string) => void;
}

export interface IPanelPenetapan {
    readonly el: HTMLElement;
    /** Draws the decisions of this list. `bisaUbah` false shows the list without buttons. */
    isi: (daftar: readonly IParameterMetode[], bisaUbah: boolean) => void;
    dispose: () => void;
}

export const JUDUL_PENETAPAN = 'Penetapan parameter';
export const TEKS_PENETAPAN_KOSONG = 'Belum ada penetapan.';

function nadaStatus(status: string): 'lulus' | 'awas' | 'redup' {
    if (status === STATUS_DISETUJUI) {
        return 'lulus';
    }
    return status === STATUS_DITARIK ? 'redup' : 'awas';
}

/**
 * A list of every decision with its status, who proposed it (the trail of the server is not on this list, so the
 * decider named at approval is shown), the start date and the note, and the buttons the status allows. The text of
 * every cell is set with `textContent`: nothing from the server becomes markup.
 */
export function createPanelPenetapan(opsi: IPanelPenetapanOpsi): IPanelPenetapan {
    const akar = el('section', 'sidik-penetapan');
    akar.setAttribute('aria-label', JUDUL_PENETAPAN);
    const kepala = el('div', 'sidik-penetapan-kepala');
    const judul = el('div', 'sidik-judul-kecil', JUDUL_PENETAPAN);
    const ringkas = el('span', 'sidik-kecil sidik-teks2');
    kepala.append(judul, ringkas);
    const spanduk = el('div', 'sidik-spanduk-galat sidik-penetapan-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const info = el('div', 'sidik-penetapan-info sidik-kecil');
    info.setAttribute('role', 'status');
    info.hidden = true;
    const badan = el('div', 'sidik-penetapan-badan');
    akar.append(kepala, spanduk, info, badan);

    const dialog = createPenampungDialog();
    let daftar: readonly IParameterMetode[] = [];
    let bisaUbah = false;
    let sibuk = false;
    let disposed = false;

    function tampilGalat(teks: string | undefined): void {
        spanduk.hidden = teks === undefined;
        spanduk.textContent = teks ?? '';
    }

    function tampilInfo(teks: string | undefined): void {
        info.hidden = teks === undefined;
        info.textContent = teks ?? '';
    }

    async function setelahAksi(): Promise<void> {
        await opsi.muatUlang();
    }

    async function setujui(baris: IBarisPenetapan): Promise<void> {
        const id = baris.penetapan.id;
        if (id === null || sibuk || disposed) {
            return;
        }
        tampilGalat(undefined);
        let pesan = '';
        const ok = await dialog.isian(akar, {
            judul: `Setujui penetapan #${baris.penetapan.nomor}`,
            pengantar: `${baris.namaParameter}: pilihan "${baris.penetapan.nilai}", mulai ${baris.penetapan.berlaku_mulai}. Setelah disetujui, sesi BARU bertanggal kalibrasi ${baris.penetapan.berlaku_mulai} atau sesudahnya memakai pilihan ini. Isi nama TM yang memutuskan (bukan akun Studio) dan tanggal keputusannya.`,
            fields: [
                { nama: 'keputusan_oleh', label: 'Diputuskan oleh (TM)', jenis: 'teks', wajib: true },
                { nama: 'tanggal_keputusan', label: 'Tanggal keputusan (TTTT-BB-HH)', jenis: 'teks', nilai: tanggalHariIni(), wajib: true },
            ],
            labelKirim: 'Setujui',
            kirim: async (nilai) => {
                const form = periksaFormSetuju(nilai);
                if (!form.ok) {
                    return { galat: form.galat };
                }
                try {
                    sibuk = true;
                    const hasil = await opsi.client.setujuiPenetapan(id, form.isi);
                    pesan = teksSetelahSetuju(hasil.penetapan, hasil.pesan);
                    return undefined;
                } catch (error) {
                    if (opsi.tanganiKedaluwarsa(error)) {
                        return undefined;
                    }
                    const jelas = jelaskanGalatPenetapan(error);
                    const dikenal = Object.keys(jelas.perField).filter((f) => f === 'keputusan_oleh' || f === 'tanggal_keputusan');
                    return dikenal.length > 0 && dikenal.length === Object.keys(jelas.perField).length
                        ? { galat: jelas.perField }
                        : { galat: {}, pesan: jelas.pesan };
                } finally {
                    sibuk = false;
                }
            },
        });
        if (!ok || disposed) {
            return;
        }
        await setelahAksi();
        if (!disposed) {
            tampilInfo(pesan);
            opsi.lapor(pesan);
        }
    }

    async function tarik(baris: IBarisPenetapan): Promise<void> {
        const id = baris.penetapan.id;
        if (id === null || sibuk || disposed) {
            return;
        }
        tampilGalat(undefined);
        let peringatan: string | null = null;
        let pesan = '';
        const sudahBerlaku = baris.penetapan.status === STATUS_DISETUJUI;
        const ok = await dialog.isian(akar, {
            judul: `Tarik penetapan #${baris.penetapan.nomor}`,
            pengantar: `${baris.namaParameter}: pilihan "${baris.penetapan.nilai}", mulai ${baris.penetapan.berlaku_mulai}.${sudahBerlaku ? ' Penetapan ini sudah disetujui; menariknya mengubah hasil hitung ulang sesi bertanggal sesudah tanggal mulainya. Hasil yang sudah tersimpan tidak berubah.' : ''} Alasan dicatat di jejak.`,
            fields: [{ nama: 'alasan', label: 'Alasan (minimal 10 karakter)', jenis: 'teks', wajib: true }],
            labelKirim: 'Tarik penetapan',
            bahaya: true,
            kirim: async (nilai) => {
                const form = periksaFormTarik(nilai);
                if (!form.ok) {
                    return { galat: form.galat };
                }
                try {
                    sibuk = true;
                    const hasil = await opsi.client.tarikPenetapan(id, form.isi.alasan);
                    pesan = hasil.pesan;
                    peringatan = hasil.peringatan;
                    return undefined;
                } catch (error) {
                    if (opsi.tanganiKedaluwarsa(error)) {
                        return undefined;
                    }
                    const jelas = jelaskanGalatPenetapan(error);
                    return 'alasan' in jelas.perField && Object.keys(jelas.perField).length === 1
                        ? { galat: jelas.perField }
                        : { galat: {}, pesan: jelas.pesan };
                } finally {
                    sibuk = false;
                }
            },
        });
        if (!ok || disposed) {
            return;
        }
        await setelahAksi();
        if (!disposed) {
            const teks = peringatan === null ? pesan : `${pesan} ${peringatan}`;
            tampilInfo(teks);
            opsi.lapor(pesan);
        }
    }

    function gambar(): void {
        const baris = susunBaris(daftar);
        const menunggu = jumlahMenunggu(daftar);
        ringkas.textContent = baris.length === 0 ? '' : `${baris.length} penetapan, ${menunggu} menunggu keputusan TM`;
        if (baris.length === 0) {
            badan.replaceChildren(el('p', 'sidik-kecil sidik-teks2', TEKS_PENETAPAN_KOSONG));
            return;
        }
        const tabel = el('table', 'sidik-penetapan-tabel');
        const kepalaTabel = el('thead');
        const barisKepala = el('tr');
        for (const teks of ['Parameter', 'No.', 'Pilihan', 'Status', 'Diajukan', 'Mulai', 'Diputuskan', 'Catatan', '']) {
            barisKepala.append(el('th', undefined, teks));
        }
        kepalaTabel.append(barisKepala);
        const isiTabel = el('tbody');
        for (const satu of baris) {
            const p = satu.penetapan;
            const tr = el('tr');
            tr.dataset.penetapan = `${satu.kunci}#${p.nomor}`;
            const parameter = el('td');
            parameter.append(el('div', undefined, satu.namaParameter), el('div', 'sidik-kecil sidik-teks2', satu.kunci));
            const status = el('td');
            status.append(badge(labelStatusPenetapan(p.status), nadaStatus(p.status)), el('div', 'sidik-kecil sidik-teks2', teksBerlaku(p)));
            const putus = p.keputusan_oleh === null ? '' : `${p.keputusan_oleh}${p.tanggal_keputusan === null ? '' : `, ${p.tanggal_keputusan}`}`;
            const tanggalAjuan = p.dicatat_pada === null ? '' : p.dicatat_pada.slice(0, 10);
            const ajuan = [p.pengaju, tanggalAjuan].filter((x): x is string => x !== null && x !== '').join(', ');
            const aksi = el('td', 'sidik-penetapan-aksi');
            const boleh = aksiBaris(p, bisaUbah);
            if (boleh.setujui) {
                const tombol = button('Setujui', 'sidik-tombol sidik-kecil-tombol');
                tombol.addEventListener('click', () => void setujui(satu));
                aksi.append(tombol);
            }
            if (boleh.tarik) {
                const tombol = button('Tarik', 'sidik-tombol-garis sidik-kecil-tombol');
                tombol.addEventListener('click', () => void tarik(satu));
                aksi.append(tombol);
            }
            tr.append(
                parameter,
                el('td', undefined, String(p.nomor)),
                el('td', undefined, p.nilai),
                status,
                el('td', undefined, ajuan),
                el('td', undefined, p.berlaku_mulai),
                el('td', undefined, putus),
                el('td', undefined, p.catatan ?? ''),
                aksi
            );
            isiTabel.append(tr);
        }
        tabel.append(kepalaTabel, isiTabel);
        badan.replaceChildren(tabel);
    }

    gambar();

    return {
        el: akar,
        isi(baru, ubah) {
            daftar = baru;
            bisaUbah = ubah;
            gambar();
        },
        dispose() {
            disposed = true;
            dialog.batalkanSemua();
        },
    };
}
