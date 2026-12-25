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
import type { IKesehatanLengkap } from '../api/kesehatan';
import type { IOrganisasi } from '../api/tipe';
import type { IBarisPengaturan } from '../pengaturan-logika';
import type { ModeTema } from './tema';
import type { IHalaman, StateMasuk } from './tipe';
import { pesanGalatAkun } from '../akun-logika';
import { barisAkun } from '../bagian';
import { badge, button, el, icon } from '../dom';
import {
    barisLayanan,
    barisServer,
    KUNCI_ORGANISASI,
    nilaiAwalOrganisasi,
    nilaiAwalSettings,
    periksaBerkasLogo,
    periksaFormGantiSandi,
    periksaFormOrganisasi,
    periksaFormSettings,
    SETTINGS_ORGANISASI,
    tampilSetting,
    TEKS_SERVER_TAK_TERJANGKAU,
} from '../pengaturan-logika';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { IKON } from './ikon';
import { createSetelanStudio } from './setelan-studio';

export interface IPengaturanOpsi {
    /** Host of the server, never a URL. */
    host: string;
    /** Version of this Studio. */
    versiKlien: string;
    /** Reads the public health route. Rejects when the server cannot be reached. */
    muatKesehatan: () => Promise<IKesehatanLengkap>;
    bacaTema: () => ModeTema;
    onTema: (mode: ModeTema) => void;
    onKeluar: () => void;
    client: Pick<IStudioClient, 'gantiSandi' | 'organisasi' | 'simpanOrganisasi' | 'unggahLogoOrganisasi' | 'hapusLogoOrganisasi' | 'setelanStudio' | 'simpanSetelanGemini' | 'simpanSetelanVersi' | 'simpanTeksNotifikasi'>;
    /** A 401 or a 426 moves the whole Studio to another screen. Returns true when it did. */
    tanganiKedaluwarsa: (error: unknown) => boolean;
}

export interface IPengaturan extends IHalaman {
    /** The screen was opened: read the server health. */
    aktif: () => void;
}

type StatusKesehatan = { tahap: 'memuat' } | { tahap: 'gagal' } | { tahap: 'ada'; data: IKesehatanLengkap };

export const JUDUL_PENGATURAN = 'Pengaturan';

function tabelBaris(baris: readonly IBarisPengaturan[]): HTMLElement {
    const bungkus = el('div', 'sidik-tabel-bungkus');
    const tabel = el('table', 'sidik-tabel');
    const isi = el('tbody');
    for (const b of baris) {
        const tr = el('tr');
        const kepala = el('th', undefined, b.label);
        kepala.scope = 'row';
        const nilai = el('td');
        nilai.append(badge(b.nilai, b.nada));
        tr.append(kepala, nilai);
        isi.append(tr);
    }
    tabel.append(isi);
    bungkus.append(tabel);
    return bungkus;
}

function teksBaris(pasangan: ReadonlyArray<readonly [string, string]>): HTMLElement {
    const bungkus = el('div', 'sidik-tabel-bungkus');
    const tabel = el('table', 'sidik-tabel');
    const isi = el('tbody');
    for (const [label, nilai] of pasangan) {
        const tr = el('tr');
        const kepala = el('th', undefined, label);
        kepala.scope = 'row';
        tr.append(kepala, el('td', undefined, nilai));
        isi.append(tr);
    }
    tabel.append(isi);
    bungkus.append(tabel);
    return bungkus;
}

function kartu(judul: string, ikonSvg: string, ...isi: HTMLElement[]): HTMLElement {
    const k = el('section', 'sidik-kartu');
    const kepala = el('div', 'sidik-kartu-kepala');
    kepala.append(icon(ikonSvg, 18), el('span', 'sidik-judul-kecil', judul));
    k.append(kepala, ...isi);
    return k;
}

const BAWAAN_PILIHAN = 'Bawaan server';

const LABEL_ORGANISASI: Readonly<Record<(typeof KUNCI_ORGANISASI)[number], string>> = {
    nama: 'Nama',
    alamat: 'Alamat',
    telepon: 'Telepon',
    email: 'Email',
    no_akreditasi: 'No. akreditasi',
    standar_akreditasi: 'Standar akreditasi',
    akreditasi_mulai: 'Akreditasi mulai',
    akreditasi_berakhir: 'Akreditasi berakhir',
};

/**
 * The Pengaturan section: the signed-in account (own password), the organisation profile, the look, and the
 * connection to the API read from the public health route. The server status rows are plain facts of the server.
 */
