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

import type { HasilImpor, ImporBerhasil } from '@sidik/xlsx-import';
import { button, el, icon } from '../dom';
import { IKON } from './ikon';
import { pasangSeret } from './seret';

/** What a tab needs to know about one opened workbook. */
export interface ITabPanggung {
    key: string;
    nama: string;
    status: HasilImpor['status'];
}

export type OverlayPanggung = { kind: 'none' } | { kind: 'pesan'; judul: string; teks: string };

export interface IPanggungOpsi {
    /** Back to the list of masters. */
    onKembali: () => void;
    onPilih: (key: string) => void;
    onTutup: (key: string) => void;
    /** Files dropped on the sheet. */
    onBerkas: (berkas: File[]) => void;
    /** The "Unduh .xlsx" button: the shell reads the open workbook and downloads it. */
    onUnduh?: () => void;
    /** The "Simpan versi" button: saves the open active master as a new version. */
    onSimpan?: () => void;
    /** The "Buka proteksi" button (super admin): removes the protection of the sheets that came from the file. */
    onBukaProteksi?: () => void;
}

export interface IPanggung {
    readonly el: HTMLElement;
    /** Empty element that Univer mounts into. The stage never touches its children. */
    readonly sheetHost: HTMLElement;
    /** Where the "Telusuri sel" panel goes (it needs `position: relative` and a size), the tab bar for its button, and the node its button sits before. */
    readonly badan: HTMLElement;
    readonly bilah: HTMLElement;
    readonly tombolSebelum: HTMLElement;
    setTabs: (tabs: ITabPanggung[], aktif: string | undefined) => void;
    setRingkasan: (hasil: HasilImpor | undefined, dariServer: boolean) => void;
    /** A persistent note under the tab bar (features of the file that Studio does not show, macros). Empty list hides it. */
    setCatatan: (baris: string[]) => void;
    setOverlay: (overlay: OverlayPanggung) => void;
    /** A busy line at the right of the tab bar. Pass undefined to clear it. */
    setStatus: (teks: string | undefined) => void;
    /** Shows the banner for an old version, which is read-only. */
    setRiwayat: (tampil: boolean) => void;
    /** Shows "Baca saja" next to the tabs. */
    setBacaSaja: (bacaSaja: boolean) => void;
    /** Shows the "Simpan versi" button (an active master from the server that can be edited). */
    setBisaSimpan: (bisa: boolean) => void;
    /** Shows "Buka proteksi" (the open workbook has protected sheets and the account is a super admin). */
    setBisaBukaProteksi: (bisa: boolean) => void;
    dispose: () => void;
}

export const TEKS_BANNER_RIWAYAT = 'Versi lama';
export const TEKS_BANNER_RIWAYAT_RINCI
    = 'Hanya dibaca. Untuk mengubah, buka versi yang aktif.';

const FORMAT_ANGKA = new Intl.NumberFormat('id-ID');

