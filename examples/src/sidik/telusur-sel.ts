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
 * "Telusuri sel": pure logic. Reads a workbook snapshot (what `workbook.save()` returns) and answers, for one cell: what
 * kind of cell it is, which cells and ranges its formula reads (sources), and which formulas read it (dependents).
 * It never calculates anything and never writes. Rules:
 *  - The formula text is scanned, not evaluated. A string such as "A1" inside quotes is not a reference.
 *  - INDIRECT and OFFSET build their reference at run time, so the result is flagged "dinamis" instead of guessed.
 *  - Values are shown as the snapshot holds them, never rounded.
 */

export interface ISelSnapshot {
    v?: string | number | boolean | null;
    /** Cell value type of Univer (CellValueType): 3 is boolean, whose value is stored as 1 or 0. */
    t?: number | null;
    f?: string | null;
    /** Shared formula id: cells that share one formula text written only in the first cell. */
    si?: string | null;
}

export interface ILembarSnapshot {
    id?: string;
    name: string;
    rowCount?: number;
    columnCount?: number;
    cellData?: Record<string, Record<string, ISelSnapshot | null> | undefined>;
}

export interface IBukuSnapshot {
    sheetOrder?: string[];
    sheets: Record<string, ILembarSnapshot>;
    resources?: { name: string; data?: string }[];
}

export const NAMA_SUMBER_NAMA_TERDEFINISI = 'SHEET_DEFINED_NAME_PLUGIN';
/** A range bigger than this many cells is only counted, never listed. */
export const BATAS_SEL_RINGKAS = 5000;
export const JUMLAH_CONTOH = 5;
export const MAKS_DAFTAR = 200;
const MAKS_KUNJUNGAN_SIKLUS = 5000;
const MAKS_KEDALAMAN_NAMA = 4;
const MAKS_KOLOM = 16384;

/** Functions whose reference is made at run time. A trace cannot say for sure what they read. */
export const FUNGSI_DINAMIS: readonly string[] = ['INDIRECT', 'OFFSET'];
export const TEKS_DINAMIS = 'dinamis — tidak bisa ditelusur pasti';
/** Shown under "Sumber" when a formula has no static reference but builds one at run time (INDIRECT, OFFSET). */
export const TEKS_SUMBER_DINAMIS = 'Rujukan dihitung saat jalan; tidak bisa ditelusur pasti.';
export const TEKS_SUMBER_KOSONG_RUMUS = 'Rumus ini tidak membaca sel lain.';

/** What the "Sumber" list says when it has nothing to show. A formula with INDIRECT or OFFSET does read cells, it just cannot be traced for sure. */
export function teksSumberKosong(hasil: Pick<IHasilTelusur, 'jenis' | 'dinamis'>): string {
    if (hasil.jenis === 'rumus' || hasil.jenis === 'galat') {
        return hasil.dinamis.length > 0 ? TEKS_SUMBER_DINAMIS : TEKS_SUMBER_KOSONG_RUMUS;
    }
    return 'Sel ini bukan rumus, jadi tidak punya sumber.';
}

/** A sheet is a data / master sheet when its name holds one of these words. Configurable; the sheet names come from the workbook. */
export const PENANDA_ACUAN_BAWAAN: readonly string[] = ['acuan', 'master', 'referensi'];

export type JenisSel = 'input' | 'rumus' | 'kosong' | 'galat';

export interface IAlamat {
    lembar: string;
    baris: number;
    kolom: number;
}

export interface IContoh {
    alamat: string;
    nilai: string;
}

export interface ISumber {
    /** The text as written in the formula (or the defined name). */
    teks: string;
    /** Set when the reference came through a defined name. */
    nama?: string;
    lembar: string;
    lembarAda: boolean;
    baris1: number;
    kolom1: number;
    baris2: number;
    kolom2: number;
    /** Number of cells in the reference. */
    ukuran: number;
    /** A single cell: its value. A range: undefined. */
    nilai?: string;
    /** First cells of a range that hold something. */
    contoh: IContoh[];
    ringkas: boolean;
    dariAcuan: boolean;
}

