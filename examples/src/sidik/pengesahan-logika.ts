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
 * Logic of the "Pengesahan" screen. Since 15 Dec 2026 (owner decision) a save is active at once, so this screen is an info
 * list: old rows that still wait (`diajukan`, `menunggu_tm`) and what a simulation said (info only, never blocks). No DOM
 * here. The server decides every rule; this file only picks what goes in the list, words the state, and counts what a
 * simulation says. Nothing is recalculated: numbers shown here are counters the server sent.
 */

import type { NilaiForm } from './akun-logika';
import type { IIsiAktifkanAcuan, ILaporanSimulasiAcuan, IPaketAcuan, IParameterMetode, IPenetapanParameter, IRingkasanSimulasiAcuan, IVersiAlurAcuan } from './api/tipe';
import { STATUS_MENUNGGU } from './penetapan-logika';

export const STATUS_ACUAN_DRAF = 'draf';
export const STATUS_ACUAN_DIAJUKAN = 'diajukan';

/** A parameter decision waiting for the TM: what the approve and withdraw dialogs of `ui/penetapan.ts` need, plus words. */
export interface IButirPenetapan {
    kunci: string;
    alat: string;
    namaParameter: string;
    penetapan: IPenetapanParameter;
    labelPilihan: string;
    labelBerlaku: string;
}

/** Label of an option code in the parameter, or the code itself when the registry does not list it. */
export function labelPilihan(parameter: IParameterMetode, kode: string): string {
    return parameter.pilihan.find((p) => p.kode === kode)?.label ?? kode;
}

/** Decisions with status `menunggu_tm`, oldest first (the one that waited longest is on top). */
export function antreanPenetapan(daftar: readonly IParameterMetode[]): IButirPenetapan[] {
    const hasil: IButirPenetapan[] = [];
    for (const parameter of daftar) {
        for (const penetapan of parameter.penetapan) {
            if (penetapan.status !== STATUS_MENUNGGU || penetapan.id === null) {
                continue;
            }
            hasil.push({
                kunci: parameter.kunci,
                alat: parameter.alat,
                namaParameter: parameter.nama,
                penetapan,
                labelPilihan: labelPilihan(parameter, penetapan.nilai),
                labelBerlaku: labelPilihan(parameter, parameter.aktif_sekarang),
            });
        }
    }
    return hasil.sort((a, b) => {
        const ta = a.penetapan.dicatat_pada ?? '';
        const tb = b.penetapan.dicatat_pada ?? '';
        if (ta !== tb) {
            return ta < tb ? -1 : 1;
        }
        return (a.penetapan.id ?? 0) - (b.penetapan.id ?? 0);
    });
}

/** The registry reduced to the waiting decisions: parameters with none are dropped. Fed to the decisions table of `ui/penetapan.ts`. */
export function parameterMenunggu(daftar: readonly IParameterMetode[]): IParameterMetode[] {
    return daftar
        .map((p) => ({ ...p, penetapan: p.penetapan.filter((x) => x.status === STATUS_MENUNGGU && x.id !== null) }))
        .filter((p) => p.penetapan.length > 0);
}

/** True when the decision was recorded by the account that is looking at it (kept for old rows; no longer a gate). */
export function diajukanOlehSaya(p: IPenetapanParameter, emailSaya: string | null | undefined): boolean {
    return emailSaya !== null && emailSaya !== undefined && emailSaya !== '' && p.pengaju !== null && p.pengaju.toLowerCase() === emailSaya.toLowerCase();
}

export const TEKS_PENGAJU_SAMA = 'Dicatat oleh akun ini. Boleh disetujui sendiri; pesan server ditampilkan apa adanya.';

// ---------- Data Acuan ----------

const LABEL_STATUS_ACUAN: Readonly<Record<string, string>> = {
    draf: 'Draft (belum diajukan)',
    diajukan: 'Diajukan (belum aktif)',
    terjadwal: 'Terjadwal',
    aktif: 'Aktif',
    pensiun: 'Pensiun',
    ditolak: 'Ditolak',
    ditarik: 'Ditarik',
    dibuang: 'Dibuang',
};

export function labelStatusAcuan(status: string): string {
    return LABEL_STATUS_ACUAN[status] ?? status;
}

const LABEL_STATUS_SIMULASI: Readonly<Record<string, string>> = {
    belum_ada: 'Belum disimulasikan',
    terbaru: 'Simulasi terbaru',
    kedaluwarsa: 'Simulasi kedaluwarsa (data berubah sejak dijalankan)',
    gagal: 'Simulasi gagal',
};

