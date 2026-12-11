import type { FUniver } from '@univerjs/core/facade';
import { CellValueType, CommandType } from '@univerjs/core';
import type { IStudioClient } from '../api/client';
import type { GayaTanda, IBaris, IHasilBaris, ISpekTab, KunciTab } from '../kelola-inti';
import type { IIsiTab } from '../kelola-lembar';
import type { IDialogKonfirmasi } from './dialog-konfirmasi';
import type { IHalaman, StateMasuk } from './tipe';
import type { IUniverData } from './univer-host';
import { badge, button, el, icon } from '../dom';
import {
    AntreanBaris,
    BARIS_DATA_PERTAMA,
    barisTeks,
    jalankanRencana,
    kolomMasukan,
    kolomWajibKosong,
    perintahHapusBaris,
    perintahStruktur,
    pilihLembarSasaran,
    rencanaBaris,
    ringkasan,
    sasaranDariMutasi,
    tandaDariHasil,
    TEKS_DIBATALKAN,
    TEKS_KOLOM_TERKUNCI,
    TEKS_STRUKTUR_DITOLAK,
    teksRingkasan,
    teksSelKelola,
} from '../kelola-inti';
import { bangunBukuKelola, GAYA, gayaKolom, idLembar } from '../kelola-lembar';
import { bolehUbahTab, cariTab, FIELD_KEMAMPUAN_BARU, perluCatatanAcuan, periksaFormKemampuanBaru, pertanyaanHapusKemampuan, TEKS_BUKA_DATA_ACUAN, TEKS_CMC_DARI_ACUAN, tabUntukLingkup } from '../kelola-spek';
import { pesanGalat } from '../server-controller';
import { cobaKirim, createPenampungDialog } from './aksi-akun';
import { tanyaKonfirmasi } from './dialog-konfirmasi';
import { IKON } from './ikon';
import { buatTombolUnduh } from './unduh-xlsx';

export interface IKelolaOpsi {
    client: IStudioClient;
    /** Makes a Univer instance with the sheet add-ons (filter, sort, dropdowns, notes) inside this element. */
    buatUniver: (host: HTMLElement) => Promise<IUniverData>;
    /** A 426 moves the whole Studio to the "update" screen. Returns true when it did. */
    tanganiKedaluwarsa: (error: unknown) => boolean;
    /** Opens the Pengesahan menu, where the decisions of Parameter Metode wait for approval. */
    onBukaPengesahan: () => void;
    /** Opens the Data Acuan screen, where the CMC of tools that do not read the CMC table is changed. */
    onBukaDataAcuan: () => void;
}

export interface IKelola extends IHalaman {
    /** The screen was opened: read the list of this tab from the server. A menu item shows one list; no menu repeats another. */
    aktif: (tab?: KunciTab) => void;
    setTema: (gelap: boolean) => void;
}

export const JUDUL_KELOLA = 'Kelola Data';
export const PENGANTAR_KELOLA
    = 'Ketik seperti di Excel; tiap perubahan langsung tersimpan. Kolom abu-abu otomatis. Baris baru: isi baris kosong di bawah. Hapus: klik kanan nomor baris, Hapus Baris yang Dipilih.';
export const PETUNJUK_TANPA_IZIN_KELOLA = 'Akun ini tidak boleh mengubah data ini.';
export const TEKS_KELOLA_GAGAL = 'Data gagal dimuat.';

const JEDA_KIRIM_MS = 250;
const JEDA_KEDIP_MS = 1100;
const MAKS_ULANG_429 = 3;
const NAMA_MUTASI_NILAI = 'sheet.mutation.set-range-values';
const NAMA_MUTASI_URUT = 'sheet.mutation.reorder-range';

type Tahap = 'kosong' | 'memuat' | 'gagal' | 'ada';

interface ITanda {
    kunciTab: KunciTab;
    /** Empty for a row that is not saved yet. */
    id: string;
    kolom: number;
    gaya: GayaTanda;
    catatan: string;
}

/**
 * The "Kelola Data" workbook: one Univer sheet per entity. A change of a cell is read from the sheet, planned against
 * what the server last said (`kelola-inti`), and sent at once: no form and no send button. The first column is the ID
 * of the row, so a sort or a filter never sends the wrong row. The server decides every rule and the screen only
 * shows its answer in the cell: green for saved, red with the sentence of the server for refused.
 */