export interface IPemakai {
    alamat: IAlamat;
    label: string;
    rumus: string;
    nilai: string;
}

export interface IHasilTelusur {
    alamat: IAlamat;
    label: string;
    jenis: JenisSel;
    rumus?: string;
    nilai: string;
    sumber: ISumber[];
    sumberTotal: number;
    pemakai: IPemakai[];
    pemakaiTotal: number;
    /** Functions in the formula that build references at run time. */
    dinamis: string[];
    /** The cell can reach itself through its sources. */
    siklus: boolean;
    /** The cycle search stopped at its limit, so a cycle further away may exist. */
    siklusTerpotong: boolean;
    /** Defined names or sheets that the formula points at but the workbook does not have. */
    tidakDitemukan: string[];
}

// ---------- addresses ----------

export function hurufKolom(kolom: number): string {
    let n = kolom + 1;
    let teks = '';
    while (n > 0) {
        const sisa = (n - 1) % 26;
        teks = String.fromCharCode(65 + sisa) + teks;
        n = Math.floor((n - 1) / 26);
    }
    return teks;
}

function kolomDariHuruf(huruf: string): number {
    let n = 0;
    for (const ch of huruf.toUpperCase()) {
        n = n * 26 + (ch.charCodeAt(0) - 64);
    }
    return n - 1;
}

export function teksSel(baris: number, kolom: number): string {
    return `${hurufKolom(kolom)}${baris + 1}`;
}

function kutipLembar(nama: string): string {
    return /^[A-Z_][\w.]*$/i.test(nama) ? nama : `'${nama.replace(/'/g, "''")}'`;
}

export function labelAlamat(a: IAlamat): string {
    return `${kutipLembar(a.lembar)}!${teksSel(a.baris, a.kolom)}`;
}

// ---------- scanner ----------

interface TokenRujukan {
    jenis: 'rujukan';
    awal: number;
    akhir: number;
    teks: string;
    lembar: string | null;
    baris1: number | null;
    kolom1: number | null;
    baris2: number | null;
    kolom2: number | null;
    /** Parts of the reference text, so a shared formula can be moved. */
    bagian: BagianSel[];
}

interface TokenNama { jenis: 'nama'; awal: number; akhir: number; teks: string }

interface IHasilPindai {
    token: (TokenRujukan | TokenNama)[];
    fungsi: string[];
}

interface BagianSel {
    kolomMutlak: boolean;
    barisMutlak: boolean;
    kolom: number | null;
    baris: number | null;
}

const SEL = '\\$?[A-Za-z]{1,3}\\$?\\d+';
const POLA_RUJUKAN = new RegExp(
    `(?:('(?:[^']|'')+'|[A-Za-z_\\u00C0-\\uFFFF][\\w.\\u00C0-\\uFFFF]*)!)?(${SEL}(?::${SEL})?|\\$?[A-Za-z]{1,3}:\\$?[A-Za-z]{1,3}|\\$?\\d+:\\$?\\d+)`,
    'y'
);
const POLA_SEL = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/;
const POLA_KOLOM = /^(\$?)([A-Za-z]{1,3})$/;
const POLA_BARIS = /^(\$?)(\d+)$/;
const POLA_IDENT = /[A-Za-z_\\À-￿][\w.À-￿]*/y;
const POLA_ANGKA = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const KARAKTER_KATA = /[\w.À-￿]/;

function bagianDariTeks(bagian: string): BagianSel | undefined {
    let m = POLA_SEL.exec(bagian);
    if (m) {
        const kolom = kolomDariHuruf(m[2]);
        const baris = Number(m[4]) - 1;
        if (kolom >= MAKS_KOLOM || baris < 0) {
            return undefined;
        }
        return { kolomMutlak: m[1] === '$', barisMutlak: m[3] === '$', kolom, baris };
    }
    m = POLA_KOLOM.exec(bagian);
    if (m) {
        const kolom = kolomDariHuruf(m[2]);
        return kolom >= MAKS_KOLOM ? undefined : { kolomMutlak: m[1] === '$', barisMutlak: false, kolom, baris: null };
    }
    m = POLA_BARIS.exec(bagian);
    if (m) {
        const baris = Number(m[2]) - 1;
        return baris < 0 ? undefined : { kolomMutlak: false, barisMutlak: m[1] === '$', kolom: null, baris };
    }
    return undefined;
}