export function labelStatusSimulasi(status: string): string {
    return LABEL_STATUS_SIMULASI[status] ?? status;
}

const LABEL_AKUI: Readonly<Record<string, string>> = {
    terbit_cetak_berubah: 'Ada sertifikat terbit yang cetakannya berubah',
    bersama_antar_varian: 'Data dipakai bersama antar varian alat',
    bersama_antar_paket: 'Data dipakai bersama antar paket',
    sesi_gagal: 'Ada sesi yang gagal dihitung dalam simulasi',
};

export function labelButirDiakui(kode: string): string {
    return LABEL_AKUI[kode] ?? kode;
}

export interface IButirAcuan {
    paket: string;
    namaPaket: string;
    versi: IVersiAlurAcuan;
}

/** Versions that are still draft or submitted (old rows). Submitted first, then drafts; newest first. */
export function antreanAcuan(paket: readonly IPaketAcuan[], alur: Readonly<Record<string, readonly IVersiAlurAcuan[]>>): IButirAcuan[] {
    const hasil: IButirAcuan[] = [];
    for (const p of paket) {
        for (const versi of alur[p.kode] ?? []) {
            if (versi.status === STATUS_ACUAN_DIAJUKAN || versi.status === STATUS_ACUAN_DRAF) {
                hasil.push({ paket: p.kode, namaPaket: p.nama, versi });
            }
        }
    }
    const urut = (s: string): number => (s === STATUS_ACUAN_DIAJUKAN ? 0 : 1);
    return hasil.sort((a, b) => urut(a.versi.status) - urut(b.versi.status) || a.paket.localeCompare(b.paket) || b.versi.nomor - a.versi.nomor);
}

/**
 * Runs `kerja` over `butir` with at most `batas` calls at once and keeps the order of the results. A call that throws
 * does not stop the others: its slot holds `{ galat }`. The package list of the server does not say which package has a
 * submitted version (`jumlah_diajukan` is only in the answer of one package), so every package's flow is read this way.
 */
export async function petakanBerbatas<T, R>(butir: readonly T[], batas: number, kerja: (satu: T) => Promise<R>): Promise<Array<{ nilai: R } | { galat: unknown }>> {
    const hasil: Array<{ nilai: R } | { galat: unknown }> = new Array<{ nilai: R } | { galat: unknown }>(butir.length);
    let berikut = 0;
    async function pekerja(): Promise<void> {
        while (berikut < butir.length) {
            const i = berikut;
            berikut += 1;
            try {
                hasil[i] = { nilai: await kerja(butir[i]) };
            } catch (galat) {
                hasil[i] = { galat };
            }
        }
    }
    await Promise.all(Array.from({ length: Math.max(1, Math.min(batas, butir.length)) }, pekerja));
    return hasil;
}

/** Rejects when `janji` takes longer than `ms`, so a screen never waits forever on one request. */
export function denganBatas<T>(janji: Promise<T>, ms: number, pesan: string): Promise<T> {
    return new Promise<T>((selesai, tolak) => {
        const timer = setTimeout(() => tolak(new Error(pesan)), ms);
        janji.then(
            (nilai) => {
                clearTimeout(timer);
                selesai(nilai);
            },
            (galat) => {
                clearTimeout(timer);
                tolak(galat);
            }
        );
    });
}

/**
 * Single flight: while a run is in progress, a plain call (open, focus, poll) joins it instead of starting
 * another one. `paksa = true` (after a write) starts a fresh run whose answer is newer than the running one.
 */
export function satuPenerbangan(kerja: () => Promise<void>): (paksa?: boolean) => Promise<void> {
    let jalan: Promise<void> | undefined;
    return (paksa = false) => {
        if (jalan !== undefined && !paksa) {
            return jalan;
        }
        const saya: Promise<void> = kerja().finally(() => {
            if (jalan === saya) {
                jalan = undefined;
            }
        });
        jalan = saya;
        return saya;
    };
}

export interface IHasilAntreanAcuan {
    paket: IPaketAcuan[];
    alur: Record<string, IVersiAlurAcuan[]>;
    /** Packages whose flow did not arrive (failed or out of time). */
    gagal: number;
    /** The errors of the failed flow requests, for the caller's expired-session check. */
    galat: unknown[];
    habisWaktu: boolean;
}

