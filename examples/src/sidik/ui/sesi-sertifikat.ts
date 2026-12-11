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
import type { IHalamanServer, ISertifikatStudio, ISesiDetail, ISesiRingkas, IsianEditSertifikat } from '../api/tipe';
import type { IField } from './dialog-isian';
import type { IHalaman, StateMasuk } from './tipe';
import { bolehKelolaAkun, pesanGalatAkun, ringkasHalamanAkun, TEKS_AKUN_TERTUTUP, teksAtauStrip, teksCariKosong } from '../akun-logika';
import { STATUS_SESI } from '../api/jalur';
import { badge, button, el, icon } from '../dom';
import {
    aksiSertifikatBoleh,
    bisaKoreksiSesi,
    bisaSetujuiSesi,
    bisaSuntingPembacaan,
    labelStatusSertifikat,
    labelStatusSesi,
    susunKoreksi,
    TEKS_PEMBACAAN_KHUSUS,
    teksTanggal,
} from '../sesi-sertifikat-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';
import { buatEditorPayload } from './sesi-payload-editor';

export interface ISesiSertifikatOpsi {
    client: Pick<IStudioClient, 'sesi' | 'detailSesi' | 'koreksiSesi' | 'payloadSesi' | 'simpanPayloadSesi' | 'setujuiSesi' | 'detailSertifikat' | 'tarikSertifikat' | 'batalkanSertifikat'
        | 'revisiSertifikat' | 'terbitUlangSertifikat' | 'ubahNomorSertifikat' | 'formEditSertifikat' | 'suntingSertifikat' | 'cetakUlangSertifikat' | 'unduhSertifikat' | 'alat' | 'pelanggan'>;
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Hands a PDF to the browser as a file. Absent: a download link. */
    simpanPdf?: (blob: Blob, nama: string) => void;
}

export interface ISesiSertifikat extends IHalaman {
    aktif: () => void;
}

export const JEDA_CARI_SESI_MS = 300;
const PENGANTAR = 'Sesi kalibrasi dan sertifikatnya. Koreksi angka, setujui, tarik, batalkan, atau ganti nomor dari sini. Server memakai aturan yang sama dengan aplikasi lab dan mencatat siapa, kapan, dan alasannya.';