function bukaNamaLembar(teks: string | undefined): string | null {
    if (teks === undefined) {
        return null;
    }
    return teks.startsWith('\'') ? teks.slice(1, -1).replace(/''/g, '\'') : teks;
}

function pindai(teks: string, adaNama: (nama: string) => boolean): IHasilPindai {
    const token: (TokenRujukan | TokenNama)[] = [];
    const fungsi: string[] = [];
    let i = 0;
    while (i < teks.length) {
        const ch = teks[i];
        if (ch === '"') {
            // A string literal: "" is a quote inside it. Nothing in it is a reference.
            i += 1;
            while (i < teks.length) {
                if (teks[i] === '"') {
                    if (teks[i + 1] === '"') {
                        i += 2;
                        continue;
                    }
                    i += 1;
                    break;
                }
                i += 1;
            }
            continue;
        }
        POLA_RUJUKAN.lastIndex = i;
        const m = POLA_RUJUKAN.exec(teks);
        if (m) {
            const akhir = i + m[0].length;
            const berikut = teks[akhir];
            const sebelum = i > 0 ? teks[i - 1] : '';
            const bersih = (berikut === undefined || (!KARAKTER_KATA.test(berikut) && berikut !== '(' && berikut !== '!'))
                && (sebelum === '' || !KARAKTER_KATA.test(sebelum));
            if (bersih) {
                const potongan = m[2].split(':').map(bagianDariTeks);
                if (potongan.every((p) => p !== undefined)) {
                    const [p1, p2] = potongan as BagianSel[];
                    const q2 = p2 ?? p1;
                    token.push({
                        jenis: 'rujukan',
                        awal: i,
                        akhir,
                        teks: m[0],
                        lembar: bukaNamaLembar(m[1]),
                        baris1: p1.baris,
                        kolom1: p1.kolom,
                        baris2: q2.baris,
                        kolom2: q2.kolom,
                        bagian: p2 === undefined ? [p1] : [p1, p2],
                    });
                    i = akhir;
                    continue;
                }
            }
        }
        POLA_ANGKA.lastIndex = i;
        const angka = POLA_ANGKA.exec(teks);
        if (angka && !(i > 0 && KARAKTER_KATA.test(teks[i - 1]))) {
            i += angka[0].length;
            continue;
        }
        POLA_IDENT.lastIndex = i;
        const ident = POLA_IDENT.exec(teks);
        if (ident && !(i > 0 && KARAKTER_KATA.test(teks[i - 1]))) {
            const akhir = i + ident[0].length;
            if (teks[akhir] === '(') {
                fungsi.push(ident[0].toUpperCase());
            } else if (teks[akhir] !== '!' && adaNama(ident[0])) {
                token.push({ jenis: 'nama', awal: i, akhir, teks: ident[0] });
            }
            i = akhir;
            continue;
        }
        i += 1;
    }
    return { token, fungsi };
}

/** Formula text without the leading "=". */
function tanpaSamaDengan(f: string): string {
    return f.startsWith('=') ? f.slice(1) : f;
}

/** Moves the relative parts of every reference in a formula by (dBaris, dKolom). Used for shared formulas. */
export function geserRumus(rumus: string, dBaris: number, dKolom: number): string {
    const isi = tanpaSamaDengan(rumus);
    const { token } = pindai(isi, () => false);
    let hasil = '';
    let kursor = 0;
    for (const t of token) {
        if (t.jenis !== 'rujukan') {
            continue;
        }
        hasil += isi.slice(kursor, t.awal);
        const awalan = t.teks.includes('!') ? t.teks.slice(0, t.teks.lastIndexOf('!') + 1) : '';
        const bagian = t.bagian.map((b) => {
            const kolom = b.kolom === null ? null : (b.kolomMutlak ? b.kolom : b.kolom + dKolom);
            const baris = b.baris === null ? null : (b.barisMutlak ? b.baris : b.baris + dBaris);
            if ((kolom !== null && (kolom < 0 || kolom >= MAKS_KOLOM)) || (baris !== null && baris < 0)) {
                return '#REF!';
            }
            return `${b.kolom === null ? '' : `${b.kolomMutlak ? '$' : ''}${hurufKolom(kolom as number)}`}${b.baris === null ? '' : `${b.barisMutlak ? '$' : ''}${(baris as number) + 1}`}`;
        });
        hasil += awalan + bagian.join(':');
        kursor = t.akhir;
    }
    return `=${hasil}${isi.slice(kursor)}`;
}

