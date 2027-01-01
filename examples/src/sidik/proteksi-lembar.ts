/**
 * Proteksi lembar dari berkas xlsx, dipasang di Univer seperti Excel: sel terkunci tidak bisa diubah, sel yang dibuka
 * kuncinya tetap bisa diisi. Proteksi sampai ke Univer lewat API fasad (aturan rentang dan aturan lembar); menyembunyikan
 * tombol bukan kontrol, karena izin sel ditegakkan oleh Univer. "Buka proteksi" hanya muncul untuk super admin.
 */

import type { ProteksiLembar } from '@sidik/xlsx-import';
import type { IWorkbookData } from '@univerjs/core';
import type { FUniver } from '@univerjs/core/facade';
import { NAMA_RESOURCE_PROTEKSI } from '@sidik/xlsx-import';

export type PetaProteksi = Record<string, ProteksiLembar>;

const NAMA_ATURAN = 'Proteksi lembar (xlsx)';
/** `RangePermissionPoint.Edit` dari Univer; enumnya tidak diekspor ke Studio. */
type Lembar = NonNullable<ReturnType<NonNullable<ReturnType<FUniver['getActiveWorkbook']>>['getSheetBySheetId']>>;
type AturanRentang = Awaited<ReturnType<ReturnType<Lembar['getWorksheetPermission']>['protectRanges']>>[number];
const TITIK_UBAH = 'RangeEdit' as Parameters<AturanRentang['setPoint']>[0];

/** Proteksi yang dibawa impor, dibaca dari resource workbook; kosong bila tidak ada atau rusak. */
export function bacaPetaProteksi(data: Pick<IWorkbookData, 'resources'> | undefined): PetaProteksi {
    const sumber = data?.resources?.find((r) => r.name === NAMA_RESOURCE_PROTEKSI);
    if (sumber === undefined) {
        return {};
    }
    try {
        const nilai: unknown = JSON.parse(sumber.data);
        return nilai !== null && typeof nilai === 'object' ? (nilai as PetaProteksi) : {};
    } catch {
        return {};
    }
}

/** Pasang proteksi di workbook yang sedang terbuka. Mengembalikan jumlah lembar yang terkunci. */
export async function pasangProteksi(api: FUniver, peta: PetaProteksi): Promise<number> {
    const workbook = api.getActiveWorkbook();
    if (workbook === null || workbook === undefined) {
        return 0;
    }
    let jumlah = 0;
    for (const [idLembar, proteksi] of Object.entries(peta)) {
        const lembar = workbook.getSheetBySheetId(idLembar);
        if (lembar === null || lembar === undefined) {
            continue;
        }
        const izin = lembar.getWorksheetPermission();
        // Snapshot yang dibuka lagi sudah membawa aturannya sendiri.
        if (izin.isProtected() || (await izin.listRangeProtectionRules()).length > 0) {
            jumlah++;
            continue;
        }
        if (proteksi.semua) {
            await izin.protect({ name: NAMA_ATURAN });
            await izin.setMode('readOnly');
        } else {
            const rentang = proteksi.rentang.map((r) => lembar.getRange(r.startRow, r.startColumn, r.endRow - r.startRow + 1, r.endColumn - r.startColumn + 1));
            const aturan = await izin.protectRanges([{ ranges: rentang, options: { name: NAMA_ATURAN, allowViewByOthers: true } }]);
            for (const a of aturan) {
                await a.setPoint(TITIK_UBAH, false);
            }
        }
        jumlah++;
    }
    return jumlah;
}

/** Lepas semua proteksi lembar dan rentang di workbook yang sedang terbuka (Buka proteksi). Mengembalikan jumlah lembar yang dibuka. */
export async function bukaProteksi(api: FUniver): Promise<number> {
    const workbook = api.getActiveWorkbook();
    if (workbook === null || workbook === undefined) {
        return 0;
    }
    let jumlah = 0;
    for (const lembar of workbook.getSheets()) {
        const izin = lembar.getWorksheetPermission();
        const aturan = await izin.listRangeProtectionRules();
        let dibuka = false;
        if (aturan.length > 0) {
            await izin.unprotectRules(aturan.map((a) => a.id));
            dibuka = true;
        }
        if (izin.isProtected()) {
            await izin.unprotect();
            dibuka = true;
        }
        if (dibuka) {
            jumlah++;
        }
    }
    return jumlah;
}

/** Ada lembar yang diproteksi di workbook yang sedang terbuka? */
export async function adaProteksi(api: FUniver): Promise<boolean> {
    const workbook = api.getActiveWorkbook();
    if (workbook === null || workbook === undefined) {
        return false;
    }
    for (const lembar of workbook.getSheets()) {
        const izin = lembar.getWorksheetPermission();
        if (izin.isProtected() || (await izin.listRangeProtectionRules()).length > 0) {
            return true;
        }
    }
    return false;
}