function simpanPdfBawaan(blob: Blob, nama: string): void {
    const url = URL.createObjectURL(blob);
    const a = el('a');
    a.href = url;
    a.download = nama;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function kotak(teks: string): HTMLElement {
    const k = el('div', 'sidik-kosong');
    k.append(icon(IKON.tabel, 36), el('p', 'sidik-judul-besar', teks));
    return k;
}

function buatSaring(label: string, semua: string, pilihan: ReadonlyArray<{ nilai: string; label: string }>): { label: HTMLElement; pilih: HTMLSelectElement } {
    const bungkus = el('label', 'sidik-kelola-saring sidik-kecil sidik-teks2', `${label} `);
    const pilih = el('select');
    pilih.append(...[{ nilai: '', label: semua }, ...pilihan].map((p) => {
        const o = el('option', undefined, p.label);
        o.value = p.nilai;
        return o;
    }));
    bungkus.append(pilih);
    return { label: bungkus, pilih };
}

let nomorDaftarCari = 0;

/**
 * A filter that asks the server while the user types (the `search` of the list route), instead of holding a fixed first
 * page. Picking a suggestion sets the id; clearing the text clears the filter. Suggestions are text-only (`datalist`).
 */
function buatCariPilih(
    label: string,
    petunjuk: string,
    cariServer: (q: string) => Promise<ReadonlyArray<{ id: number; teks: string }>>
): { label: HTMLElement; pasang: (onPilih: (id: string) => void) => void } {
    nomorDaftarCari += 1;
    const bungkus = el('label', 'sidik-kelola-saring sidik-kecil sidik-teks2', `${label} `);
    const input = el('input');
    input.type = 'search';
    input.placeholder = petunjuk;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', `${label}: ${petunjuk}`);
    const daftar = el('datalist');
    daftar.id = `sidik-cari-pilih-${nomorDaftarCari}`;
    input.setAttribute('list', daftar.id);
    bungkus.append(input, daftar);
    const peta = new Map<string, number>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let urut = 0;
    return {
        label: bungkus,
        pasang(onPilih) {
            input.addEventListener('input', () => {
                const teks = input.value.trim();
                const id = peta.get(teks);
                if (id !== undefined) {
                    onPilih(String(id));
                    return;
                }
                if (teks === '') {
                    onPilih('');
                    return;
                }
                if (timer !== undefined) {
                    clearTimeout(timer);
                }
                timer = setTimeout(() => {
                    timer = undefined;
                    urut += 1;
                    const saya = urut;
                    cariServer(teks).then((hasil) => {
                        if (saya !== urut) {
                            return;
                        }
                        peta.clear();
                        daftar.replaceChildren(...hasil.map((h) => {
                            peta.set(h.teks, h.id);
                            const o = el('option');
                            o.value = h.teks;
                            return o;
                        }));
                    }, () => undefined);
                }, JEDA_CARI_SESI_MS);
            });
        },
    };
}

/** The "Sesi & sertifikat" screen: a list with search and filters, and one session with its readings and certificate. */
export function createSesiSertifikat(opsi: ISesiSertifikatOpsi): ISesiSertifikat {
    const dialog = createPenampungDialog();
    const akar = el('div', 'sidik-kelola');
    const daftarEl = el('div', 'sidik-kelola');
    const detailEl = el('div', 'sidik-kelola');
    detailEl.hidden = true;
    akar.append(daftarEl, detailEl);

    let state: StateMasuk | undefined;
    let disposed = false;
    let urutan = 0;
    let halaman = 1;
    let cari = '';
    let status = '';
    let alatId = '';
    let pelangganId = '';
    let data: IHalamanServer<ISesiRingkas> | undefined;
    let timerCari: ReturnType<typeof setTimeout> | undefined;

    // ---------- list ----------
    const kepala = el('div', 'sidik-kelola-kepala');
    const inputCari = el('input');
    inputCari.type = 'search';
    inputCari.placeholder = 'Cari nomor sesi, order, alat, atau pelanggan';
    inputCari.setAttribute('aria-label', inputCari.placeholder);
    inputCari.autocomplete = 'off';
    const wadahCari = el('div', 'sidik-cari');
    wadahCari.append(icon(IKON.cari, 18), inputCari);

    const saringStatus = buatSaring('Status', 'Semua status', STATUS_SESI);
    const saringAlat = buatCariPilih('Alat', 'Cari nama atau nomor seri', async (q) => (await opsi.client.alat({ search: q, per_page: 10 })).data.map((a) => ({ id: a.id, teks: `${a.nama_alat} (${a.serial_number})` })));
    const saringPelanggan = buatCariPilih('Pelanggan', 'Cari nama pelanggan', async (q) => (await opsi.client.pelanggan({ search: q, per_page: 10 })).data.map((p) => ({ id: p.id, teks: p.nama })));
    const teksStatus = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    teksStatus.setAttribute('role', 'status');
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    kepala.append(el('div', 'sidik-judul-kecil', 'Sesi & sertifikat'), saringStatus.label, saringAlat.label, saringPelanggan.label, wadahCari, teksStatus, muatUlang);

    const pengantar = el('p', 'sidik-pengantar', PENGANTAR);
    const spanduk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
    spanduk.hidden = true;
    const teksSpanduk = el('span', 'sidik-kelola-spanduk-teks');
    spanduk.append(teksSpanduk);
    const badan = el('div', 'sidik-kelola-badan');
    const halamanBar = el('div', 'sidik-alat-halaman');
    const sebelum = button('Sebelumnya', 'sidik-tombol-garis sidik-kecil-tombol');
    const ringkasan = el('span', 'sidik-kecil sidik-teks2');
    const berikut = button('Berikutnya', 'sidik-tombol-garis sidik-kecil-tombol');
    halamanBar.append(sebelum, ringkasan, berikut);
    daftarEl.append(kepala, pengantar, spanduk, badan, halamanBar);

    function setSpanduk(teks: string | undefined): void {
        spanduk.hidden = teks === undefined || teks === '';
        teksSpanduk.textContent = teks ?? '';
    }

    function boleh(): boolean {
        return bolehKelolaAkun(state?.izin);
    }

    function tabelDaftar(baris: readonly ISesiRingkas[]): HTMLElement {
        const bungkus = el('div', 'sidik-tabel-bungkus');
        const tabel = el('table', 'sidik-tabel');
        const kepalaTabel = el('thead');
        const tr = el('tr');
        for (const j of ['Nomor sesi', 'Alat', 'Pelanggan', 'Tanggal', 'Status', 'Aksi']) {
            const th = el('th', j === 'Aksi' ? 'sidik-tabel-aksi' : undefined, j);
            th.scope = 'col';
            tr.append(th);
        }
        kepalaTabel.append(tr);
        const isi = el('tbody');
        for (const s of baris) {
            const r = el('tr');
            const st = labelStatusSesi(s.status);
            for (const sel of [s.nomor_sesi, teksAtauStrip(s.alat), teksAtauStrip(s.pelanggan), teksTanggal(s.tanggal_kalibrasi)]) {
                r.append(el('td', undefined, sel));
            }
            const tdStatus = el('td');
            tdStatus.append(badge(st.label, st.nada));
            r.append(tdStatus);
            const tdAksi = el('td', 'sidik-tabel-aksi');
            const buka = button('Buka', 'sidik-tombol-garis sidik-kecil-tombol');
            buka.setAttribute('aria-label', `Buka ${s.nomor_sesi}`);
            buka.addEventListener('click', () => void bukaDetail(s.id));
            tdAksi.append(buka);
            r.append(tdAksi);
            isi.append(r);
        }
        tabel.append(kepalaTabel, isi);
        bungkus.append(tabel);
        return bungkus;
    }

    function gambarDaftar(sibuk: boolean, gagal?: string): void {
        const izin = boleh();
        halamanBar.hidden = !izin || data === undefined || data.data.length === 0;
        sebelum.disabled = sibuk || halaman <= 1;
        berikut.disabled = sibuk || data?.adaBerikut !== true;
        ringkasan.textContent = data === undefined ? '' : ringkasHalamanAkun(data, 'sesi');
        teksStatus.textContent = sibuk ? 'Memuat dari server...' : '';
        if (!izin) {
            badan.replaceChildren(kotak(TEKS_AKUN_TERTUTUP));
        } else if (gagal !== undefined && data === undefined) {
            badan.replaceChildren(kotak(gagal));
        } else if (data === undefined) {
            badan.replaceChildren(kotak('Memuat dari server...'));
        } else if (data.data.length === 0) {
            const adaSaring = status !== '' || alatId !== '' || pelangganId !== '';
            badan.replaceChildren(kotak(cari !== '' ? teksCariKosong(cari) : adaSaring ? 'Tidak ada sesi dengan penyaring ini.' : 'Belum ada sesi di server.'));
        } else {
            badan.replaceChildren(tabelDaftar(data.data));
        }
    }

    async function muat(): Promise<void> {
        if (disposed || !boleh()) {
            gambarDaftar(false);
            return;
        }
        urutan += 1;
        const saya = urutan;
        gambarDaftar(true);
        try {
            const baru = await opsi.client.sesi({
                q: cari === '' ? undefined : cari,
                status: status === '' ? undefined : status,
                equipment_id: alatId === '' ? undefined : Number(alatId),
                customer_id: pelangganId === '' ? undefined : Number(pelangganId),
                page: halaman,
            });
            if (saya !== urutan || disposed) {
                return;
            }
            halaman = baru.halaman;
            data = baru;
            gambarDaftar(false);
        } catch (error) {
            if (saya !== urutan || disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            setSpanduk(`Daftar sesi gagal dimuat. ${pesanGalatAkun(error)}`);
            gambarDaftar(false, 'Daftar sesi gagal dimuat.');
        }
    }

    function ubahKueri(): void {
        halaman = 1;
        void muat();
    }

    inputCari.addEventListener('input', () => {
        if (timerCari !== undefined) {
            clearTimeout(timerCari);
        }
        timerCari = setTimeout(() => {
            timerCari = undefined;
            const baru = inputCari.value.trim();
            if (baru !== cari) {
                cari = baru;
                ubahKueri();
            }
        }, JEDA_CARI_SESI_MS);
    });
    saringStatus.pilih.addEventListener('change', () => {
        status = saringStatus.pilih.value;
        ubahKueri();
    });
    saringAlat.pasang((id) => {
        alatId = id;
        ubahKueri();
    });
    saringPelanggan.pasang((id) => {
        pelangganId = id;
        ubahKueri();
    });
    muatUlang.addEventListener('click', () => {
        setSpanduk(undefined);
        void muat();
    });
    sebelum.addEventListener('click', () => {
        halaman = Math.max(1, halaman - 1);
        void muat();
    });
    berikut.addEventListener('click', () => {
        halaman += 1;
        void muat();
    });

    // ---------- detail ----------
    async function bukaDetail(id: number): Promise<void> {
        daftarEl.hidden = true;
        detailEl.hidden = false;
        detailEl.replaceChildren(el('p', 'sidik-teks2', 'Memuat dari server...'));
        await muatDetail(id);
    }

    function tutupDetail(): void {
        detailEl.hidden = true;
        daftarEl.hidden = false;
        detailEl.replaceChildren();
        void muat();
    }

    async function muatDetail(id: number, pesan?: string): Promise<void> {
        try {
            const sesi = await opsi.client.detailSesi(id);
            const sertifikat = sesi.certificate_id === null ? undefined : await opsi.client.detailSertifikat(sesi.certificate_id);
            if (disposed) {
                return;
            }
            gambarDetail(sesi, sertifikat, pesan);
        } catch (error) {
            if (disposed || opsi.tanganiKedaluwarsa(error)) {
                return;
            }
            const balik = button('Kembali ke daftar', 'sidik-tombol-garis sidik-kecil-tombol');
            balik.addEventListener('click', tutupDetail);
            const galat = el('div', 'sidik-spanduk-galat', `Sesi gagal dimuat. ${pesanGalatAkun(error)}`);
            galat.setAttribute('role', 'alert');
            detailEl.replaceChildren(balik, galat);
        }
    }

    function gambarDetail(sesi: ISesiDetail, sertifikat: ISertifikatStudio | undefined, pesan?: string): void {
        const balik = button('Kembali ke daftar', 'sidik-tombol-garis sidik-kecil-tombol');
        balik.addEventListener('click', tutupDetail);
        const st = labelStatusSesi(sesi.status);
        const judul = el('div', 'sidik-kelola-kepala');
        judul.append(balik, el('div', 'sidik-judul-kecil', sesi.nomor_sesi), badge(st.label, st.nada));

        const info = el('p', 'sidik-pengantar', [
            `Alat: ${teksAtauStrip(sesi.alat)}`,
            `Pelanggan: ${teksAtauStrip(sesi.pelanggan)}`,
            `Tanggal: ${teksTanggal(sesi.tanggal_kalibrasi)}`,
            `Order: ${teksAtauStrip(sesi.nomor_order)}`,
            `Teknisi: ${teksAtauStrip(sesi.teknisi)}`,
        ].join(' · '));

        const spandukOk = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk sidik-spanduk-ok');
        spandukOk.setAttribute('role', 'status');
        spandukOk.hidden = pesan === undefined;
        spandukOk.textContent = pesan ?? '';
        const galatDetail = el('div', 'sidik-spanduk-galat sidik-kelola-spanduk');
        galatDetail.setAttribute('role', 'alert');
        galatDetail.hidden = true;
        const tampilGalat = (teks: string): void => {
            galatDetail.hidden = teks === '';
            galatDetail.textContent = teks;
        };

        // readings
        const kartuBaca = el('section', 'sidik-kartu');
        kartuBaca.append(el('div', 'sidik-judul-kecil', 'Pembacaan'));
        const bolehSunting = bisaKoreksiSesi(sesi.status) && bisaSuntingPembacaan(sesi.pembacaan);
        const diketik = new Map<number, string>();
        const alasan = el('input');
        alasan.type = 'text';
        alasan.placeholder = 'Alasan koreksi (wajib, minimal 10 huruf)';
        alasan.setAttribute('aria-label', 'Alasan koreksi');
        const simpan = button('Simpan koreksi', 'sidik-tombol sidik-kecil-tombol');

        if (sesi.pembacaan.length === 0) {
            kartuBaca.append(el('p', 'sidik-teks2', 'Sesi ini belum punya pembacaan tersimpan.'));
            // Autoclave keeps its sheet as a snapshot, not as reading rows: the full-sheet editor covers it.
            if (bisaKoreksiSesi(sesi.status)) {
                kartuBaca.append(buatEditorPayload({
                    client: opsi.client,
                    sesi,
                    tanganiKedaluwarsa: opsi.tanganiKedaluwarsa,
                    sesudahSimpan: (pesan) => void muatDetail(sesi.id, pesan),
                }));
            }
        } else {
            const tabel = el('table', 'sidik-tabel');
            const kepalaTabel = el('thead');
            const tr = el('tr');
            for (const j of ['Titik ukur', 'Ke', 'Pembacaan', 'Satuan']) {
                const th = el('th', undefined, j);
                th.scope = 'col';
                tr.append(th);
            }
            kepalaTabel.append(tr);
            const isi = el('tbody');
            for (const p of [...sesi.pembacaan].sort((a, b) => a.titik_ke - b.titik_ke || a.pembacaan_ke - b.pembacaan_ke)) {
                const r = el('tr');
                r.append(el('td', undefined, p.titik_ukur === null ? '-' : String(p.titik_ukur)), el('td', undefined, String(p.pembacaan_ke)));
                const td = el('td');
                if (bolehSunting) {
                    const kotakAngka = el('input');
                    kotakAngka.type = 'text';
                    kotakAngka.inputMode = 'decimal';
                    kotakAngka.value = p.pembacaan === null ? '' : String(p.pembacaan);
                    kotakAngka.setAttribute('aria-label', `Pembacaan ${p.pembacaan_ke} titik ${p.titik_ukur ?? p.titik_ke}`);
                    kotakAngka.addEventListener('input', () => diketik.set(p.id, kotakAngka.value));
                    td.append(kotakAngka);
                } else {
                    td.textContent = p.pembacaan === null ? '-' : String(p.pembacaan);
                }
                r.append(td, el('td', undefined, teksAtauStrip(p.satuan)));
                isi.append(r);
            }
            tabel.append(kepalaTabel, isi);
            const bungkus = el('div', 'sidik-tabel-bungkus');
            bungkus.append(tabel);
            kartuBaca.append(bungkus);
            if (bolehSunting) {
                const baris = el('div', 'sidik-kelola-kepala');
                baris.append(alasan, simpan);
                kartuBaca.append(baris);
            } else if (sesi.status === 'disetujui') {
                kartuBaca.append(el('p', 'sidik-teks2', 'Sesi yang sudah disetujui dikoreksi lewat tarik sertifikat (di bawah), lalu setujui lagi.'));
            } else if (!bisaSuntingPembacaan(sesi.pembacaan)) {
                if (bisaKoreksiSesi(sesi.status)) {
                    kartuBaca.append(buatEditorPayload({
                        client: opsi.client,
                        sesi,
                        tanganiKedaluwarsa: opsi.tanganiKedaluwarsa,
                        sesudahSimpan: (pesan) => void muatDetail(sesi.id, pesan),
                    }));
                } else {
                    kartuBaca.append(el('p', 'sidik-teks2', TEKS_PEMBACAAN_KHUSUS));
                }
            }
        }

        simpan.addEventListener('click', () => {
            const hasil = susunKoreksi(sesi, diketik, alasan.value);
            if (hasil.isi === undefined) {
                tampilGalat(hasil.galat ?? 'Isian belum lengkap.');
                return;
            }
            const isi = hasil.isi;
            tampilGalat('');
            simpan.disabled = true;
            void opsi.client.koreksiSesi(sesi.id, isi).then(
                () => muatDetail(sesi.id, `Koreksi disimpan (${hasil.berubah} angka). Nilai lama tercatat di jejak audit, hasil dihitung ulang.`),
                (error: unknown) => {
                    simpan.disabled = false;
                    if (!opsi.tanganiKedaluwarsa(error)) {
                        tampilGalat(pesanGalatAkun(error));
                    }
                }
            );
        });

        // session actions
        const aksiSesi = el('div', 'sidik-kelola-kepala');
        if (bisaSetujuiSesi(sesi.status)) {
            const setujui = button('Setujui', 'sidik-tombol sidik-kecil-tombol');
            setujui.addEventListener('click', () => void setujuiDialog(sesi));
            aksiSesi.append(setujui);
        }

        detailEl.replaceChildren(judul, info, spandukOk, galatDetail, kartuBaca, aksiSesi);
        if (sertifikat !== undefined) {
            detailEl.append(kartuSertifikat(sesi, sertifikat, tampilGalat));
        }
    }

    async function setujuiDialog(sesi: ISesiDetail): Promise<void> {
        const ok = await dialog.isian(detailEl, {
            judul: `Setujui ${sesi.nomor_sesi}`,
            pengantar: 'Nomor sertifikat diketik di sini. Server memeriksa nomor order, nomor sertifikat unik, pemisahan wewenang, dan hasil hitung ulang.',
            labelKirim: 'Setujui dan terbitkan',
            fields: [
                { nama: 'nomor_sertifikat', label: 'No. Sertifikat', jenis: 'teks', wajib: true },
                { nama: 'berlaku_sampai', label: 'Berlaku sampai (YYYY-MM-DD)', jenis: 'teks', bantuan: 'Kosong: ikut masa berlaku bawaan lab.' },
                { nama: 'abaikan', label: 'Abaikan peringatan hitung ulang? (ya / kosong)', jenis: 'teks', bantuan: 'Isi “ya” hanya setelah membaca peringatannya.' },
            ],
            kirim: async (nilai) => {
                const nomor = (nilai.nomor_sertifikat ?? '').trim();
                if (nomor === '') {
                    return { galat: { nomor_sertifikat: 'No. Sertifikat wajib diisi.' } };
                }
                const berlaku = (nilai.berlaku_sampai ?? '').trim();
                return cobaKirim(
                    () => opsi.client.setujuiSesi(sesi.id, {
                        nomor_sertifikat: nomor,
                        ...(berlaku === '' ? {} : { berlaku_sampai: berlaku }),
                        ...((nilai.abaikan ?? '').trim().toLowerCase() === 'ya' ? { abaikan_peringatan: true } : {}),
                    }).then(() => undefined),
                    opsi.tanganiKedaluwarsa,
                    ['nomor_sertifikat', 'berlaku_sampai']
                );
            },
        });
        if (ok) {
            await muatDetail(sesi.id, 'Sesi disetujui. Sertifikat diterbitkan.');
        }
    }

    function kartuSertifikat(sesi: ISesiDetail, s: ISertifikatStudio, tampilGalat: (t: string) => void): HTMLElement {
        const kartu = el('section', 'sidik-kartu');
        const st = labelStatusSertifikat(s.status);
        const kepalaKartu = el('div', 'sidik-kelola-kepala');
        kepalaKartu.append(el('div', 'sidik-judul-kecil', `Sertifikat ${s.nomor}`), badge(st.label, st.nada));
        kartu.append(kepalaKartu, el('p', 'sidik-teks2', `Terbit: ${teksTanggal(s.diterbitkan_pada)} · Berlaku sampai: ${teksTanggal(s.berlaku_sampai)}`));
        const izinAksi = aksiSertifikatBoleh(s.status);
        const baris = el('div', 'sidik-kelola-kepala');

        async function jalan(kerja: () => Promise<string>, cadangan: string): Promise<void> {
            try {
                const pesan = await kerja();
                await muatDetail(sesi.id, pesan === '' ? cadangan : pesan);
            } catch (error) {
                if (!opsi.tanganiKedaluwarsa(error)) {
                    tampilGalat(pesanGalatAkun(error));
                }
            }
        }

        function dialogAlasan(
            judul: string,
            pengantar: string,
            labelKirim: string,
            bahaya: boolean,
            kerja: (alasan: string, nilai: Record<string, string | undefined>) => Promise<unknown>,
            tambahan: readonly IField[] = [],
            minAlasan = 3
        ): Promise<boolean> {
            return dialog.isian(detailEl, {
                judul,
                pengantar,
                labelKirim,
                bahaya,
                fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit.' }, ...tambahan],
                kirim: async (nilai) => {
                    const catatan = (nilai.alasan ?? '').trim();
                    if (catatan.length < minAlasan) {
                        return { galat: { alasan: `Alasan wajib, minimal ${minAlasan} huruf.` } };
                    }
                    return cobaKirim(() => kerja(catatan, nilai).then(() => undefined), opsi.tanganiKedaluwarsa, ['alasan', 'password', 'nomor', 'perubahan']);
                },
            });
        }

        const tombol = (label: string, bahaya: boolean, jalankan: () => void): void => {
            const t = button(label, bahaya ? 'sidik-tombol-garis sidik-kecil-tombol sidik-tombol-garis-bahaya' : 'sidik-tombol-garis sidik-kecil-tombol');
            t.addEventListener('click', jalankan);
            baris.append(t);
        };

        if (s.status === 'terbit' || s.status === 'ditarik' || s.status === 'dibatalkan') {
            tombol('Unduh PDF', false, () => void jalan(async () => {
                (opsi.simpanPdf ?? simpanPdfBawaan)(await opsi.client.unduhSertifikat(s.id), `Sertifikat-${s.nomor.replace(/\//g, '-')}.pdf`);
                return 'PDF diunduh.';
            }, 'PDF diunduh.'));
        }
        if (izinAksi.tarik) {
            tombol('Tarik ke lembar kerja', true, () => void (async () => {
                const ok = await dialogAlasan(
                    'Tarik sertifikat',
                    'Sesi kembali ke menunggu approval. Koreksi angkanya lalu setujui lagi; sertifikat baru terbit sebagai revisi (-R). Perlu sandi akunmu.',
                    'Tarik sertifikat',
                    true,
                    (alasan, nilai) => opsi.client.tarikSertifikat(s.id, alasan, nilai.password ?? ''),
                    [{ nama: 'password', label: 'Sandi akunmu', jenis: 'sandi', wajib: true, bantuan: 'Dikirim ke server sekali, tidak disimpan.' }],
                    10
                );
                if (ok) {
                    await muatDetail(sesi.id, 'Sertifikat ditarik. Sesi kembali ke menunggu approval.');
                }
            })());
        }
        if (izinAksi.batalkan) {
            tombol('Batalkan', true, () => void (async () => {
                if (await dialogAlasan('Batalkan sertifikat', 'Pembatalan final dan tidak bisa dibuka lagi.', 'Batalkan sertifikat', true, (alasan) => opsi.client.batalkanSertifikat(s.id, alasan))) {
                    await muatDetail(sesi.id, 'Sertifikat dibatalkan.');
                }
            })());
        }
        if (izinAksi.revisi) {
            // "Edit sertifikat" (12 Des): one click Save for a typo on an issued certificate. The server keeps it a
            // revision (-R) with the old -> new audit trail, so the screen asks for no reason.
            tombol('Edit sertifikat', false, () => void (async () => {
                let form;
                try {
                    form = await opsi.client.formEditSertifikat(s.id);
                } catch (error) {
                    if (!opsi.tanganiKedaluwarsa(error)) {
                        tampilGalat(pesanGalatAkun(error));
                    }
                    return;
                }
                const nilaiAwal = (k: string): string => form.tercetak[k] ?? '';
                const bidang: ReadonlyArray<[string, string, string]> = [
                    ['nomor', 'No. Sertifikat', form.nomor.replace(/-R\d+$/i, '')],
                    ['pemilik', 'Nama pelanggan (pemilik)', nilaiAwal('pemilik')],
                    ['alamat', 'Alamat', nilaiAwal('alamat')],
                    ['merk', 'Merk alat', nilaiAwal('merk')],
                    ['tipe', 'Tipe alat', nilaiAwal('tipe')],
                    ['nomor_seri', 'Nomor seri', nilaiAwal('nomor_seri')],
                    ['lokasi_kalibrasi', 'Lokasi kalibrasi', nilaiAwal('lokasi_kalibrasi')],
                    ['catatan', 'Catatan untuk pelanggan', form.catatan ?? ''],
                ];
                const ok = await dialog.isian(detailEl, {
                    judul: 'Edit sertifikat',
                    pengantar: 'Perbaiki salah ketik langsung di sini. Simpan membuat PDF baru (nomor berakhiran -R); yang lama tetap tersimpan sebagai riwayat dan perubahannya tercatat. Aplikasi pelanggan langsung menampilkan yang baru.',
                    labelKirim: 'Simpan',
                    fields: bidang.map(([nama, label, nilai]): IField => ({ nama, label, jenis: 'teks', nilai })),
                    kirim: async (nilai) => {
                        const isian: IsianEditSertifikat = {};
                        for (const [nama, , awal] of bidang) {
                            const baru = (nilai[nama] ?? '').trim();
                            if (baru !== awal.trim()) {
                                isian[nama as keyof IsianEditSertifikat] = baru;
                            }
                        }
                        if (Object.keys(isian).length === 0) {
                            return { pesan: 'Belum ada yang diubah.' };
                        }
                        return cobaKirim(() => opsi.client.suntingSertifikat(s.id, isian).then(() => undefined), opsi.tanganiKedaluwarsa, bidang.map(([nama]) => nama));
                    },
                });
                if (ok) {
                    await muatDetail(sesi.id, 'Perubahan disimpan sebagai revisi. PDF-nya sedang dirender.');
                }
            })());
            tombol('Revisi data', false, () => void (async () => {
                const kunci = ['pemilik', 'alamat', 'merk', 'tipe', 'nomor_seri', 'lokasi_kalibrasi'];
                const ok = await dialogAlasan(
                    'Revisi sertifikat',
                    'Hanya data administrasi. Angka disalin. Isi yang diubah saja; yang kosong tidak berubah.',
                    'Terbitkan revisi',
                    false,
                    (alasan, nilai) => {
                        const perubahan: Record<string, string> = {};
                        for (const k of kunci) {
                            const v = (nilai[k] ?? '').trim();
                            if (v !== '') {
                                perubahan[k] = v;
                            }
                        }
                        if (Object.keys(perubahan).length === 0) {
                            return Promise.reject(new Error('Isi minimal satu data yang diubah.'));
                        }
                        return opsi.client.revisiSertifikat(s.id, perubahan, alasan);
                    },
                    [
                        { nama: 'pemilik', label: 'Pemilik', jenis: 'teks' },
                        { nama: 'alamat', label: 'Alamat', jenis: 'teks' },
                        { nama: 'merk', label: 'Merk', jenis: 'teks' },
                        { nama: 'tipe', label: 'Tipe', jenis: 'teks' },
                        { nama: 'nomor_seri', label: 'Nomor seri', jenis: 'teks' },
                        { nama: 'lokasi_kalibrasi', label: 'Lokasi kalibrasi', jenis: 'teks' },
                    ]
                );
                if (ok) {
                    await muatDetail(sesi.id, 'Revisi dibuat. PDF-nya sedang dirender.');
                }
            })());
        }
        if (izinAksi.cetakUlang) {
            tombol('Cetak ulang PDF', false, () => void (async () => {
                if (await dialogAlasan('Cetak ulang PDF', 'PDF dirender lagi dari data beku sertifikat. Nomor dan angka tidak berubah.', 'Cetak ulang', false, (alasan) => opsi.client.cetakUlangSertifikat(s.id, alasan))) {
                    await muatDetail(sesi.id, 'PDF dicetak ulang.');
                }
            })());
        }
        if (izinAksi.terbitUlang) {
            tombol('Terbitkan ulang', false, () => void jalan(() => opsi.client.terbitUlangSertifikat(s.id), 'Sertifikat masuk antrean penerbitan.'));
        }
        if (izinAksi.ubahNomor) {
            tombol('Ganti nomor', false, () => void (async () => {
                const ok = await dialogAlasan(
                    'Ganti nomor sertifikat',
                    'Hanya selagi sertifikat belum terbit. Nomor yang sudah terbit tidak ditimpa; pakai revisi atau tarik.',
                    'Ganti nomor',
                    false,
                    (alasan, nilai) => opsi.client.ubahNomorSertifikat(s.id, (nilai.nomor ?? '').trim(), alasan),
                    [{ nama: 'nomor', label: 'Nomor baru', jenis: 'teks', wajib: true }]
                );
                if (ok) {
                    await muatDetail(sesi.id, 'Nomor sertifikat diganti.');
                }
            })());
        }
        kartu.append(baris);
        return kartu;
    }

    return {
        el: akar,
        perbarui(baru) {
            state = baru;
            if (!boleh()) {
                data = undefined;
            }
            gambarDaftar(false);
        },
        aktif() {
            void muat();
        },
        dispose() {
            disposed = true;
            urutan += 1;
            if (timerCari !== undefined) {
                clearTimeout(timerCari);
            }
            dialog.batalkanSemua();
        },
    };
}