// ---------- map of the workbook ----------

interface INamaTerdefinisi {
    nama: string;
    rujukan: string;
    /** Sheet id the name is local to; undefined for a global name. */
    lembarId?: string;
}

interface IRumusSel {
    lembarId: string;
    baris: number;
    kolom: number;
    teks: string;
}

export interface IPetaBuku {
    buku: IBukuSnapshot;
    lembarIdDariNama: Map<string, string>;
    nama: INamaTerdefinisi[];
    penandaAcuan: (namaLembar: string) => boolean;
    /** Every formula cell, in sheet order then row order. Shared formulas are already written out. */
    rumus: IRumusSel[];
    rumusDi: Map<string, IRumusSel>;
    /** formula cells of one sheet id */
    rumusPerLembar: Map<string, IRumusSel[]>;
    rujukanCache: Map<IRumusSel, IRujukanTerurai>;
}

function kunciSel(lembarId: string, baris: number, kolom: number): string {
    return `${lembarId}\u0000${baris}:${kolom}`;
}

function bacaNama(buku: IBukuSnapshot): INamaTerdefinisi[] {
    const sumber = buku.resources?.find((r) => r.name === NAMA_SUMBER_NAMA_TERDEFINISI);
    if (sumber?.data === undefined) {
        return [];
    }
    try {
        const peta = JSON.parse(sumber.data) as Record<string, { name?: string; formulaOrRefString?: string; localSheetId?: string }>;
        const hasil: INamaTerdefinisi[] = [];
        for (const butir of Object.values(peta)) {
            if (typeof butir?.name === 'string' && typeof butir.formulaOrRefString === 'string') {
                const lokal = butir.localSheetId;
                // Univer writes "AllDefaultWorkbook" for a name that belongs to the whole workbook.
                hasil.push({
                    nama: butir.name,
                    rujukan: butir.formulaOrRefString,
                    lembarId: typeof lokal === 'string' && lokal !== '' && lokal !== 'AllDefaultWorkbook' ? lokal : undefined,
                });
            }
        }
        return hasil;
    } catch {
        return [];
    }
}

export function cocokAcuan(nama: string, penanda: readonly (string | RegExp)[]): boolean {
    const rendah = nama.toLowerCase();
    return penanda.some((p) => (typeof p === 'string' ? rendah.includes(p.toLowerCase()) : p.test(nama)));
}

