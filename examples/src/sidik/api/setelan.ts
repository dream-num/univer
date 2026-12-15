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

/** Types and paths of the Rumus and Setelan screens (API: `/studio/rumus`, `/studio/setelan`, 11 Dec 2026). */

export const JALUR_RUMUS = '/studio/rumus';
export const JALUR_SETELAN = '/studio/setelan';

export interface IVersiRumus {
    id: number;
    formula_id: number;
    nomor_versi: number;
    sumber: string;
    /** `draft`, `aktif` or `arsip`. */
    status: string;
    berlaku_dari: string | null;
    berlaku_sampai: string | null;
    catatan: string | null;
    parameter: unknown;
    pembuat: string | null;
}

export interface IRumus {
    id: number;
    kode: string;
    nama: string;
    besaran: string | null;
    jumlah_versi: number;
    versi_berlaku: IVersiRumus | null;
}

/** Body of `POST /studio/rumus/{id}/versi`. The version is always born as a draft. */
export interface IIsiVersiRumus {
    berlaku_dari: string;
    parameter?: Record<string, unknown>;
    catatan?: string;
    alasan: string;
    /** True = the saved version is active at once (owner decision 15 Dec 2026). */
    langsung_aktif?: boolean;
}

export interface ISimulasiRumus {
    dapat_disetujui: boolean;
    pesan: string | null;
    ditutup_pada: string | null;
    hasil_hitung_versi_berlaku: number;
    catatan: string;
}

export interface IBarisGemini {
    env: string;
    /** The Studio override; `null` = none, the env default applies. */
    override: number | boolean | null;
    nilai: number | boolean;
    sumber: string;
}

export interface IVersiAplikasi {
    versi_minimum: string | null;
    wajib_update: boolean;
}

export interface ITeksNotifikasi {
    kategori: string;
    variabel: string[];
    judul: string | null;
    isi: string | null;
}

export interface ISetelanStudio {
    gemini: { batas_bulanan_maks: number; setelan: Record<string, IBarisGemini> };
    versi: { lab: IVersiAplikasi; studio: IVersiAplikasi };
    notifikasi: ITeksNotifikasi[];
}

/** Body of `PUT /studio/setelan/gemini`; `null` on a key removes the override. */
export interface IIsiGemini {
    kuota_bulanan?: number | null;
    kuota_harian?: number | null;
    baca_ganda?: boolean | null;
    pindai_semantik?: boolean | null;
    pindai_baca_ulang?: boolean | null;
    alasan: string;
}
