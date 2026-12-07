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
import type { IDaftarFitur } from '../api/tipe';
import type { IHalaman, StateMasuk } from './tipe';
import { bolehKelolaAkun, pesanGalatAkun, TEKS_AKUN_TERTUTUP } from '../akun-logika';
import { badge, button, el, icon } from '../dom';
import {
    adaPerubahan,
    nonaktifServer,
    periksaAlasanFitur,
    rencanaKirimFitur,
    selisihSaklar,
    TEKS_DAMPAK_FITUR,
    TEKS_INTI_FITUR,
    teksDampakPerubahan,
    teksHasilSimpanFitur,
    terapkanSaklar,
} from '../fitur-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export interface IFiturOpsi {
    client: Pick<IStudioClient, 'daftarFitur' | 'simpanFitur'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IFitur extends IHalaman {
    /** The screen was opened: read the switches from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_FITUR = 'Saklar fitur';
export const PENGANTAR_LAYAR_FITUR = `Mematikan fitur opsional lab tanpa deploy. ${TEKS_INTI_FITUR}`;
export const CATATAN_SAKLAR_FITUR = 'Saklar lab: Nyala berarti lab tidak mematikannya. Fitur ini bisa tetap mati dari sisi server; server tidak memberi tahu status efektifnya.';
const TEKS_MEMUAT = 'Memuat dari server...';
const FIELD_FORM = ['alasan', 'fitur_nonaktif'];

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada' | 'tertutup';

/** The "Saklar fitur" screen: one switch per optional feature, one reason, one Simpan that sends the whole list. */
export function createFitur(opsi: IFiturOpsi): IFitur {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola sidik-fitur');

    const kepala = el('div', 'sidik-kelola-kepala');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const simpan = button('Simpan', 'sidik-tombol sidik-kecil-tombol');
    kepala.append(el('div', 'sidik-judul-kecil', JUDUL_LAYAR_FITUR), status, muatUlang, simpan);

    const pengantar = el('p', 'sidik-pengantar', PENGANTAR_LAYAR_FITUR);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    spanduk.append(ikonSpanduk, teksSpanduk);

    const badan = el('div', 'sidik-kelola-badan');

    // The reason and the effect stay in the page between redraws, so what was typed is not lost when a row is switched.
    const kotakAlasan = el('div', 'sidik-fitur-alasan');
    const labelAlasan = el('label', 'sidik-kecil', 'Alasan perubahan (wajib, tercatat di audit)');
    const inputAlasan = el('textarea');
    inputAlasan.rows = 3;
    inputAlasan.id = 'sidik-fitur-alasan';
    inputAlasan.autocomplete = 'off';
    inputAlasan.setAttribute('aria-describedby', 'sidik-fitur-alasan-galat');
    labelAlasan.htmlFor = inputAlasan.id;
    const galatAlasan = el('div', 'sidik-isian-galat sidik-kecil');
    galatAlasan.id = 'sidik-fitur-alasan-galat';
    galatAlasan.setAttribute('role', 'alert');
    galatAlasan.hidden = true;
    const dampak = el('p', 'sidik-fitur-dampak');
    dampak.setAttribute('aria-live', 'polite');
    const catatan = el('p', 'sidik-kecil sidik-teks2', TEKS_DAMPAK_FITUR);
    kotakAlasan.append(dampak, labelAlasan, inputAlasan, galatAlasan, catatan);

    akar.append(kepala, pengantar, spanduk, badan, kotakAlasan);

    let state: StateMasuk | undefined;
    let tahap: Tahap = 'kosong';
    let data: IDaftarFitur | undefined;
    let nonaktifKini: string[] = [];
    let sibuk = false;
    let urutan = 0;
    let disposed = false;

    function boleh(): boolean {
        return bolehKelolaAkun(state?.izin);
    }

    function setSpanduk(teks: string | undefined, jenis: 'galat' | 'ok' = 'galat'): void {
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
        ikonSpanduk.replaceChildren(icon(jenis === 'ok' ? IKON.info : IKON.galat));
        teksSpanduk.textContent = teks ?? '';
    }

    function setGalatAlasan(teks: string | undefined): void {
        galatAlasan.hidden = teks === undefined || teks === '';
        galatAlasan.textContent = teks ?? '';
        inputAlasan.setAttribute('aria-invalid', galatAlasan.hidden ? 'false' : 'true');
    }

    function selisih() {
        return selisihSaklar(data === undefined ? [] : nonaktifServer(data), nonaktifKini);
    }

    function kotakKosong(ikonSvg: string, teks: string, gagal: boolean): HTMLElement {
        const kotak = el('div', gagal ? 'sidik-kosong sidik-kosong-galat' : 'sidik-kosong');
        kotak.append(icon(ikonSvg, 36), el('p', 'sidik-judul-besar', teks));
        return kotak;
    }

    function gambarTabel(daftar: IDaftarFitur): HTMLElement {
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel');
        const barisKepala = el('tr');
        for (const judul of ['Fitur', 'Saklar lab', 'Nyala']) {
            const th = el('th', undefined, judul);
            th.scope = 'col';
            barisKepala.append(th);
        }
        const kepalaTabel = el('thead');
        kepalaTabel.append(barisKepala);
        const isi = el('tbody');
        for (const f of daftar.fitur) {
            const baris = el('tr');
            const nama = el('td');
            nama.append(el('strong', undefined, f.label), el('div', 'sidik-kecil sidik-teks2', f.deskripsi));
            const statusSel = el('td');
            statusSel.append(f.aktif ? badge('Nyala', 'lulus') : badge('Mati', 'redup'));
            const saklar = el('td');
            const kotak = el('input');
            kotak.type = 'checkbox';
            kotak.checked = !nonaktifKini.includes(f.kode);
            kotak.disabled = sibuk;
            kotak.setAttribute('aria-label', `${f.label}: nyala`);
            kotak.addEventListener('change', () => {
                nonaktifKini = terapkanSaklar(daftar.fitur, nonaktifKini, f.kode, kotak.checked);
                setSpanduk(undefined);
                gambar();
            });
            saklar.append(kotak);
            baris.append(nama, statusSel, saklar);
            isi.append(baris);
        }
        tabel.append(kepalaTabel, isi);
        bungkus.append(tabel);
        return bungkus;
    }

    function gambar(): void {
        const izin = boleh();
        const ada = tahap === 'ada' && data !== undefined && data.fitur.length > 0;
        pengantar.hidden = !izin;
        muatUlang.hidden = !izin;
        muatUlang.disabled = sibuk;
        const beda = selisih();
        simpan.hidden = !izin;
        simpan.disabled = !izin || sibuk || !ada || !adaPerubahan(beda);
        kotakAlasan.hidden = !izin || !ada;
        inputAlasan.disabled = sibuk;
        status.textContent = sibuk ? TEKS_MEMUAT : '';
        dampak.textContent = ada && adaPerubahan(beda) && data !== undefined
            ? teksDampakPerubahan(data.fitur, beda)
            : 'Belum ada saklar yang diubah.';

        if (tahap === 'tertutup' || !izin) {
            badan.replaceChildren(kotakKosong(IKON.kunci, TEKS_AKUN_TERTUTUP, false));
        } else if (tahap === 'gagal') {
            const kotak = kotakKosong(IKON.awanMati, 'Saklar fitur gagal dimuat.', true);
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => void muat());
            kotak.append(ulang);
            badan.replaceChildren(kotak);
        } else if (tahap === 'memuat' && data === undefined) {
            const kartu = el('section', 'sidik-kartu');
            for (let i = 0; i < 2; i += 1) {
                const satu = el('div', 'sidik-baris');
                const garis = el('div', 'sidik-kerangka');
                garis.style.width = '45%';
                satu.append(garis);
                kartu.append(satu);
            }
            badan.replaceChildren(kartu);
        } else if (data !== undefined && data.fitur.length === 0) {
            badan.replaceChildren(kotakKosong(IKON.sakelar, 'Server tidak menyediakan saklar fitur.', false));
        } else if (data !== undefined) {
            badan.replaceChildren(gambarTabel(data), el('p', 'sidik-kecil sidik-teks2 sidik-fitur-catatan', CATATAN_SAKLAR_FITUR));
        }
    }

    async function muat(): Promise<void> {
        if (disposed) {
            return;
        }
        if (!boleh()) {
            tahap = 'tertutup';
            gambar();
            return;
        }
        urutan += 1;
        const saya = urutan;
        sibuk = true;
        if (data === undefined) {
            tahap = 'memuat';
        }
        gambar();
        try {
            const baru = await opsi.client.daftarFitur();
            if (saya !== urutan || disposed) {
                return;
            }
            data = baru;
            nonaktifKini = nonaktifServer(baru);
            tahap = 'ada';
        } catch (error) {
            if (saya !== urutan || disposed) {
                return;
            }
            if (opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            setSpanduk(`Saklar fitur gagal dimuat. ${pesanGalatAkun(error)}`);
            tahap = data === undefined ? 'gagal' : 'ada';
        }
        sibuk = false;
        gambar();
    }

    async function kirim(): Promise<void> {
        if (sibuk || disposed || data === undefined) {
            return;
        }
        setSpanduk(undefined);
        const rencana = rencanaKirimFitur({
            fitur: data.fitur,
            nonaktifAwal: nonaktifServer(data),
            nonaktifKini,
            alasan: inputAlasan.value,
        });
        if (rencana.jenis === 'tanpa_perubahan') {
            setSpanduk('Tidak ada perubahan untuk dikirim.');
            return;
        }
        if (rencana.jenis === 'galat') {
            setGalatAlasan(rencana.galatAlasan);
            inputAlasan.focus();
            return;
        }
        setGalatAlasan(undefined);
        if (rencana.perluKonfirmasi) {
            const ya = await dialog.tanya(akar, {
                judul: 'Matikan fitur untuk semua pengguna lab?',
                teks: 'Fitur yang dimatikan langsung berhenti bekerja untuk semua pengguna lab ini, di semua perangkat, sampai dinyalakan lagi. Alasan Anda dicatat di audit.',
                daftar: data.fitur.filter((f) => rencana.selisih.dimatikan.includes(f.kode)).map((f) => f.label),
                labelYa: 'Matikan fitur',
                labelBatal: 'Batal',
                bahaya: true,
            });
            if (!ya || disposed) {
                return;
            }
        }
        const fiturSebelum = data.fitur;
        sibuk = true;
        gambar();
        let berhasil = false;
        const hasil = await cobaKirim(async () => {
            const jawaban = await opsi.client.simpanFitur(rencana.isi);
            berhasil = true;
            if (!disposed) {
                data = jawaban.daftar;
                nonaktifKini = nonaktifServer(jawaban.daftar);
                inputAlasan.value = '';
                setSpanduk(teksHasilSimpanFitur(fiturSebelum, jawaban), 'ok');
            }
        }, opsi.tanganiKedaluwarsa, FIELD_FORM);
        if (disposed) {
            return;
        }
        if (!berhasil && hasil !== undefined) {
            if (hasil.galat?.alasan !== undefined) {
                setGalatAlasan(hasil.galat.alasan);
            }
            const lain = Object.entries(hasil.galat ?? {}).filter(([k]) => k !== 'alasan').map(([, m]) => m);
            const pesan = [...lain, ...(hasil.pesan === undefined ? [] : [hasil.pesan])].join(' ');
            if (pesan !== '') {
                setSpanduk(pesan);
            }
        }
        sibuk = false;
        gambar();
    }

    inputAlasan.addEventListener('input', () => {
        if (!galatAlasan.hidden && periksaAlasanFitur(inputAlasan.value).alasan !== undefined) {
            setGalatAlasan(undefined);
        }
    });
    muatUlang.addEventListener('click', () => {
        setSpanduk(undefined);
        setGalatAlasan(undefined);
        void muat();
    });
    simpan.addEventListener('click', () => void kirim());
    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (!boleh()) {
                tahap = 'tertutup';
                data = undefined;
                nonaktifKini = [];
            }
            gambar();
        },
        aktif() {
            void muat();
        },
        dispose() {
            disposed = true;
            urutan += 1;
            dialog.batalkanSemua();
        },
    };
}
