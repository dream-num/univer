/**
 * CLI pemeriksa kedua angka. Contoh:
 *   cd examples && pnpm exec node src/sidik/periksa-kedua/jalankan.mjs [--keluar=laporan.json] [--maks=200] [--fixture=<folder tests/Fixtures/paritas>] <berkas.xlsx|folder>...
 * Tanpa argumen: Downloads, Downloads\suhu, dan folder berkas pelanggan lokal (dilewati bila tidak ada).
 * Berkas bersandi dilewati dan dicatat (sandi tidak pernah diminta atau dibaca). Berkas pelanggan tidak disalin ke mana pun.
 * Kode keluar 1 bila ada BEDA (tes merah), 0 bila tidak.
 */

import type { HasilImpor } from '@sidik/xlsx-import';
import { imporBytes } from '@sidik/xlsx-import';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import process from 'node:process';
import type { LaporanBuku } from './bandingkan';
import type { LaporanFixture } from './fixture';
import { periksaKedua } from './bandingkan';
import { dekripsiOoxml } from './dekripsi';
import { aduFixture, sha256Fixture } from './fixture';

function daftarBerkas(jalur: string): string[] {
    let st;
    try {
        st = statSync(jalur);
    } catch {
        return [];
    }
    if (st.isFile()) return /\.(?:xlsx|xlsm)$/i.test(jalur) && !basename(jalur).startsWith('~$') ? [jalur] : [];
    return readdirSync(jalur).map((n) => join(jalur, n)).flatMap(daftarBerkas);
}

/**
 * Buka berkas; yang bersandi didekripsi di memori memakai env SIDIK_MASTER_SANDI (tidak pernah dicetak/ditulis; isi terdekripsi tidak menyentuh disk).
 * Tanpa env: dilewati dengan pesan jelas.
 */
export async function bukaBerkas(jalur: string): Promise<HasilImpor> {
    const nama = basename(jalur);
    const bytes = new Uint8Array(readFileSync(jalur));
    const hasil = await imporBytes({ nama, bytes });
    if (hasil.status !== 'ditolak' || hasil.jenis !== 'terenkripsi') return hasil;
    const dek = dekripsiOoxml(bytes, process.env.SIDIK_MASTER_SANDI ?? '');
    if (!dek.ok) return { ...hasil, pesan: dek.pesan };
    return imporBytes({ nama, bytes: dek.bytes });
}

export async function periksaBerkas(jalur: string, maksSelisih: number): Promise<LaporanBuku> {
    const kosong = { sel_rumus: 0, SAMA: 0, BEDA: 0, TIDAK_DIDUKUNG: 0, VOLATIL: 0, TANPA_CACHE: 0, fungsi_tidak_didukung: {} };
    const nama = basename(jalur);
    const hasil = await bukaBerkas(jalur);
    if (hasil.status !== 'ok') {
        return { berkas: nama, status: 'dilewati', alasan: hasil.status === 'ditolak' ? `${hasil.jenis}: ${hasil.pesan}` : hasil.pesan, lembar: [], total: kosong, selisih: [], contoh_tanpa_cache: [], selisih_total: 0 };
    }
    try {
        return await periksaKedua(hasil.data, { berkas: nama, maksSelisih });
    } catch (e) {
        return { berkas: nama, status: 'galat', alasan: e instanceof Error ? e.message : String(e), lembar: [], total: kosong, selisih: [], contoh_tanpa_cache: [], selisih_total: 0 };
    }
}

export async function utama(args: string[]) {
    const opsi = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
    const jalur = args.filter((a) => !a.startsWith('--'));
    const awal = jalur.length > 0
        ? jalur
        : [join(homedir(), 'Downloads'), join(homedir(), 'Downloads', 'suhu'), process.env.SIDIK_BERKAS_LOKAL ?? ''].filter(Boolean);
    const berkas = [...new Set(awal.flatMap(daftarBerkas))];
    const maks = Number(opsi('maks') ?? 200);
    const folderFixture = opsi('fixture');
    const semua: LaporanBuku[] = [];
    /** sha256 berkas -> jalur + bisa dibuka (tidak bersandi) */
    const petaSha = new Map<string, { jalur: string; terbuka: boolean }>();
    for (const b of berkas) {
        const sha = createHash('sha256').update(readFileSync(b)).digest('hex');
        if (petaSha.has(sha)) continue; // salinan identik (mis. di subfolder): cukup sekali
        const l = await periksaBerkas(b, maks);
        semua.push(l);
        petaSha.set(sha, { jalur: b, terbuka: l.status !== 'dilewati' });
        const t = l.total;
        process.stdout.write(`${(l.status === 'ok' ? 'OK' : l.status.toUpperCase()).padEnd(9)}${l.berkas} | rumus=${t.sel_rumus} SAMA=${t.SAMA} BEDA=${t.BEDA} TIDAK_DIDUKUNG=${t.TIDAK_DIDUKUNG} VOLATIL=${t.VOLATIL} TANPA_CACHE=${t.TANPA_CACHE}`
            + `${Object.keys(t.fungsi_tidak_didukung).length ? ` fungsi=${Object.keys(t.fungsi_tidak_didukung).join(',')}` : ''}${l.alasan ? ` | ${l.alasan.slice(0, 80)}` : ''}
`);
    }
    const fixture: LaporanFixture[] = [];
    if (folderFixture) {
        for (const nama of readdirSync(folderFixture).filter((n) => n.endsWith('.json')).sort()) {
            const json = JSON.parse(readFileSync(join(folderFixture, nama), 'utf8')) as unknown;
            const sha = sha256Fixture(json);
            const dilewati = (alasan: string): LaporanFixture => ({ fixture: nama, status: 'dilewati', alasan, sel_fixture: 0, SAMA: 0, BEDA: 0, TIDAK_ADA: 0, rentang_dilewati: 0, selisih: [] });
            let l: LaporanFixture;
            const sumber = sha.length === 1 ? petaSha.get(sha[0]) : undefined;
            if (sha.length !== 1) {
                l = dilewati(`${sha.length} sumber tercatat (hanya fixture satu-workbook yang diadu)`);
            } else if (!sumber) {
                l = dilewati('berkas sumber tidak ada di folder yang diperiksa');
            } else if (!sumber.terbuka) {
                l = dilewati('berkas sumber bersandi (tidak dibuka)');
            } else {
                const hasil = await bukaBerkas(sumber.jalur);
                l = hasil.status === 'ok' ? await aduFixture(nama, json, hasil.data) : dilewati(hasil.status);
            }
            fixture.push(l);
            process.stdout.write(`FIXTURE  ${nama} | ${l.status === 'ok' ? `sel=${l.sel_fixture} SAMA=${l.SAMA} BEDA=${l.BEDA} TIDAK_ADA=${l.TIDAK_ADA} rentang_dilewati=${l.rentang_dilewati}` : `DILEWATI: ${l.alasan}`}
`);
        }
    }
    const keluar = opsi('keluar');
    if (keluar) writeFileSync(keluar, JSON.stringify({ buku: semua, fixture }, null, 2));
    process.exitCode = semua.some((l) => l.total.BEDA > 0 || l.status === 'galat') || fixture.some((f) => f.BEDA > 0) ? 1 : 0;
}
