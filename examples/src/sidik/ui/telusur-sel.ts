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

import type { FUniver } from '@univerjs/core/facade';
import type { IAlamat, IBukuSnapshot, IHasilTelusur, IPetaBuku, ISumber } from '../telusur-sel';
import { button, el, icon } from '../dom';
import {
    BATAS_SEL_RINGKAS,
    buatPeta,
    labelAlamat,
    MAKS_DAFTAR,
    PENANDA_ACUAN_BAWAAN,
    TEKS_DINAMIS,
    TEKS_JENIS,
    teksSumber,
    telusuriSel,
} from '../telusur-sel';

export interface ITelusurSelOpsi {
    univerAPI: FUniver;
    /** The element the panel sits in. It needs `position: relative` and a size. */
    wadah: HTMLElement;
    /** Words (or patterns) in a sheet name that mark a data / master sheet. */
    penandaAcuan?: readonly (string | RegExp)[];
    /** Where the "Telusuri" button goes. Without it the button is not made; the shortcut still works. */
    wadahTombol?: HTMLElement;
    /** Put the button before this child of `wadahTombol` instead of at the end. */
    tombolSebelum?: Node | null;
}

export interface ITelusurSel {
    /** Opens the panel for the selected cell. */
    buka: () => void;
    tutup: () => void;
    /** The "Telusuri" button, or undefined when `wadahTombol` was not given. */
    tombol: HTMLButtonElement | undefined;
    dispose: () => void;
}

export const TEKS_TOMBOL_TELUSUR = 'Telusuri sel';
export const TEKS_TELUSUR_KOSONG = 'Pilih satu sel untuk ditelusuri.';

const IKON_TELUSUR = '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>';
const IKON_KEMBALI = '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>';

