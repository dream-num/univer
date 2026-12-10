import { describe, expect, it, vi } from 'vitest';
import { bacaVersi, mulaiPantauVersi, putusanPembaruan, versiBerbeda } from '../sidik/pembaruan-versi';

describe('versiBerbeda', () => {
    it('is false for the same version', () => {
        expect(versiBerbeda('abc-1', 'abc-1')).toBe(false);
        expect(versiBerbeda('abc-1', ' abc-1 ')).toBe(false);
    });

    it('is true for a different version', () => {
        expect(versiBerbeda('abc-1', 'def-2')).toBe(true);
    });

    it('ignores an empty or malformed reply', () => {
        expect(versiBerbeda('abc-1', undefined)).toBe(false);
        expect(versiBerbeda('abc-1', '')).toBe(false);
        expect(versiBerbeda('abc-1', 42)).toBe(false);
    });

    it('never asks for an update in a development page', () => {
        expect(versiBerbeda('dev', 'def-2')).toBe(false);
    });
});

describe('putusanPembaruan', () => {
    it('does nothing when the version is the same', () => {
        expect(putusanPembaruan(false, false)).toBe('abaikan');
        expect(putusanPembaruan(false, true)).toBe('abaikan');
    });

    it('reloads at once when nothing is pending', () => {
        expect(putusanPembaruan(true, false)).toBe('muat-ulang');
    });

    it('only shows the bar when an edit is pending', () => {
        expect(putusanPembaruan(true, true)).toBe('tampilkan-bar');
    });
});

describe('bacaVersi', () => {
    it('reads the versi field', () => {
        expect(bacaVersi({ versi: 'abc-1' })).toBe('abc-1');
    });

    it('rejects anything else', () => {
        expect(bacaVersi(null)).toBeUndefined();
        expect(bacaVersi({})).toBeUndefined();
        expect(bacaVersi({ versi: '  ' })).toBeUndefined();
        expect(bacaVersi('abc')).toBeUndefined();
    });
});

describe('mulaiPantauVersi', () => {
    function pasang() {
        vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    }

    it('reloads when the version changed and no edit is pending', async () => {
        pasang();
        const muatUlang = vi.fn();
        const tampilkan = vi.fn(() => () => undefined);
        const pantau = mulaiPantauVersi({
            terpasang: 'a-1',
            jeda: 10,
            ambil: () => Promise.resolve({ versi: 'b-2' }),
            muatUlang,
            adaPerubahan: () => false,
            tampilkan,
        });
        await vi.waitFor(() => expect(muatUlang).toHaveBeenCalled());
        expect(tampilkan).not.toHaveBeenCalled();
        pantau.dispose();
    });

    it('keeps the page and shows the bar once when an edit is pending', async () => {
        pasang();
        const muatUlang = vi.fn();
        const lepas = vi.fn();
        const tampilkan = vi.fn(() => lepas);
        const pantau = mulaiPantauVersi({
            terpasang: 'a-1',
            jeda: 10,
            ambil: () => Promise.resolve({ versi: 'b-2' }),
            muatUlang,
            adaPerubahan: () => true,
            tampilkan,
        });
        await vi.waitFor(() => expect(tampilkan).toHaveBeenCalledTimes(1));
        await new Promise((selesai) => setTimeout(selesai, 40));
        expect(tampilkan).toHaveBeenCalledTimes(1);
        expect(muatUlang).not.toHaveBeenCalled();
        pantau.dispose();
        expect(lepas).toHaveBeenCalled();
    });

    it('does nothing when the version is the same', async () => {
        pasang();
        const muatUlang = vi.fn();
        const ambil = vi.fn(() => Promise.resolve({ versi: 'a-1' }));
        const pantau = mulaiPantauVersi({ terpasang: 'a-1', jeda: 10, ambil, muatUlang, adaPerubahan: () => false });
        await vi.waitFor(() => expect(ambil).toHaveBeenCalled());
        expect(muatUlang).not.toHaveBeenCalled();
        pantau.dispose();
    });
});
