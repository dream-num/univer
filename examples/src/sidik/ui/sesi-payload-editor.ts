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
import type { IPayloadSesi, ISesiDetail } from '../api/tipe';
import type { ISelPayload } from '../payload-pohon-logika';
import { pesanGalatAkun } from '../akun-logika';
import { button, el } from '../dom';
import { bagianPayload, MIN_ALASAN_PAYLOAD, susunSimpanPayload } from '../payload-pohon-logika';

export interface IEditorPayloadOpsi {
    client: Pick<IStudioClient, 'payloadSesi' | 'simpanPayloadSesi'>;
    sesi: ISesiDetail;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Called after a successful save with the sentence to show. */
    sesudahSimpan: (pesan: string) => void;
}

/** Editor of the whole worksheet of a session of any kind. Opens on demand; the server validates and recalculates. */
export function buatEditorPayload(opsi: IEditorPayloadOpsi): HTMLElement {
    const akar = el('div', 'sidik-payload');
    const buka = button('Sunting lembar penuh', 'sidik-tombol sidik-kecil-tombol');
    akar.append(el('p', 'sidik-teks2', 'Lembar alat ini punya banyak sensor atau tahap. Semua isiannya bisa disunting di sini, persis seperti yang dikirim aplikasi lab.'), buka);

    buka.addEventListener('click', () => {
        buka.disabled = true;
        void opsi.client.payloadSesi(opsi.sesi.id).then(
            (muatan) => {
                buka.remove();
                akar.append(isiEditor(muatan));
            },
            (error: unknown) => {
                buka.disabled = false;
                if (!opsi.tanganiKedaluwarsa(error)) {
                    tampilGalat(pesanGalatAkun(error));
                }
            }
        );
    });

    const galat = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    galat.setAttribute('role', 'alert');
    galat.hidden = true;
    akar.append(galat);
    function tampilGalat(teks: string): void {
        galat.hidden = teks === '';
        galat.textContent = teks;
    }

    function isiEditor(muatan: IPayloadSesi): HTMLElement {
        const wadah = el('div', 'sidik-payload-isi');
        const ketikan = new Map<string, { jalur: ISelPayload['jalur']; teks: string }>();
        const asli = new Map<string, string>();
        const kotak = new Map<string, HTMLInputElement | HTMLSelectElement>();
        const hitung = el('span', 'sidik-teks2', 'Belum ada yang diubah.');

        const tandai = (s: ISelPayload, k: HTMLInputElement | HTMLSelectElement): void => {
            ketikan.set(s.kunci, { jalur: s.jalur, teks: k.value });
            const beda = k.value !== (asli.get(s.kunci) ?? '');
            k.classList.toggle('sidik-sel-berubah', beda);
            let n = 0;
            for (const [kunci, v] of ketikan) {
                if (v.teks !== (asli.get(kunci) ?? '')) {
                    n += 1;
                }
            }
            hitung.textContent = n === 0 ? 'Belum ada yang diubah.' : `${n} isian diubah (disorot).`;
        };

        const buatKotak = (s: ISelPayload, label: string): HTMLInputElement | HTMLSelectElement => {
            asli.set(s.kunci, s.teks);
            let k: HTMLInputElement | HTMLSelectElement;
            if (s.jenis === 'bool') {
                const pilih = el('select');
                for (const v of ['true', 'false']) {
                    const o = el('option', undefined, v === 'true' ? 'ya' : 'tidak');
                    o.value = v;
                    pilih.append(o);
                }
                pilih.value = s.teks;
                k = pilih;
            } else {
                const teks = el('input');
                teks.type = 'text';
                teks.value = s.teks;
                if (s.jenis === 'angka') {
                    teks.inputMode = 'decimal';
                }
                k = teks;
            }
            k.setAttribute('aria-label', label);
            k.addEventListener('input', () => tandai(s, k));
            k.addEventListener('change', () => tandai(s, k));
            kotak.set(s.kunci, k);
            return k;
        };

        for (const bagian of bagianPayload(muatan.payload)) {
            const kartu = el('section', 'sidik-kartu');
            kartu.append(el('div', 'sidik-judul-kecil', bagian.judul));
            if (bagian.skalar.length > 0) {
                const daftar = el('div', 'sidik-payload-skalar');
                for (const s of bagian.skalar) {
                    const baris = el('label', 'sidik-payload-baris');
                    const nama = String(s.jalur[s.jalur.length - 1]);
                    baris.append(el('span', 'sidik-teks2', nama), buatKotak(s, nama));
                    daftar.append(baris);
                }
                kartu.append(daftar);
            }
            if (bagian.baris.length > 0) {
                const tabel = el('table', 'sidik-tabel');
                const kepala = el('thead');
                const tr = el('tr');
                for (const k of bagian.kolom) {
                    const th = el('th', undefined, k);
                    th.scope = 'col';
                    tr.append(th);
                }
                kepala.append(tr);
                const isi = el('tbody');
                for (const baris of bagian.baris) {
                    const r = el('tr');
                    baris.forEach((s, i) => {
                        const td = el('td');
                        if (s !== null) {
                            td.append(buatKotak(s, `${bagian.judul}, ${bagian.kolom[i]}`));
                        }
                        r.append(td);
                    });
                    isi.append(r);
                }
                tabel.append(kepala, isi);
                const bungkus = el('div', 'sidik-tabel-bungkus');
                bungkus.append(tabel);
                kartu.append(bungkus);
            }
            wadah.append(kartu);
        }

        const alasan = el('input');
        alasan.type = 'text';
        alasan.placeholder = `Alasan koreksi (wajib, minimal ${MIN_ALASAN_PAYLOAD} huruf)`;
        alasan.setAttribute('aria-label', 'Alasan koreksi');
        const simpan = button('Simpan koreksi', 'sidik-tombol sidik-kecil-tombol');
        const baris = el('div', 'sidik-kelola-kepala');
        baris.append(alasan, simpan, hitung);
        wadah.append(baris);

        simpan.addEventListener('click', () => {
            const hasil = susunSimpanPayload(muatan.payload, ketikan, alasan.value);
            if (hasil.pohon === undefined || hasil.alasan === undefined) {
                tampilGalat(hasil.galat ?? 'Isian belum lengkap.');
                return;
            }
            tampilGalat('');
            simpan.disabled = true;
            void opsi.client.simpanPayloadSesi(opsi.sesi.id, hasil.pohon, hasil.alasan).then(
                () => opsi.sesudahSimpan(`Koreksi disimpan (${hasil.berubah.length} isian). Nilai lama tercatat di jejak audit, hasil dihitung ulang.`),
                (error: unknown) => {
                    simpan.disabled = false;
                    if (!opsi.tanganiKedaluwarsa(error)) {
                        tampilGalat(pesanGalatAkun(error));
                    }
                }
            );
        });

        return wadah;
    }

    return akar;
}