export function formatUkuran(byte: number): string {
    if (byte < 1024) {
        return `${FORMAT_ANGKA.format(byte)} B`;
    }
    if (byte < 1024 * 1024) {
        return `${FORMAT_ANGKA.format(Math.round(byte / 1024))} KB`;
    }
    return `${(byte / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** The sentence about formulas in the summary. A master from the server is never calculated by Studio. */
export function jelaskanHitungan(hasil: ImporBerhasil, dariServer: boolean): string {
    const { rumus, rumusTanpaCache } = hasil.ringkasan;
    if (rumus === 0) {
        return 'Tidak ada rumus di berkas ini.';
    }
    if (dariServer) {
        return rumusTanpaCache === 0
            ? 'Nilai rumus dihitung oleh server dan ditampilkan apa adanya.'
            : `${FORMAT_ANGKA.format(rumusTanpaCache)} rumus belum punya hasil tersimpan di server, jadi selnya tampil kosong. Studio tidak menghitung ulang.`;
    }
    if (hasil.modeHitung === 'NO_CALCULATION') {
        return 'Semua rumus punya hasil tersimpan dari Excel. Nilai ditampilkan apa adanya; saat sel diubah, rumus yang bergantung dihitung ulang.';
    }
    return `${FORMAT_ANGKA.format(rumusTanpaCache)} rumus belum punya hasil tersimpan. Hasilnya dihitung oleh mesin Univer saat dibuka dan bisa berbeda dari Excel.`;
}

function barisStat(label: string, nilai: number): HTMLElement {
    const baris = el('div', 'sidik-stat');
    baris.append(el('dt', undefined, label), el('dd', undefined, FORMAT_ANGKA.format(nilai)));
    return baris;
}

function daftarFitur(item: Array<{ label: string; jumlah: number }>): HTMLElement {
    const daftar = el('ul', 'sidik-feature-list');
    for (const satu of item) {
        const li = el('li');
        li.append(el('span', undefined, satu.label), el('b', undefined, FORMAT_ANGKA.format(satu.jumlah)));
        daftar.append(li);
    }
    return daftar;
}

function seksi(judul: string, nada: 'ok' | 'warn' | 'note', isi: HTMLElement): HTMLElement {
    const kotak = el('section', `sidik-section sidik-section-${nada}`);
    kotak.append(el('h3', undefined, judul), isi);
    return kotak;
}

/** Fills the summary panel with what the import read and what it left out. */
export function gambarRingkasan(wadah: HTMLElement, hasil: HasilImpor | undefined, dariServer: boolean): void {
    wadah.replaceChildren();
    if (hasil === undefined) {
        wadah.append(el('p', 'sidik-muted', 'Belum ada workbook yang dibuka.'));
        return;
    }

    wadah.append(el('h2', 'sidik-file-name', hasil.nama), el('p', 'sidik-muted', formatUkuran(hasil.ukuran)));

    if (hasil.status !== 'ok') {
        const judul = hasil.status === 'ditolak' ? 'Tidak dibuka' : 'Gagal dibaca';
        wadah.append(seksi(judul, 'warn', el('p', undefined, hasil.pesan)));
        return;
    }

    const { ringkasan } = hasil;
    const stat = el('dl', 'sidik-stats');
    stat.append(
        barisStat('Lembar', ringkasan.jumlahLembar),
        barisStat('Lembar tersembunyi', ringkasan.lembarTersembunyi),
        barisStat('Sel terisi', ringkasan.selTerisi),
        barisStat('Rumus', ringkasan.rumus),
        barisStat('Rumus array', ringkasan.rumusArray),
        barisStat('Sel digabung', ringkasan.merge),
        barisStat('Nama sel', ringkasan.namaTerdefinisi)
    );
    wadah.append(seksi('Isi yang terbaca', 'ok', stat));
    if (ringkasan.tampil !== undefined && ringkasan.tampil.length > 0) {
        wadah.append(seksi('Tampil seperti di Excel', 'ok', daftarFitur(ringkasan.tampil)));
    }
    wadah.append(seksi('Nilai rumus', 'note', el('p', undefined, jelaskanHitungan(hasil, dariServer))));

    if (ringkasan.tidakTerbawa.length > 0) {
        wadah.append(seksi(dariServer ? 'Tidak terbawa' : 'Belum tampil di Studio (tetap ikut saat diunduh)', 'warn', daftarFitur(ringkasan.tidakTerbawa)));
    }
    if (ringkasan.disederhanakan.length > 0) {
        wadah.append(seksi('Tampil lebih sederhana', 'note', daftarFitur(ringkasan.disederhanakan)));
    }

    wadah.append(
        el(
            'p',
            'sidik-muted sidik-footnote',
            'Ringkasan ini dibuat otomatis oleh kode, tanpa model bahasa. Hanya fitur yang dikenali kode impor yang dicantumkan; sisanya belum diperiksa.'
        )
    );
}

const NAMA_PENDEK: Record<string, string> = {
    kondisional: 'format bersyarat',
    validasi: 'validasi data',
    gambar: 'gambar',
    objek: 'objek gambar',
    batas: 'fitur tampilan yang melewati batas pengaman',
    grafik: 'grafik',
    proteksi: 'proteksi lembar',
    'nama-dilewati': 'sebagian nama terdefinisi',
    'tautan-luar': 'tautan buku kerja lain',
    'tautan-luar-tersisa': 'rumus tautan luar',
    pivot: 'tabel pivot',
    kontrol: 'kontrol formulir',
    catatan: 'catatan sel',
    tabel: 'tabel Excel',
    filter: 'filter otomatis',
    cetak: 'area cetak',
    tautan: 'hyperlink tertentu',
};

/** Names for the note when the import already draws the main part of a feature, so only the rest is missing. */
const NAMA_PENDEK_SEBAGIAN: Record<string, string> = {
    kondisional: 'sebagian aturan format bersyarat',
    validasi: 'sebagian validasi data',
    gambar: 'gambar berformat tak didukung',
    catatan: 'sebagian catatan sel',
    objek: 'bentuk dan kotak teks',
};

export const CATATAN_MAKRO = 'Berkas berisi makro; makro tidak dijalankan di Studio, tetap ikut saat diunduh.';

/** Short honest notes for a file opened through Impor: what Studio does not show, and macros. Nothing for a server master. */
export function catatanBerkas(hasil: HasilImpor | undefined, dariServer: boolean): string[] {
    if (hasil === undefined || hasil.status !== 'ok' || dariServer) {
        return [];
    }
    const out: string[] = [];
    if (hasil.ringkasan.tidakTerbawa.some((f) => f.kode === 'makro')) {
        out.push(CATATAN_MAKRO);
    }
    const nama = hasil.ringkasan.tidakTerbawa
        .filter((f) => f.kode !== 'makro')
        .map((f) => (hasil.ringkasan.tampil !== undefined ? NAMA_PENDEK_SEBAGIAN[f.kode] : undefined) ?? NAMA_PENDEK[f.kode] ?? f.label);
    if (nama.length > 0) {
        out.push(`Tidak tampil di Studio, tetap ikut saat diunduh: ${nama.join(', ')}.`);
    }
    return out;
}

function labelStatus(status: HasilImpor['status']): string {
    if (status === 'ok') {
        return '';
    }
    return status === 'ditolak' ? 'tidak dibuka' : 'gagal';
}

/**
 * The sheet area of Workbook Alat. It holds the one Univer sheet, a bar of tabs (one per opened workbook),
 * the banner for an old version and a summary panel. The page around it is drawn by the shell.
 */
export function createPanggung(opsi: IPanggungOpsi): IPanggung {
    const akar = el('div', 'sidik-panggung');

    const bilah = el('div', 'sidik-bilah-lembar');
    const kembali = el('button', 'sidik-tombol-ikon');
    kembali.type = 'button';
    kembali.title = 'Kembali ke daftar';
    kembali.setAttribute('aria-label', 'Kembali ke daftar');
    kembali.append(icon(IKON.kembali, 20));
    kembali.addEventListener('click', opsi.onKembali);

    const daftarTab = el('div', 'sidik-tabs');
    daftarTab.setAttribute('role', 'tablist');
    daftarTab.setAttribute('aria-label', 'Workbook yang dibuka');
    const status = el('span', 'sidik-status-lembar');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.hidden = true;
    const bacaSaja = el('span', 'sidik-badge sidik-badge-redup', 'Baca saja');
    bacaSaja.hidden = true;
    const tombolRingkasan = button('Ringkasan', 'sidik-tombol-teks sidik-kecil-tombol');
    tombolRingkasan.setAttribute('aria-pressed', 'false');
    const tombolUnduh = button('Unduh .xlsx', 'sidik-tombol-teks sidik-kecil-tombol');
    tombolUnduh.addEventListener('click', () => opsi.onUnduh?.());
    tombolUnduh.hidden = opsi.onUnduh === undefined;
    const tombolSimpan = button('Simpan versi', 'sidik-tombol sidik-kecil-tombol');
    tombolSimpan.addEventListener('click', () => opsi.onSimpan?.());
    tombolSimpan.hidden = true;
    const tombolProteksi = button('Buka proteksi', 'sidik-tombol-teks sidik-kecil-tombol');
    tombolProteksi.addEventListener('click', () => opsi.onBukaProteksi?.());
    tombolProteksi.hidden = true;
    bilah.append(kembali, daftarTab, status, bacaSaja, tombolProteksi, tombolSimpan, tombolUnduh, tombolRingkasan);

    const spanduk = el('div', 'sidik-spanduk-riwayat');
    spanduk.setAttribute('role', 'note');
    spanduk.hidden = true;
    spanduk.append(el('b', undefined, TEKS_BANNER_RIWAYAT), el('span', undefined, TEKS_BANNER_RIWAYAT_RINCI));

    const catatan = el('div', 'sidik-spanduk-riwayat');
    catatan.setAttribute('role', 'note');
    catatan.dataset.catatan = 'berkas';
    catatan.hidden = true;

    const badan = el('div', 'sidik-lembar-badan');
    const sheetHost = el('div', 'sidik-sheet');
    const overlay = el('div', 'sidik-overlay');
    overlay.hidden = true;
    const ringkasan = el('aside', 'sidik-ringkasan');
    ringkasan.setAttribute('aria-label', 'Ringkasan workbook');
    ringkasan.hidden = true;
    badan.append(sheetHost, overlay, ringkasan);

    const tirai = el('div', 'sidik-drop-veil', 'Lepas berkas di sini untuk mengimpor');
    tirai.hidden = true;
    akar.append(bilah, spanduk, catatan, badan, tirai);

    let ringkasanTerbuka = false;
    tombolRingkasan.addEventListener('click', () => {
        ringkasanTerbuka = !ringkasanTerbuka;
        ringkasan.hidden = !ringkasanTerbuka;
        tombolRingkasan.setAttribute('aria-pressed', String(ringkasanTerbuka));
    });

    const lepasSeret = pasangSeret(akar, {
        onBerkas: opsi.onBerkas,
        onAktif: (aktif) => {
            tirai.hidden = !aktif;
        },
    });

    return {
        el: akar,
        sheetHost,
        badan,
        bilah,
        tombolSebelum: tombolUnduh,
        setTabs(tab, aktif) {
            daftarTab.replaceChildren();
            for (const satu of tab) {
                const terpilih = satu.key === aktif;
                const item = el('div', 'sidik-tab');
                item.dataset.status = satu.status;
                item.setAttribute('aria-selected', String(terpilih));

                const pilih = el('button', 'sidik-tab-pilih');
                pilih.type = 'button';
                pilih.setAttribute('role', 'tab');
                pilih.setAttribute('aria-selected', String(terpilih));
                pilih.append(el('span', 'sidik-tab-nama', satu.nama));
                const label = labelStatus(satu.status);
                if (label !== '') {
                    pilih.append(el('span', 'sidik-badge sidik-badge-awas', label));
                }
                pilih.addEventListener('click', () => opsi.onPilih(satu.key));

                const tutup = el('button', 'sidik-tab-tutup', '×');
                tutup.type = 'button';
                tutup.setAttribute('aria-label', `Tutup ${satu.nama}`);
                tutup.addEventListener('click', () => opsi.onTutup(satu.key));

                item.append(pilih, tutup);
                daftarTab.append(item);
            }
        },
        setRingkasan(hasil, dariServer) {
            gambarRingkasan(ringkasan, hasil, dariServer);
            catatan.replaceChildren(...catatanBerkas(hasil, dariServer).map((b) => el('span', undefined, b)));
            catatan.hidden = catatan.childElementCount === 0;
        },
        setCatatan(baris) {
            catatan.replaceChildren(...baris.map((b) => el('span', undefined, b)));
            catatan.hidden = baris.length === 0;
        },
        setOverlay(berikut) {
            overlay.replaceChildren();
            overlay.hidden = berikut.kind === 'none';
            if (berikut.kind === 'pesan') {
                const isi = el('div', 'sidik-overlay-isi sidik-overlay-awas');
                isi.append(el('h2', undefined, berikut.judul), el('p', undefined, berikut.teks));
                overlay.append(isi);
            }
        },
        setStatus(teks) {
            status.hidden = teks === undefined;
            status.textContent = teks ?? '';
        },
        setRiwayat(tampil) {
            spanduk.hidden = !tampil;
        },
        setBacaSaja(nilai) {
            bacaSaja.hidden = !nilai;
        },
        setBisaSimpan(bisa) {
            tombolSimpan.hidden = !bisa;
        },
        setBisaBukaProteksi(bisa) {
            tombolProteksi.hidden = !bisa;
        },
        dispose() {
            lepasSeret();
        },
    };
}