/** The panel: shows where a cell comes from and who uses it. Reads a snapshot of the workbook, never writes. */
export function pasangTelusurSel(opsi: ITelusurSelOpsi): ITelusurSel {
    const { univerAPI: api, wadah } = opsi;
    const penanda = opsi.penandaAcuan ?? PENANDA_ACUAN_BAWAAN;

    const panel = el('aside', 'sidik-telusur');
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Telusuri sel');
    const kepala = el('div', 'sidik-telusur-kepala');
    const kembali = button('', 'sidik-telusur-ikon');
    kembali.title = 'Kembali ke sel sebelumnya';
    kembali.setAttribute('aria-label', 'Kembali ke sel sebelumnya');
    kembali.append(icon(IKON_KEMBALI, 16));
    const judul = el('div', 'sidik-telusur-judul', 'Telusuri sel');
    const tutupTombol = button('Tutup', 'sidik-tombol-garis sidik-kecil-tombol');
    kepala.append(kembali, judul, tutupTombol);
    const isi = el('div', 'sidik-telusur-isi');
    isi.setAttribute('aria-live', 'polite');
    panel.append(kepala, isi);
    wadah.append(panel);

    let tombol: HTMLButtonElement | undefined;
    if (opsi.wadahTombol) {
        tombol = button(TEKS_TOMBOL_TELUSUR, 'sidik-tombol-garis sidik-kecil-tombol');
        tombol.prepend(icon(IKON_TELUSUR, 16));
        tombol.title = `${TEKS_TOMBOL_TELUSUR} (Alt+Shift+T)`;
        opsi.wadahTombol.insertBefore(tombol, opsi.tombolSebelum ?? null);
    }

    let terbuka = false;
    let disposed = false;
    let kini: IAlamat | undefined;
    const riwayat: IAlamat[] = [];
    let peta: IPetaBuku | undefined;
    let waktuRender: ReturnType<typeof setTimeout> | undefined;
    let waktuMenunggu: ReturnType<typeof setTimeout> | undefined;
    let menunggu: IAlamat | undefined;

    function petaSekarang(): IPetaBuku | undefined {
        if (peta !== undefined) {
            return peta;
        }
        const data = api.getActiveWorkbook()?.save() as unknown as IBukuSnapshot | undefined;
        if (data === undefined) {
            return undefined;
        }
        peta = buatPeta(data, penanda);
        return peta;
    }

    function selTerpilih(): IAlamat | undefined {
        const buku = api.getActiveWorkbook();
        const lembar = buku?.getActiveSheet();
        const rentang = lembar?.getSelection()?.getActiveRange();
        if (lembar === undefined || rentang === undefined || rentang === null) {
            return undefined;
        }
        return { lembar: lembar.getSheetName(), baris: rentang.getRow(), kolom: rentang.getColumn() };
    }

    function sama(a: IAlamat | undefined, b: IAlamat | undefined): boolean {
        return a !== undefined && b !== undefined && a.lembar === b.lembar && a.baris === b.baris && a.kolom === b.kolom;
    }

    function pindah(alamat: IAlamat): void {
        const buku = api.getActiveWorkbook();
        const lembar = buku?.getSheetByName(alamat.lembar);
        if (buku === undefined || lembar === null || lembar === undefined) {
            return;
        }
        // Switching sheet fires selection events for cells we did not pick. Ignore them until the target cell is selected.
        if (sama(selTerpilih(), alamat)) {
            return;
        }
        menunggu = alamat;
        clearTimeout(waktuMenunggu);
        waktuMenunggu = setTimeout(() => {
            menunggu = undefined;
        }, 800);
        lembar.activate();
        lembar.getRange(alamat.baris, alamat.kolom).activate();
    }

    function baris(teks: string, nilai?: string): HTMLElement {
        const satu = el('div', 'sidik-telusur-baris');
        satu.append(el('span', 'sidik-telusur-label sidik-kecil sidik-teks2', teks));
        if (nilai !== undefined) {
            satu.append(el('span', 'sidik-telusur-nilai', nilai));
        }
        return satu;
    }

    function butirKlik(alamat: IAlamat, teks: string, nilai: string, tambahan?: HTMLElement[]): HTMLElement {
        const butir = el('li', 'sidik-telusur-butir');
        const aksi = button('', 'sidik-telusur-aksi');
        aksi.title = `Telusuri ${teks}`;
        aksi.append(el('span', 'sidik-telusur-alamat', teks), el('span', 'sidik-telusur-nilai', nilai));
        aksi.addEventListener('click', () => ke(alamat, true));
        butir.append(aksi, ...(tambahan ?? []));
        return butir;
    }

    function butirSumber(s: ISumber): HTMLElement {
        const lencana: HTMLElement[] = [];
        if (s.dariAcuan) {
            lencana.push(el('span', 'sidik-badge sidik-badge-info sidik-telusur-acuan', 'data acuan'));
        }
        if (!s.lembarAda && s.ukuran > 0) {
            lencana.push(el('span', 'sidik-badge sidik-badge-awas', 'lembar tidak ada'));
        }
        if (s.ukuran === 0) {
            const butir = el('li', 'sidik-telusur-butir');
            const kotak = el('div', 'sidik-telusur-statis');
            kotak.append(el('span', 'sidik-telusur-alamat', teksSumber(s)), el('span', 'sidik-telusur-nilai', s.nilai ?? ''));
            butir.append(kotak);
            return butir;
        }
        const asal: IAlamat = { lembar: s.lembar, baris: s.baris1, kolom: s.kolom1 };
        if (s.ukuran === 1) {
            const butir = butirKlik(asal, teksSumber(s), s.nilai ?? '', lencana.length > 0 ? [el('div', 'sidik-telusur-lencana')] : undefined);
            butir.querySelector('.sidik-telusur-lencana')?.append(...lencana);
            return butir;
        }
        // A range: count, the first few cells, and a click goes to its first cell.
        const butir = butirKlik(asal, teksSumber(s), `${s.ukuran} sel`);
        const rincian = el('div', 'sidik-telusur-contoh sidik-kecil sidik-teks2');
        if (s.ringkas) {
            rincian.textContent = `Rentang besar (lebih dari ${BATAS_SEL_RINGKAS} sel), hanya diringkas.`;
        } else if (s.contoh.length === 0) {
            rincian.textContent = 'Semua sel kosong.';
        } else {
            rincian.textContent = `${s.contoh.length} pertama berisi: ${s.contoh.map((c) => `${c.alamat} = ${c.nilai}`).join('; ')}`;
        }
        butir.append(rincian);
        if (lencana.length > 0) {
            const baris2 = el('div', 'sidik-telusur-lencana');
            baris2.append(...lencana);
            butir.append(baris2);
        }
        return butir;
    }

    function daftar(judulBagian: string, jumlah: number, tampil: number, butir: HTMLElement[], kosong: string): HTMLElement {
        const bagian = el('section', 'sidik-telusur-bagian');
        bagian.append(el('h3', 'sidik-telusur-sub', `${judulBagian} (${jumlah})`));
        if (butir.length === 0) {
            bagian.append(el('p', 'sidik-kecil sidik-teks2', kosong));
            return bagian;
        }
        const ul = el('ul', 'sidik-telusur-daftar');
        ul.append(...butir);
        bagian.append(ul);
        if (jumlah > tampil) {
            bagian.append(el('p', 'sidik-kecil sidik-teks2', `Menampilkan ${tampil} pertama dari ${jumlah}.`));
        }
        return bagian;
    }

    function gambarHasil(h: IHasilTelusur): void {
        const nodes: HTMLElement[] = [];
        const kepalaSel = el('section', 'sidik-telusur-bagian');
        kepalaSel.append(el('div', 'sidik-telusur-sel', h.label), baris('Jenis', TEKS_JENIS[h.jenis]));
        if (h.rumus !== undefined) {
            kepalaSel.append(baris('Rumus'));
            kepalaSel.append(el('code', 'sidik-telusur-rumus', h.rumus));
        }
        kepalaSel.append(baris('Nilai', h.nilai));
        nodes.push(kepalaSel);

        const peringatan: string[] = [];
        if (h.dinamis.length > 0) {
            peringatan.push(`${h.dinamis.join(', ')}: ${TEKS_DINAMIS}.`);
        }
        if (h.siklus) {
            peringatan.push('Sel ini bisa membaca dirinya sendiri lewat sumbernya (siklus).');
        } else if (h.siklusTerpotong) {
            peringatan.push('Pencarian siklus berhenti di batasnya; siklus yang jauh belum tentu terlihat.');
        }
        for (const t of h.tidakDitemukan) {
            peringatan.push(`${t} tidak ada di workbook ini.`);
        }
        for (const p of peringatan) {
            const kotak = el('div', 'sidik-telusur-awas sidik-kecil', p);
            kotak.setAttribute('role', 'note');
            nodes.push(kotak);
        }

        nodes.push(daftar('Sumber', h.sumberTotal, Math.min(h.sumberTotal, MAKS_DAFTAR), h.sumber.map(butirSumber), h.jenis === 'rumus' || h.jenis === 'galat' ? 'Rumus ini tidak membaca sel lain.' : 'Sel ini bukan rumus, jadi tidak punya sumber.'));
        nodes.push(daftar('Pemakai', h.pemakaiTotal, h.pemakai.length, h.pemakai.map((p) => butirKlik(p.alamat, p.label, p.nilai, [el('div', 'sidik-telusur-contoh sidik-kecil sidik-teks2', p.rumus)])), 'Belum ada rumus yang memakai sel ini.'));
        isi.replaceChildren(...nodes);
    }

    function gambar(): void {
        if (!terbuka || disposed) {
            return;
        }
        kembali.disabled = riwayat.length === 0;
        if (kini === undefined) {
            judul.textContent = 'Telusuri sel';
            isi.replaceChildren(el('p', 'sidik-kecil sidik-teks2', TEKS_TELUSUR_KOSONG));
            return;
        }
        const p = petaSekarang();
        const hasil = p === undefined ? undefined : telusuriSel(p, kini);
        if (hasil === undefined) {
            judul.textContent = labelAlamat(kini);
            isi.replaceChildren(el('p', 'sidik-kecil sidik-teks2', TEKS_TELUSUR_KOSONG));
            return;
        }
        judul.textContent = hasil.label;
        gambarHasil(hasil);
    }

    /** Goes to a cell. `dariKlik` keeps the cell we leave, so "kembali" can return to it. */
    function ke(alamat: IAlamat, dariKlik: boolean): void {
        if (dariKlik && kini !== undefined && !sama(kini, alamat)) {
            riwayat.push(kini);
        }
        kini = alamat;
        pindah(alamat);
        gambar();
    }

    function kembaliKeSebelum(): void {
        const sebelum = riwayat.pop();
        if (sebelum === undefined) {
            return;
        }
        kini = sebelum;
        pindah(sebelum);
        gambar();
    }

    function buka(): void {
        terbuka = true;
        panel.hidden = false;
        tombol?.setAttribute('aria-pressed', 'true');
        peta = undefined;
        kini = selTerpilih() ?? kini;
        gambar();
    }

    function tutup(): void {
        terbuka = false;
        panel.hidden = true;
        tombol?.setAttribute('aria-pressed', 'false');
    }

    function jadwalkan(): void {
        if (!terbuka || disposed) {
            return;
        }
        clearTimeout(waktuRender);
        waktuRender = setTimeout(gambar, 250);
    }

    const pemilihan = api.addEvent(api.Event.SelectionChanged, () => {
        if (!terbuka || disposed) {
            return;
        }
        const baru = selTerpilih();
        if (menunggu !== undefined) {
            if (sama(baru, menunggu)) {
                menunggu = undefined;
            }
            return;
        }
        if (baru === undefined || sama(baru, kini)) {
            return;
        }
        // The user picked another cell by hand: a new trace starts.
        riwayat.length = 0;
        kini = baru;
        jadwalkan();
    });
    const perintah = api.addEvent(api.Event.CommandExecuted, (ev) => {
        const id = (ev as { id?: string }).id ?? '';
        if (id.includes('mutation') && !id.includes('selection')) {
            // Values or formulas changed: the snapshot is old.
            peta = undefined;
            jadwalkan();
        }
    });

    const tombolPintasan = (e: KeyboardEvent): void => {
        if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't') {
            e.preventDefault();
            if (terbuka) {
                tutup();
            } else {
                buka();
            }
        }
    };
    wadah.addEventListener('keydown', tombolPintasan);
    tombol?.addEventListener('click', () => (terbuka ? tutup() : buka()));
    tutupTombol.addEventListener('click', tutup);
    kembali.addEventListener('click', kembaliKeSebelum);

    return {
        buka,
        tutup,
        tombol,
        dispose() {
            disposed = true;
            clearTimeout(waktuRender);
            clearTimeout(waktuMenunggu);
            pemilihan.dispose();
            perintah.dispose();
            wadah.removeEventListener('keydown', tombolPintasan);
            tombol?.remove();
            panel.remove();
        },
    };
}