/** Builds the map once per snapshot. Shared formulas are written out from their first cell. */
export function buatPeta(buku: IBukuSnapshot, penanda: readonly (string | RegExp)[] = PENANDA_ACUAN_BAWAAN): IPetaBuku {
    const urutan = buku.sheetOrder?.filter((id) => buku.sheets[id] !== undefined) ?? Object.keys(buku.sheets);
    const lembarIdDariNama = new Map<string, string>();
    for (const id of urutan) {
        lembarIdDariNama.set(buku.sheets[id].name, id);
    }
    const rumus: IRumusSel[] = [];
    const rumusDi = new Map<string, IRumusSel>();
    const rumusPerLembar = new Map<string, IRumusSel[]>();
    for (const id of urutan) {
        const lembar = buku.sheets[id];
        const data = lembar.cellData ?? {};
        const induk = new Map<string, { baris: number; kolom: number; f: string }>();
        const barisUrut = Object.keys(data).map(Number).sort((a, b) => a - b);
        for (const baris of barisUrut) {
            const kolomData = data[String(baris)] ?? {};
            for (const kolom of Object.keys(kolomData).map(Number).sort((a, b) => a - b)) {
                const sel = kolomData[String(kolom)];
                if (sel?.f && sel.si) {
                    induk.set(sel.si, { baris, kolom, f: sel.f });
                }
            }
        }
        const daftar: IRumusSel[] = [];
        for (const baris of barisUrut) {
            const kolomData = data[String(baris)] ?? {};
            for (const kolom of Object.keys(kolomData).map(Number).sort((a, b) => a - b)) {
                const sel = kolomData[String(kolom)];
                if (!sel) {
                    continue;
                }
                let teks: string | undefined;
                if (sel.f) {
                    teks = sel.f.startsWith('=') ? sel.f : `=${sel.f}`;
                } else if (sel.si) {
                    const asal = induk.get(sel.si);
                    if (asal) {
                        teks = geserRumus(asal.f, baris - asal.baris, kolom - asal.kolom);
                    }
                }
                if (teks !== undefined) {
                    const butir = { lembarId: id, baris, kolom, teks };
                    daftar.push(butir);
                    rumus.push(butir);
                    rumusDi.set(kunciSel(id, baris, kolom), butir);
                }
            }
        }
        rumusPerLembar.set(id, daftar);
    }
    return { buku, lembarIdDariNama, nama: bacaNama(buku), penandaAcuan: (n) => cocokAcuan(n, penanda), rumus, rumusDi, rumusPerLembar, rujukanCache: new Map() };
}

// ---------- references of one formula ----------

export interface IRujukanTerurai {
    rujukan: ISumber[];
    dinamis: string[];
    tidakDitemukan: string[];
}

function cariNama(peta: IPetaBuku, nama: string, lembarId: string): INamaTerdefinisi | undefined {
    const rendah = nama.toLowerCase();
    const sama = peta.nama.filter((n) => n.nama.toLowerCase() === rendah);
    return sama.find((n) => n.lembarId === lembarId) ?? sama.find((n) => n.lembarId === undefined);
}

function batasLembar(lembar: ILembarSnapshot): { baris: number; kolom: number } {
    let baris = lembar.rowCount ?? 0;
    let kolom = lembar.columnCount ?? 0;
    if (baris === 0 || kolom === 0) {
        for (const [b, kolomData] of Object.entries(lembar.cellData ?? {})) {
            baris = Math.max(baris, Number(b) + 1);
            for (const k of Object.keys(kolomData ?? {})) {
                kolom = Math.max(kolom, Number(k) + 1);
            }
        }
    }
    return { baris: Math.max(baris, 1), kolom: Math.max(kolom, 1) };
}

export const TEKS_RUMUS_BELUM_ADA_HASIL = '(belum ada hasil tersimpan)';
const TIPE_SEL_BOOLEAN = 3;

export function teksNilai(sel: ISelSnapshot | null | undefined): string {
    const v = sel?.v;
    if (v === undefined || v === null) {
        // A formula that the file saved without a result: say so, instead of looking like an empty cell or a zero.
        return sel?.f ? TEKS_RUMUS_BELUM_ADA_HASIL : '(kosong)';
    }
    if (v === '') {
        return '(kosong)';
    }
    if (sel?.t === TIPE_SEL_BOOLEAN && (v === 0 || v === 1 || typeof v === 'boolean')) {
        return v === 0 || v === false ? 'FALSE' : 'TRUE';
    }
    if (typeof v === 'string') {
        return v.length > 80 ? `${v.slice(0, 80)}…` : v;
    }
    return String(v);
}

function adaIsi(sel: ISelSnapshot | null | undefined): boolean {
    return sel !== undefined && sel !== null && ((sel.v !== undefined && sel.v !== null && sel.v !== '') || !!sel.f || !!sel.si);
}

function ambilSel(lembar: ILembarSnapshot, baris: number, kolom: number): ISelSnapshot | undefined {
    return lembar.cellData?.[String(baris)]?.[String(kolom)] ?? undefined;
}

