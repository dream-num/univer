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
import type { IRumus, IVersiRumus } from '../api/setelan';
import type { KunciBagian } from '../bagian';
import type { IHalaman, StateMasuk } from './tipe';
import { bolehKelolaAkun, pesanGalatAkun, TEKS_AKUN_TERTUTUP } from '../akun-logika';
import { badge, button, el, icon } from '../dom';
import { labelStatusRumus, periksaAlasan, periksaParameter, periksaTanggal, TEKS_RUMUS_PENGANTAR, TEKS_RUMUS_TIDAK_MENGUBAH_HASIL } from '../setelan-logika';
import { IKON } from './ikon';

export interface IRumusOpsi {
    client: Pick<
        IStudioClient,
        'daftarRumus' | 'versiRumus' | 'buatVersiRumus' | 'simulasiVersiRumus' | 'setujuiVersiRumus' | 'pulihkanVersiRumus' | 'arsipkanVersiRumus'
    >;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Opens another menu of Studio (the notice at the top links to the menus that really change results). */
    onBuka?: (kunci: KunciBagian) => void;
}

export interface IRumusLayar extends IHalaman {
    /** The screen was opened: read the formulas from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_RUMUS = 'Rumus';

const NADA: Readonly<Record<string, 'lulus' | 'aksen' | 'redup'>> = { aktif: 'lulus', draft: 'aksen', arsip: 'redup' };

/** The "Rumus" screen: formulas, their versions, a new draft, simulate, approve, archive, roll back. */
export function createRumus(opsi: IRumusOpsi): IRumusLayar {
    const akar = el('div', 'sidik-kelola sidik-fitur');
    const kepala = el('div', 'sidik-kelola-kepala');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    kepala.append(el('div', 'sidik-judul-kecil', JUDUL_LAYAR_RUMUS), status, muatUlang);
    const pemberitahuan = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    pemberitahuan.setAttribute('role', 'note');
    pemberitahuan.append(el('p', undefined, TEKS_RUMUS_TIDAK_MENGUBAH_HASIL));
    const tautan = el('div');
    for (const [kunci, label] of [['kelolaData', 'Method switch (Kelola Data)'], ['standarAlat', 'Data Acuan'], ['kelolaKemampuan', 'Kemampuan (CMC)'], ['workbookAlat', 'Workbook alat']] as const) {
        const b = button(label, 'sidik-tombol-garis sidik-kecil-tombol');
        b.addEventListener('click', () => opsi.onBuka?.(kunci));
        tautan.append(b);
    }
    pemberitahuan.append(tautan);
    const pengantar = el('p', 'sidik-pengantar', TEKS_RUMUS_PENGANTAR);

    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const badan = el('div', 'sidik-kelola-badan');
    const rincian = el('div', 'sidik-kelola-badan');

    const form = el('div', 'sidik-fitur-alasan');
    const inputTanggal = el('input');
    inputTanggal.type = 'text';
    inputTanggal.placeholder = 'Berlaku dari (TTTT-BB-HH)';
    inputTanggal.autocomplete = 'off';
    const inputParameter = el('textarea');
    inputParameter.rows = 3;
    inputParameter.placeholder = 'Parameter (JSON, boleh kosong)';
    const inputCatatan = el('input');
    inputCatatan.type = 'text';
    inputCatatan.placeholder = 'Catatan (boleh kosong)';
    const inputAlasan = el('textarea');
    inputAlasan.rows = 2;
    inputAlasan.placeholder = 'Alasan (wajib, tercatat di audit)';
    const buat = button('Simpan versi baru', 'sidik-tombol sidik-kecil-tombol');
    const info = el('p', 'sidik-kecil sidik-teks2', 'Tanggal dipakai untuk versi baru dan untuk "Pulihkan".');
    form.append(inputTanggal, inputParameter, inputCatatan, inputAlasan, buat, info);

    akar.append(kepala, pemberitahuan, pengantar, spanduk, badan, rincian, form);

    let state: StateMasuk | undefined;
    let daftar: IRumus[] = [];
    let terpilih: IRumus | undefined;
    let versi: IVersiRumus[] = [];
    let sibuk = false;
    let disposed = false;

    const boleh = (): boolean => bolehKelolaAkun(state?.izin);

    function lapor(teks: string | undefined, ok = false): void {
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', ok);
        spanduk.setAttribute('role', ok ? 'status' : 'alert');
        spanduk.textContent = teks ?? '';
    }

    function alasan(): string | undefined {
        const h = periksaAlasan(inputAlasan.value);
        if (h.alasan === undefined) {
            lapor(h.galat);
            inputAlasan.focus();
        }
        return h.alasan;
    }

    async function jalankan(kerja: () => Promise<string>): Promise<void> {
        if (sibuk || disposed) {
            return;
        }
        sibuk = true;
        status.textContent = 'Memproses...';
        try {
            lapor(await kerja(), true);
            await muatVersi();
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error) && !disposed) {
                lapor(pesanGalatAkun(error));
            }
        }
        sibuk = false;
        status.textContent = '';
        gambar();
    }

    function tombol(label: string, kerja: () => void, bahaya = false): HTMLButtonElement {
        const b = button(label, bahaya ? 'sidik-tombol-garis sidik-kecil-tombol sidik-bahaya' : 'sidik-tombol-garis sidik-kecil-tombol');
        b.disabled = sibuk;
        b.addEventListener('click', kerja);
        return b;
    }

    function aksiVersi(v: IVersiRumus): HTMLElement {
        const sel = el('td');
        if (v.status === 'draft') {
            sel.append(
                tombol('Simulasi', () => void jalankan(async () => {
                    const s = await opsi.client.simulasiVersiRumus(v.id);
                    const bagian = [s.dapat_disetujui ? 'Bisa disetujui.' : `Belum bisa disetujui. ${s.pesan ?? ''}`];
                    if (s.ditutup_pada !== null) {
                        bagian.push(`Versi yang berlaku ditutup ${s.ditutup_pada}.`);
                    }
                    bagian.push(s.catatan);
                    return bagian.join(' ');
                })),
                tombol('Setujui', () => {
                    const a = alasan();
                    if (a !== undefined) {
                        void jalankan(async () => {
                            await opsi.client.setujuiVersiRumus(v.id, a);
                            return `Versi ${v.nomor_versi} aktif.`;
                        });
                    }
                }),
                tombol('Arsipkan', () => {
                    const a = alasan();
                    if (a !== undefined) {
                        void jalankan(async () => {
                            await opsi.client.arsipkanVersiRumus(v.id, a);
                            return `Versi ${v.nomor_versi} diarsipkan.`;
                        });
                    }
                }, true)
            );
        } else {
            sel.append(tombol('Pulihkan', () => {
                const t = periksaTanggal(inputTanggal.value);
                const a = alasan();
                if (t.tanggal === undefined) {
                    lapor(t.galat);
                } else if (a !== undefined) {
                    void jalankan(async () => {
                        const baru = await opsi.client.pulihkanVersiRumus(v.id, t.tanggal as string, a);
                        return `Draft versi ${baru.nomor_versi} dibuat dari versi ${v.nomor_versi}. Setujui untuk mengaktifkan.`;
                    });
                }
            }));
        }
        return sel;
    }

    function gambarDaftar(): HTMLElement {
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel');
        const kop = el('tr');
        for (const j of ['Rumus', 'Versi berlaku', 'Jumlah versi', '']) {
            kop.append(el('th', undefined, j));
        }
        const th = el('thead');
        th.append(kop);
        const isi = el('tbody');
        for (const r of daftar) {
            const tr = el('tr');
            const nama = el('td');
            nama.append(el('strong', undefined, r.nama), el('div', 'sidik-kecil sidik-teks2', r.kode));
            const berlaku = el('td', undefined, r.versi_berlaku === null ? '-' : `Versi ${r.versi_berlaku.nomor_versi}`);
            const pilih = el('td');
            pilih.append(tombol(terpilih?.id === r.id ? 'Dipilih' : 'Buka', () => {
                terpilih = r;
                lapor(undefined);
                void muatVersi().then(gambar);
            }));
            tr.append(nama, berlaku, el('td', undefined, String(r.jumlah_versi)), pilih);
            isi.append(tr);
        }
        tabel.append(th, isi);
        bungkus.append(tabel);
        return bungkus;
    }

    function gambarVersi(): HTMLElement {
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel');
        const kop = el('tr');
        for (const j of ['Versi', 'Status', 'Berlaku', 'Catatan', '']) {
            kop.append(el('th', undefined, j));
        }
        const th = el('thead');
        th.append(kop);
        const isi = el('tbody');
        for (const v of versi) {
            const tr = el('tr');
            const st = el('td');
            st.append(badge(labelStatusRumus(v.status), NADA[v.status] ?? 'netral'));
            tr.append(
                el('td', undefined, String(v.nomor_versi)),
                st,
                el('td', undefined, `${v.berlaku_dari ?? '?'} s/d ${v.berlaku_sampai ?? 'sekarang'}`),
                el('td', 'sidik-kecil', v.catatan ?? ''),
                aksiVersi(v)
            );
            isi.append(tr);
        }
        tabel.append(th, isi);
        bungkus.append(el('div', 'sidik-judul-kecil', `Versi: ${terpilih?.nama ?? ''}`), tabel);
        return bungkus;
    }

    function gambar(): void {
        const izin = boleh();
        pengantar.hidden = !izin;
        muatUlang.hidden = !izin;
        muatUlang.disabled = sibuk;
        form.hidden = !izin || terpilih === undefined;
        buat.disabled = sibuk;
        if (!izin) {
            badan.replaceChildren(el('p', 'sidik-kosong', TEKS_AKUN_TERTUTUP));
            rincian.replaceChildren();
            return;
        }
        badan.replaceChildren(daftar.length === 0 ? el('p', 'sidik-kosong', 'Belum ada rumus.') : gambarDaftar());
        rincian.replaceChildren(...(terpilih === undefined ? [] : [gambarVersi()]));
    }

    async function muatVersi(): Promise<void> {
        if (terpilih === undefined) {
            return;
        }
        versi = await opsi.client.versiRumus(terpilih.id);
        daftar = await opsi.client.daftarRumus();
        terpilih = daftar.find((r) => r.id === terpilih?.id) ?? terpilih;
    }

    async function muat(): Promise<void> {
        if (disposed || !boleh()) {
            gambar();
            return;
        }
        sibuk = true;
        status.textContent = 'Memuat dari server...';
        gambar();
        try {
            daftar = await opsi.client.daftarRumus();
            if (terpilih !== undefined) {
                await muatVersi();
            }
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error) && !disposed) {
                lapor(`Rumus gagal dimuat. ${pesanGalatAkun(error)}`);
            }
        }
        sibuk = false;
        status.textContent = '';
        gambar();
    }

    buat.addEventListener('click', () => {
        const t = periksaTanggal(inputTanggal.value);
        const p = periksaParameter(inputParameter.value);
        const a = alasan();
        if (terpilih === undefined) {
            return;
        }
        if (t.tanggal === undefined || p.galat !== undefined) {
            lapor(t.galat ?? p.galat);
            return;
        }
        if (a === undefined) {
            return;
        }
        const rumus = terpilih;
        const tanggal = t.tanggal;
        void jalankan(async () => {
            const baru = await opsi.client.buatVersiRumus(rumus.id, {
                berlaku_dari: tanggal,
                ...(p.parameter === undefined ? {} : { parameter: p.parameter }),
                ...(inputCatatan.value.trim() === '' ? {} : { catatan: inputCatatan.value.trim() }),
                alasan: a,
                langsung_aktif: true,
            });
            return `Versi ${baru.nomor_versi} tersimpan dan aktif.`;
        });
    });
    muatUlang.addEventListener('click', () => {
        lapor(undefined);
        void muat();
    });
    gambar();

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
