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
import type { IIsiGemini, ISetelanStudio } from '../api/setelan';
import type { IHalaman, StateMasuk } from './tipe';
import { pesanGalatAkun } from '../akun-logika';
import { button, el, icon } from '../dom';
import { periksaAlasan, periksaKuota, periksaVersiMinimum, teksVariabel } from '../setelan-logika';
import { IKON } from './ikon';

export interface ISetelanStudioOpsi {
    client: Pick<IStudioClient, 'setelanStudio' | 'simpanSetelanGemini' | 'simpanSetelanVersi' | 'simpanTeksNotifikasi'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface ISetelanStudioLayar extends IHalaman {
    /** The Pengaturan screen was opened: read the settings from the server. */
    aktif: () => void;
}

const LABEL_GEMINI: Readonly<Record<string, string>> = {
    kuota_bulanan: 'Kuota panggilan per bulan',
    kuota_harian: 'Kuota panggilan per hari',
    baca_ganda: 'Baca ganda',
    pindai_semantik: 'Pindai semantik',
    pindai_baca_ulang: 'Baca ulang nilai',
};
const ANGKA = ['kuota_bulanan', 'kuota_harian'] as const;
const SAKLAR = ['baca_ganda', 'pindai_semantik', 'pindai_baca_ulang'] as const;
const PILIHAN_SAKLAR = [['', 'Bawaan server'], ['1', 'Nyala'], ['0', 'Mati']] as const;

function kartu(judul: string, ...isi: HTMLElement[]): HTMLElement {
    const k = el('section', 'sidik-kartu');
    const kepala = el('div', 'sidik-kartu-kepala');
    kepala.append(icon(IKON.pengaturan, 18), el('span', 'sidik-judul-kecil', judul));
    k.append(kepala, ...isi);
    return k;
}

function baris(label: string, kolom: HTMLElement): HTMLElement {
    const b = el('div', 'sidik-baris');
    b.append(el('label', 'sidik-kecil', label), kolom);
    return b;
}

/**
 * Cards of the Pengaturan screen for the settings that Studio owns: Gemini quota, minimum app version and notification
 * texts. Each card has its own reason and its own Simpan, so one save is one audit entry.
 */
export function createSetelanStudio(opsi: ISetelanStudioOpsi): ISetelanStudioLayar {
    const akar = el('div');
    let state: StateMasuk | undefined;
    let data: ISetelanStudio | undefined;
    let disposed = false;
    let galatMuat: string | undefined;

    const boleh = (): boolean => state?.izin.role === 'super_admin';

    function kotakAlasan(): { baris: HTMLElement; nilai: () => string | undefined; spanduk: (t: string, ok?: boolean) => void; el: HTMLElement } {
        const wadah = el('div', 'sidik-fitur-alasan');
        const input = el('textarea');
        input.rows = 2;
        input.placeholder = 'Alasan (wajib, tercatat di audit)';
        const pesan = el('p', 'sidik-kecil');
        pesan.setAttribute('role', 'status');
        wadah.append(input, pesan);
        return {
            baris: wadah,
            el: wadah,
            nilai() {
                const h = periksaAlasan(input.value);
                if (h.alasan === undefined) {
                    pesan.textContent = h.galat ?? '';
                    input.focus();
                }
                return h.alasan;
            },
            spanduk(t) {
                pesan.textContent = t;
            },
        };
    }

    async function simpan(
        a: ReturnType<typeof kotakAlasan>,
        tombol: HTMLButtonElement,
        kerja: (alasan: string) => Promise<void>
    ): Promise<void> {
        const alasan = a.nilai();
        if (alasan === undefined) {
            return;
        }
        tombol.disabled = true;
        try {
            await kerja(alasan);
            a.spanduk('Tersimpan.');
            data = await opsi.client.setelanStudio();
            if (!disposed) {
                gambar();
            }
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error) && !disposed) {
                a.spanduk(pesanGalatAkun(error));
            }
            tombol.disabled = false;
        }
    }

    function kartuGemini(d: ISetelanStudio): HTMLElement {
        const maks = d.gemini.batas_bulanan_maks;
        const alasan = kotakAlasan();
        const tombol = button('Simpan', 'sidik-tombol sidik-kecil-tombol');
        const angka: Record<string, HTMLInputElement> = {};
        const pilih: Record<string, HTMLSelectElement> = {};
        const isi: HTMLElement[] = [
            el('p', 'sidik-kecil sidik-teks2', `Isi mengalahkan nilai env server; kosong = pakai env. Batas biaya: paling banyak ${maks} panggilan per bulan, tidak bisa dilewati.`),
        ];
        for (const k of ANGKA) {
            const b = d.gemini.setelan[k];
            const input = el('input');
            input.type = 'text';
            input.inputMode = 'numeric';
            input.value = typeof b?.override === 'number' ? String(b.override) : '';
            input.placeholder = b === undefined ? '' : `Bawaan: ${String(b.nilai)}`;
            angka[k] = input;
            isi.push(baris(LABEL_GEMINI[k] ?? k, input));
        }
        for (const k of SAKLAR) {
            const b = d.gemini.setelan[k];
            const s = el('select');
            for (const [nilai, teks] of PILIHAN_SAKLAR) {
                const o = el('option', undefined, teks);
                o.value = nilai;
                s.append(o);
            }
            s.value = typeof b?.override === 'boolean' ? (b.override ? '1' : '0') : '';
            pilih[k] = s;
            isi.push(baris(LABEL_GEMINI[k] ?? k, s));
        }
        tombol.addEventListener('click', () => void simpan(alasan, tombol, async (a) => {
            const isiPut: IIsiGemini = { alasan: a };
            for (const k of ANGKA) {
                const h = periksaKuota(angka[k]?.value ?? '', maks);
                if (h.galat !== undefined) {
                    throw new Error(`${LABEL_GEMINI[k] ?? k}: ${h.galat}`);
                }
                isiPut[k] = h.nilai;
            }
            for (const k of SAKLAR) {
                const v = pilih[k]?.value ?? '';
                isiPut[k] = v === '' ? null : v === '1';
            }
            await opsi.client.simpanSetelanGemini(isiPut);
        }));
        return kartu('Kuota Gemini / OCR', ...isi, alasan.el, tombol);
    }

    function kartuVersi(d: ISetelanStudio): HTMLElement {
        const bagian: HTMLElement[] = [
            el('p', 'sidik-kecil sidik-teks2', 'Versi minimum dibaca endpoint versi terbaru. "Wajib update" menandai pembaruan sebagai wajib. Kosong dan tidak dicentang = perilaku bawaan.'),
        ];
        for (const [kunci, label] of [['lab', 'Aplikasi Lab'], ['studio', 'Sidik Studio']] as const) {
            const v = d.versi[kunci];
            const input = el('input');
            input.type = 'text';
            input.value = v.versi_minimum ?? '';
            input.placeholder = 'mis. 1.0.600';
            const cek = el('input');
            cek.type = 'checkbox';
            cek.checked = v.wajib_update;
            const alasan = kotakAlasan();
            const tombol = button(`Simpan ${label}`, 'sidik-tombol sidik-kecil-tombol');
            tombol.addEventListener('click', () => void simpan(alasan, tombol, async (a) => {
                const h = periksaVersiMinimum(input.value);
                if (h.galat !== undefined) {
                    throw new Error(h.galat);
                }
                await opsi.client.simpanSetelanVersi(kunci, h.versi, cek.checked, a);
            }));
            bagian.push(el('strong', undefined, label), baris('Versi minimum', input), baris('Wajib update', cek), alasan.el, tombol);
        }
        return kartu('Versi aplikasi', ...bagian);
    }

    function kartuNotifikasi(d: ISetelanStudio): HTMLElement {
        const pilih = el('select');
        for (const n of d.notifikasi) {
            const o = el('option', undefined, n.kategori);
            o.value = n.kategori;
            pilih.append(o);
        }
        const judul = el('input');
        judul.type = 'text';
        const isi = el('textarea');
        isi.rows = 3;
        const petunjuk = el('p', 'sidik-kecil sidik-teks2');
        const alasan = kotakAlasan();
        const tombol = button('Simpan teks', 'sidik-tombol sidik-kecil-tombol');
        const isiForm = (): void => {
            const n = d.notifikasi.find((x) => x.kategori === pilih.value);
            judul.value = n?.judul ?? '';
            isi.value = n?.isi ?? '';
            petunjuk.textContent = n === undefined ? '' : `Variabel: ${teksVariabel(n.variabel)}. Kosong = teks bawaan.`;
        };
        pilih.addEventListener('change', isiForm);
        isiForm();
        tombol.addEventListener('click', () => void simpan(alasan, tombol, async (a) => {
            const j = judul.value.trim();
            const t = isi.value.trim();
            await opsi.client.simpanTeksNotifikasi(pilih.value, j === '' ? null : j, t === '' ? null : t, a);
        }));
        return kartu(
            'Teks notifikasi',
            el('p', 'sidik-kecil sidik-teks2', 'Berlaku untuk lab ini. Hanya judul dan isi yang berubah.'),
            baris('Jenis', pilih),
            baris('Judul', judul),
            baris('Isi', isi),
            petunjuk,
            alasan.el,
            tombol
        );
    }

    function gambar(): void {
        if (!boleh()) {
            akar.replaceChildren();
            return;
        }
        if (data === undefined) {
            akar.replaceChildren(kartu('Setelan Studio', el('p', 'sidik-kecil sidik-teks2 sidik-kartu-isi', galatMuat ?? 'Memuat...')));
            return;
        }
        akar.replaceChildren(kartuGemini(data), kartuVersi(data), kartuNotifikasi(data));
    }

    async function muat(): Promise<void> {
        if (!boleh()) {
            return;
        }
        try {
            data = await opsi.client.setelanStudio();
            galatMuat = undefined;
        } catch (error) {
            if (opsi.tanganiKedaluwarsa(error) || disposed) {
                return;
            }
            galatMuat = `Setelan Studio gagal dimuat. ${pesanGalatAkun(error)}`;
        }
        gambar();
    }

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            gambar();
        },
        aktif() {
            void muat();
        },
        dispose() {
            disposed = true;
        },
    };
}