export function createKelola(opsi: IKelolaOpsi): IKelola {
    const akar = el('div', 'sidik-data sidik-kelola');

    const bar = el('div', 'sidik-data-bar');
    const judul = el('div', 'sidik-judul-kecil', JUDUL_KELOLA);
    const wadahLencana = el('span');
    const status = el('span', 'sidik-data-status sidik-kecil sidik-teks2');
    status.setAttribute('role', 'status');
    const tautanPengesahan = button('Keputusan menunggu: buka Pengesahan', 'sidik-tombol-garis sidik-kecil-tombol');
    tautanPengesahan.hidden = true;
    tautanPengesahan.addEventListener('click', () => opsi.onBukaPengesahan());
    const bukaDataAcuan = button(TEKS_BUKA_DATA_ACUAN, 'sidik-tombol-garis sidik-kecil-tombol');
    bukaDataAcuan.dataset.aksi = 'buka-data-acuan';
    bukaDataAcuan.hidden = true;
    bukaDataAcuan.addEventListener('click', () => opsi.onBukaDataAcuan());
    const tambahKemampuan = button('Tambah kemampuan', 'sidik-tombol sidik-kecil-tombol');
    tambahKemampuan.dataset.aksi = 'tambah-kemampuan';
    tambahKemampuan.hidden = true;
    const pulihkan = button('Pulihkan sel merah', 'sidik-tombol-garis sidik-kecil-tombol');
    pulihkan.title = 'Mengembalikan sel yang ditolak server ke nilai terakhir yang tersimpan.';
    pulihkan.hidden = true;
    const muatUlang = button('Muat ulang', 'sidik-tombol-garis sidik-kecil-tombol');
    muatUlang.prepend(icon(IKON.muatUlang, 16));
    const unduh = buatTombolUnduh({
        ambil: () => (bukuAda ? univer?.api.getActiveWorkbook()?.save() : undefined),
        nama: () => 'kelola-data',
        lapor: (teks) => {
            teksStatus = teks;
            gambar();
        },
    });
    bar.append(judul, wadahLencana, status, tautanPengesahan, bukaDataAcuan, tambahKemampuan, pulihkan, unduh, muatUlang);

    const pengantar = el('p', 'sidik-pengantar sidik-data-pengantar', PENGANTAR_KELOLA);
    const catatanAcuan = el('p', 'sidik-acuan-catatan sidik-kecil', TEKS_CMC_DARI_ACUAN);
    catatanAcuan.hidden = true;
    const spanduk = el('div', 'sidik-spanduk-galat sidik-data-spanduk');
    spanduk.setAttribute('role', 'alert');
    spanduk.hidden = true;
    const teksSpanduk = el('span');
    spanduk.append(icon(IKON.galat), teksSpanduk);

    const badan = el('div', 'sidik-data-badan');
    const lembarHost = el('div', 'sidik-data-lembar');
    const lapis = el('div', 'sidik-data-lapis');
    badan.append(lembarHost, lapis);
    akar.append(bar, pengantar, catatanAcuan, spanduk, badan);

    let state: StateMasuk | undefined;
    let univer: IUniverData | undefined;
    let tahap: Tahap = 'kosong';
    let bukuAda = false;
    let disposed = false;
    let temaGelap = false;
    let teksStatus = '';
    let galatSpanduk: string | undefined;
    let urutan = 0;
    let tabDiminta: KunciTab | undefined;
    /** The one tab this screen shows now; the menu item that opened it decides. */
    let lingkup: KunciTab = 'parameter';
    /** Writes of this screen into the sheet (a refresh, a mark): they are not the user's edits. */
    let tulis = 0;

    let tabs: ISpekTab[] = [];
    const bisaPerTab = new Map<KunciTab, boolean>();
    /** The rows as the server last said, by tab and ID. A change is the difference between the sheet and this. */
    const dasar = new Map<KunciTab, Map<string, IBaris>>();
    /** The ID column of every sheet as this screen last saw it, so a pasted ID can be put back. */
    const bayangan = new Map<string, string[]>();
    const tanda = new Map<string, ITanda>();
    const tandaSetelahMuat: ITanda[] = [];
    const percobaan = new Map<string, number>();
    const timerKedip = new Set<ReturnType<typeof setTimeout>>();
    const dialogAktif = new Set<IDialogKonfirmasi>();
    let hasilBatch: IHasilBaris[] = [];
    let timerRingkas: ReturnType<typeof setTimeout> | undefined;

    const antrean = new AntreanBaris(JEDA_KIRIM_MS, (kunci) => kirimBaris(kunci));

    /** A reload or a closed tab while a change waits or is red would lose it silently: the browser asks first. */
    const jagaTutup = (e: BeforeUnloadEvent): void => {
        if (antrean.sibuk > 0 || adaTandaMerah()) {
            e.preventDefault();
            e.returnValue = '';
        }
    };
    window.addEventListener('beforeunload', jagaTutup);

    /** The status line counts the row that is still running; draw it again once the queue is idle (a no-op send, an undo). */
    function gambarSetelahAntrean(): void {
        void Promise.resolve()
            .then(() => antrean.tunggu())
            .then(() => {
                if (!disposed) {
                    gambar();
                }
            });
    }

    // ---------- small helpers ----------

    function peran(): string | undefined {
        return state?.izin?.role;
    }

    function bisaUbah(spek: ISpekTab): boolean {
        return bisaPerTab.get(spek.kunci) === true;
    }

    function tabDariSheet(idSheet: string): ISpekTab | undefined {
        return tabs.find((t) => idLembar(t) === idSheet);
    }

    function lembarDari(idSheet: string) {
        return univer?.api.getActiveWorkbook()?.getSheetBySheetId(idSheet) ?? null;
    }

    function idBuku(): string | undefined {
        return univer?.api.getActiveWorkbook()?.getId();
    }

    function ambilBayangan(idSheet: string): string[] {
        let b = bayangan.get(idSheet);
        if (b === undefined) {
            b = [];
            bayangan.set(idSheet, b);
        }
        return b;
    }

    function barisUntukId(idSheet: string, id: string): number {
        return ambilBayangan(idSheet).findIndex((x, i) => i >= BARIS_DATA_PERTAMA && x === id);
    }

    function bacaBaris(idSheet: string, r: number, jumlahKolom: number): unknown[] {
        const lembar = lembarDari(idSheet);
        if (lembar === null) {
            return [];
        }
        return lembar.getRange(r, 0, 1, jumlahKolom).getValues()[0] ?? [];
    }

    /** Writes values and styles into the sheet without making an undo step and without counting as an edit of the user. */
    function tulisSel(idSheet: string, isi: Array<{ r: number; c: number; teks?: string; gaya?: string }>): void {
        const unitId = idBuku();
        if (unitId === undefined || isi.length === 0 || univer === undefined) {
            return;
        }
        const cellValue: Record<number, Record<number, Record<string, unknown>>> = {};
        for (const { r, c, teks, gaya } of isi) {
            const sel: Record<string, unknown> = {};
            if (teks !== undefined) {
                if (teks === '') {
                    sel.v = null;
                } else {
                    sel.v = teks;
                    sel.t = CellValueType.STRING;
                }
            }
            if (gaya !== undefined) {
                sel.s = gaya;
            }
            (cellValue[r] ??= {})[c] = sel;
        }
        tulis += 1;
        try {
            univer.api.syncExecuteCommand(NAMA_MUTASI_NILAI, { unitId, subUnitId: idSheet, cellValue });
        } finally {
            tulis -= 1;
        }
    }

    function catatanSel(idSheet: string, r: number, c: number, teks: string | undefined): void {
        const unitId = idBuku();
        if (unitId === undefined || univer === undefined) {
            return;
        }
        tulis += 1;
        try {
            if (teks === undefined) {
                univer.api.syncExecuteCommand('sheet.mutation.remove-note', { unitId, sheetId: idSheet, row: r, col: c, silent: true });
            } else {
                univer.api.syncExecuteCommand('sheet.mutation.update-note', {
                    unitId,
                    sheetId: idSheet,
                    row: r,
                    col: c,
                    note: { id: `kelola-${idSheet}-${r}-${c}`, row: r, col: c, width: 280, height: 90, note: teks, show: false },
                });
            }
        } catch {
            // The note add-on is not there: the mark and the status line still tell the user.
        } finally {
            tulis -= 1;
        }
    }

    function kunciTanda(kunciTab: KunciTab, id: string, r: number, kolom: number): string {
        return `${kunciTab}|${id === '' ? `#${r}` : id}|${kolom}`;
    }

    function pasangTanda(spek: ISpekTab, r: number, id: string, kolom: number, gaya: GayaTanda, catatan: string, kedip: boolean): void {
        const sheet = idLembar(spek);
        tanda.delete(kunciTanda(spek.kunci, id, r, kolom));
        if (!kedip) {
            tanda.set(kunciTanda(spek.kunci, id, r, kolom), { kunciTab: spek.kunci, id, kolom, gaya, catatan });
        }
        tulisSel(sheet, [{ r, c: kolom, gaya: GAYA[gaya] }]);
        catatanSel(sheet, r, kolom, catatan === '' ? undefined : catatan);
        if (kedip) {
            const t = setTimeout(() => {
                timerKedip.delete(t);
                if (disposed || !bukuAda) {
                    return;
                }
                // Back to the colour of the column, unless the cell was marked again in the meantime.
                const sekarang = barisUntukId(sheet, id) >= 0 ? barisUntukId(sheet, id) : r;
                if (!tanda.has(kunciTanda(spek.kunci, id, sekarang, kolom))) {
                    tulisSel(sheet, [{ r: sekarang, c: kolom, gaya: gayaKolom(spek.kolom[kolom]) }]);
                }
            }, JEDA_KEDIP_MS);
            timerKedip.add(t);
        }
    }

    function lepasTanda(spek: ISpekTab, r: number, id: string, kolom: number): void {
        const kunci = kunciTanda(spek.kunci, id, r, kolom);
        if (!tanda.delete(kunci)) {
            return;
        }
        const sheet = idLembar(spek);
        tulisSel(sheet, [{ r, c: kolom, gaya: gayaKolom(spek.kolom[kolom]) }]);
        catatanSel(sheet, r, kolom, undefined);
    }

    /** Draws the marks of the registry again (after a sort the notes stay where they were, the colours moved with the cells). */
    function gambarUlangTanda(spek: ISpekTab): void {
        const sheet = idLembar(spek);
        const adaTanda = [...tanda.values()].filter((t) => t.kunciTab === spek.kunci && t.id !== '');
        const lembar = lembarDari(sheet);
        if (lembar === null) {
            return;
        }
        for (const t of tanda.values()) {
            if (t.kunciTab === spek.kunci) {
                // Old positions: clear every note of this tab, then put each back at the row of its ID.
                for (let r = BARIS_DATA_PERTAMA; r < ambilBayangan(sheet).length; r += 1) {
                    catatanSel(sheet, r, t.kolom, undefined);
                }
            }
        }
        for (const t of adaTanda) {
            const r = barisUntukId(sheet, t.id);
            if (r >= 0) {
                tulisSel(sheet, [{ r, c: t.kolom, gaya: GAYA[t.gaya] }]);
                catatanSel(sheet, r, t.kolom, t.catatan === '' ? undefined : t.catatan);
            }
        }
    }

    function adaTandaMerah(): boolean {
        return [...tanda.values()].some((t) => t.gaya === 'galat' && t.id !== '');
    }

    // ---------- drawing ----------

    function gambarLapis(): void {
        if (tahap === 'ada') {
            lapis.hidden = true;
            return;
        }
        lapis.hidden = false;
        if (tahap === 'gagal') {
            const kotak = el('div', 'sidik-kosong sidik-kosong-galat');
            kotak.append(icon(IKON.awanMati, 36), el('p', 'sidik-judul-besar', TEKS_KELOLA_GAGAL));
            const aksi = button('Coba lagi', 'sidik-tombol-garis');
            aksi.addEventListener('click', () => void muat());
            kotak.append(aksi);
            lapis.replaceChildren(kotak);
            return;
        }
        const kartu = el('section', 'sidik-kartu');
        for (let i = 0; i < 4; i += 1) {
            const satu = el('div', 'sidik-baris');
            const garis = el('div', 'sidik-kerangka');
            garis.style.width = '45%';
            satu.append(garis);
            kartu.append(satu);
        }
        lapis.replaceChildren(kartu);
    }

    function gambar(): void {
        const tanpaIzin = tahap === 'ada' && tabs.length > 0 && tabs.every((t) => !bisaUbah(t));
        judul.textContent = cariTab(lingkup)?.judul ?? JUDUL_KELOLA;
        tautanPengesahan.hidden = lingkup !== 'parameter';
        tambahKemampuan.hidden = lingkup !== 'kemampuan' || tahap !== 'ada' || !tabs.some((t) => bisaUbah(t));
        const adaAcuan = lingkup === 'kemampuan' && tahap === 'ada' && perluCatatanAcuan([...(dasar.get('kemampuan')?.values() ?? [])]);
        catatanAcuan.hidden = !adaAcuan;
        bukaDataAcuan.hidden = !adaAcuan;
        wadahLencana.replaceChildren(tanpaIzin ? badge('Tanpa izin ubah', 'awas') : badge('Langsung tersimpan', 'lulus'));
        pengantar.textContent = tanpaIzin ? PETUNJUK_TANPA_IZIN_KELOLA : PENGANTAR_KELOLA;
        const teks = antrean.sibuk > 0 ? 'Menyimpan...' : teksStatus;
        status.textContent = teks;
        status.title = teks;
        spanduk.hidden = galatSpanduk === undefined;
        teksSpanduk.textContent = galatSpanduk ?? '';
        pulihkan.hidden = !adaTandaMerah();
        muatUlang.disabled = tahap === 'memuat';
        unduh.disabled = tahap !== 'ada';
        gambarLapis();
    }

    const dialogBaru = createPenampungDialog();

    async function bukaTambahKemampuan(): Promise<void> {
        const ok = await dialogBaru.isian(akar, {
            judul: 'Tambah kemampuan',
            pengantar: 'Baris CMC baru. Sertifikat yang sudah terbit tidak berubah. Server memeriksa tiap isian.',
            labelKirim: 'Tambah kemampuan',
            fields: [
                { nama: 'kategori_kode', label: 'Kode kategori', jenis: 'teks', wajib: true },
                { nama: 'nama_alat', label: 'Nama alat', jenis: 'teks', wajib: true },
                { nama: 'parameter', label: 'Parameter', jenis: 'teks' },
                { nama: 'range_min', label: 'Range min', jenis: 'teks' },
                { nama: 'range_max', label: 'Range maks', jenis: 'teks' },
                { nama: 'range_note', label: 'Catatan rentang', jenis: 'teks' },
                { nama: 'satuan', label: 'Satuan', jenis: 'teks' },
                { nama: 'ketidakpastian_terbaik', label: 'Ketidakpastian terbaik', jenis: 'teks', bantuan: 'Lebih besar dari 0.' },
                { nama: 'satuan_ketidakpastian', label: 'Satuan U', jenis: 'teks' },
                { nama: 'faktor_cakupan', label: 'Faktor cakupan (k)', jenis: 'teks', bantuan: '1 sampai 10.' },
                { nama: 'metode', label: 'Metode', jenis: 'teks' },
                { nama: 'keterangan', label: 'Keterangan', jenis: 'teks' },
                { nama: 'alasan', label: 'Alasan', jenis: 'teks', wajib: true, bantuan: 'Masuk ke catatan audit. 3 sampai 500 huruf.' },
            ],
            kirim: async (nilai) => {
                const hasil = periksaFormKemampuanBaru(nilai);
                if (hasil.isi === undefined) {
                    return { galat: hasil.galat };
                }
                const isi = hasil.isi;
                return cobaKirim(() => opsi.client.tambahKemampuan(isi).then(() => undefined), opsi.tanganiKedaluwarsa, [...FIELD_KEMAMPUAN_BARU]);
            },
        });
        if (ok && !disposed) {
            teksStatus = 'Kemampuan ditambahkan.';
            void muat();
        }
    }

    function lapor(teks: string): void {
        teksStatus = teks;
        gambar();
    }

    // ---------- Univer ----------

    async function pastikanUniver(): Promise<IUniverData> {
        if (univer !== undefined) {
            return univer;
        }
        const baru = await opsi.buatUniver(lembarHost);
        if (disposed) {
            baru.lepas();
            throw new Error('Studio sudah ditutup.');
        }
        const api: FUniver = baru.api;
        // Typing in a locked cell does not start. A paste, a fill or a delete can still reach one: the change is put back.
        api.addEvent(api.Event.BeforeSheetEditStart, (params) => {
            const spek = tabDariSheet(params.worksheet.getSheetId());
            const alasan = spek === undefined ? TEKS_KOLOM_TERKUNCI : alasanTerkunci(spek, params.worksheet.getSheetId(), params.row, params.column);
            if (alasan !== undefined) {
                params.cancel = true;
                lapor(alasan);
            }
        });
        api.addEvent(api.Event.BeforeCommandExecute, (params) => {
            if (params.type !== CommandType.COMMAND || tulis > 0) {
                return;
            }
            if (perintahHapusBaris(params.id)) {
                params.cancel = true;
                void hapusDariPerintah(params.params);
                return;
            }
            if (perintahStruktur(params.id)) {
                params.cancel = true;
                lapor(TEKS_STRUKTUR_DITOLAK);
            }
        });
        api.addEvent(api.Event.CommandExecuted, (params) => {
            if (tulis > 0 || disposed) {
                return;
            }
            try {
                if (params.id === NAMA_MUTASI_NILAI) {
                    const p = params.params as { subUnitId?: string; cellValue?: unknown };
                    if (p.subUnitId !== undefined) {
                        tanganiPerubahan(p.subUnitId, sasaranDariMutasi(p.cellValue));
                    }
                } else if (params.id === NAMA_MUTASI_URUT) {
                    const p = params.params as { subUnitId?: string };
                    if (p.subUnitId !== undefined) {
                        setelahUrut(p.subUnitId);
                    }
                }
            } catch (error) {
                lapor(`Galat: ${pesanGalat(error)}`);
            }
        });
        if (temaGelap) {
            api.toggleDarkMode(true);
        }
        univer = baru;
        return baru;
    }

    /** Why the user may not type in this cell, or undefined when they may. */
    function alasanTerkunci(spek: ISpekTab, idSheet: string, r: number, c: number): string | undefined {
        if (!bisaUbah(spek)) {
            return PETUNJUK_TANPA_IZIN_KELOLA;
        }
        const kolom = spek.kolom[c];
        if (r < BARIS_DATA_PERTAMA || kolom === undefined || kolom.peran !== 'masukan') {
            return kolom?.catatanKunci ?? TEKS_KOLOM_TERKUNCI;
        }
        if ((ambilBayangan(idSheet)[r] ?? '') === '' && spek.tambah === undefined) {
            return spek.alasanTanpaBaris ?? 'Baris baru tidak bisa dibuat di tab ini.';
        }
        return undefined;
    }

    // ---------- a change in the sheet ----------

    function kunciAntrean(spek: ISpekTab, id: string, r: number): string {
        return `${spek.kunci}|${id === '' ? `#${r}` : id}`;
    }

    function tanganiPerubahan(idSheet: string, peta: Map<number, Set<number>>): void {
        const spek = tabDariSheet(idSheet);
        if (spek === undefined || peta.size === 0) {
            return;
        }
        const n = spek.kolom.length;
        const kembalikan: Array<{ r: number; c: number; teks: string; gaya: string }> = [];
        const kirim = new Set<string>();
        let sebab: string | undefined;
        for (const [r, kolomSet] of peta) {
            const id = ambilBayangan(idSheet)[r] ?? '';
            const nilai = bacaBaris(idSheet, r, n);
            const baris = id === '' ? undefined : dasar.get(spek.kunci)?.get(id);
            for (const c of kolomSet) {
                if (c >= n) {
                    continue;
                }
                const kolom = spek.kolom[c];
                const sekarang = teksSelKelola(nilai[c], kolom);
                const terkunci = r < BARIS_DATA_PERTAMA || kolom.peran !== 'masukan' || !bisaUbah(spek)
                    || (id === '' && spek.tambah === undefined);
                if (terkunci) {
                    const semula = r < BARIS_DATA_PERTAMA ? kolom.judul : c === 0 ? id : (baris?.sel[c] ?? '');
                    if (sekarang !== semula) {
                        kembalikan.push({ r, c, teks: semula, gaya: r < BARIS_DATA_PERTAMA ? GAYA.judul : gayaKolom(kolom) });
                        sebab = bisaUbah(spek) ? (kolom.catatanKunci ?? TEKS_KOLOM_TERKUNCI) : PETUNJUK_TANPA_IZIN_KELOLA;
                    }
                    continue;
                }
                kirim.add(kunciAntrean(spek, id, r));
            }
        }
        if (kembalikan.length > 0) {
            tulisSel(idSheet, kembalikan);
            lapor(`${sebab ?? TEKS_KOLOM_TERKUNCI} Nilai lama dikembalikan.`);
        }
        for (const kunci of kirim) {
            antrean.minta(kunci);
        }
        if (kirim.size > 0) {
            gambar();
        }
    }

    function setelahUrut(idSheet: string): void {
        const spek = tabDariSheet(idSheet);
        const lembar = lembarDari(idSheet);
        if (spek === undefined || lembar === null) {
            return;
        }
        const jumlah = ambilBayangan(idSheet).length;
        const nilai = lembar.getRange(0, 0, Math.max(jumlah, 1), 1).getValues();
        const b = ambilBayangan(idSheet);
        for (let r = 0; r < jumlah; r += 1) {
            b[r] = teksSelKelola(nilai[r]?.[0], spek.kolom[0]);
        }
        gambarUlangTanda(spek);
    }

    // ---------- sending ----------

    function tanya(teks: string): Promise<boolean> {
        const { dialog, jawaban } = tanyaKonfirmasi(akar, {
            judul: 'Lanjutkan perubahan?',
            teks,
            labelYa: 'Lanjutkan',
            labelBatal: 'Batal',
            bahaya: true,
        });
        dialogAktif.add(dialog);
        return jawaban.finally(() => dialogAktif.delete(dialog));
    }

    async function kirimBaris(kunci: string): Promise<void> {
        try {
            await kirimBarisInti(kunci);
        } finally {
            gambarSetelahAntrean();
        }
    }

    async function kirimBarisInti(kunci: string): Promise<void> {
        const pisah = kunci.indexOf('|');
        const kunciTab = kunci.slice(0, pisah) as KunciTab;
        const rujuk = kunci.slice(pisah + 1);
        const spek = tabs.find((t) => t.kunci === kunciTab);
        if (spek === undefined || disposed || !bukuAda) {
            return;
        }
        const idSheet = idLembar(spek);
        let r: number;
        let id: string;
        if (rujuk.startsWith('#')) {
            r = Number(rujuk.slice(1));
            id = ambilBayangan(idSheet)[r] ?? '';
        } else {
            id = rujuk;
            r = barisUntukId(idSheet, id);
        }
        if (r < BARIS_DATA_PERTAMA) {
            return;
        }
        const sel = barisTeks(spek, bacaBaris(idSheet, r, spek.kolom.length));
        const baris = id === '' ? undefined : dasar.get(spek.kunci)?.get(id);
        if (baris !== undefined) {
            // A required cell that was emptied (Delete, or Undo of the first typing) shows the value the server still has.
            const kosong = kolomWajibKosong(spek, sel, baris);
            if (kosong.length > 0) {
                tulisSel(idSheet, kosong.map((c) => ({ r, c, teks: baris.sel[c] ?? '' })));
                for (const c of kosong) {
                    sel[c] = baris.sel[c] ?? '';
                    lepasTanda(spek, r, id, c);
                }
                lapor(`${kosong.map((c) => spek.kolom[c].judul).join(', ')}: wajib diisi, nilai lama dikembalikan.`);
            }
        }
        const rencana = rencanaBaris(spek, sel, baris);

        // A cell that came back to what the server has is no longer wrong.
        for (const c of kolomMasukan(spek)) {
            if (baris !== undefined && sel[c] === baris.sel[c]) {
                lepasTanda(spek, r, id, c);
            }
        }
        if (rencana.jenis === 'diam') {
            return;
        }
        const hasil = await jalankanRencana(spek, opsi.client, rencana, baris, tanya);
        if (disposed || !bukuAda) {
            return;
        }
        terapkanHasil(spek, kunci, hasil, id, baris);
    }

    function terapkanHasil(spek: ISpekTab, kunci: string, hasil: IHasilBaris, idSemula: string, baris: IBaris | undefined): void {
        const idSheet = idLembar(spek);
        // The row may have moved (a sort) while the request was on its way: find it by its ID again.
        let r = idSemula === '' ? Number(kunci.slice(kunci.indexOf('#') + 1)) : barisUntukId(idSheet, idSemula);
        if (Number.isNaN(r) || r < BARIS_DATA_PERTAMA) {
            r = -1;
        }
        hasilBatch.push(hasil);
        if (hasil.penghenti !== null && opsi.tanganiKedaluwarsa(hasil.penghenti)) {
            return;
        }
        if (hasil.status === 'ok' && hasil.baris !== undefined) {
            if (r < 0 && idSemula === '') {
                // A new row was sorted away while it was sent: read the list again so the sheet tells the truth.
                void muat();
                return;
            }
            simpanBaris(spek, r, idSemula, hasil);
            for (const t of hasil.tolak ?? []) {
                pasangTanda(spek, r, hasil.baris.id, t.kolom, 'galat', t.pesan, false);
            }
            jadwalRingkas();
            return;
        }
        if (hasil.status === 'dibatalkan' && baris !== undefined && r >= 0) {
            tulisSel(idSheet, hasil.kolom.map((c) => ({ r, c, teks: baris.sel[c] ?? '' })));
            lapor(TEKS_DIBATALKAN);
            return;
        }
        if (hasil.status === 'tunggu') {
            const sudah = (percobaan.get(kunci) ?? 0) + 1;
            percobaan.set(kunci, sudah);
            if (sudah <= MAKS_ULANG_429) {
                antrean.minta(kunci, (hasil.tungguDetik ?? 10) * 1000);
            }
        } else {
            percobaan.delete(kunci);
        }
        if (r >= 0) {
            for (const t of tandaDariHasil(hasil)) {
                pasangTanda(spek, r, idSemula, t.kolom, t.gaya, t.catatan, false);
            }
        }
        if (hasil.muatUlang) {
            for (const t of tandaDariHasil(hasil)) {
                tandaSetelahMuat.push({ kunciTab: spek.kunci, id: idSemula, kolom: t.kolom, gaya: t.gaya, catatan: t.catatan });
            }
            lapor(hasil.pesan);
            void muat();
            return;
        }
        if (hasil.status === 'ditolak' || hasil.status === 'galat') {
            lapor(hasil.pesan);
        }
        jadwalRingkas();
        gambar();
    }

    /** A saved row: the sheet takes what the server answered, the cells flash green, and the row is the new baseline. */
    function simpanBaris(spek: ISpekTab, r: number, idSemula: string, hasil: IHasilBaris): void {
        const idSheet = idLembar(spek);
        const baru = hasil.baris as IBaris;
        const peta = dasar.get(spek.kunci) ?? new Map<string, IBaris>();
        dasar.set(spek.kunci, peta);
        const baruRow = idSemula === '' ? r : r;
        if (idSemula === '') {
            ambilBayangan(idSheet)[baruRow] = baru.id;
        }
        peta.set(baru.id, baru);
        // Only the cells this send was about, and the columns of the server, are written. A cell the user changed since is theirs.
        const tulisan: Array<{ r: number; c: number; teks: string }> = [];
        spek.kolom.forEach((k, c) => {
            if (k.peran !== 'masukan' || hasil.kolom.includes(c)) {
                tulisan.push({ r: baruRow, c, teks: baru.sel[c] ?? '' });
            }
        });
        tulisSel(idSheet, tulisan);
        for (const c of kolomMasukan(spek)) {
            lepasTanda(spek, baruRow, idSemula, c);
            lepasTanda(spek, baruRow, baru.id, c);
        }
        for (const c of hasil.kolom) {
            pasangTanda(spek, baruRow, baru.id, c, 'ok', '', true);
        }
        percobaan.delete(`${spek.kunci}|${baru.id}`);
    }

    function jadwalRingkas(): void {
        if (timerRingkas !== undefined) {
            clearTimeout(timerRingkas);
        }
        timerRingkas = setTimeout(() => {
            timerRingkas = undefined;
            if (disposed) {
                return;
            }
            if (antrean.sibuk > 0) {
                jadwalRingkas();
                return;
            }
            const ringkas = teksRingkasan(ringkasan(hasilBatch));
            // One refused row: the sentence of the server stays in the status line, next to the count.
            const ditolak = hasilBatch.filter((h) => h.status === 'ditolak' || h.status === 'galat');
            const tolakSel = hasilBatch.flatMap((h) => h.tolak ?? []);
            const catatanOk = hasilBatch.flatMap((h) => (h.catatanOk === undefined ? [] : [h.catatanOk])).join('. ');
            hasilBatch = [];
            if (ringkas !== undefined) {
                const kalimat = ditolak.length === 1 ? ditolak[0].pesan : ditolak.length === 0 && tolakSel.length > 0 ? tolakSel[0].pesan : '';
                teksStatus = kalimat === '' ? ringkas : `${ringkas} ${kalimat}`;
                if (catatanOk !== '') {
                    teksStatus = `${teksStatus} ${catatanOk}.`;
                }
            }
            gambar();
        }, 400);
    }

    // ---------- delete a row ----------

    async function hapusDariPerintah(param: unknown): Promise<void> {
        const buku = univer?.api.getActiveWorkbook();
        const lembar = buku?.getActiveSheet();
        if (buku === undefined || lembar === undefined) {
            return;
        }
        const spek = tabDariSheet(lembar.getSheetId());
        if (spek === undefined) {
            return;
        }
        const rentang = (param as { range?: { startRow: number; endRow: number } } | undefined)?.range
            ?? lembar.getSelection()?.getActiveRange()?.getRange();
        if (rentang === undefined || rentang === null) {
            return;
        }
        await hapusBaris(spek, rentang.startRow, rentang.endRow);
    }

    async function hapusBaris(spek: ISpekTab, dari: number, sampai: number): Promise<void> {
        const idSheet = idLembar(spek);
        if (!bisaUbah(spek) || spek.hapus === undefined) {
            lapor(!bisaUbah(spek) ? PETUNJUK_TANPA_IZIN_KELOLA : `Baris ${spek.judul} tidak bisa dihapus dari lembar. ${spek.alasanTanpaBaris ?? ''}`.trim());
            return;
        }
        const terpilih: Array<{ r: number; id: string; baris: IBaris }> = [];
        const baruSaja: number[] = [];
        for (let r = Math.max(dari, BARIS_DATA_PERTAMA); r <= sampai; r += 1) {
            const id = ambilBayangan(idSheet)[r] ?? '';
            const baris = id === '' ? undefined : dasar.get(spek.kunci)?.get(id);
            if (baris !== undefined) {
                terpilih.push({ r, id, baris });
            } else {
                baruSaja.push(r);
            }
        }
        if (terpilih.length === 0) {
            if (baruSaja.length > 0) {
                // A row that was never saved has nothing on the server: its cells are emptied.
                const kosong = baruSaja.flatMap((r) => kolomMasukan(spek).map((c) => ({ r, c, teks: '' })));
                tulisSel(idSheet, kosong);
                lapor('Baris yang belum tersimpan dikosongkan.');
            } else {
                lapor('Pilih baris data yang mau dihapus.');
            }
            return;
        }
        const nama = (b: IBaris): string => b.sel[1] !== undefined && b.sel[1] !== '' ? b.sel[1] : b.id;
        const { dialog, jawaban } = tanyaKonfirmasi(akar, {
            judul: terpilih.length === 1 ? 'Hapus baris?' : `Hapus ${terpilih.length} baris?`,
            teks: spek.kunci === 'kemampuan'
                ? pertanyaanHapusKemampuan(terpilih[0].baris.ref as Parameters<typeof pertanyaanHapusKemampuan>[0])
                : `Baris dihapus dari server dan hilang dari aplikasi. ${spek.kunci === 'pelanggan' ? 'Server menolak bila pelanggan masih punya alat.' : 'Data yang dihapus-lunak masih tersimpan di server.'}`,
            daftar: terpilih.slice(0, 12).map((t) => nama(t.baris)),
            labelYa: 'Hapus',
            labelBatal: 'Batal',
            bahaya: true,
        });
        dialogAktif.add(dialog);
        const ya = await jawaban;
        dialogAktif.delete(dialog);
        if (!ya || disposed) {
            return;
        }
        await antrean.tunggu();
        let berhasil = 0;
        const gagal: Array<{ id: string; pesan: string }> = [];
        for (const t of terpilih) {
            try {
                await spek.hapus(opsi.client, t.baris);
                berhasil += 1;
            } catch (error) {
                if (opsi.tanganiKedaluwarsa(error)) {
                    return;
                }
                gagal.push({ id: t.id, pesan: pesanGalat(error) });
            }
        }
        for (const g of gagal) {
            tandaSetelahMuat.push({ kunciTab: spek.kunci, id: g.id, kolom: 1, gaya: 'galat', catatan: g.pesan });
        }
        const ringkas = `${berhasil} baris dihapus${gagal.length > 0 ? `, ${gagal.length} ditolak: ${gagal[0].pesan}` : '.'}`;
        await muat();
        lapor(ringkas);
    }

    // ---------- load ----------

    function terapkanTandaTertunda(): void {
        const sisa = tandaSetelahMuat.splice(0);
        for (const t of sisa) {
            const spek = tabs.find((x) => x.kunci === t.kunciTab);
            if (spek === undefined) {
                continue;
            }
            const r = barisUntukId(idLembar(spek), t.id);
            if (r >= 0) {
                pasangTanda(spek, r, t.id, t.kolom, t.gaya, t.catatan, false);
            }
        }
    }

    async function pasang(isi: IIsiTab[], aktifId: string | undefined): Promise<void> {
        const { api } = await pastikanUniver();
        const lama = api.getActiveWorkbook();
        if (lama) {
            api.disposeUnit(lama.getId());
        }
        bukuAda = false;
        tanda.clear();
        bayangan.clear();
        dasar.clear();
        for (const t of isi) {
            const peta = new Map<string, IBaris>();
            t.baris.forEach((b) => peta.set(b.id, b));
            dasar.set(t.spek.kunci, peta);
            bayangan.set(idLembar(t.spek), ['', ...t.baris.map((b) => b.id)]);
        }
        tulis += 1;
        let buku;
        try {
            buku = api.createWorkbook(bangunBukuKelola(isi));
        } finally {
            tulis -= 1;
        }
        if (!isi.some((t) => t.bisaUbah)) {
            try {
                await buku.getWorkbookPermission().setMode('viewer');
            } catch (error) {
                api.disposeUnit(buku.getId());
                throw error;
            }
        }
        const sasaran = pilihLembarSasaran(tabDiminta, aktifId, (id) => buku.getSheetBySheetId(id) !== null);
        tabDiminta = undefined;
        if (sasaran !== undefined) {
            const lembar = buku.getSheetBySheetId(sasaran);
            if (lembar !== null) {
                buku.setActiveSheet(lembar);
            }
        }
        bukuAda = true;
        terapkanTandaTertunda();
    }

    async function muat(): Promise<void> {
        if (disposed) {
            return;
        }
        urutan += 1;
        const saya = urutan;
        await antrean.tunggu();
        if (saya !== urutan || disposed) {
            return;
        }
        galatSpanduk = undefined;
        if (tahap !== 'ada') {
            tahap = 'memuat';
        }
        teksStatus = 'Memuat dari server...';
        gambar();
        const aktifId = univer?.api.getActiveWorkbook()?.getActiveSheet().getSheetId();
        tabs = tabUntukLingkup(peran(), lingkup);
        bisaPerTab.clear();
        const hasil = await Promise.all(tabs.map(async (spek) => {
            try {
                return { spek, baris: await spek.muat(opsi.client), galat: undefined as unknown };
            } catch (error) {
                return { spek, baris: [] as IBaris[], galat: error ?? new Error('Gagal') };
            }
        }));
        if (saya !== urutan || disposed) {
            return;
        }
        for (const h of hasil) {
            if (h.galat !== undefined && opsi.tanganiKedaluwarsa(h.galat)) {
                return;
            }
        }
        const isi: IIsiTab[] = hasil.map((h) => {
            const bisa = h.galat === undefined && bolehUbahTab(h.spek, peran());
            bisaPerTab.set(h.spek.kunci, bisa);
            return {
                spek: h.spek,
                baris: h.baris,
                bisaUbah: bisa,
                pesanKosong: h.galat === undefined ? undefined : `Gagal dimuat: ${pesanGalat(h.galat)}`,
            };
        });
        const gagal = hasil.filter((h) => h.galat !== undefined);
        try {
            await pasang(isi, aktifId);
            tahap = 'ada';
            teksStatus = gagal.length === 0 ? `${tabs[0]?.judul ?? 'Daftar'} dimuat.` : '';
            if (gagal.length > 0) {
                galatSpanduk = `Sebagian lembar gagal dimuat (${gagal.map((g) => g.spek.judul).join(', ')}): ${pesanGalat(gagal[0].galat)}`;
            }
        } catch (error) {
            galatSpanduk = `Daftar gagal dimuat: ${pesanGalat(error)}`;
            teksStatus = '';
            tahap = bukuAda ? 'ada' : 'gagal';
        }
        gambar();
    }

    function pulihkanMerah(): void {
        let jumlah = 0;
        for (const t of [...tanda.values()]) {
            if (t.gaya !== 'galat' || t.id === '') {
                continue;
            }
            const spek = tabs.find((x) => x.kunci === t.kunciTab);
            const baris = dasar.get(t.kunciTab)?.get(t.id);
            if (spek === undefined || baris === undefined) {
                continue;
            }
            const r = barisUntukId(idLembar(spek), t.id);
            if (r < 0) {
                continue;
            }
            tulisSel(idLembar(spek), [{ r, c: t.kolom, teks: baris.sel[t.kolom] ?? '' }]);
            lepasTanda(spek, r, t.id, t.kolom);
            jumlah += 1;
        }
        lapor(jumlah === 0 ? 'Tidak ada sel merah.' : `${jumlah} sel dikembalikan ke nilai tersimpan.`);
    }

    muatUlang.addEventListener('click', () => void muat());
    pulihkan.addEventListener('click', () => pulihkanMerah());
    tambahKemampuan.addEventListener('click', () => void bukaTambahKemampuan());
    gambar();

    return {
        el: akar,
        perbarui(berikut) {
            state = berikut;
            gambar();
        },
        aktif(tab) {
            lingkup = tab ?? 'parameter';
            tabDiminta = lingkup;
            void muat();
        },
        setTema(gelap) {
            temaGelap = gelap;
            univer?.api.toggleDarkMode(gelap);
        },
        dispose() {
            disposed = true;
            urutan += 1;
            window.removeEventListener('beforeunload', jagaTutup);
            antrean.hentikan();
            dialogBaru.batalkanSemua();
            if (timerRingkas !== undefined) {
                clearTimeout(timerRingkas);
            }
            for (const t of timerKedip) {
                clearTimeout(t);
            }
            for (const d of dialogAktif) {
                d.batalkan();
            }
            univer?.lepas();
            univer = undefined;
            bukuAda = false;
        },
    };
}
