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

import type { IRiwayatWorkbook, IWorkbookRingkas } from '../api/tipe';
import type { IHalaman, StateMasuk } from './tipe';
import { isApiError } from '../api/galat';
import { badge, button, el, formatTanggal, icon } from '../dom';
import { pesanGalat } from '../server-controller';
import { adalahRiwayat, digantikanOleh, labelImpor, labelStatus, labelSumber } from '../workbook-daftar';
import { IKON } from './ikon';

export interface IRiwayatOpsi {
    /** Reads the versions of one master (`GET /studio/workbook/{id}/riwayat`). */
    ambil: (id: number) => Promise<IRiwayatWorkbook>;
    onKembali: () => void;
    /** Opens one version in the sheet. */
    onBuka: (id: number) => void;
}

export interface IRiwayat extends IHalaman {
    /** Shows the history of this master and reads it from the server. */
    tampilkan: (workbook: IWorkbookRingkas) => void;
}

export const PENGANTAR_RIWAYAT
    = 'Studio memegang satu master aktif per jenis. Impor master baru menggantikan yang aktif; yang lama disimpan di sini, tidak dihapus. Versi lama dibuka sebagai arsip.';
export const TEKS_RIWAYAT_KOSONG = 'Belum ada riwayat untuk master ini.';
export const TEKS_RIWAYAT_GAGAL = 'Riwayat gagal dimuat.';
export const TEKS_RIWAYAT_HILANG = 'Master ini sudah diarsipkan/diganti.';

export function judulRiwayat(nama: string): string {
    return `Riwayat — ${nama}`;
}

/** The sub line of a row: "Diimpor 20 Nov 2026 · digantikan #12". */
export function subRiwayat(workbook: IWorkbookRingkas): string {
    const bagian: string[] = [];
    const tanggal = formatTanggal(workbook.diimpor_pada);
    if (tanggal !== null) {
        bagian.push(`Diimpor ${tanggal}`);
    }
    const pengganti = digantikanOleh(workbook);
    if (pengganti !== null) {
        bagian.push(`digantikan #${pengganti}`);
    }
    return bagian.join(' · ');
}

type Tahap =
    | { tahap: 'kosong' }
    | { tahap: 'memuat' }
    | { tahap: 'gagal'; pesan: string; hilang: boolean }
    | { tahap: 'ada'; versi: IWorkbookRingkas[] };

function tombolIkon(ikon: string, label: string): HTMLButtonElement {
    const node = el('button', 'sidik-tombol-ikon');
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label', label);
    node.append(icon(ikon, 20));
    return node;
}