function buatSumber(
    peta: IPetaBuku,
    teks: string,
    namaLembar: string,
    b1: number,
    k1: number,
    b2: number,
    k2: number,
    nama?: string
): ISumber {
    const id = peta.lembarIdDariNama.get(namaLembar);
    const lembar = id === undefined ? undefined : peta.buku.sheets[id];
    const baris1 = Math.min(b1, b2);
    const baris2 = Math.max(b1, b2);
    const kolom1 = Math.min(k1, k2);
    const kolom2 = Math.max(k1, k2);
    const ukuran = (baris2 - baris1 + 1) * (kolom2 - kolom1 + 1);
    const butir: ISumber = {
        teks,
        lembar: namaLembar,
        lembarAda: lembar !== undefined,
        baris1,
        kolom1,
        baris2,
        kolom2,
        ukuran,
        contoh: [],
        ringkas: ukuran > BATAS_SEL_RINGKAS,
        dariAcuan: peta.penandaAcuan(namaLembar),
        ...(nama === undefined ? {} : { nama }),
    };
    if (lembar === undefined) {
        return butir;
    }
    if (ukuran === 1) {
        butir.nilai = teksNilai(ambilSel(lembar, baris1, kolom1));
        return butir;
    }
    // Walk the cells that are stored, never the whole area, so a column such as A:A stays cheap.
    const barisData = Object.keys(lembar.cellData ?? {}).map(Number).filter((b) => b >= baris1 && b <= baris2).sort((a, b) => a - b);
    for (const b of barisData) {
        const kolomData = lembar.cellData?.[String(b)] ?? {};
        for (const k of Object.keys(kolomData).map(Number).filter((x) => x >= kolom1 && x <= kolom2).sort((a, c) => a - c)) {
            const sel = kolomData[String(k)];
            if (adaIsi(sel)) {
                butir.contoh.push({ alamat: teksSel(b, k), nilai: teksNilai(sel) });
                if (butir.contoh.length >= JUMLAH_CONTOH) {
                    return butir;
                }
            }
        }
    }
    return butir;
}

function uraiTeks(peta: IPetaBuku, teks: string, lembarAsal: ILembarSnapshot, kedalaman: number, hasil: IRujukanTerurai, namaPemakai?: string, lembarId?: string): void {
    const { token, fungsi } = pindai(tanpaSamaDengan(teks), (n) => peta.nama.some((x) => x.nama.toLowerCase() === n.toLowerCase()));
    for (const f of fungsi) {
        if (FUNGSI_DINAMIS.includes(f) && !hasil.dinamis.includes(f)) {
            hasil.dinamis.push(f);
        }
    }
    const batas = batasLembar(lembarAsal);
    for (const t of token) {
        if (t.jenis === 'nama') {
            const asalId = lembarId ?? peta.lembarIdDariNama.get(lembarAsal.name) ?? '';
            const nama = cariNama(peta, t.teks, asalId);
            if (nama === undefined) {
                continue;
            }
            if (kedalaman >= MAKS_KEDALAMAN_NAMA) {
                hasil.tidakDitemukan.push(`${t.teks} (nama terlalu bersarang)`);
                continue;
            }
            const sebelum = hasil.rujukan.length;
            uraiTeks(peta, nama.rujukan, lembarAsal, kedalaman + 1, hasil, nama.nama, lembarId);
            if (hasil.rujukan.length === sebelum) {
                // A name that holds a constant or a formula without references: show it as a source without a place.
                hasil.rujukan.push({
                    teks: t.teks,
                    nama: nama.nama,
                    lembar: '',
                    lembarAda: false,
                    baris1: 0,
                    kolom1: 0,
                    baris2: 0,
                    kolom2: 0,
                    ukuran: 0,
                    nilai: nama.rujukan,
                    contoh: [],
                    ringkas: false,
                    dariAcuan: false,
                });
            }
            continue;
        }
        const namaLembar = t.lembar ?? lembarAsal.name;
        const target = t.lembar === null ? lembarAsal : peta.buku.sheets[peta.lembarIdDariNama.get(t.lembar) ?? ''];
        const batasTarget = target === undefined ? batas : batasLembar(target);
        const b1 = t.baris1 ?? 0;
        const b2 = t.baris2 ?? batasTarget.baris - 1;
        const k1 = t.kolom1 ?? 0;
        const k2 = t.kolom2 ?? batasTarget.kolom - 1;
        const butir = buatSumber(peta, t.teks, namaLembar, b1, k1, b2, k2, namaPemakai);
        if (!butir.lembarAda) {
            hasil.tidakDitemukan.push(`Lembar "${namaLembar}"`);
        }
        hasil.rujukan.push(butir);
    }
}

