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
 * Pure logic of "Standar & acuan per alat": the sheet "Standar" of one instrument, what changed in it, the linked list
 * and the plain words for the server's refusals. No DOM, so the tests run in node. Nothing is rounded here: an
 * identity is text, and a date stays `TTTT-BB-HH`.
 */

import type { IAlatStandarDetail, IAlatStandarRingkas, IIsiAlatStandar, IIsiStandar, IStandar, IStandarTertaut } from './api/tipe';
import { tanggalDariSerial } from './acuan-lembar';
import { isApiError } from './api/galat';
import { tanggalSah } from './pengesahan-logika';

export const NAMA_LEMBAR_STANDAR = 'Standar';
export const CATATAN_STANDAR = 'Standar milik Sidik. Yang tertaut di sini muncul di lembar kerja alat ini.';
export const MIN_ALASAN_STANDAR = 10;

/** The columns of the sheet. `kunci` is the field of the identity; `label_cetak` belongs to the link, not to the standard. */
export const KOLOM_STANDAR = [
    { kunci: 'nama', judul: 'Nama', lebar: 260 },
    { kunci: 'merk', judul: 'Merk', lebar: 110 },
    { kunci: 'model', judul: 'Model', lebar: 110 },
    { kunci: 'serial_number', judul: 'No. seri', lebar: 120 },
    { kunci: 'no_sertifikat', judul: 'No. sertifikat', lebar: 150 },
    { kunci: 'tertelusur_ke', judul: 'Tertelusur ke', lebar: 130 },
    { kunci: 'berlaku_sampai', judul: 'Berlaku sampai', lebar: 120 },
    { kunci: 'label_cetak', judul: 'Label cetak', lebar: 150 },
] as const;

export type KunciKolomStandar = (typeof KOLOM_STANDAR)[number]['kunci'];
/** The identity fields of a standard (the sheet columns that go to `PUT /studio/standards/{id}`). */
export type KunciIdentitas = Exclude<KunciKolomStandar, 'label_cetak'>;
export const KOLOM_STATUS = KOLOM_STANDAR.length;
export const JUDUL_STATUS = 'Status';

/** One linked standard in the working copy of the screen: its identity as it is now, and its label on the certificate. */
export interface IBarisStandar {
    standard_id: number;
    nama: string;
    merk: string;
    model: string;
    serial_number: string;
    no_sertifikat: string;
    tertelusur_ke: string;
    berlaku_sampai: string;
    label_cetak: string;
    /** Words of the status column: valid, expired or deleted. */
    status: string;
}

export function teksStatusStandar(s: Pick<IStandarTertaut, 'masih_berlaku' | 'dihapus' | 'berlaku_sampai'>): string {
    if (s.dihapus) {
        return 'Dihapus';
    }
    if (s.berlaku_sampai === null) {
        return 'Tanpa tanggal';
    }
    return s.masih_berlaku ? 'Berlaku' : 'Kedaluwarsa';
}

export function barisDariTertaut(s: IStandarTertaut): IBarisStandar {
    return {
        standard_id: s.standard_id,
        nama: s.nama,
        merk: s.merk ?? '',
        model: s.model ?? '',
        serial_number: s.serial_number ?? '',
        no_sertifikat: s.no_sertifikat ?? '',
        tertelusur_ke: s.tertelusur_ke ?? '',
        berlaku_sampai: s.berlaku_sampai ?? '',
        label_cetak: s.label_cetak ?? '',
        status: teksStatusStandar(s),
    };
}

/** A standard of the lab list as a row to link: no label yet. */
export function barisDariStandar(s: IStandar): IBarisStandar {
    return {
        standard_id: s.id,
        nama: s.nama,
        merk: s.merk ?? '',
        model: s.model ?? '',
        serial_number: s.serial_number ?? '',
        no_sertifikat: s.no_sertifikat ?? '',
        tertelusur_ke: s.tertelusur_ke ?? '',
        berlaku_sampai: s.berlaku_sampai ?? '',
        label_cetak: '',
        status: teksStatusStandar({ masih_berlaku: s.masih_berlaku, dihapus: false, berlaku_sampai: s.berlaku_sampai }),
    };
}

/** The values of the sheet: the header row, then one row per standard in print order, then the status. */
export function matriksStandar(baris: readonly IBarisStandar[]): string[][] {
    const kepala = [...KOLOM_STANDAR.map((k) => k.judul), JUDUL_STATUS];
    return [kepala, ...baris.map((b) => [...KOLOM_STANDAR.map((k) => b[k.kunci]), b.status])];
}

/** Standards of the lab that can still be linked: not linked yet and not deleted. Sorted by name. */
export function standarBisaDitautkan(semua: readonly IStandar[], tertaut: readonly IBarisStandar[]): IStandar[] {
    const dipakai = new Set(tertaut.map((b) => b.standard_id));
    return semua.filter((s) => !dipakai.has(s.id)).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
}

