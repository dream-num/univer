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

import type { ICellData, IWorkbookData } from '@univerjs/core';
import type { IOpsiImpor } from './api/tipe';
import { isApiError } from './api/galat';
import { namaBerkasAman, TIPE_XLSM, TIPE_XLSX } from './ekspor-xlsx';

/**
 * Pure logic of "Simpan versi baru": which cells the user changed, the request to the import endpoint and the
 * sentence for an error. No DOM, so the tests run in node.
 */

export const MAKS_DAFTAR_PERUBAHAN = 200;
export const MIN_ALASAN = 5;
export const TEKS_TOMBOL_SIMPAN = 'Simpan versi';
export const TEKS_SIMPAN_BERHASIL = 'Versi tersimpan dan sudah aktif.';

export interface IPerubahanSel {
    lembar: string;
    sel: string;
    lama: string;
    baru: string;
}

export interface IHasilPerubahan {
    daftar: IPerubahanSel[];
    /** Every changed cell, also the ones past the cap of the list. */
    total: number;
}

function hurufKolom(index: number): string {
    let n = index + 1;
    let out = '';
    while (n > 0) {
        const sisa = (n - 1) % 26;
        out = String.fromCharCode(65 + sisa) + out;
        n = Math.floor((n - 1) / 26);
    }
    return out;
}

/** What the user sees in a cell: its formula when it has one, else its value. */
function tampilan(sel: ICellData | undefined): string {
    if (sel === undefined) {
        return '';
    }
    if (typeof sel.f === 'string' && sel.f !== '') {
        return sel.f;
    }
    return sel.v === undefined || sel.v === null ? '' : String(sel.v);
}

/**
 * Cells the user changed: a different formula, or a different value in a cell without a formula. A formula cell whose
 * formula is the same but whose value moved was recalculated, not edited, so it is not listed.
 */
export function hitungPerubahan(awal: IWorkbookData, kini: IWorkbookData, batas = MAKS_DAFTAR_PERUBAHAN): IHasilPerubahan {
    const daftar: IPerubahanSel[] = [];
    let total = 0;
    const urutan = kini.sheetOrder?.length > 0 ? kini.sheetOrder : Object.keys(kini.sheets ?? {});
    for (const id of urutan) {
        const lembarKini = kini.sheets?.[id];
        if (lembarKini === undefined) {
            continue;
        }
        // Match by sheet id first, then by name (Univer keeps the id of a loaded sheet).
        const lembarAwal = awal.sheets?.[id] ?? Object.values(awal.sheets ?? {}).find((s) => s.name === lembarKini.name);
        const barisKini = (lembarKini.cellData ?? {}) as Record<string, Record<string, ICellData>>;
        const barisAwal = (lembarAwal?.cellData ?? {}) as Record<string, Record<string, ICellData>>;
        const nomorBaris = new Set([...Object.keys(barisKini), ...Object.keys(barisAwal)].map(Number));
        for (const r of [...nomorBaris].sort((a, b) => a - b)) {
            const kolomKini = barisKini[r] ?? {};
            const kolomAwal = barisAwal[r] ?? {};
            const nomorKolom = new Set([...Object.keys(kolomKini), ...Object.keys(kolomAwal)].map(Number));
            for (const c of [...nomorKolom].sort((a, b) => a - b)) {
                const a = kolomAwal[c];
                const k = kolomKini[c];
                const fA = typeof a?.f === 'string' && a.f !== '' ? a.f : undefined;
                const fK = typeof k?.f === 'string' && k.f !== '' ? k.f : undefined;
                const berubah = fA !== undefined || fK !== undefined
                    ? fA !== fK
                    : tampilan(a) !== tampilan(k);
                if (!berubah) {
                    continue;
                }
                total += 1;
                if (daftar.length < batas) {
                    daftar.push({ lembar: lembarKini.name ?? id, sel: `${hurufKolom(c)}${r + 1}`, lama: tampilan(a), baru: tampilan(k) });
                }
            }
        }
    }
    return { daftar, total };
}

/** One short line for the dialog: "3 sel berubah". */
export function ringkasPerubahan(hasil: IHasilPerubahan): string {
    return `${hasil.total} sel berubah`;
}

