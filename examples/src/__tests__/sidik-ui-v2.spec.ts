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

// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { createStudioClient } from '../sidik/api/client';
import { ApiError } from '../sidik/api/galat';
import { createTokenStore } from '../sidik/api/sesi';
import { BAGIAN_STUDIO, bisaDibuka, bolehBagian, cariBagian } from '../sidik/bagian';
import { createAkunMenunggu } from '../sidik/ui/akun-menunggu';
import { createBeranda } from '../sidik/ui/beranda';
import { createCangkang } from '../sidik/ui/cangkang';
import { denganSandiBerkas, perluSandiBerkas, teksSandiBerkas } from '../sidik/ui/dialog-sandi-berkas';
import { createFitur } from '../sidik/ui/fitur';
import { createGerbangMaster, JEDA_DIAM_MASTER_MS, TEKS_SANDI_SALAH, TEKS_TERLALU_BANYAK } from '../sidik/ui/gerbang-master';
import { createImpor } from '../sidik/ui/impor';
import { createPengaturan } from '../sidik/ui/pengaturan';
import { createPengguna } from '../sidik/ui/pengguna';
import { createSesiSertifikat } from '../sidik/ui/sesi-sertifikat';
import { json } from './sidik-mock';

const KATA_PERAN = /super ?admin|tanpa izin/i;

interface IPanggilan {
    method: string;
    path: string;
    body: BodyInit | null | undefined;
    headers: Record<string, string>;
}

function klien(tangani: (p: IPanggilan) => Response | Promise<Response>) {
    const panggilan: IPanggilan[] = [];
    const penyimpanan = new Map<string, string>();
    const tokenStore = createTokenStore({
        getItem: (k) => penyimpanan.get(k) ?? null,
        setItem: (k, v) => void penyimpanan.set(k, v),
        removeItem: (k) => void penyimpanan.delete(k),
    });
    tokenStore.set('token-uji');
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const p: IPanggilan = {
            method: init?.method ?? 'GET',
            path: new URL(String(input)).pathname,
            body: init?.body,
            headers: (init?.headers ?? {}) as Record<string, string>,
        };
        panggilan.push(p);
        return tangani(p);
    }) as typeof fetch;
    return { client: createStudioClient({ baseUrl: 'http://localhost:8000', tokenStore, fetchImpl }), panggilan };
}

const tunggu = async (n = 6): Promise<void> => {
    for (let i = 0; i < n; i++) {
        await new Promise((r) => setTimeout(r, 0));
    }
};

describe('Master Excel password gate', () => {
    function pasang(tangani: (p: IPanggilan) => Response | Promise<Response>, sekarang = () => 0) {
        const { client: c, panggilan } = klien(tangani);
        const onTerbuka = vi.fn();
        const g = createGerbangMaster({ client: () => c, onTerbuka, sekarang });
        document.body.append(g.el);
        const input = g.el.querySelector('input') as HTMLInputElement;
        const kirim = async (sandi: string): Promise<void> => {
            input.value = sandi;
            (g.el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
            await tunggu();
        };
        return { g, input, kirim, panggilan, onTerbuka };
    }

    it('shows a centered "Enter password" card that starts locked', () => {
        const { g } = pasang(() => json({ ok: true }));
        expect(g.el.textContent).toContain('Enter password');
        expect(g.el.querySelector('input')?.type).toBe('password');
        expect(g.el.querySelector('button')?.textContent).toBe('Unlock');
        expect(g.perluSandi()).toBe(true);
    });

    it('posts the password to /studio/kunci-master-excel and unlocks on 200', async () => {
        const { g, kirim, panggilan, onTerbuka, input } = pasang(() => json({ ok: true }));
        await kirim('rahasia-uji');
        expect(panggilan).toHaveLength(1);
        expect(panggilan[0].method).toBe('POST');
        expect(panggilan[0].path).toBe('/api/studio/kunci-master-excel');
        expect(JSON.parse(String(panggilan[0].body))).toEqual({ sandi: 'rahasia-uji' });
        expect(onTerbuka).toHaveBeenCalledTimes(1);
        expect(g.perluSandi()).toBe(false);
        expect(input.value).toBe('');
    });

    it('says "Wrong password" on 422 sandi_salah and stays locked', async () => {
        const { g, kirim, onTerbuka } = pasang(() => json({ message: 'x', kode: 'sandi_salah' }, 422));
        await kirim('salah');
        expect(g.el.textContent).toContain(TEKS_SANDI_SALAH);
        expect(TEKS_SANDI_SALAH).toBe('Wrong password');
        expect(onTerbuka).not.toHaveBeenCalled();
        expect(g.perluSandi()).toBe(true);
    });

    it('says "Too many tries, wait a minute" on 429', async () => {
        const { g, kirim } = pasang(() => json({ message: 'slow down' }, 429));
        await kirim('apa-saja');
        expect(g.el.textContent).toContain(TEKS_TERLALU_BANYAK);
        expect(TEKS_TERLALU_BANYAK).toBe('Too many tries, wait a minute');
    });

    it('asks again after 15 minutes idle, and activity keeps it open', async () => {
        let t = 1_000;
        const { g, kirim } = pasang(() => json({ ok: true }), () => t);
        await kirim('x');
        expect(g.perluSandi()).toBe(false);
        t += JEDA_DIAM_MASTER_MS - 1000;
        g.catatAktivitas();
        t += JEDA_DIAM_MASTER_MS - 1000;
        expect(g.perluSandi()).toBe(false);
        t += 2000;
        expect(g.perluSandi()).toBe(true);
    });

    it('never stores the password (no web storage, no console output)', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const { kirim } = pasang(() => json({ message: 'x', kode: 'sandi_salah' }, 422));
        await kirim('jangan-simpan-ini');
        const semua = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.body.innerHTML;
        expect(semua).not.toContain('jangan-simpan-ini');
        expect(JSON.stringify([...log.mock.calls, ...err.mock.calls])).not.toContain('jangan-simpan-ini');
        log.mockRestore();
        err.mockRestore();
    });
});

