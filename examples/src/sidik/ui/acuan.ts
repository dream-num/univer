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

import type { ICellData } from '@univerjs/core';
import { CommandType } from '@univerjs/core';
import type { ILembarTerbaca } from '../acuan-grid';
import type { IBukuAcuan, StatusSel } from '../acuan-lembar';
import type { NilaiSel } from '../api/angka-teks';
import type { IStudioClient } from '../api/client';
import type { IKolomAcuan, ILembarAcuan, IPaketAcuan, IRiwayatSelAcuan, IVersiAcuan } from '../api/tipe';
import type { JenisSpanduk } from './daftar-kelola';
import type { IHalaman, StateMasuk } from './tipe';
import type { IUniverData } from './univer-host';
import {
    bacaVersi,
    berubahDariLama,
    bisaDiedit,
    bisaDisunting,
    kirimRencana,
    kunciSel,
    labelBool,
    labelSel,
    labelStatusVersi,
    periksaAlasanAcuan,
    petaSel,
    pilihVersiAwal,
    ringkasHasilKirim,
    selBerbeda,
    susunRencana,
    TEKS_PENGESAHAN_ACUAN,
    teksSel,
    teksSunting,
    teksUbahDraf,
    teksVersi,
    urutkanBarisTampil,
    versiData,
} from '../acuan-grid';
import {
    bacaPerubahan,
    bangunBukuAcuan,
    daftarPerubahan,
    gabungEdits,
    idGayaSel,
    perbaikiRumusKoma,
    perintahDitolak,
    petaLembarDariId,
    selBisaDieditLembar,
    selPulih,
    statusSemuaSel,
    TEKS_RUMUS_ACUAN,
    TEKS_SEL_TERKUNCI,
} from '../acuan-lembar';
import { bolehKelolaAkun, pesanGalatAkun, TEKS_AKUN_TERTUTUP } from '../akun-logika';
import { badge, button, el, formatTanggal, icon } from '../dom';
import { labelButirDiakui, periksaAlasanAlur, teksDampakSimulasi } from '../pengesahan-logika';
import { pesanSimpanLangsung } from '../standar-alat-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export interface IAcuanOpsi {
    client: Pick<
        IStudioClient,
        'paketAcuan' | 'detailPaketAcuan' | 'versiPaketAcuan' | 'isiVersiAcuan' | 'riwayatSelAcuan' | 'hashDrafAcuan' | 'buatDrafAcuan' | 'suntingSelAcuan' | 'buangDrafAcuan' | 'ajukanVersiAcuan' | 'simulasiAcuan' | 'simpanLangsungAcuan'
    >;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /**
     * Makes a Univer instance inside this element (the same one the Data and Alat screens use). Without it the screen
     * has only the table mode.
     */
    buatUniver?: (host: HTMLElement) => IUniverData;
    /** Opens the Pengesahan menu, where a submitted version is simulated, activated or rejected. */
    onBukaPengesahan: () => void;
    /**
     * Embedded in "Standar & acuan per alat": the package is chosen from outside (`bukaPaket`), the header of the stand
     * alone screen is hidden, and Simpan writes the cells, shows the impact of a simulation and puts the version in force
     * (one person, with a reason). The two person path stays in the Pengesahan menu.
     */
    tertanam?: boolean;
    /** A version was put in force (embedded mode). */
    onBerlaku?: () => void;
}

export interface IAcuan extends IHalaman {
    /** The screen was opened: read the package list from the server. */
    aktif: () => void;
    /** Light or dark, the same as the rest of Studio. */
    setTema: (gelap: boolean) => void;
    /**
     * Opens a package from outside (embedded mode); `null` empties the screen. Asks before it drops unsaved cell edits.
     * False when the user chose to stay.
     */
    bukaPaket: (kode: string | null) => Promise<boolean>;
    /** True while cell edits are not saved yet. */
    adaPerubahan: () => boolean;
}

export type ModeTampilAcuan = 'tabel' | 'lembar';
export const TEKS_LEMBAR_PETUNJUK = `${TEKS_RUMUS_ACUAN} Tempel dari Excel dan isi-seret boleh. Sel abu-abu terkunci. Pakai titik untuk desimal di lembar (0.0004).`;
export const TEKS_LEMBAR_GAGAL = 'Lembar tidak bisa dibuka, jadi tampilan Tabel dipakai.';

export const JUDUL_LAYAR_ACUAN = 'Data Acuan';
export const PENGANTAR_LAYAR_ACUAN
    = 'Data acuan lab (konstanta, tabel koreksi, pita CMC) per paket dan versi. Buat draf, ubah selnya satu per satu, lalu ajukan; angka tidak dibulatkan dan setiap perubahan butuh alasan serta tercatat.';

interface IJejakSesi {
    waktu: string;
    label: string;
    teks: string;
    alasan: string;
}

const MAKS_JEJAK = 50;

