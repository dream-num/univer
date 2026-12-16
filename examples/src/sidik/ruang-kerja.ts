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

/**
 * The signed-in part of Studio: the shell of the old Flutter Studio, its pages and the one Univer sheet stage.
 * It lives from sign in to sign out. Sign out, an ended session and an outdated client all dispose it, so no
 * master stays in the page after the account leaves.
 */

import type { HasilImpor } from '@sidik/xlsx-import';
import type { IWorkbookData, Univer } from '@univerjs/core';
import type { FUniver } from '@univerjs/core/facade';
import type { IPreset } from '@univerjs/presets';
import { imporBytes, imporFile, tambalXlsx } from '@sidik/xlsx-import';
import { DOCS_NORMAL_EDITOR_UNIT_ID_KEY, ICommandService, IContextService, LocaleType } from '@univerjs/core';
import { CalculationMode, UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import { UniverSheetsFindReplacePreset } from '@univerjs/preset-sheets-find-replace';
import { createUniver } from '@univerjs/presets';
import { DISABLE_AUTO_FOCUS_KEY } from '@univerjs/ui';
import type { LoadExampleLocale } from '../mount-example';
import type { IWorkbenchMountOptions } from '../workbench-settings';
import type { IStudioClient } from './api/client';
import type { IWorkbookRingkas } from './api/tipe';
import type { KunciBagian } from './bagian';
import type { KunciTab } from './kelola-inti';
import type { HasilCobaSandi, PenyediaSandi } from './master-loader';
import type { PetaProteksi } from './proteksi-lembar';
import type { IServerController } from './server-controller';
import type { ICangkang } from './ui/cangkang';
import type { IDialogSesi } from './ui/dialog-sesi';
import type { ITelusurSel } from './ui/telusur-sel';
import type { ModeTema } from './ui/tema';
import type { IHalaman, StateMasuk } from './ui/tipe';
import type { IUniverData } from './ui/univer-host';
import { applyWorkbenchUIChrome, createUniverDisposer } from '../mount-example';
import { getEffectiveWorkbenchRegion } from '../workbench-settings';
import { bacaTotalLencana, bolehKelolaAkun } from './akun-logika';
import { bacaKesehatan, bacaKesehatanLengkap } from './api/kesehatan';
import { alamatApi, VERSI_KLIEN } from './api/konfigurasi';
import { bolehBagian, cariBagian } from './bagian';
import { rumusUntukExcel, siapkanUnduhan } from './ekspor-xlsx';
import { adalahBerkasMaster, galatKunciJenis, hasilGalatImporBaru, susunOpsiImporBaru, TEKS_IMPOR_BARU_BERHASIL } from './impor-jenis-logika';
import { pasangKetukGanda } from './ketuk-ganda';
import { muatMasterSunting } from './master-loader';
import { mulaiPantauFokus } from './pantau-fokus';
import { daftarkanPenjagaPerubahan } from './pembaruan-versi';
import { bacaPetaProteksi, bukaProteksi } from './proteksi-lembar';
import { bersihkanSandi, bolehSimpanVersi, galatAlasan, hitungPerubahan, pesanGalatSimpan, ringkasPerubahan, susunOpsiImpor, TEKS_SIMPAN_BERHASIL, teksDaftarPerubahan } from './simpan-versi-logika';
import { createAcuan } from './ui/acuan';
import { cobaKirim } from './ui/aksi-akun';
import { createAkunMenunggu } from './ui/akun-menunggu';
import { createBeranda } from './ui/beranda';
import { createCangkang } from './ui/cangkang';
import { createDaftarWorkbook } from './ui/daftar-workbook';
import { bukaDialogIsian } from './ui/dialog-isian';
import { denganSandiBerkas, mintaSandiBerkas } from './ui/dialog-sandi-berkas';
import { createDialogSesi } from './ui/dialog-sesi';
import { createFitur } from './ui/fitur';
import { createFormulir } from './ui/formulir';
import { createGerbangMaster } from './ui/gerbang-master';
import { createImpor, JUDUL_IMPOR } from './ui/impor';
import { createKelola } from './ui/kelola';
import { createLembarHitung } from './ui/lembar-hitung';
import { createLembarKerjaAlat } from './ui/lembar-kerja-alat';
import { catatanBerkas, createPanggung } from './ui/panggung';
import { createPengajuanAkun } from './ui/pengajuan-akun';
import { createPengaturan } from './ui/pengaturan';
import { createPengesahan } from './ui/pengesahan';
import { createPengguna } from './ui/pengguna';
import { createRiwayat } from './ui/riwayat';
import { createRumus } from './ui/rumus';
import { createSesiSertifikat } from './ui/sesi-sertifikat';
import { createStandarAlat } from './ui/standar-alat';
import { pasangTelusurSel } from './ui/telusur-sel';
import { bacaTema, simpanTema, terapkanTema } from './ui/tema';
import { createUjiAlur } from './ui/uji-alur';
import { simpanBerkas } from './ui/unduh-xlsx';
import { adalahRiwayat, labelJenis } from './workbook-daftar';

export const TEKS_TANPA_IZIN_IMPOR = 'Akun ini tidak punya izin mengimpor berkas.';
const JEDA_PESAN_MS = 4000;

export interface IRuangKerjaOpsi {
    state: StateMasuk;
    controller: IServerController;
    /** Host of the server for the status bar. Never a URL. */
    host: string;
    /** The element that carries the light or dark choice. */
    akarTema: HTMLElement;
    options: IWorkbenchMountOptions;
    localePack: Awaited<ReturnType<LoadExampleLocale>>;
}

export interface IRuangKerja {
    readonly el: HTMLElement;
    perbarui: (state: StateMasuk) => void;
    /** Loads one master from the server and shows it on the stage. Rejects when it cannot be loaded or shown. */
    bukaMaster: (id: number, client: IStudioClient) => Promise<void>;
    dispose: () => void;
}

interface IEntriStudio {
    key: string;
    result: HasilImpor;
    /** `server` is a master from the API (read only unless `bytes` is set); `lokal` is a file the user dropped on the stage. */
    sumber: 'server' | 'lokal';
    /** An old version of a master. */
    riwayat: boolean;
    serverId?: number;
    /** The original file of an active server master opened for editing. Undefined: a snapshot, read only. */
    bytes?: Uint8Array;
    /** Name of that file, with its extension. */
    namaBerkas?: string;
    /** The sandi of an encrypted original. Memory only; cleared when the tab closes and when the workbench is disposed. */
    sandi?: string;
    /** Short notice shown under the tabs (why a master is a view only). */
    catatan?: string;
    /** Latest state of the workbook, captured when the user leaves the tab. Undefined until then. */
    snapshot?: IWorkbookData;
    /** Copy of the workbook as the import made it, taken before Univer touches it. The patch compares the sheet to this. */
    awal?: IWorkbookData;
    /** Sheet protection the import found in the file. Applied when the workbook opens, until a super admin opens it up. */
    proteksi?: PetaProteksi;
}

/** Workbench locale ids are the same strings as `LocaleType`; resolve through the enum so the types agree. */
function keLocaleUniver(locale: string): LocaleType {
    return Object.values(LocaleType).find((value) => value === locale) ?? LocaleType.EN_US;
}

async function imporSatu(file: File): Promise<HasilImpor> {
    try {
        return await imporFile(file);
    } catch (error) {
        // Reading the file itself failed (for example a directory or a revoked handle).
        return {
            status: 'galat',
            nama: file.name,
            ukuran: file.size,
            pesan: error instanceof Error ? error.message : String(error),
        };
    }
}

/**
 * The Excel view of a file opened through Impor: conditional formatting, data validation, links, notes, images, filter and sort.
 * Loaded only when the stage first needs it, so the page that signs in does not pay for it. The master data screens
 * (Data Acuan, Kelola Data, Kelola Alat) never get these plugins.
 */
async function muatPresetTampilanExcel(): Promise<IPreset[]> {
    const [kondisional, validasi, tautan, catatan, gambar, filter, urut] = await Promise.all([
        import('@univerjs/preset-sheets-conditional-formatting'),
        import('@univerjs/preset-sheets-data-validation'),
        import('@univerjs/preset-sheets-hyper-link'),
        import('@univerjs/preset-sheets-note'),
        import('@univerjs/preset-sheets-drawing'),
        import('@univerjs/preset-sheets-filter'),
        import('@univerjs/preset-sheets-sort'),
    ]);
    return [
        kondisional.UniverSheetsConditionalFormattingPreset(),
        validasi.UniverSheetsDataValidationPreset(),
        tautan.UniverSheetsHyperLinkPreset(),
        catatan.UniverSheetsNotePreset(),
        gambar.UniverSheetsDrawingPreset(),
        filter.UniverSheetsFilterPreset(),
        urut.UniverSheetsSortPreset(),
    ];
}

/** The sheet of the Kelola Data workbook a menu item opens first. */
const TAB_BAGIAN: Readonly<Partial<Record<KunciBagian, KunciTab>>> = {
    kelolaData: 'parameter',
    kelolaAlat: 'alat',
    kelolaPelanggan: 'pelanggan',
    kelolaKemampuan: 'kemampuan',
    kelolaDataLain: 'data',
};

let hitungEntri = 0;

function kunciEntri(): string {
    hitungEntri += 1;
    return `berkas-${hitungEntri}`;
}

function pesanGalat(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

export function createRuangKerja(opsi: IRuangKerjaOpsi): IRuangKerja {
    const { controller, options } = opsi;
    let state = opsi.state;
    let tema: ModeTema = bacaTema();
    let disposed = false;
    let univerAPI: FUniver | undefined;
    let lepasUniver: (() => void) | undefined;
    // "Telusuri sel" of the workbook on the stage. Made for a file opened through Impor, removed when the tab changes or closes.
    let telusur: ITelusurSel | undefined;
    let timerPesan: ReturnType<typeof setTimeout> | undefined;

    const entries: IEntriStudio[] = [];
    let kunciAktifEntri: string | undefined;
    let bagianAktif: KunciBagian = 'beranda';
    // Tab switches, imports and opening a master touch the one Univer instance, so they run one at a time.
    let antrean: Promise<unknown> = Promise.resolve();

    const cangkang: ICangkang = createCangkang({
        host: opsi.host,
        pengguna: state.pengguna,
        izin: state.izin,
        tema,
        muatKesehatan: () => bacaKesehatan(alamatApi()),
        onPilih: (kunci) => bukaBagian(kunci),
        onKeluar: () => void controller.logout(),
        onTema: (mode) => aturTema(mode),
    });

    function aturTema(mode: ModeTema): void {
        tema = mode;
        simpanTema(mode);
        terapkanTema(opsi.akarTema, mode);
        cangkang.setTema(mode);
        univerAPI?.toggleDarkMode(mode === 'gelap');
        kelola.setTema(mode === 'gelap');
        standarAlat.setTema(mode === 'gelap');
    }

    const beranda = createBeranda({
        onBuka: () => bukaBagian('workbookAlat'),
        onCobaLagi: () => void controller.muatUlang(''),
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        onBukaBagian: (kunci) => bukaBagian(kunci),
    });
    const daftar = createDaftarWorkbook({
        onCari: (cari) => void controller.muatUlang(cari),
        onBuka: (id) => void controller.buka(id),
        onRiwayat: (workbook) => bukaRiwayat(workbook),
        onJadikanUtama: (workbook) => jadikanUtama(workbook),
        onCobaLagi: () => void controller.muatUlang(),
    });
    const gerbangMaster = createGerbangMaster({
        client: () => controller.client,
        onTerbuka: () => {
            if (bagianAktif === 'workbookAlat') {
                tampilkanHalaman(daftar, cariBagian('workbookAlat').label);
            }
        },
        onGalat: (error) => controller.tanganiKedaluwarsa(error),
    });
    const riwayat = createRiwayat({
        ambil: async (id) => {
            try {
                return await controller.client.riwayat(id);
            } catch (error) {
                // A 426 is not a failure of this page: the whole Studio must be updated.
                controller.tanganiKedaluwarsa(error);
                throw error;
            }
        },
        onKembali: () => bukaBagian('workbookAlat'),
        onBuka: (id) => void controller.buka(id),
    });
    const impor = createImpor({ onBerkas: (berkas) => tambahBerkas(berkas), onJenisBaru: (berkas) => imporJenisBaru(berkas) });
    // One grid screen for the master data lists (Parameter Metode, Standar, Alat, Pelanggan, CMC); the menu item picks the one list it shows. A cell is saved as it is edited.
    const kelola = createKelola({
        client: controller.client,
        buatUniver: buatUniverKelola,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        onBukaPengesahan: () => bukaBagian('pengesahan'),
        onBukaDataAcuan: () => bukaBagian('standarAlat'),
    });
    const pengguna = createPengguna({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
    });
    const akunMenunggu = createAkunMenunggu({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        onBerubah: () => void muatLencana(),
    });
    const pengajuanAkun = createPengajuanAkun({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        onBerubah: () => void muatLencana(),
    });
    // The Data Acuan screen lives inside "Standar & acuan per alat" (its Koreksi tab): one menu, no second screen.
    const standarAlat = createStandarAlat({
        client: controller.client,
        buatUniver: buatUniverData,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        buatAcuan: (tambahan) =>
            createAcuan({
                client: controller.client,
                buatUniver: buatUniverData,
                tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
                onBukaPengesahan: () => bukaBagian('pengesahan'),
                ...tambahan,
            }),
    });
    const fitur = createFitur({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
    });
    const rumus = createRumus({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        onBuka: (kunci) => bukaBagian(kunci),
    });
    const formulir = createFormulir({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
    });
    const lembarKerjaAlat = createLembarKerjaAlat({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
    });
    const ujiAlur = createUjiAlur({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
    });
    const sesiSertifikat = createSesiSertifikat({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
    });
    const pengesahan = createPengesahan({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        onBukaDataAcuan: () => bukaBagian('standarAlat'),
    });
    const lembarHitung = createLembarHitung({
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
        onBukaWorkbook: (id) => void controller.buka(id),
        onBukaPengesahan: () => bukaBagian('pengesahan'),
    });
    const pengaturan = createPengaturan({
        host: opsi.host,
        versiKlien: VERSI_KLIEN,
        muatKesehatan: () => bacaKesehatanLengkap(alamatApi()),
        bacaTema: () => tema,
        onTema: (mode) => aturTema(mode),
        onKeluar: () => void controller.logout(),
        client: controller.client,
        tanganiKedaluwarsa: (error) => controller.tanganiKedaluwarsa(error),
    });
    const panggung = createPanggung({
        onKembali: () => bukaBagian('workbookAlat'),
        onPilih: (key) => jalankanDiam(() => aktifkan(key)),
        onTutup: (key) => jalankanDiam(() => tutupEntri(key)),
        onBerkas: (berkas) => tambahBerkas(berkas),
        onUnduh: () => void unduhAktif(),
        onSimpan: () => simpanVersiBaru(),
        onBukaProteksi: () => jalankanDiam(() => bukaProteksiAktif()),
    });
    const semuaHalaman: IHalaman[] = [beranda, daftar, gerbangMaster, riwayat, impor, kelola, pengguna, akunMenunggu, pengajuanAkun, standarAlat, fitur, ujiAlur, sesiSertifikat, formulir, lembarKerjaAlat, rumus, pengesahan, lembarHitung, pengaturan];

    // Another device may have changed the data while this tab was in the background: refetch the read-mostly screens
    // when the tab regains focus, and poll the data-heavy ones. Grids and edit forms are left alone (a refetch would
    // throw away what is being typed).
    const SEGAR_SAAT_FOKUS: readonly KunciBagian[] = ['beranda', 'kelolaPengguna', 'akunMenunggu', 'pengajuanAkun', 'sesiSertifikat', 'pengesahan', 'workbookAlat'];
    const SEGAR_POLL: readonly KunciBagian[] = ['pengesahan', 'sesiSertifikat', 'workbookAlat'];
    function halamanTampil(): boolean {
        return !disposed && !cangkang.halaman.hidden;
    }
    const lepasFokus = mulaiPantauFokus({
        bolehSegarkan: () => halamanTampil() && SEGAR_SAAT_FOKUS.includes(bagianAktif),
        bolehPoll: () => halamanTampil() && SEGAR_POLL.includes(bagianAktif),
        segarkan: () => {
            switch (bagianAktif) {
                case 'kelolaPengguna':
                    pengguna.aktif();
                    break;
                case 'akunMenunggu':
                    akunMenunggu.aktif();
                    break;
                case 'pengajuanAkun':
                    pengajuanAkun.aktif();
                    break;
                case 'sesiSertifikat':
                    sesiSertifikat.aktif();
                    break;
                case 'pengesahan':
                    pengesahan.aktif();
                    break;
                case 'workbookAlat':
                    void controller.muatUlang();
                    break;
                default: beranda.aktif();
            }
        },
    });

    // The stage sits next to the page in the content area; only one of them shows.
    panggung.el.hidden = true;
    cangkang.isi.append(panggung.el);

    let dialog: IDialogSesi | undefined;

    function jalankan(tugas: () => Promise<void>): Promise<void> {
        const hasil = antrean.then(tugas);
        antrean = hasil.catch(() => undefined);
        return hasil;
    }

    /** For actions without a caller to report to: the error goes to the status line of the stage. */
    function jalankanDiam(tugas: () => Promise<void>): void {
        jalankan(tugas).catch((error) => {
            if (!disposed) {
                panggung.setStatus(`Galat: ${pesanGalat(error)}`);
            }
        });
    }

    function pesanSementara(teks: string): void {
        panggung.setStatus(teks);
        if (timerPesan !== undefined) {
            clearTimeout(timerPesan);
        }
        timerPesan = setTimeout(() => {
            timerPesan = undefined;
            panggung.setStatus(undefined);
        }, JEDA_PESAN_MS);
    }

    function tampil(tampilan: 'halaman' | 'panggung'): void {
        cangkang.halaman.hidden = tampilan !== 'halaman';
        panggung.el.hidden = tampilan !== 'panggung';
    }

    function tampilkanHalaman(halaman: IHalaman, judul: string): void {
        cangkang.halaman.replaceChildren(halaman.el);
        cangkang.setJudul(judul);
        cangkang.halaman.scrollTop = 0;
        tampil('halaman');
    }

    function bukaBagian(kunci: KunciBagian): void {
        bagianAktif = kunci;
        cangkang.setAktif(kunci);
        switch (kunci) {
            case 'kelolaData':
            case 'kelolaAlat':
            case 'kelolaPelanggan':
            case 'kelolaKemampuan':
            case 'kelolaDataLain':
                // One grid screen for all of them; the menu item picks the one list it shows. The grid needs its place
                // on screen before Univer is made, so it loads after the page is shown.
                tampilkanHalaman(kelola, cariBagian(kunci).label);
                kelola.aktif(TAB_BAGIAN[kunci]);
                break;
            case 'kelolaPengguna':
                tampilkanHalaman(pengguna, cariBagian(kunci).label);
                pengguna.aktif();
                break;
            case 'akunMenunggu':
                tampilkanHalaman(akunMenunggu, cariBagian(kunci).label);
                akunMenunggu.aktif();
                break;
            case 'pengajuanAkun':
                tampilkanHalaman(pengajuanAkun, cariBagian(kunci).label);
                pengajuanAkun.aktif();
                break;
            case 'standarAlat':
                tampilkanHalaman(standarAlat, cariBagian(kunci).label);
                standarAlat.aktif();
                break;
            case 'saklarFitur':
                tampilkanHalaman(fitur, cariBagian(kunci).label);
                fitur.aktif();
                break;
            case 'rumus':
                tampilkanHalaman(rumus, cariBagian(kunci).label);
                rumus.aktif();
                break;
            case 'ujiAlur':
                tampilkanHalaman(ujiAlur, cariBagian(kunci).label);
                ujiAlur.aktif();
                break;
            case 'sesiSertifikat':
                tampilkanHalaman(sesiSertifikat, cariBagian(kunci).label);
                sesiSertifikat.aktif();
                break;
            case 'lembarKerjaAlat':
                tampilkanHalaman(lembarKerjaAlat, cariBagian(kunci).label);
                lembarKerjaAlat.aktif();
                break;
            case 'formulir':
                tampilkanHalaman(formulir, cariBagian(kunci).label);
                formulir.aktif();
                break;
            case 'pengesahan':
                tampilkanHalaman(pengesahan, cariBagian(kunci).label);
                pengesahan.aktif();
                break;
            case 'lembarHitung':
                tampilkanHalaman(lembarHitung, cariBagian(kunci).label);
                lembarHitung.aktif();
                break;
            case 'pengaturan':
                tampilkanHalaman(pengaturan, cariBagian(kunci).label);
                pengaturan.aktif();
                break;
            case 'workbookAlat':
                if (gerbangMaster.perluSandi()) {
                    tampilkanHalaman(gerbangMaster, cariBagian(kunci).label);
                    gerbangMaster.siapkan();
                } else {
                    tampilkanHalaman(daftar, cariBagian(kunci).label);
                }
                break;
            case 'impor':
                tampilkanHalaman(impor, JUDUL_IMPOR);
                break;
            default:
                // The search of the list does not follow the user to Beranda.
                if (state.cari !== '') {
                    void controller.muatUlang('');
                }
                tampilkanHalaman(beranda, cariBagian('beranda').label);
                beranda.aktif();
        }
    }

    /** Asks for a reason, then makes the workbook the main one of its tool kind. The old main one stays as "versi lain". */
    function jadikanUtama(workbook: IWorkbookRingkas): void {
        bukaDialogIsian(cangkang.el, {
            judul: 'Jadikan utama',
            pengantar: `${workbook.nama} jadi workbook utama untuk ${labelJenis(workbook.grup).toLowerCase()}. Yang utama sekarang jadi versi lain, tidak dihapus.`,
            fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. Minimal 5 huruf.' }],
            labelKirim: 'Jadikan utama',
            kirim: async (nilai) => {
                const alasan = (nilai.alasan ?? '').trim();
                const salah = galatAlasan(alasan);
                if (salah !== undefined) {
                    return { galat: { alasan: salah } };
                }
                const hasil = await cobaKirim(() => controller.client.jadikanUtama(workbook.id, alasan), (error) => controller.tanganiKedaluwarsa(error), ['alasan']);
                if (hasil === undefined) {
                    await controller.muatUlang();
                    pesanSementara(`${workbook.nama} sekarang jadi workbook utama.`);
                }
                return hasil;
            },
        });
    }

    function bukaRiwayat(workbook: IWorkbookRingkas): void {
        bagianAktif = 'workbookAlat';
        cangkang.setAktif('workbookAlat');
        riwayat.tampilkan(workbook);
        // The page carries its own header with the master name. The top bar keeps the section title.
        tampilkanHalaman(riwayat, cariBagian('workbookAlat').label);
    }

    /** Downloads the workbook on the stage as .xlsx: what the sheet shows now, else the last captured state of the tab. */
    async function unduhAktif(): Promise<void> {
        const entri = cariEntri(kunciAktifEntri);
        if (entri === undefined || entri.result.status !== 'ok') {
            panggung.setStatus('Tidak ada lembar yang bisa diunduh.');
            return;
        }
        const data = univerAPI?.getActiveWorkbook()?.save() ?? entri.snapshot ?? entri.result.data;
        try {
            // A file opened through Impor is patched (its own bytes, only changed cells rewritten); anything else is built.
            const unduhan = await siapkanUnduhan({
                nama: entri.result.nama,
                kini: data,
                asli: entri.sumber === 'lokal' ? entri.result.bytes : entri.bytes,
                awal: entri.sumber === 'lokal' || entri.bytes !== undefined ? entri.awal : undefined,
            });
            simpanBerkas(unduhan.bytes, unduhan.nama, unduhan.tipe);
            panggung.setStatus(`${unduhan.nama} diunduh${unduhan.mode === 'tambal' ? ' (berkas asli, hanya sel yang berubah ditambal)' : ''}.`);
            if (unduhan.peringatan.length > 0) {
                panggung.setCatatan([...catatanBerkas(entri.result, false), ...unduhan.peringatan]);
            }
        } catch (error) {
            panggung.setStatus(`Unduh gagal: ${pesanGalat(error)}`);
        }
    }

    /** The dialog "Sandi workbook" for an encrypted original. The sandi is checked by the server on each try. */
    const tanyaSandiDialog: PenyediaSandi = async (coba: (sandi: string) => Promise<HasilCobaSandi>) => {
        const { selesai } = bukaDialogIsian(cangkang.el, {
            judul: 'Sandi workbook',
            fields: [{ nama: 'sandi', label: 'Sandi', jenis: 'sandi', wajib: true }],
            labelKirim: 'Buka',
            labelBatal: 'Lihat saja',
            kirim: async (nilai) => {
                const sandi = nilai.sandi ?? '';
                if (sandi === '') {
                    return { galat: { sandi: 'Isi sandi.' } };
                }
                try {
                    return (await coba(sandi)) === 'ok' ? undefined : { galat: { sandi: 'Sandi salah.' } };
                } catch (error) {
                    controller.tanganiKedaluwarsa(error);
                    return { pesan: bersihkanSandi(`Gagal buka: ${pesanGalat(error)}`, sandi) };
                }
            },
        });
        await selesai;
    };

    function simpanVersiBaru(): void {
        const entri = cariEntri(kunciAktifEntri);
        const api = univerAPI;
        if (entri === undefined || api === undefined || !bolehSimpanVersi(entri) || entri.awal === undefined
            || entri.bytes === undefined || entri.serverId === undefined) {
            return;
        }
        const { awal, bytes, serverId, sandi } = entri;
        const namaBerkas = entri.namaBerkas ?? `${entri.result.nama}.xlsx`;
        const kini = api.getActiveWorkbook()?.save();
        if (kini === undefined) {
            return;
        }
        const perubahan = hitungPerubahan(awal, kini);
        if (perubahan.total === 0) {
            pesanSementara('Tidak ada perubahan.');
            return;
        }
        bukaDialogIsian(cangkang.el, {
            judul: 'Simpan versi',
            pengantar: ringkasPerubahan(perubahan),
            daftar: teksDaftarPerubahan(perubahan).split('\n'),
            fields: [{ nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true }],
            labelKirim: 'Save',
            kirim: async (nilai) => {
                const alasan = nilai.alasan ?? '';
                const salah = galatAlasan(alasan);
                if (salah !== undefined) {
                    return { galat: { alasan: salah } };
                }
                try {
                    const tambal = await tambalXlsx(bytes, awal, kini, { ubahRumus: rumusUntukExcel, nilaiRumusBaru: true });
                    if (tambal.status !== 'ok') {
                        return { pesan: 'Gagal simpan: struktur berubah.' };
                    }
                    const hasil = await denganSandiBerkas(cangkang.el, namaBerkas, (sandiBerkas) => controller.client.impor({ ...susunOpsiImpor({ namaBerkas, bytes: tambal.bytes, serverId, alasan, sandi }), sandiBerkas }), (e) => controller.tanganiKedaluwarsa(e));
                    // A same-content upload answers `sudah_ada`: nothing new was stored.
                    if (hasil.status === 'sudah_ada') {
                        return { pesan: 'Tidak ada perubahan.' };
                    }
                    // Not through the task queue: opening the new version queues its own task and would wait on this one.
                    void (async () => {
                        await jalankan(() => tutupEntri(entri.key));
                        await controller.muatUlang();
                        if (hasil.id !== null) {
                            await controller.buka(hasil.id);
                        }
                        pesanSementara(TEKS_SIMPAN_BERHASIL);
                    })().catch((error: unknown) => pesanSementara(`Galat: ${pesanGalat(error)}`));
                    return undefined;
                } catch (error) {
                    controller.tanganiKedaluwarsa(error);
                    return { pesan: pesanGalatSimpan(error, sandi) };
                }
            },
        });
    }

    /** "Jenis baru": sends a master with no profile on the server as a new kind. The sandi lives only in the dialog call. */
    function imporJenisBaru(berkas: File): void {
        if (!bolehBagian(cariBagian('impor'), state.izin.boleh)) {
            pesanSementara(TEKS_TANPA_IZIN_IMPOR);
            return;
        }
        if (!adalahBerkasMaster(berkas.name)) {
            pesanSementara('Pilih berkas .xlsx atau .xlsm.');
            return;
        }
        const xlsm = /\.xlsm$/i.test(berkas.name);
        bukaDialogIsian(cangkang.el, {
            judul: 'Jenis baru',
            pengantar: berkas.name,
            fields: [
                { nama: 'kunci', label: 'Nama jenis', jenis: 'teks', bantuan: 'Contoh: timbangan:analitik-5kg. Kosong: dibaca dari nama berkas.' },
                ...(xlsm ? [{ nama: 'sandi', label: 'Sandi (jika ada)', jenis: 'sandi' as const }] : []),
                { nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true },
            ],
            labelKirim: 'Save',
            kirim: async (nilai) => {
                const kunci = nilai.kunci ?? '';
                const sandi = nilai.sandi ?? '';
                const alasan = nilai.alasan ?? '';
                const galat: Record<string, string> = {};
                const salahKunci = galatKunciJenis(kunci);
                const salahAlasan = galatAlasan(alasan);
                if (salahKunci !== undefined) {
                    galat.kunci = salahKunci;
                }
                if (salahAlasan !== undefined) {
                    galat.alasan = salahAlasan;
                }
                if (Object.keys(galat).length > 0) {
                    return { galat };
                }
                try {
                    const bytes = new Uint8Array(await berkas.arrayBuffer());
                    const hasil = await denganSandiBerkas(cangkang.el, berkas.name, (sandiBerkas) => controller.client.impor({ ...susunOpsiImporBaru({ namaBerkas: berkas.name, bytes, alasan, kunciJenis: kunci, sandi }), sandiBerkas }), (e) => controller.tanganiKedaluwarsa(e));
                    void controller.muatUlang().catch(() => undefined);
                    pesanSementara(hasil.status === 'sudah_ada' ? 'Berkas ini sudah ada di server.' : TEKS_IMPOR_BARU_BERHASIL);
                    return undefined;
                } catch (error) {
                    controller.tanganiKedaluwarsa(error);
                    return hasilGalatImporBaru(error, kunci.trim() !== '', sandi);
                }
            },
        });
    }

    /** True when a tab holds an edit that is not saved, so a page reload would lose it. Any doubt counts as an edit. */
    function adaPerubahanBelumDisimpan(): boolean {
        return entries.some((entri) => {
            if (entri.result.status === 'galat') {
                return false;
            }
            if (entri.sumber === 'lokal') {
                return true;
            }
            if (entri.awal === undefined || !bolehSimpanVersi(entri)) {
                return false;
            }
            const kini = entri.key === kunciAktifEntri ? univerAPI?.getActiveWorkbook()?.save() : entri.snapshot;
            return kini !== undefined && hitungPerubahan(entri.awal, kini).total > 0;
        });
    }
    const lepasPenjaga = daftarkanPenjagaPerubahan(adaPerubahanBelumDisimpan);

    // Master Excel asks for its password again after 15 minutes without a click or a key inside the menu.
    const catatAktivitasMaster = (): void => {
        if (bagianAktif === 'workbookAlat') {
            gerbangMaster.catatAktivitas();
        }
    };
    document.addEventListener('pointerdown', catatAktivitasMaster, true);
    document.addEventListener('keydown', catatAktivitasMaster, true);
    const timerGerbang = setInterval(() => {
        if (!disposed && bagianAktif === 'workbookAlat' && gerbangMaster.perluSandi() && !cangkang.el.querySelector('.sidik-gerbang')) {
            tampilkanHalaman(gerbangMaster, cariBagian('workbookAlat').label);
            gerbangMaster.siapkan();
        }
    }, 30_000);

    function cariEntri(key: string | undefined): IEntriStudio | undefined {
        return key === undefined ? undefined : entries.find((entri) => entri.key === key);
    }

    function segarkanTab(): void {
        panggung.setTabs(
            entries.map((entri) => ({ key: entri.key, nama: entri.result.nama, status: entri.result.status })),
            kunciAktifEntri
        );
        const aktif = cariEntri(kunciAktifEntri);
        const hanyaLihat = aktif?.sumber === 'server' && aktif.bytes === undefined;
        panggung.setRingkasan(aktif?.result, hanyaLihat);
        if (aktif?.catatan !== undefined) {
            panggung.setCatatan([aktif.catatan]);
        }
        panggung.setRiwayat(aktif?.riwayat === true);
        panggung.setBacaSaja(hanyaLihat);
        panggung.setBisaSimpan(aktif !== undefined && bolehSimpanVersi(aktif));
    }

    /** One Univer instance in this element, with the locale, region, theme and direction of the workbench. */
    function buatUniver(host: HTMLElement, uiChrome: IWorkbenchMountOptions['uiChrome'], tambahan: IPreset[] = []): { univer: Univer; api: FUniver } {
        const locale = keLocaleUniver(options.locale);
        const { univer, univerAPI: api } = createUniver({
            locale,
            region: keLocaleUniver(getEffectiveWorkbenchRegion(options)),
            locales: { [locale]: opsi.localePack },
            theme: options.theme,
            darkMode: tema === 'gelap',
            direction: options.direction,
            presets: [
                UniverSheetsCorePreset({ container: host, ribbonType: options.ribbonType }),
                UniverSheetsFindReplacePreset(),
                ...tambahan,
            ],
        });
        applyWorkbenchUIChrome(api, uiChrome);
        univer.onDispose(pasangKetukSentuh(host, univer, api));
        return { univer, api };
    }

    /** Touch: tap and drag only select, a double tap opens the keyboard (see ketuk-ganda.ts). Mouse is untouched. */
    function pasangKetukSentuh(host: HTMLElement, univer: Univer, api: FUniver): () => void {
        const injector = univer.__getInjector();
        const konteks = injector.get(IContextService);
        const perintah = injector.get(ICommandService);
        // The sheets UI facade methods are read at call time, never assumed.
        const fasad = api as unknown as {
            getActiveWorkbook: () => { startEditing?: () => boolean } | null;
            addEvent?: (nama: string, panggil: () => void) => { dispose: () => void };
            Event?: { SheetEditEnded?: string };
        };
        return pasangKetukGanda({
            host,
            setTanpaFokusOtomatis: (nilai) => konteks.setContextValue(DISABLE_AUTO_FOCUS_KEY, nilai),
            // The same command the mouse wheel uses (SetScrollRelativeCommand in sheets-ui).
            gulir: (offsetX, offsetY) => {
                void perintah.executeCommand('sheet.command.set-scroll-relative', { offsetX, offsetY });
            },
            fokusInput: () => {
                const input = host.ownerDocument.getElementById(`__editor_${DOCS_NORMAL_EDITOR_UNIT_ID_KEY}`);
                input?.focus({ preventScroll: true });
            },
            mulaiEdit: () => {
                fasad.getActiveWorkbook()?.startEditing?.();
            },
            layarSentuh: () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
            kanvasSheet: (target) => target instanceof HTMLCanvasElement && target.closest('[data-u-comp="editor"]') === null,
            selTerpilih: () => {
                const sel = (fasad.getActiveWorkbook() as unknown as {
                    getActiveSheet?: () => { getSheetId?: () => string; getSelection?: () => { getActiveRange?: () => { getRow?: () => number; getColumn?: () => number } | null } } | null;
                } | null)?.getActiveSheet?.();
                const r = sel?.getSelection?.()?.getActiveRange?.();
                return r?.getRow === undefined || r.getColumn === undefined ? undefined : `${sel?.getSheetId?.()}:${r.getRow()}:${r.getColumn()}`;
            },
            dalamEditor: (target) => target instanceof Element && target.closest('[data-u-comp="editor"]') !== null,
            saatEditSelesai: (panggil) => {
                const nama = fasad.Event?.SheetEditEnded;
                const langganan = nama === undefined ? undefined : fasad.addEvent?.(nama, panggil);
                return () => langganan?.dispose();
            },
        });
    }

    /** Creates Univer the first time a sheet needs it, once the stage is visible and has its size. */
    async function pastikanUniver(): Promise<FUniver> {
        if (univerAPI !== undefined) {
            return univerAPI;
        }
        const tambahan = await muatPresetTampilanExcel();
        if (disposed) {
            throw new Error('Studio sudah ditutup.');
        }
        const { univer, api } = buatUniver(panggung.sheetHost, options.uiChrome, tambahan);
        lepasUniver = createUniverDisposer(panggung.sheetHost, univer, api);
        univerAPI = api;
        return api;
    }

    /**
     * The instance of the Kelola Data workbook: the same as the Data screen, plus the sheet add-ons it needs (filter,
     * sort, dropdowns, notes). They load when the screen is first opened, not when Studio starts.
     */
    async function buatUniverKelola(host: HTMLElement): Promise<IUniverData> {
        const [filter, urut, validasi, catatan] = await Promise.all([
            import('@univerjs/preset-sheets-filter'),
            import('@univerjs/preset-sheets-sort'),
            import('@univerjs/preset-sheets-data-validation'),
            import('@univerjs/preset-sheets-note'),
        ]);
        const { univer, api } = buatUniver(host, 'no-ribbon', [
            filter.UniverSheetsFilterPreset(),
            urut.UniverSheetsSortPreset(),
            validasi.UniverSheetsDataValidationPreset(),
            catatan.UniverSheetsNotePreset(),
        ]);
        let lepas = false;
        return {
            api,
            lepas: () => {
                if (lepas) {
                    return;
                }
                lepas = true;
                univer.dispose();
                host.replaceChildren();
            },
        };
    }

    /**
     * A second instance for the Data screen, apart from the stage so a master on the stage is never touched by the
     * grid. It leaves `window.univer` to the stage and keeps a formula bar but no ribbon.
     */
    function buatUniverData(host: HTMLElement): IUniverData {
        const { univer, api } = buatUniver(host, 'no-ribbon');
        let lepas = false;
        return {
            api,
            lepas: () => {
                if (lepas) {
                    return;
                }
                lepas = true;
                univer.dispose();
                host.replaceChildren();
            },
        };
    }

    /** Keep edits: read the open workbook back into its entry, then remove it from Univer. */
    function tinggalkanWorkbook(): void {
        panggung.setBisaBukaProteksi(false);
        telusur?.dispose();
        telusur = undefined;
        const open = univerAPI?.getActiveWorkbook();
        if (!open || univerAPI === undefined) {
            return;
        }
        const pemilik = cariEntri(kunciAktifEntri);
        if (pemilik?.result.status === 'ok') {
            pemilik.snapshot = open.save();
        }
        univerAPI.disposeUnit(open.getId());
    }

    async function tampilkanEntri(entri: IEntriStudio | undefined): Promise<void> {
        tinggalkanWorkbook();
        kunciAktifEntri = entri?.key;
        segarkanTab();

        if (entri === undefined) {
            panggung.setOverlay({ kind: 'none' });
            bukaBagian('workbookAlat');
            return;
        }

        bagianAktif = 'workbookAlat';
        cangkang.setAktif('workbookAlat');
        cangkang.setJudul(cariBagian('workbookAlat').label);
        tampil('panggung');

        const { result } = entri;
        if (result.status !== 'ok') {
            panggung.setOverlay({
                kind: 'pesan',
                judul: result.status === 'ditolak' ? 'Berkas ini tidak dibuka' : 'Berkas ini gagal dibaca',
                teks: result.pesan,
            });
            return;
        }

        const api = await pastikanUniver();
        const bisaEdit = entri.sumber === 'lokal' || entri.bytes !== undefined;
        if (bisaEdit && entri.awal === undefined && result.data !== undefined) {
            // Univer edits the object it is given, so keep an untouched copy for the patch.
            entri.awal = structuredClone(result.data);
        }
        // A snapshot from the server shows the values the server saved and never calculates. An editable master (its
        // original file) is read like a local file: the values Excel saved are kept untouched (no rewrite of cells
        // nobody edited), and an edit recalculates the formulas that depend on it. After edits the snapshot already
        // holds computed values, so only empty cells fill.
        const modeHitung = entri.sumber === 'server' && !bisaEdit
            ? CalculationMode.NO_CALCULATION
            : entri.snapshot ? CalculationMode.WHEN_EMPTY : CalculationMode[result.modeHitung];
        api.getFormula().setInitialFormulaComputing(modeHitung);
        const workbook = api.createWorkbook(entri.snapshot ?? result.data);
        if (entri.sumber === 'server' && !bisaEdit) {
            workbook.setNumfmtLocal('id');
            // Fail closed: if the sheet cannot be made read only, the master is not shown as editable.
            try {
                await workbook.getWorkbookPermission().setMode('viewer');
            } catch (error) {
                api.disposeUnit(workbook.getId());
                throw error;
            }
        }
        if (entri.proteksi === undefined) {
            entri.proteksi = bacaPetaProteksi(entri.awal ?? result.data);
        }
        // Keputusan pemilik 12 Des: di dalam Studio tidak ada yang memblokir edit ("Rentang ini dilindungi"). Bendera
        // proteksi xlsx tetap tersimpan di berkas asli (unduhan menambal bytes asli), jadi Excel tetap menampilkannya.
        // Snapshot yang dibuka lagi bisa membawa aturan Univer sendiri; semua dilepas di sini. Gerbang ketat hanya di
        // pintu masuk Studio (login) dan sandi Workbook alat.
        if (bisaEdit) {
            try {
                await bukaProteksi(api);
            } catch (error) {
                api.disposeUnit(workbook.getId());
                throw error;
            }
        }
        panggung.setBisaBukaProteksi(false);
        if (bisaEdit) {
            // Trace a cell of a file the user imported: where its value comes from and who reads it.
            telusur = pasangTelusurSel({ univerAPI: api, wadah: panggung.badan, wadahTombol: panggung.bilah, tombolSebelum: panggung.tombolSebelum });
        }
        panggung.setOverlay({ kind: 'none' });
    }

    /** "Buka proteksi": only a super admin, and only for the workbook on the stage. */
    async function bukaProteksiAktif(): Promise<void> {
        if (state.izin.role !== 'super_admin' || univerAPI === undefined) {
            return;
        }
        const dibuka = await bukaProteksi(univerAPI);
        panggung.setBisaBukaProteksi(false);
        pesanSementara(dibuka > 0 ? `Proteksi ${dibuka} lembar dibuka.` : 'Tidak ada proteksi yang perlu dibuka.');
    }

    async function aktifkan(key: string): Promise<void> {
        const entri = cariEntri(key);
        if (entri === undefined) {
            return;
        }
        if (key === kunciAktifEntri) {
            // The workbook is still loaded in Univer. Only bring the stage back from the list or Beranda.
            bagianAktif = 'workbookAlat';
            cangkang.setAktif('workbookAlat');
            cangkang.setJudul(cariBagian('workbookAlat').label);
            tampil('panggung');
            return;
        }
        await tampilkanEntri(entri);
    }

    async function tutupEntri(key: string): Promise<void> {
        const index = entries.findIndex((entri) => entri.key === key);
        if (index < 0) {
            return;
        }
        if (key !== kunciAktifEntri) {
            entries[index]!.sandi = undefined;
            entries.splice(index, 1);
            segarkanTab();
            return;
        }
        tinggalkanWorkbook();
        entries[index]!.sandi = undefined;
        entries.splice(index, 1);
        kunciAktifEntri = undefined;
        await tampilkanEntri(entries[Math.min(index, entries.length - 1)]);
    }

    function tambahBerkas(berkas: File[]): void {
        if (!bolehBagian(cariBagian('impor'), state.izin.boleh)) {
            pesanSementara(TEKS_TANPA_IZIN_IMPOR);
            return;
        }
        jalankanDiam(() => tambahBerkasLokal(berkas));
    }

    /** Opens a local file; an encrypted one goes through the password dialog and the server decrypts it (nothing is stored). */
    async function imporSatuTerbuka(file: File): Promise<HasilImpor> {
        const hasil = await imporSatu(file);
        if (hasil.status !== 'ditolak' || hasil.jenis !== 'terenkripsi') {
            return hasil;
        }
        const terbuka = await mintaSandiBerkas(
            cangkang.el,
            file.name,
            async (sandi) => {
                const bytes = await controller.client.bukaBerkasTerkunci(file, file.name, sandi);
                return imporBytes({ nama: file.name, bytes });
            },
            (e) => controller.tanganiKedaluwarsa(e)
        );
        return terbuka?.nilai ?? hasil;
    }

    async function tambahBerkasLokal(berkas: File[]): Promise<void> {
        let pertamaDitambah: IEntriStudio | undefined;
        let pertamaBisaDibuka: IEntriStudio | undefined;
        // The stage must be on screen before any status line is read.
        tampil('panggung');
        for (const [index, file] of berkas.entries()) {
            panggung.setStatus(`Mengimpor ${index + 1} dari ${berkas.length}: ${file.name}`);
            const result = await imporSatuTerbuka(file);
            if (disposed) {
                return;
            }
            const entri: IEntriStudio = { key: kunciEntri(), result, sumber: 'lokal', riwayat: false };
            entries.push(entri);
            pertamaDitambah ??= entri;
            if (result.status === 'ok') {
                pertamaBisaDibuka ??= entri;
            }
            segarkanTab();
        }
        panggung.setStatus(undefined);
        // Open the first file that actually has a workbook; if none does, show why the first one was refused.
        await tampilkanEntri(pertamaBisaDibuka ?? pertamaDitambah);
    }

    async function bukaMaster(id: number, client: IStudioClient): Promise<void> {
        const sudahTerbuka = entries.find((entri) => entri.sumber === 'server' && entri.serverId === id);
        if (sudahTerbuka !== undefined) {
            await jalankan(() => aktifkan(sudahTerbuka.key));
            return;
        }
        const termuat = await muatMasterSunting(client, id, adalahRiwayat, tanyaSandiDialog);
        if (disposed) {
            return;
        }
        await jalankan(async () => {
            if (disposed) {
                return;
            }
            const entri: IEntriStudio = {
                key: kunciEntri(),
                result: termuat.hasil,
                sumber: 'server',
                riwayat: adalahRiwayat(termuat.detail),
                serverId: id,
                bytes: termuat.bytes,
                namaBerkas: termuat.namaBerkas,
                catatan: termuat.catatan,
                sandi: termuat.sandi,
            };
            entries.push(entri);
            try {
                await tampilkanEntri(entri);
            } catch (error) {
                // Do not keep a tab that could not be shown.
                const index = entries.indexOf(entri);
                if (index >= 0) {
                    entries.splice(index, 1);
                }
                kunciAktifEntri = undefined;
                segarkanTab();
                throw error;
            }
        });
    }

    function perbaruiDialog(next: StateMasuk): void {
        if (next.sesiBerakhir === undefined) {
            dialog?.el.remove();
            dialog = undefined;
            return;
        }
        if (dialog === undefined) {
            dialog = createDialogSesi(next.pengguna, {
                onMasuk: (sandi) => void controller.masukUlang(sandi),
                onKeluar: () => void controller.logout(),
            });
            cangkang.el.append(dialog.el);
            dialog.fokus();
        }
        dialog.perbarui(next.sesiBerakhir);
    }

    function perbarui(next: StateMasuk): void {
        if (disposed) {
            return;
        }
        state = next;
        for (const halaman of semuaHalaman) {
            halaman.perbarui(next);
        }
        perbaruiDialog(next);
    }

    /**
     * The two count badges of the sidebar (waiting accounts, waiting requests): one call each with `per_page=1`, read from
     * `meta.total`. No timer. Only a Super Admin calls; a failed read hides its badge and nothing else waits on it.
     */
    let urutanLencana = 0;
    async function muatLencana(): Promise<void> {
        if (disposed || !bolehKelolaAkun(state.izin)) {
            return;
        }
        urutanLencana += 1;
        const saya = urutanLencana;
        const tangani = (error: unknown): boolean => controller.tanganiKedaluwarsa(error);
        const [akun, pengajuan] = await Promise.all([
            bacaTotalLencana(() => controller.client.akunMenunggu({ per_page: 1 }), tangani),
            bacaTotalLencana(() => controller.client.pengajuanAkun({ status: 'menunggu', per_page: 1 }), tangani),
        ]);
        if (disposed || saya !== urutanLencana) {
            return;
        }
        cangkang.setLencanaAngka('akunMenunggu', akun);
        cangkang.setLencanaAngka('pengajuanAkun', pengajuan);
    }

    bukaBagian(bagianAktif);
    perbarui(state);
    void cangkang.periksaServer();
    void muatLencana();

    return {
        el: cangkang.el,
        perbarui,
        bukaMaster,
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            lepasPenjaga();
            lepasFokus.dispose();
            clearInterval(timerGerbang);
            document.removeEventListener('pointerdown', catatAktivitasMaster, true);
            document.removeEventListener('keydown', catatAktivitasMaster, true);
            if (timerPesan !== undefined) {
                clearTimeout(timerPesan);
            }
            for (const halaman of semuaHalaman) {
                halaman.dispose?.();
            }
            panggung.dispose();
            telusur?.dispose();
            telusur = undefined;
            lepasUniver?.();
            univerAPI = undefined;
            for (const entri of entries) {
                entri.sandi = undefined;
            }
            entries.length = 0;
            dialog?.el.remove();
            cangkang.dispose();
            cangkang.el.remove();
        },
    };
}
