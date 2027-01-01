import type { IWorkbookData } from '@univerjs/core';
import { imporBytes } from '@sidik/xlsx-import';
import { CellValueType, LocaleType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { bangunXlsx, PERINGATAN_STRUKTUR, siapkanUnduhan, TIPE_XLSM, TIPE_XLSX } from '../sidik/ekspor-xlsx';
import { CATATAN_MAKRO, catatanBerkas } from '../sidik/ui/panggung';

function contoh(): IWorkbookData {
    return {
        id: 'wb',
        name: 'wb',
        appVersion: '1',
        locale: LocaleType.EN_US,
        styles: {},
        sheetOrder: ['s1'],
        sheets: {
            s1: {
                id: 's1',
                name: 'Data',
                rowCount: 20,
                columnCount: 10,
                cellData: {
                    0: { 0: { v: 'Judul', t: CellValueType.STRING }, 1: { v: 10, t: CellValueType.NUMBER }, 2: { f: '=B1*2', v: 20, t: CellValueType.NUMBER } },
                },
            },
        },
    } as unknown as IWorkbookData;
}

async function buka(nama: string) {
    const asli = await bangunXlsx(contoh());
    const hasil = await imporBytes({ nama, bytes: asli });
    if (hasil.status !== 'ok') {
        throw new Error('impor gagal');
    }
    return { asli, awal: hasil.data, kini: structuredClone(hasil.data) };
}

describe('siapkanUnduhan', () => {
    it('berkas dari Impor: ditambal, ekstensi .xlsm dan tipe makro dipertahankan', async () => {
        const { asli, awal, kini } = await buka('Master Alat.xlsm');
        kini.sheets[Object.keys(kini.sheets)[0]!]!.cellData![0]![1] = { v: 77, t: CellValueType.NUMBER };
        const u = await siapkanUnduhan({ nama: 'Master Alat.xlsm', kini, asli, awal });
        expect(u.mode).toBe('tambal');
        expect(u.nama).toBe('Master Alat.xlsm');
        expect(u.tipe).toBe(TIPE_XLSM);
        expect(u.peringatan).toEqual([]);
        const ulang = await imporBytes({ nama: u.nama, bytes: u.bytes });
        expect(ulang.status === 'ok' && Object.values(ulang.data.sheets)[0]?.cellData?.[0]?.[1]?.v).toBe(77);
    }, 30_000);

    it('struktur berubah: dibangun ulang dengan peringatan yang jelas', async () => {
        const { asli, awal, kini } = await buka('Master Alat.xlsm');
        kini.sheets[Object.keys(kini.sheets)[0]!]!.rowCount = 500;
        const u = await siapkanUnduhan({ nama: 'Master Alat.xlsm', kini, asli, awal });
        expect(u.mode).toBe('bangun');
        expect(u.nama).toBe('Master Alat.xlsx');
        expect(u.tipe).toBe(TIPE_XLSX);
        expect(u.peringatan).toHaveLength(1);
        expect(u.peringatan[0]).toContain(PERINGATAN_STRUKTUR);
        expect(u.peringatan[0]).toContain('jumlah baris');
    }, 30_000);

    it('data dari server (tanpa berkas asli): selalu dibangun, tanpa peringatan', async () => {
        const u = await siapkanUnduhan({ nama: 'Alat', kini: contoh() });
        expect(u.mode).toBe('bangun');
        expect(u.nama).toBe('Alat.xlsx');
        expect(u.peringatan).toEqual([]);
    }, 30_000);
});

describe('catatanBerkas', () => {
    const hasil = (kode: string[]) => ({
        status: 'ok',
        nama: 'x.xlsm',
        ukuran: 1,
        data: contoh(),
        modeHitung: 'NO_CALCULATION',
        ringkasan: { tidakTerbawa: kode.map((k) => ({ kode: k, label: k, jumlah: 1 })), disederhanakan: [] },
    }) as unknown as Parameters<typeof catatanBerkas>[0];

    it('makro dan fitur yang tidak tampil disebut jujur, masing-masing satu kalimat', () => {
        const baris = catatanBerkas(hasil(['makro', 'kondisional', 'gambar']), false);
        expect(baris[0]).toBe(CATATAN_MAKRO);
        expect(baris[1]).toBe('Tidak tampil di Studio, tetap ikut saat di-download: format bersyarat, gambar.');
    });

    it('bila fitur tampilan sudah dibaca (ada daftar tampil), yang disebut hanya sisanya', () => {
        const dasar = hasil(['kondisional', 'gambar', 'tautan', 'objek']);
        const baca = { ...dasar, ringkasan: { ...(dasar as unknown as { ringkasan: object }).ringkasan, tampil: [{ kode: 'kondisional', label: 'Format bersyarat', jumlah: 3 }] } } as unknown as Parameters<typeof catatanBerkas>[0];
        expect(catatanBerkas(baca, false)).toEqual([
            'Tidak tampil di Studio, tetap ikut saat di-download: sebagian aturan format bersyarat, gambar berformat tak didukung, hyperlink tertentu, bentuk dan kotak teks.',
        ]);
    });

    it('tanpa fitur khusus atau dari server: tidak ada catatan', () => {
        expect(catatanBerkas(hasil([]), false)).toEqual([]);
        expect(catatanBerkas(hasil(['makro']), true)).toEqual([]);
        expect(catatanBerkas(undefined, false)).toEqual([]);
    });
});