/** The "Data Acuan" screen: pick a package, read its versions, make a draft and edit its cells one by one. */
export function createAcuan(opsi: IAcuanOpsi): IAcuan {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola sidik-acuan');

    // ----- header -----
    const kepala = el('div', 'sidik-kelola-kepala');
    const judul = el('div', 'sidik-judul-kecil', JUDUL_LAYAR_ACUAN);
    const pilihPaketEl = el('select');
    pilihPaketEl.setAttribute('aria-label', 'Paket data acuan');
    const pilihVersiEl = el('select');
    pilihVersiEl.setAttribute('aria-label', 'Versi paket');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const tertanam = opsi.tertanam === true;
    const tombolDraf = button(tertanam ? 'Mulai ubah' : 'Buat draf', 'sidik-tombol sidik-kecil-tombol');
    const tombolBuang = button('Buang draf', 'sidik-tombol-garis sidik-kecil-tombol sidik-tombol-garis-bahaya');
    const tombolAjukan = button('Ajukan draf', 'sidik-tombol sidik-kecil-tombol');
    kepala.append(judul, pilihPaketEl, pilihVersiEl, status, muatUlang, tombolDraf, tombolAjukan, tombolBuang);

    const pengantar = el('p', 'sidik-pengantar', PENGANTAR_LAYAR_ACUAN);
    const catatanPengesahan = el('p', 'sidik-acuan-catatan sidik-kecil', TEKS_PENGESAHAN_ACUAN);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    const tombolSpanduk = button('', 'sidik-tombol-garis sidik-kecil-tombol');
    tombolSpanduk.hidden = true;
    spanduk.append(ikonSpanduk, teksSpanduk, tombolSpanduk);

    const infoVersi = el('div', 'sidik-acuan-info sidik-kecil sidik-teks2');
    const sakelar = el('div', 'sidik-acuan-lembar-sakelar');
    sakelar.setAttribute('role', 'group');
    sakelar.setAttribute('aria-label', 'Tampilan');
    const labelSakelar = el('span', 'sidik-kecil sidik-teks2', 'Tampilan:');
    const tombolTabel = button('Tabel', 'sidik-tombol-garis sidik-kecil-tombol');
    const tombolLembar = button('Lembar', 'sidik-tombol sidik-kecil-tombol');
    sakelar.append(labelSakelar, tombolTabel, tombolLembar);
    const tabLembar = el('div', 'sidik-acuan-tab-baris');
    const badan = el('div', 'sidik-kelola-badan');
    const lembarWrap = el('div', 'sidik-acuan-lembar');
    lembarWrap.hidden = true;
    const catatanLembar = el('p', 'sidik-acuan-lembar-catatan sidik-kecil sidik-teks2', TEKS_LEMBAR_PETUNJUK);
    const infoLembar = el('div', 'sidik-acuan-lembar-info sidik-kecil');
    infoLembar.setAttribute('aria-live', 'polite');
    const lembarHost = el('div', 'sidik-acuan-lembar-host');
    const panelUbah = el('section', 'sidik-kartu sidik-acuan-lembar-panel');
    panelUbah.hidden = true;
    lembarWrap.append(catatanLembar, infoLembar, lembarHost, panelUbah);

    // ----- save bar -----
    const barSimpan = el('div', 'sidik-acuan-simpan');
    const teksUbah = el('span', 'sidik-kecil sidik-teks2');
    teksUbah.setAttribute('aria-live', 'polite');
    const inputAlasan = el('input');
    inputAlasan.type = 'text';
    inputAlasan.placeholder = tertanam ? 'Alasan (minimal 10 huruf, masuk catatan audit)' : 'Alasan perubahan (minimal 3 huruf, masuk catatan audit)';
    inputAlasan.setAttribute('aria-label', 'Alasan perubahan');
    inputAlasan.maxLength = 500;
    inputAlasan.autocomplete = 'off';
    const galatAlasan = el('span', 'sidik-kecil sidik-acuan-galat');
    const tombolSimpan = button(tertanam ? 'Simpan' : 'Simpan perubahan', 'sidik-tombol sidik-kecil-tombol');
    const tombolBatalUbah = button('Buang perubahan', 'sidik-tombol-garis sidik-kecil-tombol');
    barSimpan.append(teksUbah, inputAlasan, galatAlasan, tombolSimpan, tombolBatalUbah);

    const panelRiwayat = el('section', 'sidik-kartu sidik-acuan-panel');
    panelRiwayat.hidden = true;
    const panelJejak = el('section', 'sidik-kartu sidik-acuan-panel');
    panelJejak.hidden = true;

    akar.append(kepala, pengantar, catatanPengesahan, spanduk, infoVersi, sakelar, tabLembar, badan, lembarWrap, barSimpan, panelRiwayat, panelJejak);

    // ----- state -----
    let state: StateMasuk | undefined;
    let disposed = false;
    let urutan = 0;
    let sibuk = false;
    let sudahDimuat = false;
    let daftarPaket: IPaketAcuan[] = [];
    let paket: IPaketAcuan | undefined;
    let daftarVersi: IVersiAcuan[] = [];
    let versi: IVersiAcuan | undefined;
    let terbaca: ILembarTerbaca[] = [];
    let dasar: Map<string, NilaiSel> | undefined;
    let nomorDasar: number | undefined;
    let hash: string | undefined;
    let lembarAktif: string | undefined;
    /** The package the last open asked for, so "Coba lagi" repeats that and not the list. */
    let kodeDiminta: string | undefined;
    let tahap: 'awal' | 'memuat' | 'gagal' | 'siap' | 'tertutup' = 'awal';
    let teksGagal = '';
    let aksiSpanduk: (() => void) | undefined;
    let panelSel: { lembar: ILembarAcuan; kunciBaris: string; kolom: IKolomAcuan } | undefined;
    const edits = new Map<string, string>();
    let galatSel = new Map<string, string>();
    // ----- sheet mode (Univer). `edits` stays the one source of truth: the sheet is read back into it. -----
    let modeTampil: ModeTampilAcuan = opsi.buatUniver === undefined ? 'tabel' : 'lembar';
    let univer: IUniverData | undefined;
    let buku: IBukuAcuan | undefined;
    let bukuUntuk: ILembarTerbaca[] | undefined;
    let urutanLembar = 0;
    let galatLembar = new Map<string, string>();
    let rumusSel = new Set<string>();
    let warnaTerpasang = new Map<string, StatusSel>();
    let sedangMenulis = false;
    let waktuSinkron: ReturnType<typeof setTimeout>[] = [];
    let temaGelap = false;
    let infoSampai = 0;
    let strukturRusak: string[] = [];
    let bannerStruktur = false;
    const jejak: IJejakSesi[] = [];

    function boleh(): boolean {
        return bolehKelolaAkun(state?.izin);
    }

    function bisaUbah(): boolean {
        return versi !== undefined && bisaDisunting(versi);
    }

    function setSpanduk(teks: string | undefined, jenis: JenisSpanduk = 'galat', aksi?: { label: string; jalankan: () => void }): void {
        aksiSpanduk = aksi?.jalankan;
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
        ikonSpanduk.replaceChildren(icon(jenis === 'ok' ? IKON.info : IKON.galat));
        teksSpanduk.textContent = teks ?? '';
        tombolSpanduk.hidden = aksi === undefined;
        tombolSpanduk.textContent = aksi?.label ?? '';
    }

    function kotakKosong(ikonSvg: string, teks: string, gagal: boolean): HTMLElement {
        const kotak = el('div', gagal ? 'sidik-kosong sidik-kosong-galat' : 'sidik-kosong');
        kotak.append(icon(ikonSvg, 36), el('p', 'sidik-judul-besar', teks));
        return kotak;
    }

    function lembarSkema(): ILembarTerbaca | undefined {
        return terbaca.find((t) => t.lembar.kode === lembarAktif) ?? terbaca[0];
    }

    // ----- sheet mode -----

    let bukuAda = false;
    let perluBangunUlang = false;

    function modeLembarAktif(): boolean {
        return modeTampil === 'lembar' && opsi.buatUniver !== undefined;
    }

    /** Problems per cell for the colours and the list: the server's refusals, the plan's checks and the sheet's own (an error result). */
    function galatGabungan(): Map<string, string> {
        const g = new Map(galatSel);
        if (edits.size > 0 && terbaca.length > 0) {
            for (const [kunci, pesan] of susunRencana(terbaca, edits).galat) {
                if (!g.has(kunci)) {
                    g.set(kunci, pesan);
                }
            }
        }
        for (const [kunci, pesan] of galatLembar) {
            if (edits.has(kunci)) {
                g.set(kunci, pesan);
            }
        }
        return g;
    }

    function pastikanUniver(): IUniverData {
        if (univer !== undefined) {
            return univer;
        }
        const baru = (opsi.buatUniver as (host: HTMLElement) => IUniverData)(lembarHost);
        // Typing in a locked cell does not start. A paste, a fill or a delete can still reach one: the next read puts it back.
        baru.api.addEvent(baru.api.Event.BeforeSheetEditStart, (params) => {
            if (sibuk || buku === undefined || !selBisaDieditLembar(buku, params.worksheet.getSheetId(), params.row, params.column)) {
                params.cancel = true;
                infoLembar.textContent = sibuk ? 'Sedang menyimpan.' : TEKS_SEL_TERKUNCI;
            }
        });
        // A plain formula typed with decimal commas (=1,0001+0,0001) is written again with points, so the sheet calculates it.
        // The typed text is read at the end of the edit: the sheet's own copy of the formula has lost its leading zeros by then.
        let diketik: { idLembar: string; baris: number; kolom: number; teks: string } | undefined;
        baru.api.addEvent(baru.api.Event.BeforeSheetEditEnd, (params) => {
            diketik = params.isConfirm ? { idLembar: params.worksheet.getSheetId(), baris: params.row, kolom: params.column, teks: params.value.toPlainText() } : undefined;
        });
        baru.api.addEvent(baru.api.Event.SheetEditEnded, (params) => {
            const k = diketik;
            diketik = undefined;
            const baik = k === undefined || !params.isConfirm ? null : perbaikiRumusKoma(k.teks);
            if (k === undefined || baik === null || k.idLembar !== params.worksheet.getSheetId() || k.baris !== params.row || k.kolom !== params.column) {
                return;
            }
            tulisLembar(() => params.worksheet.getRange(params.row, params.column).setFormula(baik));
            infoLembar.textContent = 'Koma desimal di rumus diganti titik agar bisa dihitung.';
            infoSampai = Date.now() + 8000;
            jadwalSinkron();
        });
        // Structure commands (insert, remove, move, hide, rename a row, column or tab) are refused: the sheet is read by position.
        // Value commands are refused too while a save or a load is under way, or the version is read only.
        baru.api.addEvent(baru.api.Event.BeforeCommandExecute, (params) => {
            if (params.type !== CommandType.COMMAND || sedangMenulis) {
                return;
            }
            const alasan = perintahDitolak(params.id, sibuk || tahap !== 'siap' || bukuUntuk !== terbaca || !bukuAda || !bisaUbah());
            if (alasan !== undefined) {
                params.cancel = true;
                infoLembar.textContent = alasan;
                infoSampai = Date.now() + 8000;
            }
        });
        baru.api.addEvent(baru.api.Event.SheetValueChanged, () => {
            if (!sedangMenulis) {
                jadwalSinkron();
            }
        });
        if (temaGelap) {
            baru.api.toggleDarkMode(true);
        }
        univer = baru;
        return baru;
    }

    function hentikanSinkron(): void {
        for (const t of waktuSinkron) {
            clearTimeout(t);
        }
        waktuSinkron = [];
    }

    /** A change in the sheet is read soon, and once more later for a formula that finishes calculating after the change. */
    function jadwalSinkron(): void {
        hentikanSinkron();
        waktuSinkron = [setTimeout(() => sinkronSekarang(), 120), setTimeout(() => sinkronSekarang(), 900)];
    }

    function tulisLembar(kerja: () => void): void {
        sedangMenulis = true;
        try {
            kerja();
        } finally {
            sedangMenulis = false;
        }
    }

    function bacaMatriks(): { nilai: Map<string, unknown[][]>; rumus: Map<string, unknown[][]>; hilang: string[] } | undefined {
        const wb = univer?.api.getActiveWorkbook();
        if (wb === null || wb === undefined || buku === undefined || !bukuAda) {
            return undefined;
        }
        const nilai = new Map<string, unknown[][]>();
        const rumus = new Map<string, unknown[][]>();
        const hilang: string[] = [];
        for (const l of buku.lembar) {
            const sheet = wb.getSheetBySheetId(l.idLembar);
            // A tab that was removed or renamed is a change of structure too: that sheet is not read.
            if (sheet === null || sheet.getSheetName() !== buku.data.sheets[l.idLembar]?.name) {
                hilang.push(l.kode);
                continue;
            }
            const rentang = sheet.getRange(0, 0, l.jumlahBaris, l.jumlahKolom);
            nilai.set(l.idLembar, rentang.getValues());
            rumus.set(l.idLembar, rentang.getFormulas());
        }
        return { nilai, rumus, hilang };
    }

    /** Paints cells by id of style with a mutation (no undo step, so Ctrl+Z still undoes what the user typed). */
    function catSel(perubahan: Array<{ idLembar: string; baris: number; kolom: number; sel: ICellData }>): void {
        const wb = univer?.api.getActiveWorkbook();
        if (wb === null || wb === undefined || perubahan.length === 0) {
            return;
        }
        const perLembar = new Map<string, Record<number, Record<number, ICellData>>>();
        for (const p of perubahan) {
            const nilai = perLembar.get(p.idLembar) ?? {};
            (nilai[p.baris] ??= {})[p.kolom] = p.sel;
            perLembar.set(p.idLembar, nilai);
        }
        tulisLembar(() => {
            for (const [idLembar, cellValue] of perLembar) {
                void univer?.api
                    .executeCommand('sheet.mutation.set-range-values', { unitId: wb.getId(), subUnitId: idLembar, cellValue, isOverrideStyle: true })
                    .catch(() => undefined);
            }
        });
    }

    /** Colours the cells whose status changed since the last paint. */
    function warnai(): void {
        if (buku === undefined || !bukuAda) {
            return;
        }
        const status = statusSemuaSel(buku, { edits, galat: galatGabungan(), dasar });
        const perubahan: Array<{ idLembar: string; baris: number; kolom: number; sel: ICellData }> = [];
        for (const [kunci, st] of status) {
            const pos = buku.posisi.get(kunci);
            const l = pos === undefined ? undefined : petaLembarDariId(buku, pos.idLembar);
            if (pos === undefined || l === undefined || warnaTerpasang.get(kunci) === st) {
                continue;
            }
            perubahan.push({ idLembar: pos.idLembar, baris: pos.baris, kolom: pos.kolom, sel: { s: idGayaSel(l, pos.baris, pos.kolom, st) } });
        }
        warnaTerpasang = status;
        catSel(perubahan);
    }

    /** Puts a locked cell back to what the file says: its value and type, and its colour in case a paste brought another one. */
    function pulihkanTerkunci(daftarTerkunci: Array<{ idLembar: string; baris: number; kolom: number }>): void {
        if (buku === undefined) {
            return;
        }
        const b = buku;
        catSel(daftarTerkunci.map((p) => ({ ...p, sel: selPulih(b, p.idLembar, p.baris, p.kolom) })));
    }

    function gambarPanelUbah(): void {
        panelUbah.hidden = !modeLembarAktif() || buku === undefined || edits.size === 0;
        panelUbah.replaceChildren();
        if (panelUbah.hidden || buku === undefined) {
            return;
        }
        const daftar = daftarPerubahan(buku, edits, galatGabungan(), rumusSel);
        panelUbah.append(el('div', 'sidik-judul-kecil', `Perubahan di lembar (${daftar.length}): nilai lama dan yang akan dikirim`));
        const ul = el('ul', 'sidik-acuan-daftar sidik-kecil');
        for (const d of daftar.slice(0, 100)) {
            const li = el('li', d.galat === undefined ? undefined : 'sidik-acuan-galat', `${d.label}: ${d.lama} → ${d.baru}${d.rumus ? ' (hasil rumus)' : ''}${d.galat === undefined ? '' : ` · ${d.galat}`}`);
            ul.append(li);
        }
        if (daftar.length > 100) {
            ul.append(el('li', undefined, `dan ${daftar.length - 100} perubahan lain.`));
        }
        panelUbah.append(ul);
    }

    /** A sheet whose rows, columns, titles or tabs were changed is not read and blocks the save, until it is undone or put back. */
    function tandaiStruktur(rusak: string[]): void {
        strukturRusak = rusak;
        if (rusak.length > 0) {
            bannerStruktur = true;
            setSpanduk(
                `Struktur lembar berubah (${rusak.join(', ')}): baris, kolom, judul atau tab tidak sama dengan data yang dimuat. Lembar itu tidak dibaca dan simpan diblokir. Batalkan dengan Ctrl+Z, atau kembalikan lembar dari perubahan terakhir yang sah.`,
                'galat',
                { label: 'Kembalikan lembar', jalankan: kembalikanLembar }
            );
        } else if (bannerStruktur) {
            bannerStruktur = false;
            setSpanduk(undefined);
        }
    }

    /** Builds the sheet again from the data and the last valid edits (what was typed in a broken sheet since is dropped). */
    function kembalikanLembar(): void {
        strukturRusak = [];
        bannerStruktur = false;
        setSpanduk(undefined);
        perluBangunUlang = true;
        gambarBadan(true);
    }

    /**
     * Reads the sheet into `edits`, the same map the table mode uses. Returns how many formulas have no result yet.
     * Nothing is read while the sheet is not the one of the data on screen (a load is under way), so an old sheet never
     * brings back what a reload or a discard removed.
     */
    function sinkronSekarang(): number {
        if (!modeLembarAktif() || buku === undefined || !bukuAda || sibuk || tahap !== 'siap' || bukuUntuk !== terbaca) {
            return 0;
        }
        const m = bacaMatriks();
        if (m === undefined) {
            return 0;
        }
        const hasil = bacaPerubahan(buku, m.nilai, m.rumus);
        hasil.strukturRusak.push(...m.hilang.filter((k) => !hasil.strukturRusak.includes(k)));
        for (const kode of m.hilang) {
            hasil.dibaca.delete(kode);
        }
        tandaiStruktur(hasil.strukturRusak);
        const lama = new Map(edits);
        const baru = gabungEdits(lama, hasil);
        edits.clear();
        for (const [kunci, teks] of baru) {
            edits.set(kunci, teks);
        }
        for (const kunci of new Set([...lama.keys(), ...edits.keys()])) {
            if (lama.get(kunci) !== edits.get(kunci)) {
                galatSel.delete(kunci);
            }
        }
        for (const kunci of [...galatSel.keys()]) {
            if (!edits.has(kunci)) {
                galatSel.delete(kunci);
            }
        }
        galatLembar = hasil.galat;
        rumusSel = hasil.rumus;
        const catatan: string[] = [];
        if (hasil.tulisUlang.length > 0) {
            catSel(hasil.tulisUlang.map((t) => ({ ...t.pos, sel: t.sel })));
        }
        if (hasil.terkunci.length > 0) {
            catatan.push(`${hasil.terkunci.length} sel terkunci dikembalikan ke nilai semula.`);
            pulihkanTerkunci(hasil.terkunci);
        }
        if (hasil.diLuar > 0) {
            catatan.push(`${hasil.diLuar} sel di luar tabel diabaikan.`);
        }
        if (hasil.rumus.size > 0) {
            catatan.push('Sel berisi rumus: yang dikirim nilai hasilnya.');
        }
        // A note stays for a few seconds, so the second read (for a formula) does not wipe it before it is read.
        if (catatan.length > 0) {
            infoLembar.textContent = catatan.join(' ');
            infoSampai = Date.now() + 8000;
        } else if (Date.now() > infoSampai) {
            infoLembar.textContent = '';
        }
        warnai();
        gambarPanelUbah();
        gambarBar();
        return hasil.belumHitung;
    }

    /** Before a save: reads the sheet and waits (a short while) for formulas that have not finished calculating. */
    async function sinkronSiapSimpan(): Promise<boolean> {
        let belum = sinkronSekarang();
        if (strukturRusak.length > 0) {
            tandaiStruktur(strukturRusak);
            return false;
        }
        for (let i = 0; belum > 0 && i < 20; i += 1) {
            if (disposed) {
                return false;
            }
            await new Promise((selesai) => setTimeout(selesai, 100));
            belum = sinkronSekarang();
        }
        if (belum > 0) {
            setSpanduk('Ada rumus yang belum selesai dihitung. Coba simpan lagi sebentar lagi.');
            return false;
        }
        if (strukturRusak.length > 0) {
            tandaiStruktur(strukturRusak);
            return false;
        }
        return true;
    }

    function tutupBuku(): void {
        hentikanSinkron();
        const wb = univer?.api.getActiveWorkbook();
        if (univer !== undefined && wb !== null && wb !== undefined) {
            univer.api.disposeUnit(wb.getId());
        }
        buku = undefined;
        bukuUntuk = undefined;
        bukuAda = false;
        warnaTerpasang = new Map();
    }

    /** Drops the whole Univer instance (leaving the sheet mode, or closing the screen). */
    function lepasUniver(): void {
        if (univer === undefined && buku === undefined) {
            return;
        }
        tutupBuku();
        univer?.lepas();
        univer = undefined;
    }

    /** The sheet the user was on in Univer becomes the tab of the table mode. */
    function selaraskanLembarAktif(): void {
        const id = univer?.api.getActiveWorkbook()?.getActiveSheet()?.getSheetId();
        const l = buku?.lembar.find((x) => x.idLembar === id);
        if (l !== undefined) {
            lembarAktif = l.kode;
        }
    }

    function gagalLembar(error: unknown): void {
        lepasUniver();
        if (opsi.tanganiKedaluwarsa(error)) {
            return;
        }
        modeTampil = 'tabel';
        setSpanduk(`${TEKS_LEMBAR_GAGAL} ${error instanceof Error ? error.message : ''}`.trim());
        gambar();
    }

    /** Replaces the workbook of the sheet with the one of the data on screen. Old workbook disposed first, never two at once. */
    async function pasangLembar(paksa: boolean): Promise<void> {
        if (disposed || !modeLembarAktif() || tahap !== 'siap' || versi === undefined) {
            return;
        }
        if (!paksa && !perluBangunUlang && bukuUntuk === terbaca) {
            warnai();
            gambarPanelUbah();
            return;
        }
        if (akar.getClientRects().length === 0) {
            // The screen is not on show (no size to draw in): `aktif` tries again when it is opened.
            return;
        }
        perluBangunUlang = false;
        urutanLembar += 1;
        const saya = urutanLembar;
        const untuk = terbaca;
        const ubah = boleh() && bisaUbah();
        const baru = bangunBukuAcuan(untuk, ubah, { edits, galat: galatGabungan(), dasar });
        try {
            const { api } = pastikanUniver();
            tutupBuku();
            buku = baru;
            bukuUntuk = untuk;
            warnaTerpasang = statusSemuaSel(baru, { edits, galat: galatGabungan(), dasar });
            const fb = api.createWorkbook(baru.data);
            if (!ubah) {
                try {
                    await fb.getWorkbookPermission().setMode('viewer');
                } catch (error) {
                    api.disposeUnit(fb.getId());
                    throw error;
                }
            }
            if (saya !== urutanLembar || disposed) {
                return;
            }
            bukuAda = true;
            const aktifL = baru.lembar.find((x) => x.kode === lembarAktif);
            if (aktifL !== undefined && aktifL !== baru.lembar[0]) {
                const sheet = fb.getSheetBySheetId(aktifL.idLembar);
                if (sheet !== null) {
                    fb.setActiveSheet(sheet);
                }
            }
            infoLembar.textContent = '';
            gambarPanelUbah();
            gambarBar();
        } catch (error) {
            if (saya !== urutanLembar || disposed) {
                return;
            }
            gagalLembar(error);
        }
    }

    /** Shows the data in the mode that is chosen: the table is drawn again, the sheet is rebuilt only when its data changed. */
    function gambarBadan(paksa = false): void {
        if (modeLembarAktif()) {
            badan.hidden = true;
            lembarWrap.hidden = false;
            void pasangLembar(paksa);
            return;
        }
        if (univer !== undefined || buku !== undefined) {
            lepasUniver();
        }
        lembarWrap.hidden = true;
        badan.hidden = false;
        gambarTabel();
    }

    function sembunyikanLembar(lepas: boolean): void {
        lembarWrap.hidden = true;
        badan.hidden = false;
        if (lepas) {
            lepasUniver();
        }
    }

    /** After a save that did not reload the data: the sheet is coloured again, the table is drawn again. */
    function segarkanBadan(): void {
        if (modeLembarAktif()) {
            warnai();
            gambarPanelUbah();
            return;
        }
        gambarTabel();
    }

    function setModeTampil(mode: ModeTampilAcuan): void {
        if (mode === modeTampil || opsi.buatUniver === undefined) {
            return;
        }
        if (modeTampil === 'lembar') {
            sinkronSekarang();
            selaraskanLembarAktif();
            strukturRusak = [];
            if (bannerStruktur) {
                bannerStruktur = false;
                setSpanduk(undefined);
            }
        }
        modeTampil = mode;
        gambar();
    }

    // ----- drawing -----

    function gambarKepala(): void {
        const izin = boleh();
        for (const n of [pengantar, catatanPengesahan, pilihPaketEl, pilihVersiEl, muatUlang, tombolDraf, tombolAjukan, tombolBuang]) {
            n.hidden = !izin;
        }
        // The note about the second person stays on the screen as long as the screen shows anything.
        catatanPengesahan.hidden = !izin;
        if (tertanam) {
            // The instrument list outside picks the package; the header, the intro and the two person path are not shown here.
            for (const n of [judul, pengantar, catatanPengesahan, pilihPaketEl, pilihVersiEl, tombolAjukan]) {
                n.hidden = true;
            }
        }
        pilihPaketEl.disabled = sibuk;
        pilihVersiEl.disabled = sibuk || paket === undefined;
        muatUlang.disabled = sibuk;
        tombolDraf.hidden = !izin || paket === undefined || paket.jumlah_draf > 0 || paket.versi_aktif === null;
        tombolDraf.disabled = sibuk;
        tombolBuang.hidden = !izin || !bisaUbah();
        tombolBuang.disabled = sibuk;
        tombolAjukan.hidden = tertanam || !izin || !bisaUbah();
        tombolAjukan.disabled = sibuk;
        status.textContent = sibuk ? 'Memuat dari server...' : '';

        pilihPaketEl.replaceChildren(
            Object.assign(el('option', undefined, daftarPaket.length === 0 ? 'Pilih paket' : 'Pilih paket...'), { value: '' }),
            ...daftarPaket.map((p) => Object.assign(el('option', undefined, `${p.nama} (${p.kode})${p.diimpor ? '' : ' - belum diimpor'}`), { value: p.kode }))
        );
        pilihPaketEl.value = paket?.kode ?? '';
        pilihVersiEl.replaceChildren(...versiData(daftarVersi).map((v) => Object.assign(el('option', undefined, teksVersi(v)), { value: String(v.id) })));
        pilihVersiEl.value = versi === undefined ? '' : String(versi.id);
    }

    function gambarInfo(): void {
        infoVersi.replaceChildren();
        if (versi === undefined) {
            return;
        }
        const st = labelStatusVersi(versi.status);
        infoVersi.append(badge(st.label, st.nada), document.createTextNode(` v${versi.nomor}`));
        if (versi.berlaku_mulai !== null) {
            infoVersi.append(document.createTextNode(` · berlaku ${formatTanggal(versi.berlaku_mulai) ?? versi.berlaku_mulai}${versi.berlaku_sampai === null ? '' : ` sampai ${formatTanggal(versi.berlaku_sampai) ?? versi.berlaku_sampai}`}`));
        }
        if (versi.alasan !== null && versi.alasan !== '') {
            infoVersi.append(document.createTextNode(` · alasan: ${versi.alasan}`));
        }
        if (nomorDasar !== undefined) {
            infoVersi.append(document.createTextNode(` · dasar: v${nomorDasar}`));
        }
        infoVersi.append(document.createTextNode(bisaUbah()
            ? ' · sel bisa diubah, satu per satu'
            : tertanam ? ' · versi ini dikunci; tekan Mulai ubah untuk mengubah isinya' : ' · versi ini sudah dikunci; buat draf untuk mengubah isinya'));
    }

    function gambarTab(): void {
        tabLembar.replaceChildren();
        // In the sheet mode the sheets are the tabs of the sheet itself.
        tabLembar.hidden = terbaca.length <= 1 || modeLembarAktif();
        const aktif = lembarSkema()?.lembar.kode;
        for (const { lembar } of terbaca) {
            const tab = button(lembar.label, lembar.kode === aktif ? 'sidik-tombol sidik-kecil-tombol' : 'sidik-tombol-garis sidik-kecil-tombol');
            tab.addEventListener('click', () => {
                lembarAktif = lembar.kode;
                gambarTab();
                gambarBadan();
            });
            tabLembar.append(tab);
        }
    }

    function gambarSel(lembar: ILembarAcuan, kunciBaris: string, kolom: IKolomAcuan, nilai: NilaiSel | undefined): HTMLTableCellElement {
        const td = el('td', 'sidik-acuan-sel');
        const kunci = kunciSel(lembar.kode, kunciBaris, kolom.kode);
        const kemungkinan = bisaDiedit(lembar, kolom, nilai);
        const isi = el('div', 'sidik-acuan-isi');

        if (nilai === undefined) {
            isi.append(el('span', 'sidik-teks-redup', '-'));
        } else if (!bisaUbah() || !kemungkinan.bisa) {
            const teks = nilai.jenis === 'bool' ? labelBool(teksSel(nilai)) : teksSel(nilai);
            const span = el('span', 'sidik-acuan-nilai', teks === '' ? '-' : teks);
            if (!kemungkinan.bisa && kemungkinan.sebab !== undefined && bisaUbah()) {
                span.title = kemungkinan.sebab;
            }
            isi.append(span);
        } else {
            const awal = edits.get(kunci) ?? teksSel(nilai);
            let kontrol: HTMLInputElement | HTMLSelectElement;
            if (kolom.tipe === 'boolean') {
                const pilih = el('select', 'sidik-acuan-input');
                pilih.append(Object.assign(el('option', undefined, 'Ya'), { value: 'true' }), Object.assign(el('option', undefined, 'Tidak'), { value: 'false' }));
                pilih.value = awal;
                kontrol = pilih;
            } else {
                const input = el('input', 'sidik-acuan-input');
                input.type = 'text';
                input.value = awal;
                input.autocomplete = 'off';
                input.spellcheck = false;
                input.inputMode = kolom.tipe.startsWith('desimal') || kolom.tipe === 'bulat' ? 'decimal' : 'text';
                kontrol = input;
            }
            kontrol.setAttribute('aria-label', labelSel(lembar, kunciBaris, kolom));
            kontrol.disabled = sibuk;
            kontrol.addEventListener('input', () => {
                if (kontrol.value === teksSel(nilai)) {
                    edits.delete(kunci);
                } else {
                    edits.set(kunci, kontrol.value);
                }
                galatSel.delete(kunci);
                tandaiSel(td, kunci, nilai);
                gambarBar();
            });
            isi.append(kontrol);
        }

        td.append(isi);
        const catatan = el('div', 'sidik-acuan-lama sidik-kecil');
        td.append(catatan);
        if (nilai !== undefined) {
            const riwayat = button('', 'sidik-tombol-ikon sidik-acuan-riwayat');
            riwayat.append(icon(IKON.riwayat, 14));
            riwayat.title = 'Riwayat sel';
            riwayat.setAttribute('aria-label', `Riwayat ${labelSel(lembar, kunciBaris, kolom)}`);
            riwayat.dataset.riwayat = kunci;
            td.append(riwayat);
        }
        tandaiSel(td, kunci, nilai);
        return td;
    }

    /** Marks a cell: typed but unsaved, changed from the base version, or refused; and writes the old value beside it. */
    function tandaiSel(td: HTMLElement, kunci: string, nilai: NilaiSel | undefined): void {
        const catatan = td.querySelector('.sidik-acuan-lama');
        const teks = edits.get(kunci);
        const belumDisimpan = teks !== undefined && berubahDariLama(teks, nilai);
        const dasarNilai = dasar?.get(kunci);
        const beda = dasar !== undefined && selBerbeda(nilai, dasarNilai);
        const galat = galatSel.get(kunci);
        td.classList.toggle('sidik-acuan-belum', belumDisimpan);
        td.classList.toggle('sidik-acuan-berubah', !belumDisimpan && beda);
        td.classList.toggle('sidik-acuan-salah', galat !== undefined);
        if (catatan === null) {
            return;
        }
        const baris: string[] = [];
        if (galat !== undefined) {
            baris.push(galat);
        }
        if (belumDisimpan) {
            baris.push(`Di draf: ${teksSel(nilai) === '' ? '(kosong)' : teksSel(nilai)} (belum diganti)`);
        }
        if (beda) {
            baris.push(`Dasar v${nomorDasar ?? '?'}: ${dasarNilai === undefined ? '(tidak ada)' : teksSel(dasarNilai) === '' ? '(kosong)' : teksSel(dasarNilai)}`);
        }
        catatan.textContent = baris.join(' · ');
        catatan.classList.toggle('sidik-acuan-galat', galat !== undefined);
    }

    function gambarTabel(): void {
        const lembarTerbaca = lembarSkema();
        if (lembarTerbaca === undefined) {
            badan.replaceChildren(kotakKosong(IKON.tabel, 'Paket ini tidak punya lembar di skema.', false));
            return;
        }
        const { lembar, baris } = lembarTerbaca;
        if (baris.length === 0) {
            badan.replaceChildren(kotakKosong(IKON.tabel, 'Lembar ini kosong di versi ini.', false));
            return;
        }
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel sidik-acuan-tabel');
        const thead = el('thead');
        const tr = el('tr');
        const thKunci = el('th', undefined, 'Baris');
        thKunci.scope = 'col';
        tr.append(thKunci);
        for (const k of lembar.kolom) {
            const th = el('th', undefined, `${k.label}${k.satuan !== null && k.satuan !== '' ? ` (${k.satuan})` : ''}${k.perlu_konfirmasi ? ' *' : ''}`);
            th.scope = 'col';
            if (k.perlu_konfirmasi) {
                th.title = 'Kolom ini perlu konfirmasi sebelum diubah.';
            }
            tr.append(th);
        }
        thead.append(tr);
        const tbody = el('tbody');
        for (const b of urutkanBarisTampil(lembar, baris)) {
            const row = el('tr');
            row.append(el('th', 'sidik-acuan-kunci', b.kunci));
            for (const k of lembar.kolom) {
                row.append(gambarSel(lembar, b.kunci, k, b.sel.get(k.kode)));
            }
            tbody.append(row);
        }
        tabel.append(thead, tbody);
        bungkus.append(tabel);
        badan.replaceChildren(bungkus);
    }

    function gambarBar(): void {
        const tampil = boleh() && tahap === 'siap' && bisaUbah();
        barSimpan.hidden = !tampil;
        teksUbah.textContent = teksUbahDraf(edits.size);
        const sudahDraf = tertanam && versi !== undefined && versi.status === 'draf';
        tombolSimpan.disabled = sibuk || (edits.size === 0 && !sudahDraf);
        tombolSimpan.textContent = edits.size === 0 ? (tertanam ? 'Simpan' : 'Simpan perubahan') : `Simpan ${edits.size} perubahan`;
        tombolBatalUbah.disabled = sibuk || edits.size === 0;
        inputAlasan.disabled = sibuk;
    }

    function gambarJejak(): void {
        panelJejak.hidden = jejak.length === 0;
        panelJejak.replaceChildren();
        if (jejak.length === 0) {
            return;
        }
        panelJejak.append(el('div', 'sidik-judul-kecil', 'Disimpan di sesi ini'));
        const daftar = el('ul', 'sidik-acuan-daftar sidik-kecil');
        for (const j of jejak) {
            daftar.append(el('li', undefined, `${j.waktu} · ${j.label}: ${j.teks} · alasan: ${j.alasan}`));
        }
        panelJejak.append(daftar);
    }

    function gambarRiwayat(isi: IRiwayatSelAcuan | 'memuat' | string | undefined): void {
        panelRiwayat.hidden = isi === undefined;
        panelRiwayat.replaceChildren();
        if (isi === undefined || panelSel === undefined) {
            return;
        }
        const kepalaPanel = el('div', 'sidik-kelola-kepala');
        kepalaPanel.append(el('div', 'sidik-judul-kecil', `Riwayat: ${labelSel(panelSel.lembar, panelSel.kunciBaris, panelSel.kolom)}`));
        const tutup = button('Tutup', 'sidik-tombol-garis sidik-kecil-tombol');
        tutup.addEventListener('click', () => {
            panelSel = undefined;
            gambarRiwayat(undefined);
        });
        kepalaPanel.append(tutup);
        panelRiwayat.append(kepalaPanel);
        if (isi === 'memuat') {
            panelRiwayat.append(el('p', 'sidik-kecil sidik-teks2', 'Memuat riwayat...'));
            return;
        }
        if (typeof isi === 'string') {
            panelRiwayat.append(el('p', 'sidik-kecil sidik-acuan-galat', isi));
            return;
        }
        const nilaiPerVersi = el('ul', 'sidik-acuan-daftar sidik-kecil');
        for (const r of isi.riwayat) {
            const label = r.versi === null ? 'versi ?' : teksVersi({ ...r.versi, berlaku_mulai: r.versi.berlaku_mulai, berlaku_sampai: r.versi.berlaku_sampai });
            nilaiPerVersi.append(el('li', undefined, `${label}: ${r.ada ? (teksSel(r.nilai) === '' ? '(kosong)' : teksSel(r.nilai)) : '(tidak ada)'}`));
        }
        panelRiwayat.append(nilaiPerVersi);
        panelRiwayat.append(el('div', 'sidik-judul-kecil', 'Suntingan'));
        if (isi.suntingan.length === 0) {
            panelRiwayat.append(el('p', 'sidik-kecil sidik-teks2', 'Belum ada suntingan untuk sel ini.'));
            return;
        }
        const daftar = el('ul', 'sidik-acuan-daftar sidik-kecil');
        for (const s of isi.suntingan) {
            const waktu = formatTanggal(s.created_at) ?? s.created_at ?? '';
            daftar.append(el('li', undefined, `${waktu} · v${s.nomor_versi ?? '?'} · ${s.pengguna ?? 'tanpa nama'} · ${teksSunting(s)}${s.alasan === null ? '' : ` · alasan: ${s.alasan}`}`));
        }
        panelRiwayat.append(daftar);
    }

    function gambar(): void {
        gambarKepala();
        gambarInfo();
        gambarBar();
        gambarJejak();
        gambarSakelar();
        if (!boleh() || tahap === 'tertutup') {
            tabLembar.hidden = true;
            barSimpan.hidden = true;
            sembunyikanLembar(true);
            badan.replaceChildren(kotakKosong(IKON.kunci, TEKS_AKUN_TERTUTUP, false));
            return;
        }
        if (tahap === 'gagal') {
            tabLembar.hidden = true;
            sembunyikanLembar(true);
            const kotak = kotakKosong(IKON.awanMati, teksGagal, true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => void (kodeDiminta === undefined ? muatDaftar() : muatPaket(kodeDiminta)));
            kotak.append(ulang);
            badan.replaceChildren(kotak);
            return;
        }
        if (tahap === 'awal' || paket === undefined || versi === undefined) {
            tabLembar.hidden = true;
            // While a load is under way the sheet stays (hidden) so it is not built twice; it is replaced when the data arrives.
            sembunyikanLembar(tahap !== 'memuat');
            badan.replaceChildren(kotakKosong(IKON.dataset, tahap === 'memuat' ? 'Memuat dari server...' : tertanam ? 'Alat ini belum punya paket koreksi.' : 'Pilih paket data acuan di atas.', false));
            return;
        }
        gambarTab();
        gambarBadan();
    }

    function gambarSakelar(): void {
        sakelar.hidden = opsi.buatUniver === undefined || !boleh() || tahap === 'tertutup' || tahap === 'gagal' || tahap === 'awal' || paket === undefined;
        const lembarAktifMode = modeTampil === 'lembar';
        tombolLembar.className = lembarAktifMode ? 'sidik-tombol sidik-kecil-tombol' : 'sidik-tombol-garis sidik-kecil-tombol';
        tombolTabel.className = lembarAktifMode ? 'sidik-tombol-garis sidik-kecil-tombol' : 'sidik-tombol sidik-kecil-tombol';
        tombolLembar.setAttribute('aria-pressed', String(lembarAktifMode));
        tombolTabel.setAttribute('aria-pressed', String(!lembarAktifMode));
        tombolLembar.disabled = sibuk;
        tombolTabel.disabled = sibuk;
    }

    // ----- loading -----

    async function tanyaBuangUbah(): Promise<boolean> {
        sinkronSekarang();
        if (edits.size === 0) {
            return true;
        }
        return dialog.tanya(akar, {
            judul: 'Buang perubahan?',
            teks: `${edits.size} perubahan belum disimpan dan akan hilang.`,
            daftar: [],
            labelYa: 'Buang perubahan',
            labelBatal: 'Kembali',
            bahaya: true,
        });
    }

    function gagal(error: unknown, teks: string): void {
        if (opsi.tanganiKedaluwarsa(error)) {
            return;
        }
        teksGagal = `${teks} ${pesanGalatAkun(error)}`;
        setSpanduk(teksGagal);
    }

    async function muatDaftar(): Promise<void> {
        if (disposed || !boleh()) {
            tahap = 'tertutup';
            gambar();
            return;
        }
        urutan += 1;
        const saya = urutan;
        sibuk = true;
        tahap = daftarPaket.length === 0 ? 'memuat' : tahap;
        gambar();
        try {
            const hasil = await opsi.client.paketAcuan();
            if (saya !== urutan || disposed) {
                return;
            }
            daftarPaket = hasil;
            sudahDimuat = true;
            tahap = paket === undefined ? 'awal' : tahap;
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            tahap = 'gagal';
            kodeDiminta = undefined;
            gagal(error, 'Daftar paket gagal dimuat.');
        }
        sibuk = false;
        gambar();
    }

    /** The hash is read BEFORE the content: a draft that changes between the two calls then fails the next save (409) and is never saved over. */
    async function bacaVersiLengkap(id: number, saya: number): Promise<boolean> {
        const sasaran = daftarVersi.find((v) => v.id === id);
        const hashBaru = sasaran !== undefined && bisaDisunting(sasaran) ? await opsi.client.hashDrafAcuan(id) : undefined;
        const baru = await opsi.client.isiVersiAcuan(id);
        let petaDasar: Map<string, NilaiSel> | undefined;
        let nomorDasarBaru: number | undefined;
        const skema = paket?.skema;
        if (skema === null || skema === undefined || baru.isi === null) {
            throw new Error('Skema atau isi versi tidak ada.');
        }
        if (bisaDisunting(baru) && baru.dasar_versi_id !== null) {
            try {
                const asal = await opsi.client.isiVersiAcuan(baru.dasar_versi_id);
                if (asal.isi !== null) {
                    petaDasar = petaSel(bacaVersi(skema.lembar, asal.isi));
                    nomorDasarBaru = asal.nomor;
                }
            } catch (error) {
                // The comparison is a convenience: the draft itself still loads. The reason is shown, not hidden.
                if (opsi.tanganiKedaluwarsa(error)) {
                    return false;
                }
                setSpanduk(`Versi dasar tidak bisa dibaca, jadi sel yang berubah tidak ditandai. ${pesanGalatAkun(error)}`);
            }
        }
        if (saya !== urutan || disposed) {
            return false;
        }
        versi = baru;
        terbaca = bacaVersi(skema.lembar, baru.isi);
        dasar = petaDasar;
        nomorDasar = nomorDasarBaru;
        hash = hashBaru;
        if (lembarAktif === undefined || !terbaca.some((t) => t.lembar.kode === lembarAktif)) {
            lembarAktif = terbaca[0]?.lembar.kode;
        }
        return true;
    }

    /** Opens a package: schema, versions, and the draft (or the version in force). */
    async function muatPaket(kode: string, versiId?: number): Promise<void> {
        urutan += 1;
        const saya = urutan;
        kodeDiminta = kode;
        sibuk = true;
        tahap = 'memuat';
        panelSel = undefined;
        gambarRiwayat(undefined);
        gambar();
        try {
            const [detail, daftar] = await Promise.all([opsi.client.detailPaketAcuan(kode), opsi.client.versiPaketAcuan(kode)]);
            if (saya !== urutan || disposed) {
                return;
            }
            paket = detail;
            daftarVersi = daftar;
            const id = versiId ?? pilihVersiAwal(detail, daftar);
            if (id === null) {
                versi = undefined;
                terbaca = [];
                tahap = 'awal';
                setSpanduk('Paket ini belum punya versi data.');
            } else if (await bacaVersiLengkap(id, saya)) {
                tahap = 'siap';
            } else {
                return;
            }
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            tahap = paket === undefined ? 'gagal' : 'siap';
            gagal(error, 'Paket gagal dimuat.');
        }
        sibuk = false;
        gambar();
    }

    /** Reads the open version again (hash first), keeping what was typed. */
    async function segarkan(): Promise<void> {
        if (paket === undefined || versi === undefined) {
            return;
        }
        await muatPaket(paket.kode, versi.id);
    }

    // ----- actions -----

    async function pilihPaketBaru(kode: string): Promise<boolean> {
        if (kode === '' || kode === paket?.kode) {
            gambarKepala();
            return true;
        }
        if (!(await tanyaBuangUbah())) {
            gambarKepala();
            return false;
        }
        edits.clear();
        galatSel = new Map();
        setSpanduk(undefined);
        paket = undefined;
        versi = undefined;
        terbaca = [];
        lembarAktif = undefined;
        await muatPaket(kode);
        return true;
    }

    /** Embedded mode: the screen of an instrument without a package is emptied, not left on the last one. */
    async function kosongkanPaket(): Promise<boolean> {
        if (paket === undefined && versi === undefined) {
            return true;
        }
        if (!(await tanyaBuangUbah())) {
            return false;
        }
        urutan += 1;
        edits.clear();
        galatSel = new Map();
        setSpanduk(undefined);
        paket = undefined;
        versi = undefined;
        terbaca = [];
        lembarAktif = undefined;
        kodeDiminta = undefined;
        tahap = 'awal';
        sibuk = false;
        gambar();
        return true;
    }

    async function pilihVersiBaru(id: number): Promise<void> {
        if (paket === undefined || id === versi?.id) {
            return;
        }
        if (!(await tanyaBuangUbah())) {
            gambarKepala();
            return;
        }
        edits.clear();
        galatSel = new Map();
        setSpanduk(undefined);
        await muatPaket(paket.kode, id);
    }

    async function buatDraf(): Promise<void> {
        if (paket === undefined) {
            return;
        }
        const kode = paket.kode;
        let baruId: number | undefined;
        if (tertanam) {
            // One click: the draft is only a copy of the version in force, and its cells are saved later with the reason of the user.
            sibuk = true;
            setSpanduk(undefined);
            gambar();
            try {
                baruId = (await opsi.client.buatDrafAcuan(kode, 'Mulai ubah lewat Standar & acuan per alat')).versi_id;
            } catch (error) {
                sibuk = false;
                gagal(error, 'Draf gagal dibuat.');
                gambar();
                return;
            }
            sibuk = false;
            edits.clear();
            await muatPaket(kode, baruId);
            return;
        }
        const ok = await dialog.isian(akar, {
            judul: `Buat draf ${paket.nama}`,
            pengantar: 'Draf disalin dari versi yang berlaku hari ini. Isi versi aktif tidak berubah. Satu paket hanya boleh punya satu draf.',
            labelKirim: 'Buat draf',
            fields: [{ nama: 'alasan', label: 'Alasan membuat draf', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. 3 sampai 500 huruf.' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = periksaAlasanAcuan(alasan);
                if (salah !== null) {
                    return { galat: { alasan: salah } };
                }
                return cobaKirim(
                    async () => {
                        baruId = (await opsi.client.buatDrafAcuan(kode, alasan)).versi_id;
                    },
                    opsi.tanganiKedaluwarsa,
                    ['alasan']
                );
            },
        });
        if (ok && !disposed) {
            edits.clear();
            setSpanduk('Draf dibuat. Ubah sel satu per satu, lalu ajukan draf untuk disahkan.', 'ok');
            await muatPaket(kode, baruId);
        }
    }

    async function ajukanDraf(): Promise<void> {
        if (paket === undefined || versi === undefined || !bisaDisunting(versi)) {
            return;
        }
        if (edits.size > 0 || galatSel.size > 0) {
            setSpanduk('Simpan atau buang perubahan sel yang belum tersimpan dulu, baru ajukan draf.');
            return;
        }
        const kode = paket.kode;
        const id = versi.id;
        const nomor = versi.nomor;
        const ok = await dialog.isian(akar, {
            judul: `Ajukan draf v${nomor}`,
            pengantar: 'Isi draf dikunci dan masuk antrean Pengesahan. Sesudah itu draf tidak bisa disunting lagi; yang mengaktifkannya harus akun lain.',
            labelKirim: 'Ajukan draf',
            fields: [{ nama: 'alasan', label: 'Alasan mengajukan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. 10 sampai 2000 huruf.' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = periksaAlasanAlur(alasan);
                if (salah !== null) {
                    return { galat: { alasan: salah } };
                }
                return cobaKirim(() => opsi.client.ajukanVersiAcuan(id, alasan).then(() => undefined), opsi.tanganiKedaluwarsa, ['alasan']);
            },
        });
        if (ok && !disposed) {
            edits.clear();
            galatSel = new Map();
            setSpanduk(`Draf v${nomor} diajukan. Simulasi dan pengesahan ada di menu Pengesahan.`, 'ok', { label: 'Buka Pengesahan', jalankan: () => opsi.onBukaPengesahan() });
            await muatPaket(kode, id);
        }
    }

    async function buangDraf(): Promise<void> {
        if (paket === undefined || versi === undefined || !bisaDisunting(versi)) {
            return;
        }
        const kode = paket.kode;
        const id = versi.id;
        const ya = await dialog.tanya(akar, {
            judul: 'Buang draf?',
            teks: `Draf v${versi.nomor} dibuang dan tidak bisa dibuka lagi di sini. Baris dan suntingannya tetap ada di catatan audit. Versi yang berlaku tidak berubah.`,
            daftar: [teksVersi(versi)],
            labelYa: 'Lanjut',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (!ya) {
            return;
        }
        const ok = await dialog.isian(akar, {
            judul: `Alasan membuang draf v${versi.nomor}`,
            labelKirim: 'Buang draf',
            bahaya: true,
            fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. 3 sampai 500 huruf.' }],
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = periksaAlasanAcuan(alasan);
                if (salah !== null) {
                    return { galat: { alasan: salah } };
                }
                return cobaKirim(() => opsi.client.buangDrafAcuan(id, alasan), opsi.tanganiKedaluwarsa, ['alasan']);
            },
        });
        if (ok && !disposed) {
            edits.clear();
            galatSel = new Map();
            setSpanduk('Draf dibuang.', 'ok');
            await muatPaket(kode);
        }
    }

    async function simpan(): Promise<void> {
        if (sibuk || paket === undefined || versi === undefined || !bisaDisunting(versi)) {
            return;
        }
        const alasanSalah = tertanam ? periksaAlasanAlur(inputAlasan.value.trim()) : periksaAlasanAcuan(inputAlasan.value);
        galatAlasan.textContent = alasanSalah ?? '';
        if (alasanSalah !== null) {
            inputAlasan.focus();
            return;
        }
        if (modeLembarAktif()) {
            // The sheet is read into `edits` first, so the plan below is the one of the table mode, from the same map.
            if (!(await sinkronSiapSimpan()) || disposed || sibuk || versi === undefined || !bisaDisunting(versi)) {
                return;
            }
        }
        const rencana = susunRencana(terbaca, edits);
        galatSel = rencana.galat;
        // What the sheet itself refused (an error result, a number in a text column) blocks the save like any other refusal.
        for (const [kunci, pesan] of galatLembar) {
            if (edits.has(kunci)) {
                galatSel.set(kunci, pesan);
            }
        }
        for (const kunci of rencana.tanpaPerubahan) {
            edits.delete(kunci);
        }
        if (galatSel.size > 0) {
            setSpanduk(`${galatSel.size} sel perlu diperbaiki (bertanda merah). Tidak ada yang dikirim.`);
            segarkanBadan();
            gambarBar();
            return;
        }
        if (rencana.langkah.length === 0 && tertanam && versi.status === 'draf') {
            // Cells are already in the draft (an earlier Simpan was not confirmed): go on to the impact preview.
            await terapkanLangsung(inputAlasan.value.trim());
            return;
        }
        if (rencana.langkah.length === 0) {
            setSpanduk('Tidak ada perubahan untuk dikirim.');
            segarkanBadan();
            gambarBar();
            return;
        }
        if (hash === undefined) {
            setSpanduk('Hash draf belum terbaca. Muat ulang, lalu coba lagi.', 'galat', { label: 'Muat ulang', jalankan: () => void segarkan() });
            return;
        }
        const perluKonfirmasi = rencana.langkah.filter((l) => l.konfirmasiKolom);
        if (perluKonfirmasi.length > 0) {
            const lanjut = await dialog.tanya(akar, {
                judul: 'Kolom yang perlu konfirmasi',
                teks: 'Kolom di bawah ini ditandai perlu konfirmasi. Lanjutkan hanya bila kamu yakin nilainya benar.',
                daftar: perluKonfirmasi.map((l) => l.label),
                labelYa: 'Saya yakin, simpan',
                labelBatal: 'Batal',
                bahaya: true,
            });
            if (!lanjut || disposed || sibuk || versi === undefined || !bisaDisunting(versi)) {
                return;
            }
        }

        const id = versi.id;
        const alasan = inputAlasan.value.trim();
        const dikirim = new Map(edits);
        const hapusBilaSama = (kunci: string): void => {
            // A cell typed over while the request was in flight keeps the newer text.
            if (edits.get(kunci) === dikirim.get(kunci)) {
                edits.delete(kunci);
            }
        };
        sibuk = true;
        setSpanduk(undefined);
        gambar();
        const hasil = await kirimRencana(rencana.langkah, alasan, hash, (isi) => opsi.client.suntingSelAcuan(id, isi));
        if (disposed) {
            return;
        }
        const waktu = new Date().toLocaleTimeString('id-ID');
        for (const l of hasil.disimpan) {
            jejak.unshift({ waktu, label: l.label, teks: l.nilai === null ? '(kosong)' : String(l.nilai), alasan });
            hapusBilaSama(l.kunci);
        }
        jejak.splice(MAKS_JEJAK);
        for (const l of hasil.sudahSama) {
            hapusBilaSama(l.kunci);
        }
        for (const t of hasil.ditolak) {
            galatSel.set(t.langkah.kunci, t.pesan);
        }
        sibuk = false;
        // What was saved or already equal left `edits`; the sheet still shows it typed, so it is drawn again from the data.
        perluBangunUlang = true;
        if (hasil.berhenti !== undefined && opsi.tanganiKedaluwarsa(hasil.berhenti.error)) {
            return;
        }
        const ringkas = ringkasHasilKirim(hasil);
        const salah = hasil.berhenti !== undefined || hasil.ditolak.length > 0;
        if (hasil.berhenti?.penjelasan.muatUlang === true) {
            // The draft is not what the screen shows. Reload only when the user asks, so typed values are not replaced unseen.
            setSpanduk(ringkas, 'galat', { label: 'Muat ulang', jalankan: () => void segarkan() });
            gambar();
            return;
        }
        if (hasil.disimpan.length > 0 || hasil.berhenti !== undefined) {
            await segarkan();
            if (!disposed) {
                segarkanBadan();
            }
        }
        if (!disposed && tertanam && !salah && versi !== undefined && versi.status === 'draf') {
            await terapkanLangsung(alasan);
            return;
        }
        if (!disposed) {
            setSpanduk(ringkas, salah ? 'galat' : 'ok');
            gambar();
        }
    }

    /**
     * Embedded mode, after the cells are in the draft: simulate, show what would change, and on a yes put the draft in
     * force with the same reason. Declining leaves the saved draft, which the next Simpan picks up.
     */
    async function terapkanLangsung(alasan: string): Promise<void> {
        if (paket === undefined || versi === undefined || !bisaDisunting(versi)) {
            return;
        }
        const kode = paket.kode;
        const id = versi.id;
        const nomor = versi.nomor;
        sibuk = true;
        setSpanduk('Menghitung dampak ke sesi dan sertifikat...', 'ok');
        gambar();
        let ringkasan;
        try {
            ringkasan = await opsi.client.simulasiAcuan(id);
        } catch (error) {
            sibuk = false;
            if (!disposed) {
                gagal(error, 'Simulasi gagal.');
                gambar();
            }
            return;
        }
        sibuk = false;
        if (disposed) {
            return;
        }
        setSpanduk(undefined);
        gambar();
        const wajib = ringkasan.wajib_diakui;
        const ya = await dialog.tanya(akar, {
            judul: `Terapkan v${nomor} sekarang?`,
            teks: `${teksDampakSimulasi(ringkasan)} Sesudah diterapkan, versi ini langsung berlaku. Alasan: ${alasan}`,
            daftar: wajib.map((w) => `Saya mengakui: ${labelButirDiakui(w)}`),
            labelYa: 'Terapkan sekarang',
            labelBatal: 'Belum',
            bahaya: wajib.length > 0,
        });
        if (!ya || disposed) {
            if (!disposed) {
                setSpanduk(`Perubahan tersimpan di draf v${nomor}, belum berlaku. Tekan Simpan lagi untuk menerapkannya.`, 'ok');
            }
            return;
        }
        if (ringkasan.id === null) {
            setSpanduk('Simulasi tidak mengembalikan nomor. Coba lagi.');
            return;
        }
        const pengakuan = Object.fromEntries(wajib.map((w) => [w, alasan]));
        sibuk = true;
        gambar();
        try {
            const hasil = await opsi.client.simpanLangsungAcuan(id, wajib.length > 0 ? { simulasi_id: ringkasan.id, alasan, pengakuan } : { simulasi_id: ringkasan.id, alasan });
            sibuk = false;
            if (disposed) {
                return;
            }
            inputAlasan.value = '';
            edits.clear();
            galatSel = new Map();
            await muatPaket(kode);
            if (!disposed) {
                setSpanduk(`Versi ${hasil.nomor === null ? '' : `v${hasil.nomor} `}berlaku sekarang.`, 'ok');
                opsi.onBerlaku?.();
            }
        } catch (error) {
            sibuk = false;
            if (!disposed && !opsi.tanganiKedaluwarsa(error)) {
                setSpanduk(pesanSimpanLangsung(error) ?? `Gagal menerapkan. ${pesanGalatAkun(error)}`);
                gambar();
            }
        }
    }

    async function bukaRiwayat(kunci: string): Promise<void> {
        const lembarTerbaca = lembarSkema();
        if (versi === undefined || lembarTerbaca === undefined) {
            return;
        }
        let ketemu: { lembar: ILembarAcuan; kunciBaris: string; kolom: IKolomAcuan } | undefined;
        for (const b of lembarTerbaca.baris) {
            for (const k of lembarTerbaca.lembar.kolom) {
                if (kunciSel(lembarTerbaca.lembar.kode, b.kunci, k.kode) === kunci) {
                    ketemu = { lembar: lembarTerbaca.lembar, kunciBaris: b.kunci, kolom: k };
                }
            }
        }
        if (ketemu === undefined) {
            return;
        }
        panelSel = ketemu;
        gambarRiwayat('memuat');
        const sasaran = panelSel;
        try {
            const hasil = await opsi.client.riwayatSelAcuan(versi.id, sasaran.lembar.kode, sasaran.kunciBaris, sasaran.kolom.kode);
            if (panelSel === sasaran && !disposed) {
                gambarRiwayat(hasil);
            }
        } catch (error) {
            if (opsi.tanganiKedaluwarsa(error) || disposed) {
                return;
            }
            if (panelSel === sasaran) {
                gambarRiwayat(`Riwayat gagal dimuat. ${pesanGalatAkun(error)}`);
            }
        }
    }

    // ----- events -----

    pilihPaketEl.addEventListener('change', () => void pilihPaketBaru(pilihPaketEl.value));
    pilihVersiEl.addEventListener('change', () => void pilihVersiBaru(Number(pilihVersiEl.value)));
    muatUlang.addEventListener('click', () => {
        void (async () => {
            if (!(await tanyaBuangUbah())) {
                return;
            }
            edits.clear();
            galatSel = new Map();
            setSpanduk(undefined);
            await (paket === undefined ? muatDaftar() : Promise.all([muatDaftar(), segarkan()]));
        })();
    });
    tombolDraf.addEventListener('click', () => void buatDraf());
    tombolBuang.addEventListener('click', () => void buangDraf());
    tombolAjukan.addEventListener('click', () => void ajukanDraf());
    tombolSimpan.addEventListener('click', () => void simpan());
    tombolBatalUbah.addEventListener('click', () => {
        edits.clear();
        galatSel = new Map();
        galatLembar = new Map();
        rumusSel = new Set();
        setSpanduk(undefined);
        perluBangunUlang = true;
        gambarBadan(true);
        gambarBar();
    });
    tombolTabel.addEventListener('click', () => setModeTampil('tabel'));
    tombolLembar.addEventListener('click', () => setModeTampil('lembar'));
    tombolSpanduk.addEventListener('click', () => aksiSpanduk?.());
    badan.addEventListener('click', (e) => {
        const sasaran = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-riwayat]') : null;
        if (sasaran?.dataset.riwayat !== undefined) {
            void bukaRiwayat(sasaran.dataset.riwayat);
        }
    });
    inputAlasan.addEventListener('input', () => {
        galatAlasan.textContent = '';
    });

    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (!boleh()) {
                tahap = 'tertutup';
                paket = undefined;
                versi = undefined;
                terbaca = [];
                edits.clear();
            }
            gambar();
        },
        aktif() {
            if (tertanam) {
                // The package comes from outside; no list of packages is read.
                if (tahap === 'siap') {
                    gambarBadan();
                }
                return;
            }
            if (!sudahDimuat || tahap === 'gagal' || tahap === 'tertutup') {
                void muatDaftar();
            } else if (tahap === 'siap') {
                gambarBadan();
            }
        },
        setTema(gelap) {
            temaGelap = gelap;
            univer?.api.toggleDarkMode(gelap);
        },
        bukaPaket(kode) {
            return kode === null ? kosongkanPaket() : pilihPaketBaru(kode);
        },
        adaPerubahan() {
            sinkronSekarang();
            return edits.size > 0;
        },
        dispose() {
            disposed = true;
            urutan += 1;
            urutanLembar += 1;
            dialog.batalkanSemua();
            lepasUniver();
        },
    };
}
