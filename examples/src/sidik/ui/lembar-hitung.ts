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
import type { IHalaman, StateMasuk } from './tipe';
import { pesanGalatAkun } from '../akun-logika';
import { bolehUbahData, labelStatusPenetapan } from '../data-grid';
import { badge, button, el, icon } from '../dom';
import {
    adaMenunggu,
    bedaDariMaster,
    daftarAlat,
    labelSetaraMaster,
    MASTER_SEBAGIAN,
    MASTER_YA,
    namaAlat,
    parameterAlat,
    penetapanBerlaku,
    periksaFormAjuan,
    pilihanBerlaku,
    pilihanMaster,
    riwayatPenetapan,
    saringAlat,
    tanggalBesok,
    workbookAlat,
} from '../lembar-hitung-logika';
import { jelaskanGalatPenetapan, STATUS_DISETUJUI, STATUS_DITARIK, tanggalHariIni } from '../penetapan-logika';
import { createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';

export interface ILembarHitungOpsi {
    client: Pick<IStudioClient, 'parameterMetode' | 'catatPenetapan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Opens the workbook of the instrument on the stage (Workbook Alat). */
    onBukaWorkbook: (id: number) => void;
    /** Jumps to the Pengesahan queue, where a new proposal waits. */
    onBukaPengesahan: () => void;
}

export interface ILembarHitung extends IHalaman {
    /** The screen was opened: read the registry from the server. */
    aktif: () => void;
}

export const JUDUL_LAYAR_LEMBAR_HITUNG = 'Lembar Hitung';
export const PENGANTAR_LEMBAR_HITUNG = 'Metode hitung tiap alat: pilihan yang berlaku sekarang, padanannya dengan workbook master Excel, buktinya, dan riwayat penetapannya. Pengajuan baru masuk antrean Pengesahan dan belum menggeser angka.';
const TEKS_MEMUAT = 'Memuat dari server...';

function nadaStatus(status: string): 'lulus' | 'awas' | 'redup' {
    if (status === STATUS_DISETUJUI) {
        return 'lulus';
    }
    return status === STATUS_DITARIK ? 'redup' : 'awas';
}

function nadaMaster(nilai: string): 'lulus' | 'info' | 'awas' {
    return nilai === MASTER_YA ? 'lulus' : nilai === MASTER_SEBAGIAN ? 'info' : 'awas';
}

/** The "Lembar Hitung" screen (stage S4): per instrument, the calculation method switches read from the server registry. */
export function createLembarHitung(opsi: ILembarHitungOpsi): ILembarHitung {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola sidik-lembar-hitung');

    const kepala = el('div', 'sidik-kelola-kepala');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    kepala.append(el('div', 'sidik-judul-kecil', JUDUL_LAYAR_LEMBAR_HITUNG), status, muatUlang);

    const pengantar = el('p', 'sidik-pengantar', PENGANTAR_LEMBAR_HITUNG);
    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const ikonSpanduk = el('span', 'sidik-kelola-spanduk-ikon');
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    const tautanSpanduk = button('Buka Pengesahan', 'sidik-tombol-garis sidik-kecil-tombol');
    tautanSpanduk.hidden = true;
    tautanSpanduk.addEventListener('click', () => opsi.onBukaPengesahan());
    spanduk.append(ikonSpanduk, teksSpanduk, tautanSpanduk);

    const badan = el('div', 'sidik-lembar-badan');
    const kolomAlat = el('nav', 'sidik-lembar-alat');
    kolomAlat.setAttribute('aria-label', 'Daftar alat');
    const cari = el('input', 'sidik-lembar-cari');
    cari.type = 'search';
    cari.placeholder = 'Cari alat';
    cari.setAttribute('aria-label', 'Cari alat');
    cari.autocomplete = 'off';
    const daftarEl = el('ul', 'sidik-lembar-daftar');
    kolomAlat.append(cari, daftarEl);
    const rincian = el('section', 'sidik-lembar-rincian');
    badan.append(kolomAlat, rincian);

    akar.append(kepala, pengantar, spanduk, badan);

    let state: StateMasuk | undefined;
    let data: IParameterMetode[] = [];
    let alatDipilih: string | null = null;
    let tahap: 'kosong' | 'memuat' | 'gagal' | 'ada' = 'kosong';
    let sibuk = false;
    let urutan = 0;
    let disposed = false;

    function setSpanduk(teks: string | undefined, jenis: 'galat' | 'ok' = 'galat', denganTautan = false): void {
        spanduk.hidden = teks === undefined || teks === '';
        spanduk.classList.toggle('sidik-spanduk-ok', jenis === 'ok');
        spanduk.setAttribute('role', jenis === 'ok' ? 'status' : 'alert');
        ikonSpanduk.replaceChildren(icon(jenis === 'ok' ? IKON.info : IKON.galat));
        teksSpanduk.textContent = teks ?? '';
        tautanSpanduk.hidden = !denganTautan;
    }

    function bisaUbah(): boolean {
        return bolehUbahData(state?.izin);
    }

    function gambarDaftar(): void {
        const semua = daftarAlat(data);
        const tampil = saringAlat(semua, cari.value);
        daftarEl.replaceChildren(
            ...tampil.map((a) => {
                const li = el('li');
                const tombol = button('', 'sidik-lembar-alat-tombol');
                tombol.dataset.alat = a.alat;
                tombol.setAttribute('aria-current', String(a.alat === alatDipilih));
                const nama = el('span', 'sidik-lembar-alat-nama');
                nama.append(el('strong', undefined, namaAlat(a.alat)), el('span', 'sidik-kecil sidik-teks2', `${a.jumlahParameter} parameter`));
                tombol.append(nama);
                if (a.jumlahMenunggu > 0) {
                    tombol.append(badge(`${a.jumlahMenunggu} menunggu`, 'awas'));
                } else if (a.jumlahBedaMaster > 0) {
                    tombol.append(badge(`${a.jumlahBedaMaster} beda master`, 'info'));
                }
                tombol.addEventListener('click', () => {
                    alatDipilih = a.alat;
                    gambar();
                });
                li.append(tombol);
                return li;
            })
        );
        if (tampil.length === 0 && tahap === 'ada') {
            daftarEl.replaceChildren(el('li', 'sidik-kecil sidik-teks2', 'Tidak ada alat yang cocok.'));
        }
    }

    async function ajukan(p: IParameterMetode): Promise<void> {
        if (sibuk || disposed) {
            return;
        }
        setSpanduk(undefined);
        let pesan = '';
        const ok = await dialog.isian(akar, {
            judul: `Ajukan penetapan: ${p.nama}`,
            pengantar: `${namaAlat(p.alat)} (${p.kunci}). Pengajuan masuk antrean Pengesahan sebagai "Menunggu TM" dan belum memengaruhi angka. Setelah disetujui, sesi BARU bertanggal kalibrasi pada atau sesudah tanggal mulai memakai pilihan ini.`,
            fields: [
                { nama: 'nilai', label: 'Pilihan', jenis: 'pilih', nilai: p.aktif_sekarang, wajib: true, pilihan: p.pilihan.map((x) => ({ nilai: x.kode, label: `${x.label} (${labelSetaraMaster(x.setara_master).toLowerCase()})` })) },
                { nama: 'berlaku_mulai', label: 'Berlaku mulai (TTTT-BB-HH)', jenis: 'teks', nilai: tanggalBesok(), wajib: true },
                { nama: 'catatan', label: 'Catatan / dasar keputusan (opsional)', jenis: 'teks' },
            ],
            labelKirim: 'Ajukan',
            kirim: async (nilai) => {
                const form = periksaFormAjuan(p, nilai);
                if (!form.ok) {
                    return { galat: form.galat };
                }
                try {
                    sibuk = true;
                    const hasil = await opsi.client.catatPenetapan(p.kunci, form.isi);
                    pesan = hasil.pesan === '' ? `Penetapan #${hasil.penetapan.nomor} dicatat, menunggu keputusan TM.` : hasil.pesan;
                    return undefined;
                } catch (error) {
                    if (opsi.tanganiKedaluwarsa(error)) {
                        return undefined;
                    }
                    const jelas = jelaskanGalatPenetapan(error);
                    const dikenal = Object.keys(jelas.perField).filter((f) => ['nilai', 'berlaku_mulai', 'catatan'].includes(f));
                    return dikenal.length > 0 && dikenal.length === Object.keys(jelas.perField).length ? { galat: jelas.perField } : { galat: {}, pesan: jelas.pesan };
                } finally {
                    sibuk = false;
                }
            },
        });
        if (!ok || disposed) {
            return;
        }
        await muat();
        if (!disposed) {
            setSpanduk(pesan, 'ok', true);
        }
    }

    function kartuParameter(p: IParameterMetode): HTMLElement {
        const kartu = el('article', 'sidik-kartu sidik-lembar-param');
        kartu.dataset.kunci = p.kunci;
        const judul = el('div', 'sidik-lembar-param-kepala');
        const nama = el('div');
        nama.append(el('strong', undefined, p.nama), el('div', 'sidik-kecil sidik-teks2', `${p.kunci}${p.butir_tm.length > 0 ? ` · butir TM ${p.butir_tm.join(', ')}` : ''}`));
        judul.append(nama, badge(p.lingkup === 'cetak' ? 'Hanya tanggal di sertifikat' : 'Menggeser angka', p.lingkup === 'cetak' ? 'redup' : 'aksen'));
        const berlaku = pilihanBerlaku(p);
        const master = pilihanMaster(p);
        const beda = bedaDariMaster(p);
        const hariIni = tanggalHariIni();
        const penetapan = penetapanBerlaku(p, hariIni);
        const ringkas = el('p', 'sidik-lembar-berlaku');
        ringkas.append(
            el('span', undefined, 'Berlaku sekarang: '),
            el('strong', undefined, berlaku?.label ?? p.aktif_sekarang),
            ' ',
            beda ? badge('Beda dari master', 'awas') : badge('Sama dengan master', 'lulus'),
            el('span', 'sidik-kecil sidik-teks2', penetapan === null ? ' · bawaan kode' : ` · penetapan #${penetapan.nomor} sejak ${penetapan.berlaku_mulai}`)
        );
        const tanya = el('p', 'sidik-kecil sidik-teks2', p.keterangan);

        const tabel = el('table', 'sidik-tabel sidik-lembar-pilihan');
        const kepalaTabel = el('thead');
        const baris = el('tr');
        for (const t of ['Pilihan', 'Terhadap master Excel', 'Bukti', '']) {
            baris.append(el('th', undefined, t));
        }
        kepalaTabel.append(baris);
        const isi = el('tbody');
        for (const x of p.pilihan) {
            const tr = el('tr');
            tr.dataset.pilihan = x.kode;
            const sel = el('td');
            sel.append(el('strong', undefined, x.label), el('div', 'sidik-kecil sidik-teks2', x.keterangan));
            const tanda = el('td', 'sidik-lembar-tanda');
            if (x.kode === p.aktif_sekarang) {
                tanda.append(badge('Berlaku', 'aksen'));
            }
            if (x.kode === p.bawaan) {
                tanda.append(badge('Bawaan kode', 'redup'));
            }
            if (master !== null && x.kode === master.kode) {
                tanda.append(badge('Opsi master', 'info'));
            }
            const padanan = el('td');
            padanan.append(badge(labelSetaraMaster(x.setara_master), nadaMaster(x.setara_master)));
            tr.append(sel, padanan, el('td', 'sidik-kecil', x.bukti_singkat), tanda);
            isi.append(tr);
        }
        tabel.append(kepalaTabel, isi);
        const bungkusTabel = el('div', 'sidik-tabel-bungkus');
        bungkusTabel.append(tabel);

        const riwayat = riwayatPenetapan(p);
        const bagianRiwayat = el('div', 'sidik-lembar-riwayat');
        bagianRiwayat.append(el('div', 'sidik-judul-kecil', `Riwayat penetapan (${riwayat.length})`));
        if (riwayat.length === 0) {
            bagianRiwayat.append(el('p', 'sidik-kecil sidik-teks2', 'Belum ada penetapan: berlaku bawaan kode.'));
        } else {
            const tabelR = el('table', 'sidik-tabel');
            const kR = el('thead');
            const bR = el('tr');
            for (const t of ['No.', 'Pilihan', 'Status', 'Berlaku mulai', 'Diputuskan', 'Catatan']) {
                bR.append(el('th', undefined, t));
            }
            kR.append(bR);
            const isiR = el('tbody');
            for (const r of riwayat) {
                const tr = el('tr');
                tr.dataset.penetapan = `${p.kunci}#${r.nomor}`;
                const putus = r.keputusan_oleh === null ? '' : `${r.keputusan_oleh}${r.tanggal_keputusan === null ? '' : `, ${r.tanggal_keputusan}`}`;
                const st = el('td');
                st.append(badge(labelStatusPenetapan(r.status), nadaStatus(r.status)));
                tr.append(el('td', undefined, String(r.nomor)), el('td', undefined, p.pilihan.find((x) => x.kode === r.nilai)?.label ?? r.nilai), st, el('td', undefined, r.berlaku_mulai), el('td', undefined, putus), el('td', 'sidik-kecil', r.catatan ?? ''));
                isiR.append(tr);
            }
            tabelR.append(kR, isiR);
            const bungkusR = el('div', 'sidik-tabel-bungkus');
            bungkusR.append(tabelR);
            bagianRiwayat.append(bungkusR);
        }

        const aksi = el('div', 'sidik-lembar-aksi');
        const tombol = button('Ajukan penetapan', 'sidik-tombol sidik-kecil-tombol');
        tombol.disabled = !bisaUbah() || sibuk;
        tombol.addEventListener('click', () => void ajukan(p));
        aksi.append(tombol);
        if (adaMenunggu(p)) {
            aksi.append(el('span', 'sidik-kecil sidik-teks2', 'Sudah ada pengajuan yang menunggu keputusan di Pengesahan.'));
        }
        kartu.append(judul, ringkas, tanya, bungkusTabel, bagianRiwayat, aksi);
        return kartu;
    }

    function gambarRincian(): void {
        if (tahap === 'memuat' && data.length === 0) {
            rincian.replaceChildren(el('p', 'sidik-kecil sidik-teks2', TEKS_MEMUAT));
            return;
        }
        if (tahap === 'gagal') {
            const kotak = el('div', 'sidik-kosong sidik-kosong-galat');
            kotak.append(icon(IKON.awanMati, 36), el('p', 'sidik-judul-besar', 'Metode hitung gagal dimuat.'));
            const ulang = button('Coba lagi', 'sidik-tombol-garis');
            ulang.addEventListener('click', () => void muat());
            kotak.append(ulang);
            rincian.replaceChildren(kotak);
            return;
        }
        if (alatDipilih === null) {
            rincian.replaceChildren(el('p', 'sidik-kecil sidik-teks2', data.length === 0 ? 'Server tidak mengirim parameter metode.' : 'Pilih alat di sebelah kiri.'));
            return;
        }
        const alat = alatDipilih;
        const kepalaAlat = el('div', 'sidik-lembar-alat-kepala');
        const nama = el('div');
        nama.append(el('h3', 'sidik-judul-besar', namaAlat(alat)), el('div', 'sidik-kecil sidik-teks2', alat));
        const wb = state === undefined ? null : workbookAlat(state.daftar, alat);
        const tombolWb = button(wb === null ? 'Workbook alat tidak ada di daftar' : 'Buka workbook alat', 'sidik-tombol-garis sidik-kecil-tombol');
        tombolWb.dataset.aksi = 'buka-workbook';
        tombolWb.disabled = wb === null;
        if (wb !== null) {
            tombolWb.title = wb.nama;
            tombolWb.addEventListener('click', () => opsi.onBukaWorkbook(wb.id));
        }
        kepalaAlat.append(nama, tombolWb);
        rincian.replaceChildren(kepalaAlat, ...parameterAlat(data, alat).map(kartuParameter));
    }

    function gambar(): void {
        muatUlang.disabled = sibuk;
        status.textContent = sibuk && tahap === 'memuat' ? TEKS_MEMUAT : '';
        gambarDaftar();
        gambarRincian();
    }

    async function muat(): Promise<void> {
        if (disposed) {
            return;
        }
        urutan += 1;
        const saya = urutan;
        sibuk = true;
        if (data.length === 0) {
            tahap = 'memuat';
        }
        gambar();
        try {
            const baru = await opsi.client.parameterMetode();
            if (saya !== urutan || disposed) {
                return;
            }
            data = baru;
            tahap = 'ada';
            const alat = daftarAlat(baru);
            if (alatDipilih === null || !alat.some((a) => a.alat === alatDipilih)) {
                alatDipilih = alat[0]?.alat ?? null;
            }
        } catch (error) {
            if (saya !== urutan || disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            setSpanduk(`Metode hitung gagal dimuat. ${pesanGalatAkun(error)}`);
            tahap = data.length === 0 ? 'gagal' : 'ada';
        }
        sibuk = false;
        gambar();
    }

    cari.addEventListener('input', () => gambarDaftar());
    muatUlang.addEventListener('click', () => {
        setSpanduk(undefined);
        void muat();
    });
    gambar();

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (tahap === 'ada') {
                gambarRincian();
            }
        },
        aktif() {
            void muat();
        },
        dispose() {
            disposed = true;
            dialog.batalkanSemua();
        },
    };
}