export function labelPilihanStandar(s: IStandar): string {
    const rincian = [s.merk, s.model, s.serial_number].filter((x): x is string => x !== null && x !== '').join(' · ');
    return rincian === '' ? s.nama : `${s.nama} (${rincian})`;
}

function sama(a: string, b: string): boolean {
    return a.trim() === b.trim();
}

/** Text of a sheet cell: a number a paste or a typed date made out of a date column is turned back into `TTTT-BB-HH`. */
export function teksSelStandar(kunci: KunciKolomStandar, nilai: unknown): string {
    if (nilai === null || nilai === undefined) {
        return '';
    }
    if (typeof nilai === 'number') {
        if (kunci === 'berlaku_sampai') {
            return tanggalDariSerial(nilai) ?? String(nilai);
        }
        return String(nilai);
    }
    return typeof nilai === 'string' ? nilai.trim() : String(nilai);
}

/** The working rows read back from the sheet (rows after the header), keeping the id of the row at the same place. */
export function barisDariMatriks(matriks: ReadonlyArray<ReadonlyArray<unknown>>, kini: readonly IBarisStandar[]): IBarisStandar[] {
    return kini.map((b, i) => {
        const baris = matriks[i + 1] ?? [];
        const hasil: IBarisStandar = { ...b };
        KOLOM_STANDAR.forEach((k, j) => {
            hasil[k.kunci] = teksSelStandar(k.kunci, baris[j]);
        });
        return hasil;
    });
}

export interface IPerubahanIdentitas {
    standard_id: number;
    nama: string;
    isi: IIsiStandar;
    /** One plain line per changed field: `Merk: Fluke → Wika`. */
    baris: string[];
}

export interface IRencanaStandar {
    /** Identity edits, one per standard that changed. */
    identitas: IPerubahanIdentitas[];
    /** The linked list differs from the server's (added, removed, reordered or a label changed). */
    tautanBerubah: boolean;
    /** Plain lines for the impact preview. */
    ringkasan: string[];
    /** Problems per sheet row (0 based index of the standard) in plain words. */
    galat: Map<number, string>;
}

const LABEL_IDENTITAS: Readonly<Record<KunciIdentitas, string>> = {
    nama: 'Nama',
    merk: 'Merk',
    model: 'Model',
    serial_number: 'No. seri',
    no_sertifikat: 'No. sertifikat',
    tertelusur_ke: 'Tertelusur ke',
    berlaku_sampai: 'Berlaku sampai',
};

const KUNCI_IDENTITAS: readonly KunciIdentitas[] = ['nama', 'merk', 'model', 'serial_number', 'no_sertifikat', 'tertelusur_ke', 'berlaku_sampai'];

function tampil(teks: string): string {
    return teks === '' ? '(kosong)' : `"${teks}"`;
}

/**
 * What the user changed, by comparing the working rows with what the server sent. A standard's identity goes only when
 * a field differs; an emptied optional field goes as `null`. The list changed when the ids or their order differ, or a
 * label differs.
 */
export function susunRencanaStandar(asli: readonly IStandarTertaut[], kini: readonly IBarisStandar[]): IRencanaStandar {
    const galat = new Map<number, string>();
    const identitas: IPerubahanIdentitas[] = [];
    const ringkasan: string[] = [];
    const asliPerId = new Map(asli.map((s) => [s.standard_id, barisDariTertaut(s)]));
    kini.forEach((b, i) => {
        const awal = asliPerId.get(b.standard_id);
        if (awal === undefined) {
            return;
        }
        const isi: Record<string, string | null> = {};
        const baris: string[] = [];
        for (const k of KUNCI_IDENTITAS) {
            if (sama(b[k], awal[k])) {
                continue;
            }
            const baru = b[k].trim();
            if (k === 'nama' && baru === '') {
                galat.set(i, 'Nama standar tidak boleh kosong.');
                continue;
            }
            if (k === 'berlaku_sampai' && baru !== '' && !tanggalSah(baru)) {
                galat.set(i, 'Berlaku sampai ditulis TTTT-BB-HH, mis. 2027-03-31.');
                continue;
            }
            isi[k] = baru === '' && k !== 'nama' ? null : baru;
            baris.push(`${LABEL_IDENTITAS[k]}: ${tampil(awal[k])} → ${tampil(baru)}`);
        }
        if (baris.length > 0) {
            identitas.push({ standard_id: b.standard_id, nama: awal.nama, isi: isi as IIsiStandar, baris });
        }
    });
    const idAsli = asli.map((s) => s.standard_id);
    const idKini = kini.map((b) => b.standard_id);
    const ditambah = kini.filter((b) => !asliPerId.has(b.standard_id));
    const dilepas = asli.filter((s) => !idKini.includes(s.standard_id));
    const urutanBerubah = ditambah.length === 0 && dilepas.length === 0 && idAsli.join(',') !== idKini.join(',');
    const labelBerubah = kini.filter((b) => {
        const awal = asliPerId.get(b.standard_id);
        return awal !== undefined && !sama(b.label_cetak, awal.label_cetak);
    });
    for (const b of ditambah) {
        ringkasan.push(`Ditautkan: ${b.nama}`);
    }
    for (const s of dilepas) {
        ringkasan.push(`Dilepas: ${s.nama}`);
    }
    if (urutanBerubah) {
        ringkasan.push('Urutan standar di lembar kerja berubah.');
    }
    for (const b of labelBerubah) {
        ringkasan.push(`Label cetak ${b.nama}: ${tampil(asliPerId.get(b.standard_id)?.label_cetak ?? '')} → ${tampil(b.label_cetak.trim())}`);
    }
    for (const p of identitas) {
        for (const baris of p.baris) {
            ringkasan.push(`${p.nama} - ${baris}`);
        }
    }
    const tautanBerubah = ditambah.length > 0 || dilepas.length > 0 || urutanBerubah || labelBerubah.length > 0;
    return { identitas, tautanBerubah, ringkasan, galat };
}