export function createPengaturan(opsi: IPengaturanOpsi): IPengaturan {
    const akar = el('div', 'sidik-beranda sidik-pengaturan');
    const kartuAkun = el('div');
    const kartuTampilan = el('div');
    const kartuServer = el('div');
    const kartuOrganisasi = el('div');
    const kartuLogo = el('div');
    const kartuSettings = el('div');
    const setelanStudio = createSetelanStudio({ client: opsi.client, tanganiKedaluwarsa: opsi.tanganiKedaluwarsa });
    akar.append(kartuAkun, kartuOrganisasi, kartuLogo, kartuSettings, setelanStudio.el, kartuTampilan, kartuServer);
    const dialog = createPenampungDialog();
    const spanduk = el('p', 'sidik-kecil sidik-kartu-isi');
    spanduk.setAttribute('role', 'status');
    spanduk.hidden = true;

    let state: StateMasuk | undefined;
    let urutan = 0;
    let disposed = false;
    let kesehatan: StatusKesehatan = { tahap: 'memuat' };
    let organisasi: IOrganisasi | undefined;
    let galatOrganisasi: string | undefined;

    function gambarAkun(): void {
        if (state === undefined) {
            return;
        }
        const keluar = button('Keluar', 'sidik-tombol-garis sidik-kecil-tombol');
        keluar.addEventListener('click', opsi.onKeluar);
        const badan = teksBaris([
            ['Nama', state.pengguna.nama],
            ['Email', state.pengguna.email ?? '-'],
            ['ID pegawai', state.pengguna.idPegawai ?? '-'],
        ]);
        const ganti = button('Ganti sandi', 'sidik-tombol-garis sidik-kecil-tombol');
        ganti.dataset.aksi = 'ganti-sandi';
        ganti.addEventListener('click', () => void gantiSandi());
        const aksi = el('div', 'sidik-kartu-isi');
        aksi.style.display = 'flex';
        aksi.style.gap = '8px';
        aksi.append(ganti, keluar);
        const baru = kartu('Sudah masuk', IKON.orang, badan, aksi);
        baru.querySelector('.sidik-kartu-kepala')?.append(el('span', 'sidik-kecil sidik-teks2', barisAkun({ idPegawai: state.pengguna.idPegawai })));
        kartuAkun.replaceChildren(baru, spanduk);
    }

    function lapor(teks: string): void {
        spanduk.hidden = teks === '';
        spanduk.textContent = teks;
    }

    async function gantiSandi(): Promise<void> {
        const ok = await dialog.isian(akar, {
            judul: 'Ganti sandi',
            pengantar: 'Minimal 10 karakter. Perangkat lain keluar otomatis.',
            labelKirim: 'Ganti sandi',
            fields: [
                { nama: 'sandi_lama', label: 'Sandi lama', jenis: 'sandi', wajib: true },
                { nama: 'sandi', label: 'Sandi baru', jenis: 'sandi', wajib: true },
                { nama: 'sandi_confirmation', label: 'Ulangi sandi baru', jenis: 'sandi', wajib: true },
            ],
            kirim: async (nilai) => {
                const hasil = periksaFormGantiSandi(nilai);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.gantiSandi(isi).then(() => undefined), opsi.tanganiKedaluwarsa, ['sandi_lama', 'sandi', 'sandi_confirmation']);
            },
        });
        if (ok && !disposed) {
            lapor('Password diganti. Perangkat lain yang memakai akun ini sudah keluar.');
        }
    }

    function gambarOrganisasi(): void {
        if (state === undefined || state.izin.role !== 'super_admin') {
            kartuOrganisasi.replaceChildren();
            kartuLogo.replaceChildren();
            kartuSettings.replaceChildren();
            return;
        }
        gambarLogo();
        gambarSettings();
        const ubah = button('Ubah', 'sidik-tombol-garis sidik-kecil-tombol');
        ubah.dataset.aksi = 'ubah-organisasi';
        ubah.disabled = organisasi === undefined;
        ubah.addEventListener('click', () => void ubahOrganisasi());
        const bagian: HTMLElement[] = [];
        if (organisasi !== undefined) {
            const nilai = nilaiAwalOrganisasi(organisasi);
            bagian.push(teksBaris(KUNCI_ORGANISASI.map((k) => [LABEL_ORGANISASI[k], nilai[k] === '' ? '-' : nilai[k]] as const)));
        } else {
            const kotak = el('div', 'sidik-kartu-isi');
            kotak.append(...elemenStatusOrganisasi());
            bagian.push(kotak);
        }
        const baru = kartu('Profil organisasi', IKON.server, ...bagian);
        baru.querySelector('.sidik-kartu-kepala')?.append(ubah);
        kartuOrganisasi.replaceChildren(baru);
    }

    function gambarLogo(): void {
        const isi = el('div', 'sidik-kartu-isi');
        if (organisasi?.logo_url) {
            const gambar = el('img', 'sidik-logo-org');
            gambar.src = organisasi.logo_url;
            gambar.alt = 'Logo organisasi';
            isi.append(gambar);
        } else {
            isi.append(...(organisasi === undefined ? elemenStatusOrganisasi(true) : [el('p', 'sidik-kecil sidik-teks2', 'Belum ada logo.')]));
        }
        const berkas = el('input');
        berkas.type = 'file';
        berkas.accept = 'image/png,image/jpeg';
        berkas.hidden = true;
        berkas.setAttribute('aria-label', 'Pilih berkas logo');
        const unggah = button(organisasi?.logo_url ? 'Ganti logo' : 'Unggah logo', 'sidik-tombol-garis sidik-kecil-tombol');
        unggah.dataset.aksi = 'unggah-logo';
        unggah.disabled = organisasi === undefined;
        unggah.addEventListener('click', () => berkas.click());
        berkas.addEventListener('change', () => {
            const dipilih = berkas.files?.[0];
            berkas.value = '';
            if (dipilih !== undefined) {
                void unggahLogo(dipilih);
            }
        });
        const baru = kartu('Logo', IKON.unggah, isi);
        const aksi = el('div', 'sidik-kartu-isi');
        aksi.append(unggah, berkas);
        if (organisasi?.logo_url) {
            const hapus = button('Hapus logo', 'sidik-tombol-garis sidik-kecil-tombol sidik-tombol-garis-bahaya');
            hapus.dataset.aksi = 'hapus-logo';
            hapus.addEventListener('click', () => void hapusLogo());
            aksi.append(hapus);
        }
        aksi.append(el('span', 'sidik-kecil sidik-teks2', 'PNG atau JPG, maksimal 2 MB.'));
        baru.append(aksi);
        kartuLogo.replaceChildren(baru);
    }

    async function unggahLogo(berkas: File): Promise<void> {
        const salah = periksaBerkasLogo(berkas);
        if (salah !== null) {
            lapor(salah);
            return;
        }
        lapor('Mengunggah logo...');
        try {
            await opsi.client.unggahLogoOrganisasi(berkas, berkas.name);
            organisasi = await opsi.client.organisasi();
            if (!disposed) {
                lapor('Logo disimpan.');
                gambarOrganisasi();
            }
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error) && !disposed) {
                lapor(`Logo gagal diunggah. ${pesanGalatAkun(error)}`);
            }
        }
    }

    async function hapusLogo(): Promise<void> {
        const ya = await dialog.tanya(akar, {
            judul: 'Hapus logo?',
            teks: 'Logo tidak lagi tampil di sertifikat berikutnya. Sertifikat yang sudah terbit tidak berubah.',
            labelYa: 'Hapus logo',
            labelBatal: 'Batal',
            bahaya: true,
        });
        if (!ya || disposed) {
            return;
        }
        try {
            await opsi.client.hapusLogoOrganisasi();
            organisasi = await opsi.client.organisasi();
            if (!disposed) {
                lapor('Logo dihapus.');
                gambarOrganisasi();
            }
        } catch (error) {
            if (!opsi.tanganiKedaluwarsa(error) && !disposed) {
                lapor(`Logo gagal dihapus. ${pesanGalatAkun(error)}`);
            }
        }
    }

    function gambarSettings(): void {
        const ubah = button('Ubah', 'sidik-tombol-garis sidik-kecil-tombol');
        ubah.dataset.aksi = 'ubah-pengaturan-sertifikat';
        ubah.disabled = organisasi === undefined;
        ubah.addEventListener('click', () => void ubahSettings());
        const bagian: HTMLElement[] = [];
        if (organisasi !== undefined) {
            const o = organisasi;
            bagian.push(teksBaris(SETTINGS_ORGANISASI.map((d) => [d.label, tampilSetting(d, o.settings[d.kunci])] as const)));
        } else {
            const isi = el('div', 'sidik-kartu-isi');
            isi.append(...elemenStatusOrganisasi(true));
            bagian.push(isi);
        }
        const baru = kartu('Pengaturan sertifikat', IKON.pengaturan, ...bagian);
        baru.querySelector('.sidik-kartu-kepala')?.append(ubah);
        kartuSettings.replaceChildren(baru);
    }

    async function ubahSettings(): Promise<void> {
        const awal = organisasi;
        if (awal === undefined) {
            return;
        }
        const nilaiAwal = nilaiAwalSettings(awal);
        const ok = await dialog.isian(akar, {
            judul: 'Ubah pengaturan sertifikat',
            pengantar: 'Kosongkan isian untuk memakai bawaan server.',
            labelKirim: 'Simpan',
            fields: SETTINGS_ORGANISASI.map((d) => ({
                nama: d.kunci,
                label: d.label,
                jenis: d.jenis === 'ya-tidak' ? ('pilih' as const) : ('teks' as const),
                nilai: nilaiAwal[d.kunci],
                pilihan: d.jenis === 'ya-tidak' ? [{ nilai: '', label: BAWAAN_PILIHAN }, { nilai: 'ya', label: 'Ya' }, { nilai: 'tidak', label: 'Tidak' }] : undefined,
                bantuan: d.min !== undefined && d.maks !== undefined ? `Antara ${d.min} dan ${d.maks}.` : undefined,
            })),
            kirim: async (nilai) => {
                const hasil = periksaFormSettings(nilai, awal);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                if (hasil.tanpaPerubahan === true) {
                    return { pesan: 'Tidak ada perubahan untuk dikirim.' };
                }
                const isi = hasil.isi;
                const dijawab = await cobaKirim(
                    async () => {
                        organisasi = await opsi.client.simpanOrganisasi({ settings: isi });
                    },
                    opsi.tanganiKedaluwarsa,
                    SETTINGS_ORGANISASI.map((d) => `settings.${d.kunci}`)
                );
                // The server names a field `settings.kunci`; the form names it `kunci`.
                if (dijawab?.galat === undefined) {
                    return dijawab;
                }
                return { ...dijawab, galat: Object.fromEntries(Object.entries(dijawab.galat).map(([k, v]) => [k.replace(/^settings\./, ''), v])) };
            },
        });
        if (ok && !disposed) {
            lapor('Pengaturan sertifikat disimpan.');
            gambarOrganisasi();
        }
    }

    /** Status for the organisation profile while it is not here yet: a wait text, or after a failure the reason and a retry. */
    function elemenStatusOrganisasi(ringkas = false): HTMLElement[] {
        if (galatOrganisasi === undefined) {
            return [el('p', 'sidik-kecil sidik-teks2', 'Memuat...')];
        }
        const coba = button('Coba lagi', 'sidik-tombol-garis sidik-kecil-tombol');
        coba.dataset.aksi = 'coba-profil-organisasi';
        coba.addEventListener('click', () => {
            galatOrganisasi = undefined;
            gambarOrganisasi();
            void muatOrganisasi();
        });
        // The full reason is shown once (profile card); the other cards only point at it.
        return [el('p', 'sidik-kecil sidik-teks2', ringkas ? 'Profil organisasi belum terbaca.' : galatOrganisasi), coba];
    }

    async function muatOrganisasi(): Promise<void> {
        if (state === undefined || state.izin.role !== 'super_admin') {
            return;
        }
        // A server that never answers must not leave the cards on "Memuat..." forever.
        const BATAS_MUAT_MS = 15000;
        const BATAS_WAKTU = Symbol('batas-waktu-profil');
        let pewaktu: ReturnType<typeof setTimeout> | undefined;
        const batas = new Promise<never>((_, tolak) => {
            pewaktu = setTimeout(() => tolak(BATAS_WAKTU), BATAS_MUAT_MS);
        });
        try {
            const hasil = await Promise.race([opsi.client.organisasi(), batas]);
            if (!disposed) {
                organisasi = hasil;
                galatOrganisasi = undefined;
            }
        } catch (error) {
            if (opsi.tanganiKedaluwarsa(error) || disposed) {
                return;
            }
            galatOrganisasi = error === BATAS_WAKTU
                ? 'Server belum merespons. Coba lagi.'
                : `Profil organisasi gagal dimuat. ${pesanGalatAkun(error)}`;
        } finally {
            clearTimeout(pewaktu);
        }
        gambarOrganisasi();
    }

    async function ubahOrganisasi(): Promise<void> {
        const awal = organisasi;
        if (awal === undefined) {
            return;
        }
        const nilaiAwal = nilaiAwalOrganisasi(awal);
        const ok = await dialog.isian(akar, {
            judul: 'Ubah profil organisasi',
            pengantar: 'Hanya isian yang berubah yang dikirim. Perubahan tercatat di audit server.',
            labelKirim: 'Simpan',
            fields: KUNCI_ORGANISASI.map((k) => ({
                nama: k,
                label: LABEL_ORGANISASI[k],
                jenis: k === 'email' ? ('email' as const) : ('teks' as const),
                nilai: nilaiAwal[k],
                wajib: k === 'nama',
                bantuan: k.startsWith('akreditasi_') ? 'TTTT-BB-HH, boleh kosong.' : undefined,
            })),
            kirim: async (nilai) => {
                const hasil = periksaFormOrganisasi(nilai, awal);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                if (hasil.tanpaPerubahan === true) {
                    return { pesan: 'Tidak ada perubahan untuk dikirim.' };
                }
                const isi = hasil.isi;
                return cobaKirim(
                    async () => {
                        organisasi = await opsi.client.simpanOrganisasi(isi);
                    },
                    opsi.tanganiKedaluwarsa,
                    [...KUNCI_ORGANISASI]
                );
            },
        });
        if (ok && !disposed) {
            lapor('Profil organisasi disimpan.');
            gambarOrganisasi();
        }
    }

    function gambarTampilan(): void {
        const kini = opsi.bacaTema();
        const grup = el('div', 'sidik-kartu-isi');
        for (const [mode, label] of [['terang', 'Terang'], ['gelap', 'Gelap']] as const) {
            const tombol = button(label, kini === mode ? 'sidik-tombol sidik-kecil-tombol' : 'sidik-tombol-garis sidik-kecil-tombol');
            tombol.setAttribute('aria-pressed', String(kini === mode));
            tombol.addEventListener('click', () => {
                opsi.onTema(mode);
                gambarTampilan();
            });
            grup.append(tombol);
        }
        grup.style.display = 'flex';
        grup.style.gap = '8px';
        kartuTampilan.replaceChildren(kartu('Tampilan', IKON.pengaturan, grup));
    }

    function gambarServer(): void {
        const muatUlang = button('Periksa ulang', 'sidik-tombol-garis sidik-kecil-tombol');
        muatUlang.prepend(icon(IKON.muatUlang, 16));
        muatUlang.disabled = kesehatan.tahap === 'memuat';
        muatUlang.addEventListener('click', () => void muat());
        const sambungan = teksBaris([
            ['Server', opsi.host === '' ? '-' : opsi.host],
            ['Versi Studio', opsi.versiKlien],
        ]);
        const bagian: HTMLElement[] = [sambungan];
        if (kesehatan.tahap === 'memuat') {
            bagian.push(el('p', 'sidik-kecil sidik-teks2 sidik-kartu-isi', 'Memeriksa server...'));
        } else if (kesehatan.tahap === 'gagal') {
            const kotak = el('div', 'sidik-kartu-isi');
            kotak.append(el('p', 'sidik-teks2', TEKS_SERVER_TAK_TERJANGKAU));
            bagian.push(kotak);
        } else {
            const data = kesehatan.data;
            bagian.push(tabelBaris(barisServer(data)), tabelBaris(barisLayanan(data)));
            if (data.alasan.length > 0) {
                const alasan = el('div', 'sidik-kartu-isi');
                alasan.append(el('p', 'sidik-kecil', `Alasan server: ${data.alasan.join('; ')}`));
                bagian.push(alasan);
            }
        }
        const baru = kartu('Koneksi API', IKON.server, ...bagian);
        baru.querySelector('.sidik-kartu-kepala')?.append(muatUlang);
        kartuServer.replaceChildren(baru);
    }

    async function muat(): Promise<void> {
        urutan += 1;
        const saya = urutan;
        kesehatan = { tahap: 'memuat' };
        gambarServer();
        let berikut: StatusKesehatan;
        try {
            berikut = { tahap: 'ada', data: await opsi.muatKesehatan() };
        } catch {
            berikut = { tahap: 'gagal' };
        }
        if (disposed || saya !== urutan) {
            return;
        }
        kesehatan = berikut;
        gambarServer();
    }

    gambarTampilan();
    gambarServer();

    return {
        el: akar,
        perbarui(next) {
            state = next;
            setelanStudio.perbarui(next);
            gambarAkun();
            gambarOrganisasi();
        },
        aktif() {
            gambarTampilan();
            void muat();
            void muatOrganisasi();
            setelanStudio.aktif();
        },
        dispose() {
            disposed = true;
            setelanStudio.dispose?.();
            dialog.batalkanSemua();
        },
    };
}