describe('password protected Excel files', () => {
    it('opens a locked file through POST /studio/excel/buka-terkunci (multipart berkas + sandi_berkas)', async () => {
        const { client: c, panggilan } = klien(() => new Response(new Uint8Array([80, 75, 3, 4]), { status: 200 }));
        const bytes = await c.bukaBerkasTerkunci(new Blob(['x']), 'laporan.xlsx', 'sandi-uji');
        expect(Array.from(bytes)).toEqual([80, 75, 3, 4]);
        expect(panggilan[0].path).toBe('/api/studio/excel/buka-terkunci');
        const form = panggilan[0].body as FormData;
        expect(form.get('sandi_berkas')).toBe('sandi-uji');
        expect((form.get('berkas') as File).name).toBe('laporan.xlsx');
    });

    it('adds sandi_berkas to the server import only when given', async () => {
        const ringkasan = { status: 'tersimpan', id: 5, nama: 'a', jumlah_lembar: 1 };
        const { client: c, panggilan } = klien(() => json({ data: ringkasan }));
        const dasar = { berkas: new Blob(['x']), namaBerkas: 'a.xlsx', alasan: 'uji coba ya' };
        await c.impor(dasar).catch(() => undefined);
        await c.impor({ ...dasar, sandiBerkas: 'pw-berkas' }).catch(() => undefined);
        expect((panggilan[0].body as FormData).has('sandi_berkas')).toBe(false);
        expect((panggilan[1].body as FormData).get('sandi_berkas')).toBe('pw-berkas');
        expect(panggilan[1].path).toBe('/api/studio/workbook/impor');
    });

    it('recognizes the two 422 codes', () => {
        const e = (kode: string) => new ApiError({ status: 422, kind: 'http', message: 'x', kode });
        expect(perluSandiBerkas(e('sandi_berkas_wajib'))).toBe(true);
        expect(perluSandiBerkas(e('sandi_berkas_salah'))).toBe(true);
        expect(perluSandiBerkas(e('lain'))).toBe(false);
        expect(teksSandiBerkas(e('sandi_berkas_salah'))).toBe('Wrong password');
    });

    it('shows the password dialog on sandi_berkas_wajib and retries the import with the typed password', async () => {
        const induk = document.createElement('div');
        document.body.append(induk);
        const tugas = vi.fn(async (sandi?: string) => {
            if (sandi === undefined) {
                throw new ApiError({ status: 422, kind: 'http', message: 'butuh sandi', kode: 'sandi_berkas_wajib' });
            }
            if (sandi !== 'benar') {
                throw new ApiError({ status: 422, kind: 'http', message: 'salah', kode: 'sandi_berkas_salah' });
            }
            return 'selesai';
        });
        const hasil = denganSandiBerkas(induk, 'a.xlsx', tugas);
        await tunggu();
        const input = induk.querySelector('input[type="password"]') as HTMLInputElement;
        expect(input).not.toBeNull();
        const form = induk.querySelector('form') as HTMLFormElement;
        input.value = 'salah';
        form.dispatchEvent(new Event('submit', { cancelable: true }));
        await tunggu();
        expect(induk.textContent).toContain('Wrong password');
        input.value = 'benar';
        form.dispatchEvent(new Event('submit', { cancelable: true }));
        await expect(hasil).resolves.toBe('selesai');
        expect(tugas).toHaveBeenLastCalledWith('benar');
        expect(induk.querySelector('input[type="password"]')).toBeNull();
    });
});