export interface IOpsiAntreanAcuan {
    /** Parallel flow requests (default 6). */
    serentak?: number;
    /** One request's limit (default 30 s). */
    batasSatuMs?: number;
    /** The whole load's limit (default 45 s); what has arrived by then is kept. */
    batasTotalMs?: number;
}

/**
 * Reads the package list once, then the flow of each DISTINCT package once, a few at a time, within time limits.
 * The server has no combined endpoint (`jumlah_diajukan` is only in the answer of one package).
 */
export async function muatAntreanAcuan(
    client: { paketAcuan: () => Promise<IPaketAcuan[]>; alurPaketAcuan: (kode: string) => Promise<IVersiAlurAcuan[]> },
    opsi: IOpsiAntreanAcuan = {}
): Promise<IHasilAntreanAcuan> {
    const perMs = opsi.batasSatuMs ?? 30_000;
    const totalMs = opsi.batasTotalMs ?? 45_000;
    const semua = await denganBatas(client.paketAcuan(), perMs, 'Server tidak menjawab daftar paket.');
    const unik = [...new Map(semua.map((p) => [p.kode, p])).values()];
    const alur: Record<string, IVersiAlurAcuan[]> = {};
    const galat: unknown[] = [];
    let berikut = 0;
    let lewat = false;
    // `lewat` is set from outside the loop when the time limit wins; read it through a function each round.
    const masihJalan = (): boolean => !lewat;
    const pekerja = async (): Promise<void> => {
        while (masihJalan() && berikut < unik.length) {
            const p = unik[berikut];
            berikut += 1;
            try {
                alur[p.kode] = await denganBatas(client.alurPaketAcuan(p.kode), perMs, `Server tidak menjawab alur ${p.kode}.`);
            } catch (e) {
                galat.push(e);
            }
        }
    };
    const semuaSelesai = Promise.all(Array.from({ length: Math.min(opsi.serentak ?? 6, unik.length) }, pekerja)).then(() => false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tenggat = new Promise<boolean>((r) => {
        timer = setTimeout(() => r(true), totalMs);
    });
    const habisWaktu = await Promise.race([semuaSelesai, tenggat]);
    clearTimeout(timer);
    lewat = true;
    const hasil = { ...alur };
    return { paket: semua, alur: hasil, gagal: unik.filter((p) => !(p.kode in hasil)).length, galat: [...galat], habisWaktu };
}

/** A counter of the simulation summary, 0 when absent or not a finite number. */
export function angkaRingkasan(ringkasan: Readonly<Record<string, unknown>> | null, kunci: string): number {
    const nilai = ringkasan?.[kunci];
    return typeof nilai === 'number' && Number.isFinite(nilai) ? nilai : 0;
}

/** The server's own warning about the source of the data (for example that the production calculation does not read DB versions yet). Null when none. */
export function catatanSumber(ringkasan: Readonly<Record<string, unknown>> | null): string | null {
    const nilai = ringkasan?.catatan_sumber;
    return typeof nilai === 'string' && nilai.trim() !== '' ? nilai : null;
}

/** The sentence that says what the new version would change. Counts only; the sessions are listed under it. */
export function teksDampakSimulasi(s: IRingkasanSimulasiAcuan): string {
    if (s.status === 'belum_ada') {
        return 'Belum disimulasikan: dampak ke sesi dan sertifikat belum diketahui. Simulasi hanya info; versi tetap bisa diaktifkan.';
    }
    const total = angkaRingkasan(s.ringkasan, 'sesi_total');
    const berubah = angkaRingkasan(s.ringkasan, 'sesi_berubah');
    const cetak = angkaRingkasan(s.ringkasan, 'cetak_berubah');
    const terbit = angkaRingkasan(s.ringkasan, 'terbit_cetak_berubah');
    const vonis = angkaRingkasan(s.ringkasan, 'vonis_berubah');
    const gagal = angkaRingkasan(s.ringkasan, 'sesi_gagal');
    const bagian = [`${berubah} dari ${total} sesi berubah angkanya`, `${cetak} cetakan sesi berubah`];
    if (terbit > 0) {
        bagian.push(`${terbit} di antaranya sudah terbit sebagai sertifikat`);
    }
    if (vonis > 0) {
        bagian.push(`${vonis} vonis lulus/tidak berubah`);
    }
    if (gagal > 0) {
        bagian.push(`${gagal} sesi gagal dihitung`);
    }
    return `${bagian.join(', ')}.`;
}

/** Sessions of a report that change something, those with a printed certificate first. */
export function sesiTerdampak(laporan: ILaporanSimulasiAcuan): ILaporanSimulasiAcuan['sesi'] {
    return laporan.sesi
        .filter((s) => s.berubah || s.cetak_berubah || s.vonis_berubah || s.galat !== null)
        .sort((a, b) => Number(b.sudah_terbit) - Number(a.sudah_terbit) || a.sesi_id - b.sesi_id);
}

export interface IJumlahAntrean {
    penetapan: number;
    acuan: number;
    total: number;
}

export function jumlahAntrean(penetapan: readonly IButirPenetapan[], acuan: readonly IButirAcuan[]): IJumlahAntrean {
    const menungguAcuan = acuan.filter((b) => b.versi.status === STATUS_ACUAN_DIAJUKAN).length;
    return { penetapan: penetapan.length, acuan: menungguAcuan, total: penetapan.length + menungguAcuan };
}

// ---------- Data Acuan: submit, reject, activate (the forms) ----------

/** The server wants 10 to 2000 characters for a submit or a reject, and at least 10 for every acknowledgement. */
export const MIN_ALASAN_ALUR = 10;
export const MAKS_ALASAN_ALUR = 2000;
/** The dialog field of an acknowledgement is named with this prefix and the code of the item. */
export const AWALAN_FIELD_AKUI = 'akui_';

/** The sentence under the reason field, or null when the reason is fine. The server checks again. */
export function periksaAlasanAlur(alasan: string): string | null {
    const panjang = [...alasan.trim()].length;
    if (panjang < MIN_ALASAN_ALUR) {
        return `Tulis alasan, minimal ${MIN_ALASAN_ALUR} huruf.`;
    }
    return panjang > MAKS_ALASAN_ALUR ? `Alasan terlalu panjang, maksimal ${MAKS_ALASAN_ALUR} huruf.` : null;
}

/** A real calendar date written `YYYY-MM-DD`. */
export function tanggalSah(teks: string): boolean {
    const cocok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(teks);
    if (cocok === null) {
        return false;
    }
    const d = new Date(Date.UTC(Number(cocok[1]), Number(cocok[2]) - 1, Number(cocok[3])));
    return d.getUTCFullYear() === Number(cocok[1]) && d.getUTCMonth() === Number(cocok[2]) - 1 && d.getUTCDate() === Number(cocok[3]);
}

export interface IHasilFormAktifkan {
    isi?: IIsiAktifkanAcuan;
    galat: Record<string, string>;
}

/**
 * The typed values of the activation dialog: the start date, one reason for every item the simulation lists, the
 * password (kept as typed, never trimmed) and an optional note. A refusal here only saves a round trip; the server decides.
 */
export function periksaFormAktifkan(nilai: NilaiForm, wajibDiakui: readonly string[]): IHasilFormAktifkan {
    const galat: Record<string, string> = {};
    const mulai = (nilai.berlaku_mulai ?? '').trim();
    if (!tanggalSah(mulai)) {
        galat.berlaku_mulai = 'Tulis tanggal berlaku mulai: TTTT-BB-HH.';
    }
    const pengakuan: Record<string, string> = {};
    for (const kode of wajibDiakui) {
        const alasan = (nilai[`${AWALAN_FIELD_AKUI}${kode}`] ?? '').trim();
        if ([...alasan].length < MIN_ALASAN_ALUR) {
            galat[`${AWALAN_FIELD_AKUI}${kode}`] = `Tulis alasan pengakuan, minimal ${MIN_ALASAN_ALUR} huruf.`;
        } else {
            pengakuan[kode] = alasan;
        }
    }
    const sandi = nilai.password ?? '';
    if (sandi === '') {
        galat.password = 'Isi password akun ini untuk mengonfirmasi.';
    }
    if (Object.keys(galat).length > 0) {
        return { galat };
    }
    const catatan = (nilai.catatan ?? '').trim();
    return { galat, isi: { berlaku_mulai: mulai, password: sandi, pengakuan, ...(catatan === '' ? {} : { catatan }) } };
}

/** Whether the version may be activated now: an old `diajukan` row. The simulation is info only and never blocks (15 Dec 2026). */
export function bolehAktifkan(versi: Pick<IVersiAlurAcuan, 'status' | 'simulasi'>): boolean {
    return versi.status === STATUS_ACUAN_DIAJUKAN;
}