/** What one formula reads. Cached per formula cell in the map. */
export function uraiRumus(peta: IPetaBuku, butir: IRumusSel): IRujukanTerurai {
    const ada = peta.rujukanCache.get(butir);
    if (ada) {
        return ada;
    }
    const hasil: IRujukanTerurai = { rujukan: [], dinamis: [], tidakDitemukan: [] };
    const lembar = peta.buku.sheets[butir.lembarId];
    uraiTeks(peta, butir.teks, lembar, 0, hasil, undefined, butir.lembarId);
    // The same place written twice is one source.
    const lihat = new Set<string>();
    hasil.rujukan = hasil.rujukan.filter((s) => {
        const kunci = `${s.nama ?? ''}|${s.lembar}|${s.baris1}:${s.kolom1}:${s.baris2}:${s.kolom2}|${s.ukuran === 0 ? s.nilai : ''}`;
        if (lihat.has(kunci)) {
            return false;
        }
        lihat.add(kunci);
        return true;
    });
    hasil.tidakDitemukan = [...new Set(hasil.tidakDitemukan)];
    peta.rujukanCache.set(butir, hasil);
    return hasil;
}

/** Formula references of a text with a sheet to resolve against. For tests and for the panel. */
export function rujukanDariTeks(peta: IPetaBuku, teks: string, namaLembar: string): IRujukanTerurai {
    const id = peta.lembarIdDariNama.get(namaLembar);
    const lembar = id === undefined ? undefined : peta.buku.sheets[id];
    const hasil: IRujukanTerurai = { rujukan: [], dinamis: [], tidakDitemukan: [] };
    if (lembar !== undefined) {
        uraiTeks(peta, teks, lembar, 0, hasil, undefined, id);
    }
    return hasil;
}

// ---------- the answer for one cell ----------

function adaGalat(v: unknown): boolean {
    return typeof v === 'string' && /^#(?:DIV\/0!|N\/A|NAME\?|NULL!|NUM!|REF!|VALUE!|SPILL!|CALC!)/.test(v);
}

function kenaSel(s: ISumber, lembar: string, baris: number, kolom: number): boolean {
    return s.lembarAda && s.ukuran > 0 && s.lembar === lembar && baris >= s.baris1 && baris <= s.baris2 && kolom >= s.kolom1 && kolom <= s.kolom2;
}

function cariSiklus(peta: IPetaBuku, awal: IRumusSel): { siklus: boolean; terpotong: boolean } {
    const tujuan = kunciSel(awal.lembarId, awal.baris, awal.kolom);
    const dikunjungi = new Set<IRumusSel>();
    const tumpukan: IRumusSel[] = [awal];
    while (tumpukan.length > 0) {
        const kini = tumpukan.pop() as IRumusSel;
        if (dikunjungi.has(kini)) {
            continue;
        }
        dikunjungi.add(kini);
        if (dikunjungi.size > MAKS_KUNJUNGAN_SIKLUS) {
            return { siklus: false, terpotong: true };
        }
        for (const s of uraiRumus(peta, kini).rujukan) {
            const id = peta.lembarIdDariNama.get(s.lembar);
            if (!s.lembarAda || s.ukuran === 0 || id === undefined) {
                continue;
            }
            if (s.ukuran === 1) {
                const k = kunciSel(id, s.baris1, s.kolom1);
                if (k === tujuan) {
                    return { siklus: true, terpotong: false };
                }
                const sel = peta.rumusDi.get(k);
                if (sel) {
                    tumpukan.push(sel);
                }
                continue;
            }
            for (const sel of peta.rumusPerLembar.get(id) ?? []) {
                if (sel.baris >= s.baris1 && sel.baris <= s.baris2 && sel.kolom >= s.kolom1 && sel.kolom <= s.kolom2) {
                    if (kunciSel(id, sel.baris, sel.kolom) === tujuan) {
                        return { siklus: true, terpotong: false };
                    }
                    tumpukan.push(sel);
                }
            }
        }
    }
    return { siklus: false, terpotong: false };
}