/** Plain list of the changes, one per line, for the dialog. */
export function teksDaftarPerubahan(hasil: IHasilPerubahan): string {
    const baris = hasil.daftar.map((p) => `${p.lembar}!${p.sel}: ${p.lama === '' ? '(kosong)' : p.lama} → ${p.baru === '' ? '(kosong)' : p.baru}`);
    if (hasil.total > hasil.daftar.length) {
        baris.push(`… dan ${hasil.total - hasil.daftar.length} lainnya`);
    }
    return baris.join('\n');
}

/** The save button shows only for an active master from the server that was opened with its original file. */
export function bolehSimpanVersi(entri: { sumber: 'server' | 'lokal'; riwayat: boolean; serverId?: number; bytes?: Uint8Array }): boolean {
    return entri.sumber === 'server' && !entri.riwayat && entri.serverId !== undefined && entri.bytes !== undefined;
}

export function galatAlasan(alasan: string): string | undefined {
    return alasan.trim().length < MIN_ALASAN ? `Alasan minimal ${MIN_ALASAN} huruf.` : undefined;
}

/** The request to `POST /studio/workbook/impor`: the new file replaces the kind of master `serverId`. */
export function susunOpsiImpor(bahan: { namaBerkas: string; bytes: Uint8Array; serverId: number; alasan: string; sandi?: string }): IOpsiImpor {
    const xlsm = /\.xlsm$/i.test(bahan.namaBerkas);
    return {
        berkas: new Blob([bahan.bytes as BlobPart], { type: xlsm ? TIPE_XLSM : TIPE_XLSX }),
        namaBerkas: namaBerkasAman(bahan.namaBerkas, 'workbook', xlsm ? 'xlsm' : 'xlsx'),
        alasan: bahan.alasan.trim(),
        gantikan: bahan.serverId,
        // A master that was opened with a sandi stays encrypted: the server encrypts the plain upload again.
        ...(bahan.sandi !== undefined && bahan.sandi !== '' ? { sandi: bahan.sandi, enkripsiUlang: true } : {}),
    };
}

const PESAN_KODE: Record<string, string> = {
    sandi_diperlukan: 'Workbook bersandi.',
    sandi_workbook_salah: 'Wrong workbook password.',
    berkas_bukan_ooxml: 'Berkas bukan Excel.',
    berkas_rusak: 'Berkas rusak.',
    profil_enkripsi_ditolak: 'Enkripsi ditolak.',
    gagal_muat: 'Berkas gagal dimuat.',
    jenis_tidak_dikenal: 'Jenis master tidak dikenal.',
    format_tidak_didukung: 'Format tidak didukung.',
    impor_berjalan: 'Masih ada impor lain. Coba lagi.',
};

/** Removes the sandi from a text before it is shown or logged. */
export function bersihkanSandi(teks: string, sandi: string | undefined): string {
    return sandi === undefined || sandi === '' ? teks : teks.split(sandi).join('***');
}

/** "Gagal simpan: <reason>" in Indonesian. The edits stay in the sheet. The sandi, if given, never appears in it. */
export function pesanGalatSimpan(error: unknown, sandi?: string): string {
    return bersihkanSandi(pesanGalatSimpanMentah(error), sandi);
}

function pesanGalatSimpanMentah(error: unknown): string {
    if (isApiError(error)) {
        if (error.kind === 'jaringan') {
            return 'Gagal simpan: server tidak terjangkau.';
        }
        if (error.status === 413) {
            return 'Gagal simpan: berkas terlalu besar.';
        }
        if (error.status === 401 || error.status === 403) {
            return 'Gagal simpan: tidak punya izin.';
        }
        const kode = error.kode !== null ? PESAN_KODE[error.kode] : undefined;
        const alasan = error.errors.alasan?.[0];
        const isi = alasan ?? (error.message.trim() !== '' ? error.message.trim() : kode) ?? 'coba lagi.';
        return `Gagal simpan: ${isi}`;
    }
    return `Gagal simpan: ${error instanceof Error && error.message !== '' ? error.message : 'coba lagi.'}`;
}