/** The history of one master: every import of it, newest first as the server sends them. Old versions open read-only. */
export function createRiwayat(opsi: IRiwayatOpsi): IRiwayat {
    const akar = el('div');

    const bar = el('div', 'sidik-kembali-bar');
    const kembali = tombolIkon(IKON.kembali, 'Kembali');
    kembali.addEventListener('click', opsi.onKembali);
    const judul = el('div', 'sidik-judul-kecil');
    const muatUlang = tombolIkon(IKON.muatUlang, 'Muat ulang');
    bar.append(kembali, judul, muatUlang);

    const badan = el('div', 'sidik-riwayat');
    const spanduk = el('div', 'sidik-spanduk-galat');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksSpanduk = el('span');
    spanduk.append(icon(IKON.galat), teksSpanduk);
    const isi = el('div');
    badan.append(el('p', 'sidik-pengantar', PENGANTAR_RIWAYAT), spanduk, isi);
    akar.append(bar, badan);

    let target: IWorkbookRingkas | undefined;
    let tahap: Tahap = { tahap: 'kosong' };
    let state: StateMasuk | undefined;
    let urutan = 0;

    function baris(workbook: IWorkbookRingkas): HTMLElement {
        const lama = adalahRiwayat(workbook);
        const sedangMembuka = state?.membukaId !== undefined;
        // The active row has nothing to open here: it is the master the user came from.
        const node = lama ? el('button', 'sidik-baris') : el('div', 'sidik-baris');
        if (node instanceof HTMLButtonElement) {
            node.type = 'button';
            node.disabled = sedangMembuka;
            node.addEventListener('click', () => opsi.onBuka(workbook.id));
        }
        const teks = el('div', 'sidik-baris-teks');
        teks.append(el('div', 'sidik-baris-nama', workbook.nama));
        const sub = subRiwayat(workbook);
        if (sub !== '') {
            teks.append(el('div', 'sidik-baris-sub', sub));
        }
        node.append(icon(lama ? IKON.riwayat : IKON.grid, 20), teks);
        const impor = labelImpor(workbook);
        if (impor !== null) {
            node.append(el('span', 'sidik-mono sidik-kecil sidik-teks2', impor));
        }
        node.append(
            badge(labelSumber(workbook), workbook.sumber === 'xlsm' ? 'aksen' : 'info'),
            badge(labelStatus(workbook), lama ? 'awas' : 'lulus')
        );
        if (lama) {
            if (state?.membukaId === workbook.id) {
                const putar = el('span', 'sidik-putar');
                putar.setAttribute('role', 'status');
                putar.setAttribute('aria-label', 'Membuka');
                node.append(putar);
            } else {
                node.append(icon(IKON.panahKanan, 18));
            }
        }
        return node;
    }

    function gambar(): void {
        const galatBuka = state?.galat;
        spanduk.hidden = galatBuka === undefined;
        teksSpanduk.textContent = galatBuka ?? '';

        if (tahap.tahap === 'kosong' || tahap.tahap === 'memuat') {
            const kartu = el('section', 'sidik-kartu');
            for (let i = 0; i < 3; i += 1) {
                const satu = el('div', 'sidik-baris');
                const garis = el('div', 'sidik-kerangka');
                garis.style.width = '40%';
                satu.append(garis);
                kartu.append(satu);
            }
            isi.replaceChildren(kartu);
            return;
        }

        if (tahap.tahap === 'gagal') {
            const kotak = el('div', 'sidik-kosong sidik-kosong-galat');
            kotak.append(
                icon(IKON.awanMati, 36),
                el('p', 'sidik-judul-besar', tahap.hilang ? TEKS_RIWAYAT_HILANG : TEKS_RIWAYAT_GAGAL)
            );
            if (!tahap.hilang) {
                kotak.append(el('p', 'sidik-kecil', tahap.pesan));
            }
            const aksi = tahap.hilang
                ? button('Kembali ke daftar', 'sidik-tombol-garis')
                : button('Coba lagi', 'sidik-tombol-garis');
            aksi.addEventListener('click', () => {
                if (tahap.tahap === 'gagal' && tahap.hilang) {
                    opsi.onKembali();
                } else {
                    muat();
                }
            });
            kotak.append(aksi);
            isi.replaceChildren(kotak);
            return;
        }

        if (tahap.versi.length === 0) {
            const kotak = el('div', 'sidik-kosong');
            kotak.append(icon(IKON.riwayat, 36), el('p', 'sidik-judul-besar', TEKS_RIWAYAT_KOSONG));
            isi.replaceChildren(kotak);
            return;
        }

        const kartu = el('section', 'sidik-kartu');
        kartu.append(...tahap.versi.map(baris));
        isi.replaceChildren(kartu);
    }

    function muat(): void {
        if (target === undefined) {
            return;
        }
        urutan += 1;
        const saya = urutan;
        tahap = { tahap: 'memuat' };
        gambar();
        opsi.ambil(target.id).then(
            (hasil) => {
                if (saya === urutan) {
                    tahap = { tahap: 'ada', versi: hasil.versi };
                    gambar();
                }
            },
            (error: unknown) => {
                if (saya === urutan) {
                    tahap = {
                        tahap: 'gagal',
                        pesan: pesanGalat(error),
                        hilang: isApiError(error) && error.status === 404,
                    };
                    gambar();
                }
            }
        );
    }

    muatUlang.addEventListener('click', muat);

    return {
        el: akar,
        tampilkan(workbook) {
            target = workbook;
            judul.textContent = judulRiwayat(workbook.nama);
            muat();
        },
        perbarui(berikut) {
            state = berikut;
            if (target !== undefined) {
                gambar();
            }
        },
        dispose() {
            urutan += 1;
        },
    };
}