/** Everything the panel shows for one cell. Direct sources and direct dependents only; the panel walks deeper one click at a time. */
export function telusuriSel(peta: IPetaBuku, alamat: IAlamat): IHasilTelusur | undefined {
    const id = peta.lembarIdDariNama.get(alamat.lembar);
    const lembar = id === undefined ? undefined : peta.buku.sheets[id];
    if (id === undefined || lembar === undefined) {
        return undefined;
    }
    const sel = ambilSel(lembar, alamat.baris, alamat.kolom);
    const butir = peta.rumusDi.get(kunciSel(id, alamat.baris, alamat.kolom));
    let jenis: JenisSel;
    if (butir !== undefined) {
        jenis = adaGalat(sel?.v) ? 'galat' : 'rumus';
    } else if (adaGalat(sel?.v)) {
        jenis = 'galat';
    } else {
        jenis = adaIsi(sel) ? 'input' : 'kosong';
    }
    const terurai = butir ? uraiRumus(peta, butir) : { rujukan: [], dinamis: [], tidakDitemukan: [] };
    const sumber = terurai.rujukan.slice(0, MAKS_DAFTAR);

    // Dependents: every formula whose references cover this cell.
    const pemakai: IPemakai[] = [];
    let pemakaiTotal = 0;
    for (const f of peta.rumus) {
        const uraian = uraiRumus(peta, f);
        if (uraian.rujukan.some((s) => kenaSel(s, alamat.lembar, alamat.baris, alamat.kolom))) {
            pemakaiTotal += 1;
            if (pemakai.length < MAKS_DAFTAR) {
                const namaLembar = peta.buku.sheets[f.lembarId].name;
                const asal = ambilSel(peta.buku.sheets[f.lembarId], f.baris, f.kolom);
                pemakai.push({
                    alamat: { lembar: namaLembar, baris: f.baris, kolom: f.kolom },
                    label: labelAlamat({ lembar: namaLembar, baris: f.baris, kolom: f.kolom }),
                    rumus: f.teks,
                    nilai: teksNilai(asal),
                });
            }
        }
    }
    const siklus = butir ? cariSiklus(peta, butir) : { siklus: false, terpotong: false };
    return {
        alamat,
        label: labelAlamat(alamat),
        jenis,
        ...(butir ? { rumus: butir.teks } : {}),
        nilai: teksNilai(sel),
        sumber,
        sumberTotal: terurai.rujukan.length,
        pemakai,
        pemakaiTotal,
        dinamis: terurai.dinamis,
        siklus: siklus.siklus,
        siklusTerpotong: siklus.terpotong,
        tidakDitemukan: terurai.tidakDitemukan,
    };
}

export const TEKS_JENIS: Record<JenisSel, string> = {
    input: 'Input (konstanta ketikan)',
    rumus: 'Rumus',
    kosong: 'Kosong',
    galat: 'Hasil galat',
};

/** The one-line text of a source for a list: "Lembar!A1:B5 (10 sel)". */
export function teksSumber(s: ISumber): string {
    if (s.ukuran === 0) {
        return s.nama ?? s.teks;
    }
    const tempat = s.ukuran === 1
        ? `${kutipLembar(s.lembar)}!${teksSel(s.baris1, s.kolom1)}`
        : `${kutipLembar(s.lembar)}!${teksSel(s.baris1, s.kolom1)}:${teksSel(s.baris2, s.kolom2)}`;
    return s.nama === undefined ? tempat : `${s.nama} → ${tempat}`;
}
