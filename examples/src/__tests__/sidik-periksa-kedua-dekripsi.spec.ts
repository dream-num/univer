import { imporBytes } from '@sidik/xlsx-import';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { dekripsiOoxml, PESAN_SANDI_KOSONG } from '../sidik/periksa-kedua/dekripsi';

// Berkas bersandi nyata hanya dipakai bila ada di laptop DAN env SIDIK_MASTER_SANDI terpasang; sandi tidak pernah ditulis di sini.
const jalur = join(homedir(), 'Downloads', 'Master Olah Data_Turbidimeter.xlsm');
const ada = existsSync(jalur);

describe('dekripsi OOXML Agile (di memori)', () => {
    it('sandi kosong ditolak dengan pesan tetap, tanpa menebak', () => {
        expect(dekripsiOoxml(new Uint8Array([1, 2, 3]), '')).toEqual({ ok: false, pesan: PESAN_SANDI_KOSONG });
    });

    it('bukan kontainer enkripsi: galat generik tanpa membocorkan masukan', () => {
        const hasil = dekripsiOoxml(new Uint8Array(1024), 'rahasia-uji');
        expect(hasil.ok).toBe(false);
        expect(JSON.stringify(hasil)).not.toContain('rahasia-uji');
    });

    it.skipIf(!ada || !process.env.SIDIK_MASTER_SANDI)('berkas nyata: sandi salah ditolak, sandi env membuka dan bisa diimpor', async () => {
        const bytes = new Uint8Array(readFileSync(jalur));
        expect(dekripsiOoxml(bytes, 'sandi-salah-uji')).toEqual({ ok: false, pesan: 'sandi tidak cocok dengan berkas' });
        const hasil = dekripsiOoxml(bytes, process.env.SIDIK_MASTER_SANDI!);
        expect(hasil.ok).toBe(true);
        if (hasil.ok) {
            expect(hasil.bytes[0]).toBe(0x50);
            expect((await imporBytes({ nama: 'x.xlsm', bytes: hasil.bytes })).status).toBe('ok');
        }
    }, 120_000);
});