export const CATATAN_IDENTITAS_BERSAMA = 'Mengubah identitas sebuah standar berlaku di semua alat yang menautkannya.';

/** Body of the link save: the whole list in print order. An empty label is left out; an empty list returns the instrument to its default list. */
export function bodyTautan(kini: readonly IBarisStandar[], alasan: string): IIsiAlatStandar {
    return {
        standar: kini.map((b, i) => {
            const label = b.label_cetak.trim();
            return label === '' ? { standard_id: b.standard_id, urutan: i + 1 } : { standard_id: b.standard_id, label_cetak: label, urutan: i + 1 };
        }),
        alasan: alasan.trim(),
    };
}

export function periksaAlasanStandar(alasan: string): string | null {
    const panjang = [...alasan.trim()].length;
    if (panjang < MIN_ALASAN_STANDAR) {
        return `Alasan minimal ${MIN_ALASAN_STANDAR} huruf, supaya tercatat jelas di audit.`;
    }
    return panjang > 2000 ? 'Alasan terlalu panjang, maksimal 2000 huruf.' : null;
}

/** Moves the row at `dari` by `selisih` places (-1 up, +1 down). Returns a new list; the same list when it cannot move. */
export function geserBaris<T>(daftar: readonly T[], dari: number, selisih: -1 | 1): T[] {
    const ke = dari + selisih;
    if (dari < 0 || dari >= daftar.length || ke < 0 || ke >= daftar.length) {
        return [...daftar];
    }
    const salinan = [...daftar];
    const [diambil] = salinan.splice(dari, 1);
    salinan.splice(ke, 0, diambil);
    return salinan;
}

/** The words of the list column: how many standards, and whether the instrument uses the default list. */
export function teksSumberStandar(a: Pick<IAlatStandarRingkas, 'sumber' | 'jumlah_standar'>): string {
    const jumlah = `${a.jumlah_standar} standar`;
    return a.sumber === 'tabel' ? jumlah : `${jumlah} (daftar bawaan)`;
}

/** The sentence about default rows that match no standard of the lab. Null when there are none. */
export function teksBarisTakTerdaftar(d: Pick<IAlatStandarDetail, 'baris_tidak_terdaftar'>): string | null {
    const { jumlah, daftar } = d.baris_tidak_terdaftar;
    if (jumlah <= 0) {
        return null;
    }
    const nama = daftar.length > 0 ? `: ${daftar.join(', ')}` : '';
    return `${jumlah} baris di daftar bawaan belum cocok dengan standar mana pun di lab${nama}. Tautkan standarnya supaya muncul di lembar kerja.`;
}

const PESAN_SIMPAN_LANGSUNG: Readonly<Record<string, string>> = {
    simulasi_belum_ada: 'Simulasi belum dijalankan. Tekan Simpan lagi.',
    simulasi_tidak_cocok: 'Simulasi tidak cocok dengan isi draft sekarang. Tekan Simpan lagi supaya disimulasikan ulang.',
    simulasi_kedaluwarsa: 'Data berubah sejak simulasi. Tekan Simpan lagi supaya disimulasikan ulang.',
    pengakuan_wajib: 'Ada dampak yang wajib diakui sebelum berlaku. Tekan Simpan lagi dan setujui pengakuannya.',
};

/** Plain words for a 422 of the save-in-force call. Null when the error is something else (the caller shows the general sentence). */
export function pesanSimpanLangsung(error: unknown): string | null {
    if (!isApiError(error) || error.status !== 422 || error.kode === null) {
        return null;
    }
    return PESAN_SIMPAN_LANGSUNG[error.kode] ?? null;
}

/** Plain words for the refusals of the link save. Null when the error is something else. */
export function pesanTautan(error: unknown): string | null {
    if (!isApiError(error)) {
        return null;
    }
    if (error.status === 422 && error.kode === 'standar_bukan_acuan') {
        return 'Salah satu standar bukan standar acuan lab ini, jadi tidak bisa ditautkan.';
    }
    if (error.status === 404) {
        return 'Alat ini tidak ditemukan di lab kamu. Muat ulang daftar.';
    }
    return null;
}
