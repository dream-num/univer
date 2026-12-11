import type { IPaketAcuan, IVersiAlurAcuan } from '../sidik/api/tipe';
import { describe, expect, it, vi } from 'vitest';
import { JEDA_MIN_FOKUS_MS, mulaiPantauFokus } from '../sidik/pantau-fokus';
import { denganBatas, muatAntreanAcuan, satuPenerbangan } from '../sidik/pengesahan-logika';

type Pendengar = () => void;

function lingkungan(awal: DocumentVisibilityState = 'visible') {
    const pend = new Map<string, Pendengar[]>();
    const pasang = (m: Map<string, Pendengar[]>) => ({
        addEventListener: (n: string, f: Pendengar) => m.set(n, [...(m.get(n) ?? []), f]),
        removeEventListener: (n: string, f: Pendengar) => m.set(n, (m.get(n) ?? []).filter((x) => x !== f)),
    });
    const dok = { ...pasang(pend), visibilityState: awal as DocumentVisibilityState };
    const picu = (n: string) => (pend.get(n) ?? []).forEach((f) => f());
    return { pend, dok, picu, target: pasang(pend) as unknown as Window };
}

describe('mulaiPantauFokus', () => {
    it('refetches on focus and on visibilitychange to visible, debounced', () => {
        const e = lingkungan();
        let t = 1_000_000;
        const segarkan = vi.fn();
        mulaiPantauFokus({ segarkan, sekarang: () => t, target: e.target, dokumen: e.dok as never });
        e.picu('focus');
        expect(segarkan).toHaveBeenCalledTimes(1);
        e.picu('focus');
        e.picu('visibilitychange');
        expect(segarkan).toHaveBeenCalledTimes(1); // debounced
        t += JEDA_MIN_FOKUS_MS + 1;
        e.picu('visibilitychange');
        expect(segarkan).toHaveBeenCalledTimes(2);
    });

    it('ignores a hidden tab and screens that may not be refetched', () => {
        const e = lingkungan('hidden');
        let boleh = true;
        const segarkan = vi.fn();
        mulaiPantauFokus({ segarkan, bolehSegarkan: () => boleh, sekarang: () => Date.now(), target: e.target, dokumen: e.dok as never });
        e.picu('visibilitychange');
        expect(segarkan).not.toHaveBeenCalled();
        e.dok.visibilityState = 'visible';
        boleh = false;
        e.picu('focus');
        expect(segarkan).not.toHaveBeenCalled();
    });

    it('polls only data-heavy screens and stops on dispose', () => {
        vi.useFakeTimers();
        try {
            const e = lingkungan();
            let poll = false;
            const segarkan = vi.fn();
            const p = mulaiPantauFokus({ segarkan, bolehPoll: () => poll, jedaPollMs: 45_000, jedaMinMs: 1000, sekarang: () => Date.now(), target: e.target, dokumen: e.dok as never });
            vi.advanceTimersByTime(45_000);
            expect(segarkan).not.toHaveBeenCalled();
            poll = true;
            vi.advanceTimersByTime(45_000);
            expect(segarkan).toHaveBeenCalledTimes(1);
            p.dispose();
            vi.advanceTimersByTime(90_000);
            expect(segarkan).toHaveBeenCalledTimes(1);
            expect(e.pend.get('focus')).toEqual([]);
        } finally {
            vi.useRealTimers();
        }
    });
});

function paket(kode: string): IPaketAcuan {
    return { kode } as IPaketAcuan;
}

describe('Pengesahan: muat antrean tanpa badai /alur', () => {
    it('reads each distinct package flow once and resolves', async () => {
        const kode = Array.from({ length: 26 }, (_, i) => `p${i % 20}`); // 26 listed, 20 distinct
        const alurPaketAcuan = vi.fn(async (_k: string) => [] as IVersiAlurAcuan[]);
        const paketAcuan = vi.fn(async () => kode.map(paket));
        const hasil = await muatAntreanAcuan({ paketAcuan, alurPaketAcuan });
        expect(paketAcuan).toHaveBeenCalledTimes(1);
        expect(alurPaketAcuan).toHaveBeenCalledTimes(20);
        expect(new Set(alurPaketAcuan.mock.calls.map((c) => c[0])).size).toBe(20);
        expect(hasil.gagal).toBe(0);
        expect(Object.keys(hasil.alur)).toHaveLength(20);
    });

    it('open + focus + poll share one running load; a forced reload starts a new one', async () => {
        let panggilan = 0;
        let lepas: () => void = () => undefined;
        const muat = satuPenerbangan(async () => {
            panggilan += 1;
            await new Promise<void>((r) => {
                lepas = r;
            });
        });
        const a = muat();
        const b = muat();
        const c = muat();
        expect(panggilan).toBe(1);
        lepas();
        await Promise.all([a, b, c]);
        void muat();
        expect(panggilan).toBe(2); // finished load is not reused
        void muat(true);
        expect(panggilan).toBe(3); // forced (after a write)
        lepas();
    });

    it('does not hang: slow flows give a partial result with a failure count', async () => {
        vi.useFakeTimers();
        try {
            const alurPaketAcuan = vi.fn((k: string) => (k === 'lambat' ? new Promise<IVersiAlurAcuan[]>(() => undefined) : Promise.resolve([] as IVersiAlurAcuan[])));
            const janji = muatAntreanAcuan({ paketAcuan: async () => [paket('a'), paket('lambat')], alurPaketAcuan }, { batasSatuMs: 30_000, batasTotalMs: 45_000 });
            await vi.advanceTimersByTimeAsync(31_000);
            const hasil = await janji;
            expect(hasil.gagal).toBe(1);
            expect(Object.keys(hasil.alur)).toEqual(['a']);
            expect(hasil.galat).toHaveLength(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('denganBatas rejects when the server never answers', async () => {
        vi.useFakeTimers();
        try {
            const j = denganBatas(new Promise<void>(() => undefined), 1000, 'tak menjawab');
            const cek = expect(j).rejects.toThrow('tak menjawab');
            await vi.advanceTimersByTimeAsync(1001);
            await cek;
        } finally {
            vi.useRealTimers();
        }
    });
});