describe('menus and wording', () => {
    it('keeps "Lembar kerja alat" and "Rumus" in code but out of the menu', () => {
        for (const kunci of ['lembarKerjaAlat', 'rumus'] as const) {
            const b = cariBagian(kunci);
            expect(b.sembunyi).toBe(true);
            expect(bisaDibuka(b, [], 'super_admin')).toBe(false);
        }
        expect(bolehBagian(cariBagian('rumus'), [], 'super_admin')).toBe(true);
        expect(cariBagian('lembarHitung').label).toBe('Calculation');
        expect(BAGIAN_STUDIO.filter((b) => b.sembunyi !== true)).toHaveLength(BAGIAN_STUDIO.length - 2);
    });

    function cangkang() {
        return createCangkang({
            host: 'api.uji.test',
            pengguna: { id: 1, nama: 'Zainul Arkaan', email: null, idPegawai: '77' },
            izin: { role: 'super_admin', boleh: ['workbook.lihat', 'workbook.impor'], batasan: {} },
            tema: 'terang',
            muatKesehatan: async () => ({ status: 'ok', realtimeNyala: true, versi: null }) as never,
            onPilih: () => undefined,
            onKeluar: () => undefined,
            onTema: () => undefined,
        } as never);
    }

    it('lists neither hidden menu in the sidebar, and shows the name alone in the status bar', async () => {
        const c = cangkang();
        await c.periksaServer();
        const teks = c.el.textContent ?? '';
        expect(teks).not.toContain('Lembar kerja alat');
        expect(c.el.querySelector('.sidik-item-label')?.textContent).toBe('Beranda');
        const labels = [...c.el.querySelectorAll('.sidik-item-label')].map((n) => n.textContent);
        expect(labels).not.toContain('Rumus');
        expect(labels).not.toContain('Lembar kerja alat');
        expect(labels).toContain('Calculation');
        expect(teks).toContain('Zainul Arkaan');
        expect(teks).not.toMatch(KATA_PERAN);
    });

    it('has no role wording on any rendered screen (loading, empty and error states)', async () => {
        const gagal = (): Response => json({ message: 'Forbidden' }, 403);
        const { client: c } = klien(gagal);
        const ok = (): boolean => false;
        const state = {
            kind: 'masuk',
            pengguna: { id: 1, nama: 'Zainul Arkaan', email: null, idPegawai: '77' },
            izin: { role: 'super_admin', boleh: ['workbook.lihat', 'workbook.impor'], batasan: {} },
            daftar: [],
            cari: '',
            memuat: false,
        } as never;
        const layar = [
            createBeranda({ onBuka: () => undefined, onCobaLagi: () => undefined, client: c as never, tanganiKedaluwarsa: ok, onBukaBagian: () => undefined }),
            createImpor({ onBerkas: () => undefined, onJenisBaru: () => undefined }),
            createPengguna({ client: c as never, tanganiKedaluwarsa: ok }),
            createAkunMenunggu({ client: c as never, tanganiKedaluwarsa: ok }),
            createSesiSertifikat({ client: c as never, tanganiKedaluwarsa: ok }),
            createFitur({ client: c as never, tanganiKedaluwarsa: ok }),
            createPengaturan({
                host: 'api.uji.test',
                versiKlien: '1.0.0',
                muatKesehatan: async () => { throw new Error('down'); },
                bacaTema: () => 'terang',
                onTema: () => undefined,
                onKeluar: () => undefined,
                client: c as never,
                tanganiKedaluwarsa: ok,
            } as never),
        ];
        for (const l of layar) {
            document.body.append(l.el);
            l.perbarui(state);
            (l as { aktif?: () => void }).aktif?.();
        }
        await tunggu(10);
        for (const l of layar) {
            expect((l.el.textContent ?? '').length).toBeGreaterThan(0);
            expect(l.el.textContent ?? '').not.toMatch(KATA_PERAN);
        }
        // The gate, too.
        const g = createGerbangMaster({ client: () => c, onTerbuka: () => undefined });
        expect(g.el.textContent ?? '').not.toMatch(KATA_PERAN);
    });
});
