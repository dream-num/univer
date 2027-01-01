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

import type { NodeJson } from './angka-teks';
import type { ITokenStore } from './sesi';
import type { IBarisGemini, IIsiGemini, IIsiVersiRumus, IRumus, ISetelanStudio, ISimulasiRumus, ITeksNotifikasi, IVersiAplikasi, IVersiRumus } from './setelan';
import type {
    IAkunMenunggu,
    IAlat,
    IAlatStandarDetail,
    IAlatStandarRingkas,
    IBarisData,
    IBarisUjiAlur,
    IBerkasAsli,
    IBisaDiubahLembar,
    ICatatPenetapan,
    IDaftarFitur,
    IDampakKemampuan,
    IDetailFormulir,
    IDetailLembarKerja,
    IEditSel,
    IFilterDaftar,
    IFiturSaklar,
    IFormEditSertifikat,
    IFormulirRingkas,
    IGambarLembar,
    IHalamanAlat,
    IHalamanSel,
    IHalamanServer,
    IHasilAksiPenetapan,
    IHasilBersihUjiAlur,
    IHasilBuatDraf,
    IHasilCatatPenetapan,
    IHasilGantiStandar,
    IHasilHitung,
    IHasilLogin,
    IHasilSimpanFitur,
    IHasilSimpanLangsung,
    IHasilSimulasiFormulir,
    IHasilSuntingSel,
    IHasilUbahKemampuan,
    IHasilUjiAlur,
    IHasilValidasiFormulir,
    IIsiAktifkanAcuan,
    IIsiAktifkanFormulir,
    IIsiAlat,
    IIsiAlatStandar,
    IIsiFitur,
    IIsiFormulir,
    IIsiGantiSandi,
    IIsiKemampuan,
    IIsiKoreksiSesi,
    IIsiOrganisasi,
    IIsiPelanggan,
    IIsiPengguna,
    IIsiRevisiBaruFormulir,
    IIsiSetujuiAkun,
    IIsiSetujuiPengajuan,
    IIsiSetujuiSesi,
    IIsiSimpanLangsung,
    IIsiStandar,
    IIsiSuntingJalurFormulir,
    IIsiSuntingSel,
    IIsiTambahKemampuan,
    IIsiUjiAlur,
    IKemampuan,
    IKolomAcuan,
    ILaporanSimulasiAcuan,
    ILaporanUjiAlur,
    ILembarAcuan,
    ILembarKerjaRingkas,
    ILembarMeta,
    ILogAlurAcuan,
    IOpsiImpor,
    IOrganisasi,
    IPaketAcuan,
    IParameterMetode,
    IPayloadSesi,
    IPelanggan,
    IPelangganAlat,
    IPembacaanMentah,
    IPenetapanParameter,
    IPengajuanAkun,
    IPengguna,
    IPenggunaStudio,
    IPerubahanLembar,
    IPilihanParameter,
    IQueryAkunMenunggu,
    IQueryAlat,
    IQueryKemampuan,
    IQueryPelanggan,
    IQueryPengajuanAkun,
    IQueryPengguna,
    IQuerySesi,
    IRingkasanImpor,
    IRingkasanSimulasiAcuan,
    IRingkasanStudio,
    IRingkasanUjiAlur,
    IRiwayatFormulir,
    IRiwayatSelAcuan,
    IRiwayatWorkbook,
    ISaranPelanggan,
    ISelKanonik,
    ISertifikatStudio,
    ISesiDetail,
    ISesiRingkas,
    ISesiSimulasiAcuan,
    ISesiStudio,
    ISetujuiPenetapan,
    IsianEditSertifikat,
    ISimulasiFormulirStatus,
    ISkemaAcuan,
    IStandar,
    IStandarTertaut,
    ISuntinganSel,
    ITataLetak,
    IVersiAcuan,
    IVersiAcuanRingkas,
    IVersiAlurAcuan,
    IVersiFormulir,
    IVersiFormulirRingkas,
    IVersiLembarKerja,
    IWorkbookDetail,
    IWorkbookRingkas,
    NilaiAngka,
} from './tipe';
import { keNilaiSel, kePolos, keTeksJson, parseJsonAngkaTeks } from './angka-teks';
import { ApiError, apiErrorFromResponse } from './galat';
import { JALUR_ACUAN, JALUR_AKUN, JALUR_ALAT_STANDAR, JALUR_ALUR_ACUAN, JALUR_ALUR_ACUAN_TULIS, JALUR_FITUR, JALUR_FORMULIR, JALUR_LEMBAR_KERJA, JALUR_PROFIL, JALUR_SERTIFIKAT_UNDUH, JALUR_SESI, JALUR_SIMPAN_LANGSUNG, JALUR_UJI_ALUR } from './jalur';
import { VERSI_KLIEN } from './konfigurasi';
import { JALUR_RUMUS, JALUR_SETELAN } from './setelan';

/**
 * Typed client of the Sidik Studio API. It only calls routes that exist in `routes/api.php` on the API
 * main branch (studio group) and does not calculate anything: what the server says is what is returned.
 * Every request carries `X-Klien` and `X-Versi-Klien`, so an outdated build is answered with 426.
 */

export const HEADER_KLIEN = 'X-Klien';
export const HEADER_VERSI_KLIEN = 'X-Versi-Klien';
export const NILAI_KLIEN_STUDIO = 'sidik-studio';

/** Shown to the user on 426. The server message is kept in `ApiError.message`. */
export const PESAN_PERBARUI_STUDIO = 'Versi Sidik Studio ini sudah terlalu lama untuk server. Perbarui Studio, lalu masuk lagi.';

export interface IStudioClientOptions {
    /** For example `http://localhost:8000` (no `/api`). */
    baseUrl: string;
    tokenStore: ITokenStore;
    /** Injected in tests (no real network); the global fetch by default. */
    fetchImpl?: typeof fetch;
    /** Called when a request that carried a token is answered with 401. The token is already cleared. */
    onUnauthorized?: () => void;
    /** Overrides the version sent as `X-Versi-Klien`. */
    versiKlien?: string;
    /**
     * Cold start wait. A free host sleeps after idle time and the first answer can take a minute. When set,
     * a read (GET) or a sign in that fails with a network error or 502/503/504 is tried again with growing
     * pauses for a limited time. Writes are never repeated, except a write marked safe to repeat (`ulangiAman`). When absent, nothing is retried.
     */
    tungguServer?: ITungguServer;
}

export interface ITungguServer {
    /** Called with true when the first retry starts and with false when the wait ends (answer or give up). */
    onMenyalakan?: (aktif: boolean) => void;
    /** Pauses between tries in ms; the last one repeats. */
    jeda?: number[];
    /** Total time to keep trying, in ms. */
    batasTotalMs?: number;
    /** Injected in tests. */
    tidur?: (ms: number) => Promise<void>;
    /** Injected in tests. */
    sekarang?: () => number;
}

export const JEDA_TUNGGU_BAWAAN_MS = [2000, 4000, 8000, 12000, 15000];
export const BATAS_TUNGGU_BAWAAN_MS = 100_000;
export const PESAN_SERVER_MENYALA = 'Server sedang dinyalakan, tunggu sebentar (bisa sampai satu menit).';

/** A status a sleeping host (or the proxy in front of it) answers while the app is not up yet. */
export function statusServerBelumSiap(status: number): boolean {
    return status === 502 || status === 503 || status === 504;
}

export interface IStudioClient {
    login: (identifier: string, password: string) => Promise<IHasilLogin>;
    me: () => Promise<ISesiStudio>;
    logout: () => Promise<void>;
    daftarWorkbook: (filter?: IFilterDaftar) => Promise<IWorkbookRingkas[]>;
    detailWorkbook: (id: number) => Promise<IWorkbookDetail>;
    riwayat: (id: number) => Promise<IRiwayatWorkbook>;
    /** `POST /studio/workbook/{id}/utama`: makes this workbook the main one of its tool kind. `alasan` is required and audited. */
    jadikanUtama: (id: number, alasan: string) => Promise<void>;
    halamanSel: (workbookId: number, lembarId: number, barisDari?: number, barisSampai?: number) => Promise<IHalamanSel>;
    gambar: (workbookId: number, sha: string) => Promise<Blob>;
    /** `GET /studio/workbook/{id}/berkas`: the original stored file. `perluSandi` is the `X-Sidik-Perlu-Sandi` header. */
    berkasAsli: (workbookId: number) => Promise<IBerkasAsli>;
    /** `POST /studio/workbook/{id}/berkas`: the PLAIN package of a password protected original. A wrong sandi is 422 `sandi_workbook_salah`. */
    berkasTerbuka: (workbookId: number, sandi: string) => Promise<Uint8Array>;
    hitung: (workbookId: number, edit: IEditSel[], waktuAcuan?: string | null) => Promise<IHasilHitung>;
    impor: (opsi: IOpsiImpor) => Promise<IRingkasanImpor>;
    /** `POST /studio/kunci-master-excel {sandi}`: 200 unlocks the Master Excel menu. 422 `sandi_salah`, 429 too many tries. The sandi is never kept. */
    bukaKunciMasterExcel: (sandi: string) => Promise<void>;
    /** `POST /studio/excel/buka-terkunci` (multipart `berkas`, `sandi_berkas`): the decrypted .xlsx bytes. 422 `sandi_berkas_wajib` / `sandi_berkas_salah`. */
    bukaBerkasTerkunci: (berkas: Blob, namaBerkas: string, sandiBerkas: string) => Promise<Uint8Array>;
    /** `GET /studio/ringkasan`: the Beranda counts in one call (older servers answer 404). */
    ringkasan: () => Promise<IRingkasanStudio>;
    /** `GET /studio/parameter-metode`: every method parameter of the registry with all its decisions. */
    parameterMetode: () => Promise<IParameterMetode[]>;
    /** `POST /studio/parameter-metode/{kunci}/penetapan`: records a decision as `menunggu_tm`. It moves no number. */
    catatPenetapan: (kunci: string, isi: ICatatPenetapan) => Promise<IHasilCatatPenetapan>;
    /** `POST /studio/parameter-metode/penetapan/{id}/setujui`: `menunggu_tm` becomes `disetujui` (it moves numbers of NEW sessions). */
    setujuiPenetapan: (id: number, isi: ISetujuiPenetapan) => Promise<IHasilAksiPenetapan>;
    /** `POST /studio/parameter-metode/penetapan/{id}/tarik`: withdraws a decision; the reason is kept in the trail. */
    tarikPenetapan: (id: number, alasan: string) => Promise<IHasilAksiPenetapan>;
    /** `GET /studio/equipments`: one page of equipment (Super Admin only). */
    alat: (query?: IQueryAlat) => Promise<IHalamanAlat>;
    /** `GET /studio/equipments/{id}`: one equipment (404 when it is gone or belongs to another lab). */
    detailAlat: (id: number) => Promise<IAlat>;
    /** `POST /studio/equipments`. The answer is what the server stored. */
    tambahAlat: (isi: IIsiAlat) => Promise<IAlat>;
    /** `PATCH /studio/equipments/{id}`: only the columns in `isi` change. */
    ubahAlat: (id: number, isi: IIsiAlat) => Promise<IAlat>;
    /** `DELETE /studio/equipments/{id}`: soft delete, there is no restore. Returns the server sentence. */
    hapusAlat: (id: number) => Promise<string>;
    /** `GET /studio/users`: one page of lab accounts (Super Admin only). */
    pengguna: (query?: IQueryPengguna) => Promise<IHalamanServer<IPengguna>>;
    /** `POST /studio/users`. The password goes in the body and nowhere else. */
    tambahPengguna: (isi: IIsiPengguna) => Promise<IPengguna>;
    /** `PUT /studio/users/{id}`: only the columns in `isi` change. */
    ubahPengguna: (id: number, isi: IIsiPengguna) => Promise<IPengguna>;
    /** `POST /studio/users/{id}/nonaktifkan`: the account loses its sessions. Returns the server sentence. */
    nonaktifkanPengguna: (id: number) => Promise<string>;
    /** `POST /studio/users/{id}/aktifkan`. Returns the server sentence. */
    aktifkanPengguna: (id: number) => Promise<string>;
    /** `POST /studio/users/{id}/approve` with the role chosen by the admin. */
    setujuiPengguna: (id: number, role: string) => Promise<string>;
    /** `POST /studio/users/{id}/reject`. */
    tolakPengguna: (id: number) => Promise<string>;
    /** `POST /studio/users/{id}/reset-password`. The password is sent and never returned, kept or logged. */
    resetSandiPengguna: (id: number, sandi: string) => Promise<string>;
    /** `GET /studio/akun-menunggu`: pending self-registered accounts, newest first. */
    akunMenunggu: (query?: IQueryAkunMenunggu) => Promise<IHalamanServer<IAkunMenunggu>>;
    /** `POST /studio/akun-menunggu/{id}/setujui`: `customer_id` for a customer account, `role` for a lab account. */
    setujuiAkunMenunggu: (id: number, isi: IIsiSetujuiAkun) => Promise<string>;
    /** `POST /studio/akun-menunggu/{id}/tolak` with an optional reason. */
    tolakAkunMenunggu: (id: number, alasan?: string) => Promise<string>;
    /** `GET /studio/admin/pengajuan-akun`: requests of the old customer-account flow, oldest first. */
    pengajuanAkun: (query?: IQueryPengajuanAkun) => Promise<IHalamanServer<IPengajuanAkun>>;
    /** `POST /studio/admin/pengajuan-akun/{id}/setujui`: `customer_id` OR `pelanggan_baru`. Returns the server sentence. */
    setujuiPengajuanAkun: (id: number, isi: IIsiSetujuiPengajuan) => Promise<string>;
    /** `POST /studio/admin/pengajuan-akun/{id}/tolak`: the reason is required. Returns the server sentence. */
    tolakPengajuanAkun: (id: number, alasan: string) => Promise<string>;
    /** `GET /studio/data/{tabel}`: one page of a table of the generic data editor. */
    dataTabel: (tabel: string, query?: { page?: number; per_page?: number }) => Promise<IHalamanServer<IBarisData>>;
    /** `POST /studio/data/{tabel}`: the server needs a reason; the client sends it. */
    tambahData: (tabel: string, isi: Record<string, unknown>, alasan: string) => Promise<IBarisData>;
    ubahData: (tabel: string, id: number, isi: Record<string, unknown>, alasan: string) => Promise<IBarisData>;
    /** `DELETE /studio/data/{tabel}/{id}`: a soft delete. */
    hapusData: (tabel: string, id: number, alasan: string) => Promise<string>;
    /** `GET /studio/customers`: one page of customer companies. */
    pelanggan: (query?: IQueryPelanggan) => Promise<IHalamanServer<IPelanggan>>;
    tambahPelanggan: (isi: IIsiPelanggan) => Promise<IPelanggan>;
    ubahPelanggan: (id: number, isi: IIsiPelanggan) => Promise<IPelanggan>;
    /** `DELETE /studio/customers/{id}`: the server refuses (422) while the company still has equipment. */
    hapusPelanggan: (id: number) => Promise<string>;
    /** `POST /studio/customers/{id}/pulihkan`: brings a deleted company back. */
    pulihkanPelanggan: (id: number) => Promise<string>;
    /** `GET /studio/standards`: ALL reference standards of the lab in one answer (the server does not page them). */
    standar: () => Promise<IHalamanServer<IStandar>>;
    tambahStandar: (isi: IIsiStandar) => Promise<IStandar>;
    ubahStandar: (id: number, isi: IIsiStandar) => Promise<IStandar>;
    /** `DELETE /studio/standards/{id}`: soft delete; old sessions keep pointing at the standard. */
    hapusStandar: (id: number) => Promise<string>;
    pulihkanStandar: (id: number) => Promise<string>;
    /**
     * `POST /studio/standards/{id}/ganti`: a NEW standard from the typed fields (the rest is copied from the old one),
     * every instrument that linked the old one moves to the new one, the old one is retired (soft delete, restorable).
     * Old sessions and certificates keep the old standard. Effective at once for new worksheets on every device.
     */
    gantiStandar: (id: number, isi: IIsiStandar, alasan: string) => Promise<IHasilGantiStandar>;
    /** `GET /studio/kemampuan`: one page of calibration capabilities (CMC), searchable by name and category. */
    kemampuan: (query?: IQueryKemampuan) => Promise<IHalamanServer<IKemampuan>>;
    /** `PUT /studio/kemampuan/{id}`: edits CMC columns with a reason. Issued certificates do not change. */
    ubahKemampuan: (id: number, isi: IIsiKemampuan) => Promise<IHasilUbahKemampuan>;
    /** `POST /studio/kemampuan` (201): a new capability row with a reason. The server checks every field. */
    tambahKemampuan: (isi: IIsiTambahKemampuan) => Promise<IKemampuan>;
    /** `DELETE /studio/kemampuan/{id}` with a reason. The server refuses while equipment still uses the name. */
    hapusKemampuan: (id: number, alasan: string, konfirmasiLampiran: boolean) => Promise<string>;
    /** `GET /studio/fitur`: every feature switch of the lab with its state. */
    daftarFitur: () => Promise<IDaftarFitur>;
    /** `PUT /studio/fitur`: replaces the whole list of features that are off; the reason goes to the audit trail. */
    simpanFitur: (isi: IIsiFitur) => Promise<IHasilSimpanFitur>;
    /** `GET /studio/rumus`: the calibration formulas of the lab with the version in force. */
    daftarRumus: () => Promise<IRumus[]>;
    /** `GET /studio/rumus/{id}/versi`: the versions of one formula, newest first. */
    versiRumus: (id: number) => Promise<IVersiRumus[]>;
    /** `POST /studio/rumus/{id}/versi`: a new DRAFT version (never active at once). */
    buatVersiRumus: (id: number, isi: IIsiVersiRumus) => Promise<IVersiRumus>;
    /** `POST /studio/rumus/versi/{id}/simulasi`: dry run of the activation; writes nothing. */
    simulasiVersiRumus: (id: number) => Promise<ISimulasiRumus>;
    /** `POST /studio/rumus/versi/{id}/setujui`: activates a draft and closes the range of the version in force. */
    setujuiVersiRumus: (id: number, alasan: string) => Promise<IVersiRumus>;
    /** `POST /studio/rumus/versi/{id}/pulihkan`: rollback = copies an old version as a new draft. */
    pulihkanVersiRumus: (id: number, berlakuDari: string, alasan: string) => Promise<IVersiRumus>;
    /** `PATCH /studio/rumus/versi/{id}` with `status: arsip`: cancels a version that was never used. */
    arsipkanVersiRumus: (id: number, alasan: string) => Promise<IVersiRumus>;
    /** `GET /studio/setelan`: Gemini quota, minimum app version and notification texts. */
    setelanStudio: () => Promise<ISetelanStudio>;
    /** `PUT /studio/setelan/gemini`. */
    simpanSetelanGemini: (isi: IIsiGemini) => Promise<void>;
    /** `PUT /studio/setelan/versi`. */
    simpanSetelanVersi: (aplikasi: 'lab' | 'studio', versiMinimum: string | null, wajibUpdate: boolean, alasan: string) => Promise<void>;
    /** `PUT /studio/setelan/notifikasi`: an empty text goes back to the built-in text. */
    simpanTeksNotifikasi: (kategori: string, judul: string | null, isi: string | null, alasan: string) => Promise<void>;
    /** `GET /studio/uji/alur`: the last result per profile with the summary. */
    laporanUjiAlur: () => Promise<ILaporanUjiAlur>;
    /** `POST /studio/uji/alur`: runs one profile (the server does one per call). 409 `uji_alur_sedang_jalan` while another run holds the lock. Safe to repeat, so a cold start is waited out. */
    jalankanUjiAlur: (isi: IIsiUjiAlur) => Promise<IHasilUjiAlur>;
    /** `DELETE /studio/uji/alur`: removes the "DATA UJI" data of the lab only. */
    bersihkanUjiAlur: () => Promise<IHasilBersihUjiAlur>;
    /** `GET /studio/sertifikat/{id}/unduh`: the certificate PDF as bytes. */
    daftarFormulir: () => Promise<IFormulirRingkas[]>;
    detailFormulir: (dasar: string) => Promise<IDetailFormulir>;
    versiFormulir: (id: number) => Promise<IVersiFormulir>;
    buatDrafFormulir: (dasar: string, alasan: string) => Promise<IVersiFormulir>;
    revisiBaruFormulir: (isi: IIsiRevisiBaruFormulir) => Promise<IVersiFormulir>;
    suntingJalurFormulir: (id: number, isi: IIsiSuntingJalurFormulir) => Promise<IVersiFormulir>;
    validasiFormulir: (id: number) => Promise<IHasilValidasiFormulir>;
    ajukanFormulir: (id: number, alasan: string) => Promise<IVersiFormulir>;
    simulasiFormulir: (id: number) => Promise<IHasilSimulasiFormulir>;
    aktifkanFormulir: (id: number, isi: IIsiAktifkanFormulir) => Promise<IVersiFormulir>;
    tolakFormulir: (id: number, alasan: string) => Promise<IVersiFormulir>;
    tarikFormulir: (id: number, alasan: string) => Promise<IVersiFormulir>;
    riwayatFormulir: (id: number) => Promise<IRiwayatFormulir>;
    /** `GET /studio/lembar-kerja`: every instrument with a worksheet shape. */
    daftarLembarKerja: () => Promise<ILembarKerjaRingkas[]>;
    /** `GET /studio/lembar-kerja/{profil}`: the shape as the lab app shows it, the original, and the active changes. */
    detailLembarKerja: (profil: string) => Promise<IDetailLembarKerja>;
    /** `PUT /studio/lembar-kerja/{profil}`: saves a new version that is live at once. 422 carries the sentence per text. */
    simpanLembarKerja: (profil: string, perubahan: IPerubahanLembar, catatan?: string) => Promise<IDetailLembarKerja>;
    riwayatLembarKerja: (profil: string) => Promise<IVersiLembarKerja[]>;
    /** `POST /studio/lembar-kerja/{profil}/kembalikan`: `null` goes back to the original. */
    kembalikanLembarKerja: (profil: string, versi: number | null) => Promise<IDetailLembarKerja>;
    unduhSertifikat: (id: number) => Promise<Blob>;
    /** `GET /studio/sesi`: one page of sessions; `q` searches number, order, serial, tool and customer. */
    sesi: (query?: IQuerySesi) => Promise<IHalamanServer<ISesiRingkas>>;
    /** `GET /studio/sesi/{id}`: one session with its stored readings. */
    detailSesi: (id: number) => Promise<ISesiDetail>;
    /** `PUT /studio/sesi/{id}`: corrects readings. `alasan_koreksi` is required by the server; old and new values go to the audit trail. */
    koreksiSesi: (id: number, isi: IIsiKoreksiSesi) => Promise<ISesiDetail>;
    /** `GET /studio/sesi/{id}/payload`: the full payload of any worksheet, numbers kept as text. */
    payloadSesi: (id: number) => Promise<IPayloadSesi>;
    /** `PUT /studio/sesi/{id}/payload`: the same validation and recalculation as the lab app; the reason is required. */
    simpanPayloadSesi: (id: number, payload: NodeJson, alasan: string) => Promise<ISesiDetail>;
    /** `POST /studio/sesi/{id}/approve`: the lab rules (certificate number, order number, separation of duties) apply. Returns the server sentence. */
    setujuiSesi: (id: number, isi: IIsiSetujuiSesi) => Promise<string>;
    /** `GET /studio/sertifikat/{id}`. */
    detailSertifikat: (id: number) => Promise<ISertifikatStudio>;
    /** `POST /studio/sertifikat/{id}/tarik`: back to the worksheet (session returns to waiting for approval). Reason and own password. */
    tarikSertifikat: (id: number, alasan: string, sandi: string) => Promise<string>;
    /** `POST /studio/sertifikat/{id}/batalkan`: final. */
    batalkanSertifikat: (id: number, alasan: string) => Promise<string>;
    /** `POST /studio/sertifikat/{id}/revisi`: administrative fields only; numbers are copied. */
    revisiSertifikat: (id: number, perubahan: Record<string, string>, alasan: string) => Promise<string>;
    /** `POST /studio/sertifikat/{id}/retry`: issue again a certificate whose issuing failed. */
    terbitUlangSertifikat: (id: number) => Promise<string>;
    /** `POST /studio/sertifikat/{id}/nomor`: only while the certificate is not issued yet. */
    ubahNomorSertifikat: (id: number, nomor: string, alasan: string) => Promise<string>;
    /** `POST /studio/sertifikat/{id}/cetak-ulang`: renders the PDF again from the frozen snapshot. */
    cetakUlangSertifikat: (id: number, alasan: string) => Promise<string>;
    /** `GET /studio/sertifikat/{id}/edit`: values now printed on the certificate. */
    formEditSertifikat: (id: number) => Promise<IFormEditSertifikat>;
    /** `POST /studio/sertifikat/{id}/edit`: one-click save of a typo fix. Under the hood the server issues a revision (-R) with the audit trail. */
    suntingSertifikat: (id: number, isian: IsianEditSertifikat) => Promise<string>;
    /** `GET /data-acuan/paket`: the reference data packages of the lab (no schema). */
    paketAcuan: () => Promise<IPaketAcuan[]>;
    /** `GET /data-acuan/paket/{kode}`: one package with its schema, active version and counts. */
    detailPaketAcuan: (kode: string) => Promise<IPaketAcuan>;
    /** `GET /data-acuan/paket/{kode}/versi`: the versions of a package (no `isi`). */
    versiPaketAcuan: (kode: string) => Promise<IVersiAcuan[]>;
    /** `GET /data-acuan/versi/{id}`: one version with its `isi`, every number kept as text. */
    isiVersiAcuan: (id: number) => Promise<IVersiAcuan>;
    /** `GET /data-acuan/versi/{id}/sel/{lembar}/{kunci}/{kolom}/riwayat`. */
    riwayatSelAcuan: (id: number, lembar: string, kunci: string, kolom: string) => Promise<IRiwayatSelAcuan>;
    /** `GET /data-acuan/paket/{kode}/alur`: versions of a package with status, last simulation summary and log. */
    alurPaketAcuan: (kode: string) => Promise<IVersiAlurAcuan[]>;
    /** `GET /data-acuan/versi/{id}/simulasi`: the sessions of the last simulation report of a version. */
    simulasiVersiAcuan: (id: number) => Promise<ILaporanSimulasiAcuan>;
    /** `GET /studio/data-acuan/versi/{id}/hash`: the hash a draft edit must be based on. */
    hashDrafAcuan: (id: number) => Promise<string>;
    /** `POST /studio/data-acuan/paket/{kode}/draf`: a draft copied from the version in force today. */
    buatDrafAcuan: (kode: string, alasan: string) => Promise<IHasilBuatDraf>;
    /** `PUT /studio/data-acuan/versi/{id}/sel`: ONE cell of a draft. */
    suntingSelAcuan: (id: number, isi: IIsiSuntingSel) => Promise<IHasilSuntingSel>;
    /** `DELETE /studio/data-acuan/versi/{id}`: discards a draft. Rows and edits stay in the log. */
    buangDrafAcuan: (id: number, alasan: string) => Promise<void>;
    /** `POST /studio/data-acuan/versi/{id}/ajukan`: freezes a draft and puts it in the Pengesahan queue. Returns the message of the server. */
    ajukanVersiAcuan: (id: number, alasan: string) => Promise<string>;
    /** `POST /studio/data-acuan/versi/{id}/simulasi`: runs the simulation over the sessions. Read the report with `simulasiVersiAcuan`. */
    jalankanSimulasiAcuan: (id: number) => Promise<string>;
    /** `POST /studio/data-acuan/versi/{id}/tolak`: rejects a submitted version with a reason of at least 10 characters. */
    tolakVersiAcuan: (id: number, alasan: string) => Promise<string>;
    /** `POST /studio/data-acuan/versi/{id}/aktifkan`: activates a version after a simulation, the acknowledgements and the password. */
    aktifkanVersiAcuan: (id: number, isi: IIsiAktifkanAcuan) => Promise<string>;
    /** `POST /studio/me/ganti-sandi`: the own password. Other sessions of the account are signed out by the server. */
    gantiSandi: (isi: IIsiGantiSandi) => Promise<string>;
    /** `GET /studio/organisasi`: the profile of the lab. */
    organisasi: () => Promise<IOrganisasi>;
    /** `PUT /studio/organisasi`: a partial update of the profile. Returns the profile as the server now holds it. */
    simpanOrganisasi: (isi: IIsiOrganisasi) => Promise<IOrganisasi>;
    /** `POST /studio/organisasi/logo`: uploads the logo (multipart field `logo`, PNG or JPG, at most 2 MB). */
    unggahLogoOrganisasi: (berkas: Blob, namaBerkas: string) => Promise<void>;
    /** `DELETE /studio/organisasi/logo`. */
    hapusLogoOrganisasi: () => Promise<void>;
    /** `GET /studio/alat-standar`: the instruments with the number of linked standards. */
    daftarAlatStandar: () => Promise<IAlatStandarRingkas[]>;
    /** `GET /studio/alat-standar/{kode}`: one instrument with the standards linked to it. */
    detailAlatStandar: (kode: string) => Promise<IAlatStandarDetail>;
    /** `PUT /studio/alat-standar/{kode}/standar`: replaces the linked list (empty = default list again). Returns the instrument as it is now. */
    aturStandarAlat: (kode: string, isi: IIsiAlatStandar) => Promise<IAlatStandarDetail>;
    /** `POST /studio/data-acuan/versi/{id}/simulasi`: runs a simulation and returns its summary (the impact preview). */
    simulasiAcuan: (id: number) => Promise<IRingkasanSimulasiAcuan>;
    /** `POST /studio/data-acuan/versi/{id}/simpan-langsung`: puts a draft in force after a fresh simulation (one person, with a reason). */
    simpanLangsungAcuan: (id: number, isi: IIsiSimpanLangsung) => Promise<IHasilSimpanLangsung>;
}

export function normalizeBaseUrl(url: string): string {
    return url.trim().replace(/\/+$/, '');
}

// ---------- shape guards ----------

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function kontrakGalat(pesan: string): ApiError {
    return new ApiError({ status: 0, kind: 'kontrak', message: `Jawaban API tidak sesuai kontrak: ${pesan}` });
}

function reqStr(o: Rec, key: string, ctx: string): string {
    const v = o[key];
    if (typeof v !== 'string') {
        throw kontrakGalat(`${ctx}.${key} bukan teks`);
    }
    return v;
}

function optStr(o: Rec, key: string, ctx: string): string | null {
    const v = o[key];
    if (v === undefined || v === null) {
        return null;
    }
    if (typeof v !== 'string') {
        throw kontrakGalat(`${ctx}.${key} bukan teks`);
    }
    return v;
}

function reqNum(o: Rec, key: string, ctx: string): number {
    const v = o[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
        throw kontrakGalat(`${ctx}.${key} bukan angka`);
    }
    return v;
}

function optNum(o: Rec, key: string, ctx: string): number | null {
    const v = o[key];
    if (v === undefined || v === null) {
        return null;
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
        throw kontrakGalat(`${ctx}.${key} bukan angka`);
    }
    return v;
}

function optBool(o: Rec, key: string): boolean | null {
    const v = o[key];
    return typeof v === 'boolean' ? v : null;
}

function unwrapData(body: unknown): unknown {
    if (!isRec(body) || !('data' in body)) {
        throw kontrakGalat('tidak ada pembungkus `data`');
    }
    return body.data;
}

function parsePengguna(raw: unknown): IPenggunaStudio {
    if (!isRec(raw)) {
        throw kontrakGalat('user bukan objek');
    }
    return {
        id: reqNum(raw, 'id', 'user'),
        nama: reqStr(raw, 'nama', 'user'),
        email: optStr(raw, 'email', 'user'),
        idPegawai: optStr(raw, 'employee_id', 'user'),
    };
}

function parseDaftarTeks(raw: unknown): string[] {
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

function parseSesi(raw: unknown): ISesiStudio {
    if (!isRec(raw)) {
        throw kontrakGalat('data sesi bukan objek');
    }
    const izin = raw.izin;
    if (!isRec(izin)) {
        throw kontrakGalat('izin bukan objek');
    }
    const batasan: Record<string, string> = {};
    if (isRec(izin.batasan)) {
        for (const [k, v] of Object.entries(izin.batasan)) {
            if (typeof v === 'string') {
                batasan[k] = v;
            }
        }
    }
    return {
        user: parsePengguna(raw.user),
        // The server answers izin.role = 'studio' (the kind of token); the screens gate on the ACCOUNT role
        // (user.role, e.g. 'super_admin'). Fall back to izin.role only when the account has none.
        izin: { role: roleAkun(raw.user, reqStr(izin, 'role', 'izin')), boleh: parseDaftarTeks(izin.boleh), batasan },
    };
}

function roleAkun(user: unknown, cadangan: string): string {
    return isRec(user) && typeof user.role === 'string' && user.role !== '' ? user.role : cadangan;
}

/** Same rule as the server (`UtamaWorkbook::grup`): the part of `kunci_jenis` before ":"; else the profile code. */
export function grupDariKunci(kunci: string | null, kodeProfil: string | null): string {
    const depan = kunci === null ? '' : kunci.split(':')[0];
    if (depan !== '') {
        return depan;
    }
    return kodeProfil !== null && kodeProfil !== '' ? kodeProfil : 'tanpa-profil';
}

export function parseRingkas(raw: unknown, ctx = 'workbook'): IWorkbookRingkas {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nama: reqStr(raw, 'nama', ctx),
        kode_profil: optStr(raw, 'kode_profil', ctx),
        keluarga: optStr(raw, 'keluarga', ctx),
        sumber: reqStr(raw, 'sumber', ctx),
        sha256: reqStr(raw, 'sha256', ctx),
        ukuran: optNum(raw, 'ukuran', ctx) ?? 0,
        jumlah_lembar: reqNum(raw, 'jumlah_lembar', ctx),
        berkas_asli_tersimpan: raw.berkas_asli_tersimpan === true,
        berkas_asli_terenkripsi: optBool(raw, 'berkas_asli_terenkripsi'),
        ada_versi_xlsm: raw.ada_versi_xlsm === true,
        versi_xlsm_id: optNum(raw, 'versi_xlsm_id', ctx),
        kunci_jenis: optStr(raw, 'kunci_jenis', ctx),
        aktif: optBool(raw, 'aktif'),
        utama: raw.utama === true,
        grup: optStr(raw, 'grup', ctx) ?? grupDariKunci(optStr(raw, 'kunci_jenis', ctx), optStr(raw, 'kode_profil', ctx)),
        status: reqStr(raw, 'status', ctx),
        versi: optNum(raw, 'versi', ctx),
        digantikan_oleh_id: optNum(raw, 'digantikan_oleh_id', ctx),
        jumlah_riwayat: optNum(raw, 'jumlah_riwayat', ctx) ?? 0,
        diimpor_pada: optStr(raw, 'diimpor_pada', ctx),
    };
}

/** PHP encodes an empty map as `[]`; accept that as `{}`. */
function parsePeta(raw: unknown, ctx: string): Record<string, number> {
    if (Array.isArray(raw) && raw.length === 0) {
        return {};
    }
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
        if (typeof v !== 'number') {
            throw kontrakGalat(`${ctx}.${k} bukan angka`);
        }
        out[k] = v;
    }
    return out;
}

/** The server sends the anchor column as a letter ("C"); a plain number is also accepted. Result is a 0-based index. */
function kolomGambar(o: Rec, ctx: string): number {
    const v = o.kolom;
    if (typeof v === 'string' && /^[A-Za-z]{1,3}$/.test(v)) {
        return [...v.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
    }
    return reqNum(o, 'kolom', ctx);
}

function parseGambar(raw: unknown, ctx: string): IGambarLembar {
    if (!isRec(raw) || !isRec(raw.dari)) {
        throw kontrakGalat(`${ctx} bukan objek gambar`);
    }
    const dari = raw.dari;
    return {
        id: reqStr(raw, 'id', ctx),
        dari: {
            kolom: kolomGambar(dari, `${ctx}.dari`),
            baris: reqNum(dari, 'baris', `${ctx}.dari`),
            dx: optNum(dari, 'dx', `${ctx}.dari`) ?? 0,
            dy: optNum(dari, 'dy', `${ctx}.dari`) ?? 0,
        },
        lebar: reqNum(raw, 'lebar', ctx),
        tinggi: reqNum(raw, 'tinggi', ctx),
        jenis: reqStr(raw, 'jenis', ctx),
        ...(typeof raw.ekstensi === 'string' ? { ekstensi: raw.ekstensi } : {}),
    };
}

function parseTataLetak(raw: unknown, ctx: string): ITataLetak {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        merge: parseDaftarTeks(raw.merge),
        lebar_kolom: parsePeta(raw.lebar_kolom ?? {}, `${ctx}.lebar_kolom`),
        tinggi_baris: parsePeta(raw.tinggi_baris ?? {}, `${ctx}.tinggi_baris`),
        kolom_tersembunyi: parseDaftarTeks(raw.kolom_tersembunyi),
        baris_tersembunyi: Array.isArray(raw.baris_tersembunyi)
            ? raw.baris_tersembunyi.filter((x): x is number => typeof x === 'number')
            : [],
        lebar_kolom_bawaan: optNum(raw, 'lebar_kolom_bawaan', ctx),
        tinggi_baris_bawaan: optNum(raw, 'tinggi_baris_bawaan', ctx),
        lebar_perkiraan: raw.lebar_perkiraan === true,
        freeze: optStr(raw, 'freeze', ctx),
        garis_kisi: raw.garis_kisi !== false,
        zoom: optNum(raw, 'zoom', ctx),
        jumlah_komentar: optNum(raw, 'jumlah_komentar', ctx) ?? 0,
        gambar: Array.isArray(raw.gambar) ? raw.gambar.map((g, i) => parseGambar(g, `${ctx}.gambar[${i}]`)) : [],
        dilindungi: raw.dilindungi === true,
        sel_tidak_terkunci: parseDaftarTeks(raw.sel_tidak_terkunci),
    };
}

function parseLembarMeta(raw: unknown, ctx: string): ILembarMeta {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        urutan: reqNum(raw, 'urutan', ctx),
        nama: reqStr(raw, 'nama', ctx),
        tersembunyi: optStr(raw, 'tersembunyi', ctx) ?? 'tidak',
        dikecualikan: raw.dikecualikan === true,
        alasan_dikecualikan: optStr(raw, 'alasan_dikecualikan', ctx),
        tautan_tabel: optStr(raw, 'tautan_tabel', ctx),
        jumlah_baris: optNum(raw, 'jumlah_baris', ctx) ?? 0,
        jumlah_kolom: optNum(raw, 'jumlah_kolom', ctx) ?? 0,
        jumlah_sel: optNum(raw, 'jumlah_sel', ctx) ?? 0,
        jumlah_rumus: optNum(raw, 'jumlah_rumus', ctx) ?? 0,
        tata_letak: parseTataLetak(raw.tata_letak ?? {}, `${ctx}.tata_letak`),
    };
}

export function parseDetail(raw: unknown): IWorkbookDetail {
    const ringkas = parseRingkas(raw, 'workbook');
    const rec = raw as Rec;
    if (!Array.isArray(rec.lembar)) {
        throw kontrakGalat('workbook.lembar bukan daftar');
    }
    return {
        ...ringkas,
        catatan: optStr(rec, 'catatan', 'workbook'),
        boleh_edit_sel_terkunci: rec.boleh_edit_sel_terkunci === true,
        lembar: rec.lembar.map((l, i) => parseLembarMeta(l, `workbook.lembar[${i}]`)),
    };
}

function parseSel(raw: unknown, ctx: string): ISelKanonik {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        a: reqStr(raw, 'a', ctx),
        b: reqNum(raw, 'b', ctx),
        k: reqNum(raw, 'k', ctx),
        t: reqStr(raw, 't', ctx),
        n: optNum(raw, 'n', ctx),
        s: optStr(raw, 's', ctx),
        r: optStr(raw, 'r', ctx),
        f: optStr(raw, 'f', ctx),
        g: isRec(raw.g) ? raw.g : null,
    };
}

function parseHalaman(raw: unknown): IHalamanSel {
    if (!isRec(raw) || !Array.isArray(raw.sel)) {
        throw kontrakGalat('halaman sel bukan objek dengan daftar `sel`');
    }
    return {
        sel: raw.sel.map((s, i) => parseSel(s, `sel[${i}]`)),
        baris_dari: reqNum(raw, 'baris_dari', 'halaman'),
        baris_sampai: reqNum(raw, 'baris_sampai', 'halaman'),
        jumlah_baris: optNum(raw, 'jumlah_baris', 'halaman') ?? 0,
    };
}

function parseHitung(raw: unknown): IHasilHitung {
    if (!isRec(raw) || !Array.isArray(raw.lembar) || !Array.isArray(raw.galat)) {
        throw kontrakGalat('hasil hitung tidak lengkap');
    }
    return {
        lembar: raw.lembar.map((l, i) => {
            if (!isRec(l) || !Array.isArray(l.sel)) {
                throw kontrakGalat(`hitung.lembar[${i}] tidak lengkap`);
            }
            return { lembar_id: reqNum(l, 'lembar_id', `hitung.lembar[${i}]`), sel: l.sel.filter(isRec) };
        }),
        jumlah_dihitung: reqNum(raw, 'jumlah_dihitung', 'hitung'),
        durasi_ms: optNum(raw, 'durasi_ms', 'hitung') ?? 0,
        galat: raw.galat.map((g, i) => {
            if (!isRec(g)) {
                throw kontrakGalat(`hitung.galat[${i}] bukan objek`);
            }
            return {
                lembar_id: reqNum(g, 'lembar_id', `hitung.galat[${i}]`),
                a: reqStr(g, 'a', `hitung.galat[${i}]`),
                pesan: reqStr(g, 'pesan', `hitung.galat[${i}]`),
            };
        }),
    };
}

function parseImpor(raw: unknown): IRingkasanImpor {
    if (!isRec(raw)) {
        throw kontrakGalat('ringkasan impor bukan objek');
    }
    const ctx = 'impor';
    return {
        status: reqStr(raw, 'status', ctx),
        id: optNum(raw, 'id', ctx),
        nama: reqStr(raw, 'nama', ctx),
        sumber: reqStr(raw, 'sumber', ctx),
        sha256: reqStr(raw, 'sha256', ctx),
        kode_profil: optStr(raw, 'kode_profil', ctx),
        keluarga: optStr(raw, 'keluarga', ctx),
        kunci_jenis: optStr(raw, 'kunci_jenis', ctx) ?? '',
        versi: optNum(raw, 'versi', ctx),
        status_jenis: optStr(raw, 'status_jenis', ctx),
        menggantikan: optNum(raw, 'menggantikan', ctx),
        peta_sel: optStr(raw, 'peta_sel', ctx),
        lembar: optNum(raw, 'lembar', ctx) ?? 0,
        sel: optNum(raw, 'sel', ctx) ?? 0,
        rumus: optNum(raw, 'rumus', ctx) ?? 0,
        dikecualikan: optNum(raw, 'dikecualikan', ctx) ?? 0,
    };
}

export function parsePenetapan(raw: unknown, ctx: string): IPenetapanParameter {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: optNum(raw, 'id', ctx),
        nomor: reqNum(raw, 'nomor', ctx),
        nilai: reqStr(raw, 'nilai', ctx),
        berlaku_mulai: reqStr(raw, 'berlaku_mulai', ctx),
        dicatat_pada: optStr(raw, 'dicatat_pada', ctx),
        status: reqStr(raw, 'status', ctx),
        keputusan_oleh: optStr(raw, 'keputusan_oleh', ctx),
        tanggal_keputusan: optStr(raw, 'tanggal_keputusan', ctx),
        catatan: optStr(raw, 'catatan', ctx),
        pengaju: bacaPengaju(raw.jejak),
        sumber: optStr(raw, 'sumber', ctx) ?? 'db',
    };
}

/** The account of the first trail entry (the one that recorded the decision); null when the trail is missing or empty. */
function bacaPengaju(jejak: unknown): string | null {
    if (!Array.isArray(jejak)) {
        return null;
    }
    for (const butir of jejak) {
        if (isRec(butir) && (butir.dari_status === null || butir.dari_status === undefined) && typeof butir.oleh === 'string') {
            return butir.oleh;
        }
    }
    return null;
}

/** The answer of setujui / tarik: `{message, peringatan?, data}`. */
export function hasilAksiPenetapan(body: unknown): IHasilAksiPenetapan {
    const penetapan = parsePenetapan(unwrapData(body), 'data');
    const rec = isRec(body) ? body : {};
    return {
        pesan: typeof rec.message === 'string' ? rec.message : '',
        peringatan: typeof rec.peringatan === 'string' && rec.peringatan.trim() !== '' ? rec.peringatan : null,
        penetapan,
    };
}

function parsePilihan(raw: unknown, ctx: string): IPilihanParameter {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        kode: reqStr(raw, 'kode', ctx),
        label: reqStr(raw, 'label', ctx),
        keterangan: optStr(raw, 'keterangan', ctx) ?? '',
        setara_master: optStr(raw, 'setara_master', ctx) ?? '',
        bukti_singkat: optStr(raw, 'bukti_singkat', ctx) ?? '',
    };
}

export function parseParameterMetode(raw: unknown, ctx: string): IParameterMetode {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    if (!Array.isArray(raw.pilihan) || !Array.isArray(raw.penetapan)) {
        throw kontrakGalat(`${ctx}.pilihan atau ${ctx}.penetapan bukan daftar`);
    }
    return {
        kunci: reqStr(raw, 'kunci', ctx),
        alat: optStr(raw, 'alat', ctx) ?? '',
        nama: reqStr(raw, 'nama', ctx),
        keterangan: optStr(raw, 'keterangan', ctx) ?? '',
        lingkup: reqStr(raw, 'lingkup', ctx),
        butir_tm: parseDaftarTeks(raw.butir_tm),
        dampak: optStr(raw, 'dampak', ctx) ?? '',
        pilihan: raw.pilihan.map((p, i) => parsePilihan(p, `${ctx}.pilihan[${i}]`)),
        bawaan: reqStr(raw, 'bawaan', ctx),
        aktif_sekarang: reqStr(raw, 'aktif_sekarang', ctx),
        penetapan: raw.penetapan.map((p, i) => parsePenetapan(p, `${ctx}.penetapan[${i}]`)),
    };
}

// ---------- alat ----------

/** A number as the server sends it: JSON number or numeric string. Anything else is not a value. */
function nilaiAngka(o: Rec, key: string, ctx: string): NilaiAngka {
    const v = o[key];
    if (v === undefined || v === null || v === '') {
        return null;
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
        return v;
    }
    if (typeof v === 'string') {
        return v;
    }
    throw kontrakGalat(`${ctx}.${key} bukan angka`);
}

function parsePelangganAlat(raw: unknown, ctx: string): IPelangganAlat | null {
    if (raw === undefined || raw === null) {
        return null;
    }
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: optNum(raw, 'id', ctx),
        nama: optStr(raw, 'nama', ctx),
        alamat: optStr(raw, 'alamat', ctx),
    };
}

export function parseAlat(raw: unknown, ctx: string): IAlat {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const rentang = raw.rentang_ukur;
    return {
        id: reqNum(raw, 'id', ctx),
        nama_alat: reqStr(raw, 'nama_alat', ctx),
        serial_number: reqStr(raw, 'serial_number', ctx),
        kategori: optStr(raw, 'kategori', ctx),
        merk: optStr(raw, 'merk', ctx),
        pelanggan: parsePelangganAlat(raw.pelanggan, `${ctx}.pelanggan`),
        tanggal_kalibrasi_terakhir: optStr(raw, 'tanggal_kalibrasi_terakhir', ctx),
        tanggal_jatuh_tempo: optStr(raw, 'tanggal_jatuh_tempo', ctx),
        status: optStr(raw, 'status', ctx),
        model: optStr(raw, 'model', ctx),
        no_identifikasi: optStr(raw, 'no_identifikasi', ctx),
        range_min: nilaiAngka(raw, 'range_min', ctx),
        range_max: nilaiAngka(raw, 'range_max', ctx),
        satuan: optStr(raw, 'satuan', ctx),
        // Display only: the contract does not say what shape this has, so anything but text is shown as JSON.
        rentang_ukur: typeof rentang === 'string' ? rentang : (rentang === undefined || rentang === null ? null : JSON.stringify(rentang)),
        resolusi: nilaiAngka(raw, 'resolusi', ctx),
        resolusi_rentang: Array.isArray(raw.resolusi_rentang) ? raw.resolusi_rentang : null,
        toleransi: nilaiAngka(raw, 'toleransi', ctx),
        lokasi: optStr(raw, 'lokasi', ctx),
        nama_alat_kemampuan: optStr(raw, 'nama_alat_kemampuan', ctx),
    };
}

/** `{ data, links, meta }`. The keys of `meta` and `links` follow the usual Laravel page; each one is optional here. */
export function parseHalamanServer<T>(body: unknown, halamanDiminta: number, parseButir: (raw: unknown, ctx: string) => T): IHalamanServer<T> {
    const data = unwrapData(body);
    if (!Array.isArray(data)) {
        throw kontrakGalat('data bukan daftar');
    }
    const meta = isRec(body) && isRec(body.meta) ? body.meta : {};
    const links = isRec(body) && isRec(body.links) ? body.links : {};
    const angka = (key: string): number | null => {
        const v = meta[key];
        return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };
    const halaman = angka('current_page') ?? halamanDiminta;
    const terakhir = angka('last_page');
    const adaBerikut = terakhir !== null ? halaman < terakhir : typeof links.next === 'string' && links.next !== '';
    return {
        data: data.map((a, i) => parseButir(a, `data[${i}]`)),
        halaman,
        terakhir,
        total: angka('total'),
        perHalaman: angka('per_page'),
        adaBerikut,
    };
}

function nullableNum(v: unknown): number | null {
    if (typeof v === 'number' && Number.isFinite(v)) {
        return v;
    }
    return typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
}

function namaDari(v: unknown, key: string): string | null {
    return isRec(v) && typeof v[key] === 'string' ? (v[key] as string) : null;
}

export function parseSesiRingkas(raw: unknown, ctx: string): ISesiRingkas {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nomor_sesi: reqStr(raw, 'nomor_sesi', ctx),
        nomor_order: optStr(raw, 'nomor_order', ctx),
        status: reqStr(raw, 'status', ctx),
        tanggal_kalibrasi: optStr(raw, 'tanggal_kalibrasi', ctx),
        alat: namaDari(raw.equipment, 'nama_alat'),
        pelanggan: namaDari(raw.pelanggan, 'nama'),
        teknisi: namaDari(raw.teknisi, 'nama'),
        certificate_id: nullableNum(raw.certificate_id),
    };
}

function parsePembacaanMentah(raw: unknown, ctx: string): IPembacaanMentah {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        titik_ke: reqNum(raw, 'titik_ke', ctx),
        pembacaan_ke: reqNum(raw, 'pembacaan_ke', ctx),
        titik_ukur: nullableNum(raw.titik_ukur),
        pembacaan: nullableNum(raw.pembacaan),
        satuan: optStr(raw, 'satuan', ctx),
        tahap: optStr(raw, 'tahap', ctx),
        sensor_ke: nullableNum(raw.sensor_ke),
        peran_sensor: optStr(raw, 'peran_sensor', ctx),
    };
}

export function parseSesiDetail(raw: unknown, ctx: string): ISesiDetail {
    const ringkas = parseSesiRingkas(raw, ctx);
    const rec = raw as Rec;
    const baris = Array.isArray(rec.pembacaan_mentah) ? rec.pembacaan_mentah : [];
    return {
        ...ringkas,
        equipment_id: isRec(rec.equipment) ? nullableNum(rec.equipment.id) : null,
        standard_id: isRec(rec.standar_acuan) ? nullableNum(rec.standar_acuan.id) : null,
        pembacaan: baris.map((b, i) => parsePembacaanMentah(b, `${ctx}.pembacaan_mentah[${i}]`)),
    };
}

export function parseSertifikatStudio(raw: unknown, ctx: string): ISertifikatStudio {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        calibration_session_id: nullableNum(raw.calibration_session_id),
        nomor: reqStr(raw, 'nomor', ctx),
        status: reqStr(raw, 'status', ctx),
        berlaku_sampai: optStr(raw, 'berlaku_sampai', ctx),
        diterbitkan_pada: optStr(raw, 'diterbitkan_pada', ctx),
    };
}

export function parseHalamanAlat(body: unknown, halamanDiminta: number): IHalamanAlat {
    return parseHalamanServer(body, halamanDiminta, parseAlat);
}

// ---------- pengguna, akun menunggu, pelanggan ----------

export function parsePenggunaLab(raw: unknown, ctx: string): IPengguna {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nama: reqStr(raw, 'nama', ctx),
        email: optStr(raw, 'email', ctx),
        employee_id: optStr(raw, 'employee_id', ctx),
        kode_teknisi: optStr(raw, 'kode_teknisi', ctx),
        role: reqStr(raw, 'role', ctx),
        status: reqStr(raw, 'status', ctx),
        department: optStr(raw, 'department', ctx),
    };
}

export function parseAkunMenunggu(raw: unknown, ctx: string): IAkunMenunggu {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        name: reqStr(raw, 'name', ctx),
        email: optStr(raw, 'email', ctx),
        jenis: reqStr(raw, 'jenis', ctx),
        employee_id: optStr(raw, 'employee_id', ctx),
        departemen: optStr(raw, 'departemen', ctx),
        created_at: optStr(raw, 'created_at', ctx),
        role: optStr(raw, 'role', ctx),
        lewat_google: raw.lewat_google === true,
    };
}

function parseSaranPelanggan(raw: unknown, ctx: string): ISaranPelanggan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nama: reqStr(raw, 'nama', ctx),
        alamat: optStr(raw, 'alamat', ctx),
        sama_persis: raw.sama_persis === true,
    };
}

/** One request of `PengajuanAkunResource`: `klaim`, `pemohon`, `keputusan` (null while waiting) and `saran_pelanggan`. */
export function parsePengajuanAkun(raw: unknown, ctx: string): IPengajuanAkun {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const klaim = isRec(raw.klaim) ? raw.klaim : {};
    const pemohon = isRec(raw.pemohon)
        ? {
            id: reqNum(raw.pemohon, 'id', `${ctx}.pemohon`),
            nama: reqStr(raw.pemohon, 'nama', `${ctx}.pemohon`),
            email: optStr(raw.pemohon, 'email', `${ctx}.pemohon`),
            telepon: optStr(raw.pemohon, 'telepon', `${ctx}.pemohon`),
            status: optStr(raw.pemohon, 'status', `${ctx}.pemohon`),
        }
        : null;
    const keputusan = isRec(raw.keputusan)
        ? {
            oleh: optStr(raw.keputusan, 'oleh', `${ctx}.keputusan`),
            pada: optStr(raw.keputusan, 'pada', `${ctx}.keputusan`),
            alasan_tolak: optStr(raw.keputusan, 'alasan_tolak', `${ctx}.keputusan`),
            customer_id: optNum(raw.keputusan, 'customer_id', `${ctx}.keputusan`),
        }
        : null;
    const saran = raw.saran_pelanggan;
    if (saran !== undefined && saran !== null && !Array.isArray(saran)) {
        throw kontrakGalat(`${ctx}.saran_pelanggan bukan daftar`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        status: reqStr(raw, 'status', ctx),
        diajukan_pada: optStr(raw, 'diajukan_pada', ctx),
        nama_perusahaan: optStr(klaim, 'nama_perusahaan', `${ctx}.klaim`),
        alamat_perusahaan: optStr(klaim, 'alamat_perusahaan', `${ctx}.klaim`),
        jabatan: optStr(klaim, 'jabatan', `${ctx}.klaim`),
        pemohon,
        keputusan,
        saran_pelanggan: (saran ?? []).map((x, i) => parseSaranPelanggan(x, `${ctx}.saran_pelanggan[${i}]`)),
    };
}

/** A row of the generic data editor: `id` plus every other key as the column value. */
export function parseBarisData(raw: unknown, ctx: string): IBarisData {
    if (!isRec(raw) || typeof raw.id !== 'number') {
        throw kontrakGalat(`${ctx} bukan baris data`);
    }
    const { id, diubah_pada: _diubah, ...nilai } = raw;
    return { id, nilai };
}

export function parsePelanggan(raw: unknown, ctx: string): IPelanggan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nama: reqStr(raw, 'nama', ctx),
        alamat: optStr(raw, 'alamat', ctx),
        contact_person: optStr(raw, 'contact_person', ctx),
        telepon: optStr(raw, 'telepon', ctx),
        email: optStr(raw, 'email', ctx),
        jumlah_alat: optNum(raw, 'jumlah_alat', ctx),
    };
}

/** A numeric column as text: the server may send a number or a decimal string, and the text is never rounded. */
function optAngkaTeks(o: Rec, key: string, ctx: string): string | null {
    const v = o[key];
    if (v === undefined || v === null || v === '') {
        return null;
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
        return String(v);
    }
    if (typeof v === 'string' && /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(v.trim())) {
        return v.trim();
    }
    throw kontrakGalat(`${ctx}.${key} bukan angka`);
}

export function parseKemampuan(raw: unknown, ctx: string): IKemampuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        kategori_kode: optStr(raw, 'kategori_kode', ctx),
        kategori_nama: optStr(raw, 'kategori_nama', ctx),
        nama_alat: reqStr(raw, 'nama_alat', ctx),
        parameter: optStr(raw, 'parameter', ctx),
        range_min: optAngkaTeks(raw, 'range_min', ctx),
        range_max: optAngkaTeks(raw, 'range_max', ctx),
        range_note: optStr(raw, 'range_note', ctx),
        satuan: optStr(raw, 'satuan', ctx),
        ketidakpastian_terbaik: optAngkaTeks(raw, 'ketidakpastian_terbaik', ctx),
        satuan_ketidakpastian: optStr(raw, 'satuan_ketidakpastian', ctx),
        faktor_cakupan: optAngkaTeks(raw, 'faktor_cakupan', ctx),
        metode: optStr(raw, 'metode', ctx),
        keterangan: optStr(raw, 'keterangan', ctx),
        sumber: optStr(raw, 'sumber', ctx),
        tanpa_cmc: raw.tanpa_cmc === true,
        dari_akreditasi: raw.dari_akreditasi === true,
        ...(raw.sumber_cmc === 'kemampuan' || raw.sumber_cmc === 'acuan' || raw.sumber_cmc === 'tidak_ada' ? { sumber_cmc: raw.sumber_cmc } : {}),
        paket_acuan: typeof raw.paket_acuan === 'string' ? raw.paket_acuan : null,
    };
}

export function parseStandar(raw: unknown, ctx: string): IStandar {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nama: reqStr(raw, 'nama', ctx),
        merk: optStr(raw, 'merk', ctx),
        model: optStr(raw, 'model', ctx),
        serial_number: optStr(raw, 'serial_number', ctx),
        no_sertifikat: optStr(raw, 'no_sertifikat', ctx),
        tertelusur_ke: optStr(raw, 'tertelusur_ke', ctx),
        berlaku_sampai: optStr(raw, 'berlaku_sampai', ctx),
        masih_berlaku: raw.masih_berlaku !== false,
        status_kalibrasi: optStr(raw, 'status_kalibrasi', ctx),
        hari_menuju_kadaluarsa: optNum(raw, 'hari_menuju_kadaluarsa', ctx),
        ketidakpastian: optAngkaTeks(raw, 'ketidakpastian', ctx),
        satuan_ketidakpastian: optStr(raw, 'satuan_ketidakpastian', ctx),
        faktor_cakupan: optAngkaTeks(raw, 'faktor_cakupan', ctx),
        drift: optAngkaTeks(raw, 'drift', ctx),
        punya_kurva_suhu: raw.punya_kurva_suhu === true,
    };
}

/** `alat_ikut_diganti` sits at the top of the answer, or next to the row in `data`; a missing count is 0. */
function jumlahAlatIkutDiganti(body: unknown): number {
    if (!isRec(body)) {
        return 0;
    }
    const dalamData = isRec(body.data) ? optNum(body.data, 'alat_ikut_diganti', 'data') : null;
    return optNum(body, 'alat_ikut_diganti', 'respons') ?? dalamData ?? 0;
}

function parseDampakKemampuan(raw: unknown): IDampakKemampuan | null {
    if (!isRec(raw)) {
        return null;
    }
    const perStatus: Record<string, number> = {};
    if (isRec(raw.per_status)) {
        for (const [k, v] of Object.entries(raw.per_status)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
                perStatus[k] = v;
            }
        }
    }
    return { sesi_belum_disetujui: optNum(raw, 'sesi_belum_disetujui', 'dampak') ?? 0, per_status: perStatus };
}

/** The `message` of an action answer, or an empty text when the server sent none. */
function pesanJawaban(body: unknown): string {
    return isRec(body) && typeof body.message === 'string' ? body.message : '';
}

function parseFiturSaklar(raw: unknown, ctx: string): IFiturSaklar {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    if (typeof raw.aktif !== 'boolean') {
        throw kontrakGalat(`${ctx}.aktif bukan boolean`);
    }
    return {
        kode: reqStr(raw, 'kode', ctx),
        label: reqStr(raw, 'label', ctx),
        deskripsi: optStr(raw, 'deskripsi', ctx) ?? '',
        aktif: raw.aktif,
    };
}

/** The `data` of `GET` and `PUT /studio/fitur`. The list of off codes must agree with the `aktif` of the rows. */
export function parseDaftarFitur(raw: unknown, ctx: string): IDaftarFitur {
    if (!isRec(raw) || !Array.isArray(raw.fitur) || !Array.isArray(raw.fitur_nonaktif)) {
        throw kontrakGalat(`${ctx} tanpa daftar fitur dan fitur_nonaktif`);
    }
    const fitur = raw.fitur.map((f, i) => parseFiturSaklar(f, `${ctx}.fitur[${i}]`));
    const nonaktif = raw.fitur_nonaktif.map((k, i) => {
        if (typeof k !== 'string') {
            throw kontrakGalat(`${ctx}.fitur_nonaktif[${i}] bukan teks`);
        }
        return k;
    });
    for (const f of fitur) {
        if (f.aktif === nonaktif.includes(f.kode)) {
            throw kontrakGalat(`${ctx}: status ${f.kode} tidak cocok dengan fitur_nonaktif`);
        }
    }
    return { fitur, fitur_nonaktif: nonaktif };
}

function parseVersiRumus(raw: unknown, ctx: string): IVersiRumus {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const pembuat = isRec(raw.pembuat) ? optStr(raw.pembuat, 'nama', `${ctx}.pembuat`) : null;
    return {
        id: reqNum(raw, 'id', ctx),
        formula_id: reqNum(raw, 'formula_id', ctx),
        nomor_versi: reqNum(raw, 'nomor_versi', ctx),
        sumber: reqStr(raw, 'sumber', ctx),
        status: reqStr(raw, 'status', ctx),
        berlaku_dari: optStr(raw, 'berlaku_dari', ctx),
        berlaku_sampai: optStr(raw, 'berlaku_sampai', ctx),
        catatan: optStr(raw, 'catatan', ctx),
        parameter: raw.parameter ?? null,
        pembuat,
    };
}

function parseRumus(raw: unknown, ctx: string): IRumus {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        kode: reqStr(raw, 'kode', ctx),
        nama: reqStr(raw, 'nama', ctx),
        besaran: optStr(raw, 'besaran', ctx),
        jumlah_versi: reqNum(raw, 'jumlah_versi', ctx),
        versi_berlaku: raw.versi_berlaku === null || raw.versi_berlaku === undefined ? null : parseVersiRumus(raw.versi_berlaku, `${ctx}.versi_berlaku`),
    };
}

function parseVersiAplikasi(raw: unknown, ctx: string): IVersiAplikasi {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return { versi_minimum: optStr(raw, 'versi_minimum', ctx), wajib_update: raw.wajib_update === true };
}

function parseSetelanStudio(raw: unknown): ISetelanStudio {
    if (!isRec(raw) || !isRec(raw.gemini) || !isRec(raw.gemini.setelan) || !isRec(raw.versi) || !Array.isArray(raw.notifikasi)) {
        throw kontrakGalat('data setelan tanpa gemini, versi, dan notifikasi');
    }
    const setelan: Record<string, IBarisGemini> = {};
    for (const [kunci, b] of Object.entries(raw.gemini.setelan)) {
        if (!isRec(b)) {
            throw kontrakGalat(`gemini.setelan.${kunci} bukan objek`);
        }
        const nilai = b.nilai;
        const override = b.override;
        if ((typeof nilai !== 'number' && typeof nilai !== 'boolean')
            || (override !== null && typeof override !== 'number' && typeof override !== 'boolean')) {
            throw kontrakGalat(`gemini.setelan.${kunci} nilai tidak dikenal`);
        }
        setelan[kunci] = { env: reqStr(b, 'env', kunci), override, nilai, sumber: reqStr(b, 'sumber', kunci) };
    }
    const notifikasi: ITeksNotifikasi[] = raw.notifikasi.map((n, i) => {
        if (!isRec(n)) {
            throw kontrakGalat(`notifikasi[${i}] bukan objek`);
        }
        return {
            kategori: reqStr(n, 'kategori', `notifikasi[${i}]`),
            variabel: parseDaftarTeks(n.variabel),
            judul: optStr(n, 'judul', `notifikasi[${i}]`),
            isi: optStr(n, 'isi', `notifikasi[${i}]`),
        };
    });
    return {
        gemini: { batas_bulanan_maks: reqNum(raw.gemini, 'batas_bulanan_maks', 'gemini'), setelan },
        versi: { lab: parseVersiAplikasi(raw.versi.lab, 'versi.lab'), studio: parseVersiAplikasi(raw.versi.studio, 'versi.studio') },
        notifikasi,
    };
}

function parseSimulasiRumus(raw: unknown): ISimulasiRumus {
    if (!isRec(raw) || typeof raw.dapat_disetujui !== 'boolean') {
        throw kontrakGalat('simulasi rumus tanpa dapat_disetujui');
    }
    return {
        dapat_disetujui: raw.dapat_disetujui,
        pesan: optStr(raw, 'pesan', 'simulasi'),
        ditutup_pada: optStr(raw, 'rentang_berlaku_ditutup_pada', 'simulasi'),
        hasil_hitung_versi_berlaku: optNum(raw, 'hasil_hitung_memakai_versi_berlaku', 'simulasi') ?? 0,
        catatan: optStr(raw, 'catatan', 'simulasi') ?? '',
    };
}

export function parseHasilSimpanFitur(body: unknown): IHasilSimpanFitur {
    if (!isRec(body)) {
        throw kontrakGalat('jawaban simpan fitur bukan objek');
    }
    const perubahan = isRec(body.perubahan) ? body.perubahan : {};
    return {
        pesan: pesanJawaban(body),
        dimatikan: parseDaftarTeks(perubahan.dimatikan),
        dinyalakan: parseDaftarTeks(perubahan.dinyalakan),
        daftar: parseDaftarFitur(unwrapData(body), 'data'),
    };
}

export function parseOrganisasi(raw: unknown): IOrganisasi {
    if (!isRec(raw)) {
        throw kontrakGalat('data organisasi bukan objek');
    }
    const teks = (kunci: string): string | null => (typeof raw[kunci] === 'string' ? raw[kunci] : null);
    return {
        nama: reqStr(raw, 'nama', 'data'),
        alamat: teks('alamat'),
        telepon: teks('telepon'),
        email: teks('email'),
        no_akreditasi: teks('no_akreditasi'),
        standar_akreditasi: teks('standar_akreditasi'),
        akreditasi_mulai: teks('akreditasi_mulai'),
        akreditasi_berakhir: teks('akreditasi_berakhir'),
        akreditasi_masih_berlaku: typeof raw.akreditasi_masih_berlaku === 'boolean' ? raw.akreditasi_masih_berlaku : null,
        logo_url: teks('logo_url'),
        settings: parseSettingsOrganisasi(raw.settings),
    };
}

/** An empty `settings` can come as `[]` from PHP: that is no settings. Only plain values are kept. */
function parseSettingsOrganisasi(raw: unknown): Record<string, string | number | boolean> {
    const hasil: Record<string, string | number | boolean> = {};
    if (!isRec(raw)) {
        return hasil;
    }
    for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) {
            hasil[k] = v;
        }
    }
    return hasil;
}

export function parseStandarTertaut(raw: unknown, ctx: string): IStandarTertaut {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        standard_id: reqNum(raw, 'standard_id', ctx),
        nama: reqStr(raw, 'nama', ctx),
        merk: optStr(raw, 'merk', ctx),
        model: optStr(raw, 'model', ctx),
        serial_number: optStr(raw, 'serial_number', ctx),
        no_sertifikat: optStr(raw, 'no_sertifikat', ctx),
        tertelusur_ke: optStr(raw, 'tertelusur_ke', ctx),
        berlaku_sampai: optStr(raw, 'berlaku_sampai', ctx),
        masih_berlaku: raw.masih_berlaku !== false,
        label: optStr(raw, 'label', ctx),
        label_cetak: optStr(raw, 'label_cetak', ctx),
        urutan: optNum(raw, 'urutan', ctx) ?? 0,
        dihapus: raw.dihapus === true,
    };
}

export function parseAlatStandarRingkas(raw: unknown, ctx: string): IAlatStandarRingkas {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        kode: reqStr(raw, 'kode', ctx),
        nama: reqStr(raw, 'nama', ctx),
        kode_paket_acuan: optStr(raw, 'kode_paket_acuan', ctx),
        sumber: reqStr(raw, 'sumber', ctx),
        jumlah_standar: optNum(raw, 'jumlah_standar', ctx) ?? 0,
    };
}

export function parseAlatStandarDetail(raw: unknown, ctx: string): IAlatStandarDetail {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    if (!Array.isArray(raw.standar)) {
        throw kontrakGalat(`${ctx}.standar bukan daftar`);
    }
    let paket: IAlatStandarDetail['paket_acuan'] = null;
    if (isRec(raw.paket_acuan)) {
        paket = {
            id: reqNum(raw.paket_acuan, 'id', `${ctx}.paket_acuan`),
            versi_aktif_id: optNum(raw.paket_acuan, 'versi_aktif_id', `${ctx}.paket_acuan`),
            nomor_versi_aktif: optNum(raw.paket_acuan, 'nomor_versi_aktif', `${ctx}.paket_acuan`),
        };
    }
    const tak = raw.baris_tidak_terdaftar;
    const daftarTak = Array.isArray(tak)
        ? tak.map((x) => {
            if (typeof x === 'string') {
                return x;
            }
            if (isRec(x)) {
                  // Contract: `{label, label_cetak}`; older servers sent `nama`. Never show raw JSON.
                for (const k of ['label', 'label_cetak', 'nama'] as const) {
                    const v = x[k];
                    if (typeof v === 'string' && v.trim() !== '') {
                        return v.trim();
                    }
                }
            }
            return '(tanpa nama)';
        })
        : [];
    const jumlahTak = Array.isArray(tak) ? tak.length : typeof tak === 'number' && Number.isFinite(tak) ? tak : 0;
    return {
        kode: reqStr(raw, 'kode', ctx),
        nama: reqStr(raw, 'nama', ctx),
        kode_paket_acuan: optStr(raw, 'kode_paket_acuan', ctx),
        paket_acuan: paket,
        sumber: reqStr(raw, 'sumber', ctx),
        standar: raw.standar.map((x, i) => parseStandarTertaut(x, `${ctx}.standar[${i}]`)),
        baris_tidak_terdaftar: { jumlah: jumlahTak, daftar: daftarTak },
    };
}

function parseHasilSimpanLangsung(raw: unknown): IHasilSimpanLangsung {
    if (!isRec(raw)) {
        throw kontrakGalat('data simpan langsung bukan objek');
    }
    return {
        versi_id: reqNum(raw, 'versi_id', 'data'),
        paket: optStr(raw, 'paket', 'data'),
        nomor: optNum(raw, 'nomor', 'data'),
        status: reqStr(raw, 'status', 'data'),
        berlaku_mulai: optStr(raw, 'berlaku_mulai', 'data'),
        simulasi_id: optNum(raw, 'simulasi_id', 'data'),
        jalur: optStr(raw, 'jalur', 'data'),
    };
}

// ---------- Data Acuan ----------

/** An id or a version number the server may send as a number or as text. */
function optIdTeks(o: Rec, key: string): string | null {
    const v = o[key];
    return typeof v === 'number' || typeof v === 'string' ? String(v) : null;
}

/** A column the server calls text (`nilai_lama`) even if it ever sends a number: shown as it came. */
function optTeksAtauAngka(o: Rec, key: string): string | null {
    const v = o[key];
    return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : null;
}

function parseVersiRingkas(raw: unknown, ctx: string): IVersiAcuanRingkas | null {
    if (raw === null || raw === undefined) {
        return null;
    }
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nomor: reqNum(raw, 'nomor', ctx),
        status: reqStr(raw, 'status', ctx),
        berlaku_mulai: optStr(raw, 'berlaku_mulai', ctx),
        berlaku_sampai: optStr(raw, 'berlaku_sampai', ctx),
        sha256: optStr(raw, 'sha256', ctx),
    };
}

function parseKolomAcuan(raw: unknown, ctx: string): IKolomAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const kode = reqStr(raw, 'kode', ctx);
    return {
        kode,
        label: optStr(raw, 'label', ctx) ?? kode,
        tipe: reqStr(raw, 'tipe', ctx),
        satuan: optStr(raw, 'satuan', ctx),
        asal: optStr(raw, 'asal', ctx),
        perlu_konfirmasi: raw.perlu_konfirmasi === true,
    };
}

function parseLembarAcuan(raw: unknown, ctx: string): ILembarAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const kode = reqStr(raw, 'kode', ctx);
    const kolom = raw.kolom;
    return {
        kode,
        label: optStr(raw, 'label', ctx) ?? kode,
        jalur: optStr(raw, 'jalur', ctx) ?? '',
        jenis: reqStr(raw, 'jenis', ctx),
        kunci: optStr(raw, 'kunci', ctx),
        boleh_tambah_baris: raw.boleh_tambah_baris === true,
        kolom: Array.isArray(kolom) ? kolom.map((k, i) => parseKolomAcuan(k, `${ctx}.kolom[${i}]`)) : [],
    };
}

function parseSkemaAcuan(raw: unknown): ISkemaAcuan | null {
    if (raw === null || raw === undefined) {
        return null;
    }
    if (!isRec(raw) || !Array.isArray(raw.lembar)) {
        throw kontrakGalat('skema bukan objek berlembar');
    }
    return { skema_versi: optIdTeks(raw, 'skema_versi'), lembar: raw.lembar.map((l, i) => parseLembarAcuan(l, `skema.lembar[${i}]`)) };
}

function parseRingkasanSimulasi(raw: unknown, ctx: string): IRingkasanSimulasiAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        status: reqStr(raw, 'status', ctx),
        id: optNum(raw, 'id', ctx),
        dijalankan_oleh: optIdTeks(raw, 'dijalankan_oleh'),
        selesai: optStr(raw, 'selesai', ctx),
        ringkasan: isRec(raw.ringkasan) ? raw.ringkasan : null,
        wajib_diakui: parseDaftarTeks(raw.wajib_diakui),
    };
}

function parseLogAlur(raw: unknown, ctx: string): ILogAlurAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        aksi: reqStr(raw, 'aksi', ctx),
        status_dari: optStr(raw, 'status_dari', ctx),
        status_ke: optStr(raw, 'status_ke', ctx),
        alasan: optStr(raw, 'alasan', ctx),
        pada: optStr(raw, 'pada', ctx),
    };
}

export function parseVersiAlurAcuan(raw: unknown, ctx: string): IVersiAlurAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        paket: optStr(raw, 'paket', ctx),
        nomor: reqNum(raw, 'nomor', ctx),
        status: reqStr(raw, 'status', ctx),
        berlaku_mulai: optStr(raw, 'berlaku_mulai', ctx),
        alasan: optStr(raw, 'alasan', ctx),
        dibuat_oleh: optIdTeks(raw, 'dibuat_oleh'),
        diajukan_oleh: optIdTeks(raw, 'diajukan_oleh'),
        diajukan_pada: optStr(raw, 'diajukan_pada', ctx),
        simulasi: parseRingkasanSimulasi(raw.simulasi, `${ctx}.simulasi`),
        log: Array.isArray(raw.log) ? raw.log.map((l, i) => parseLogAlur(l, `${ctx}.log[${i}]`)) : [],
    };
}

function parseSesiSimulasi(raw: unknown, ctx: string): ISesiSimulasiAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const galat = raw.galat;
    return {
        sesi_id: reqNum(raw, 'sesi_id', ctx),
        nomor_sesi: optIdTeks(raw, 'nomor_sesi'),
        status_sesi: optStr(raw, 'status_sesi', ctx),
        tanggal_kalibrasi: optStr(raw, 'tanggal_kalibrasi', ctx),
        sudah_terbit: raw.sudah_terbit === true,
        nomor_sertifikat_terbit: parseDaftarTeks(raw.nomor_sertifikat_terbit),
        berubah: raw.berubah === true,
        cetak_berubah: raw.cetak_berubah === true,
        vonis_berubah: raw.vonis_berubah === true,
        jumlah_selisih: Array.isArray(raw.selisih) ? raw.selisih.length : 0,
        jumlah_cetak: Array.isArray(raw.cetak) ? raw.cetak.length : 0,
        galat: typeof galat === 'string' ? galat : galat === null || galat === undefined ? null : 'galat',
    };
}

export function parseLaporanSimulasiAcuan(raw: unknown, ctx: string): ILaporanSimulasiAcuan {
    const ringkas = parseRingkasanSimulasi(raw, ctx);
    const laporan = isRec(raw) && isRec(raw.laporan) ? raw.laporan : null;
    const sesi = laporan !== null && Array.isArray(laporan.sesi) ? laporan.sesi : [];
    return { ...ringkas, sesi: sesi.map((s, i) => parseSesiSimulasi(s, `${ctx}.laporan.sesi[${i}]`)) };
}

export function parsePaketAcuan(raw: unknown, ctx: string): IPaketAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    const terjadwal = raw.versi_terjadwal;
    return {
        kode: reqStr(raw, 'kode', ctx),
        nama: optStr(raw, 'nama', ctx) ?? reqStr(raw, 'kode', ctx),
        skema_versi: optIdTeks(raw, 'skema_versi'),
        diimpor: raw.diimpor !== false,
        versi_aktif: parseVersiRingkas(raw.versi_aktif, `${ctx}.versi_aktif`),
        versi_terjadwal: Array.isArray(terjadwal)
            ? terjadwal.map((v, i) => parseVersiRingkas(v, `${ctx}.versi_terjadwal[${i}]`)).filter((v): v is IVersiAcuanRingkas => v !== null)
            : [],
        jumlah_draf: optNum(raw, 'jumlah_draf', ctx) ?? 0,
        jumlah_diajukan: optNum(raw, 'jumlah_diajukan', ctx) ?? 0,
        skema: parseSkemaAcuan(raw.skema),
    };
}

export function parseVersiAcuan(raw: unknown, ctx: string, isi: NodeJson | null = null): IVersiAcuan {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        paket: optStr(raw, 'paket', ctx),
        jenis: reqStr(raw, 'jenis', ctx),
        nomor: reqNum(raw, 'nomor', ctx),
        status: reqStr(raw, 'status', ctx),
        skema_versi: optIdTeks(raw, 'skema_versi'),
        dasar_versi_id: optNum(raw, 'dasar_versi_id', ctx),
        berlaku_mulai: optStr(raw, 'berlaku_mulai', ctx),
        berlaku_sampai: optStr(raw, 'berlaku_sampai', ctx),
        isi_sha256: optStr(raw, 'isi_sha256', ctx),
        alasan: optStr(raw, 'alasan', ctx),
        isi,
    };
}

function parseSuntingan(raw: unknown, ctx: string): ISuntinganSel {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nomor_versi: optNum(raw, 'nomor_versi', ctx),
        nilai_lama: optTeksAtauAngka(raw, 'nilai_lama'),
        nilai_baru: optTeksAtauAngka(raw, 'nilai_baru'),
        sumber: optStr(raw, 'sumber', ctx),
        alasan: optStr(raw, 'alasan', ctx),
        pengguna: isRec(raw.user) ? optStr(raw.user, 'nama', `${ctx}.user`) : null,
        created_at: optStr(raw, 'created_at', ctx),
    };
}

/** The answer of the cell history route. `nilai` of the cell and of each version is read from the text-number tree. */
export function parseRiwayatSelAcuan(tree: NodeJson | undefined): IRiwayatSelAcuan {
    if (!(tree instanceof Map)) {
        throw kontrakGalat('data riwayat sel bukan objek');
    }
    const polos = kePolos(tree);
    if (!isRec(polos)) {
        throw kontrakGalat('data riwayat sel bukan objek');
    }
    const riwayatPohon = tree.get('riwayat');
    const riwayatPolos = polos.riwayat;
    const suntingan = polos.suntingan;
    return {
        versi: parseVersiRingkas(polos.versi, 'versi'),
        ada: polos.ada === true,
        nilai: keNilaiSel(tree.get('nilai')),
        riwayat: Array.isArray(riwayatPolos) && Array.isArray(riwayatPohon)
            ? riwayatPolos.map((r, i) => {
                if (!isRec(r)) {
                    throw kontrakGalat(`riwayat[${i}] bukan objek`);
                }
                const pohon = riwayatPohon[i];
                return {
                    versi: parseVersiRingkas(r.versi, `riwayat[${i}].versi`),
                    ada: r.ada === true,
                    nilai: keNilaiSel(pohon instanceof Map ? pohon.get('nilai') : undefined),
                };
            })
            : [],
        suntingan: Array.isArray(suntingan) ? suntingan.map((s, i) => parseSuntingan(s, `suntingan[${i}]`)) : [],
    };
}

function parseHasilSuntingSel(raw: unknown): IHasilSuntingSel {
    if (!isRec(raw) || !isRec(raw.sel)) {
        throw kontrakGalat('data sunting sel bukan objek');
    }
    const hash = reqStr(raw, 'isi_sha256', 'data');
    if (!/^[0-9a-f]{64}$/.test(hash)) {
        throw kontrakGalat('data.isi_sha256 bukan 64 heksadesimal');
    }
    return {
        versi_id: reqNum(raw, 'versi_id', 'data'),
        isi_sha256: hash,
        lembar: reqStr(raw.sel, 'lembar', 'data.sel'),
        kunci_baris: reqStr(raw.sel, 'kunci_baris', 'data.sel'),
        kolom: reqStr(raw.sel, 'kolom', 'data.sel'),
    };
}

// ---------- Uji alur ----------

function parseBarisUjiAlur(raw: unknown, ctx: string): IBarisUjiAlur {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        profil: reqStr(raw, 'profil', ctx),
        nama: typeof raw.nama === 'string' && raw.nama !== '' ? raw.nama : reqStr(raw, 'profil', ctx),
        langkah: typeof raw.langkah === 'string' ? raw.langkah : '',
        hasil: typeof raw.hasil === 'string' ? raw.hasil : 'belum',
        pesan: optStr(raw, 'pesan', ctx),
        sesi_id: optNum(raw, 'sesi_id', ctx),
        sertifikat_id: optNum(raw, 'sertifikat_id', ctx),
    };
}

function parseRingkasanUjiAlur(raw: unknown, ctx: string): IRingkasanUjiAlur {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return { total: reqNum(raw, 'total', ctx), ok: reqNum(raw, 'ok', ctx), gagal: reqNum(raw, 'gagal', ctx), belum: reqNum(raw, 'belum', ctx) };
}

function parseDaftarBarisUji(raw: unknown, ctx: string): IBarisUjiAlur[] {
    if (!Array.isArray(raw)) {
        throw kontrakGalat(`${ctx} bukan daftar`);
    }
    return raw.map((b, i) => parseBarisUjiAlur(b, `${ctx}[${i}]`));
}

export function parseLaporanUjiAlur(raw: unknown): ILaporanUjiAlur {
    if (!isRec(raw)) {
        throw kontrakGalat('data uji alur bukan objek');
    }
    return { ringkasan: parseRingkasanUjiAlur(raw.ringkasan, 'data.ringkasan'), laporan: parseDaftarBarisUji(raw.laporan, 'data.laporan') };
}

export function parseHasilUjiAlur(raw: unknown): IHasilUjiAlur {
    if (!isRec(raw)) {
        throw kontrakGalat('data uji alur bukan objek');
    }
    return {
        selesai: raw.selesai === true,
        diproses: reqNum(raw, 'diproses', 'data'),
        sisa: reqNum(raw, 'sisa', 'data'),
        butuh_akun_kedua: raw.butuh_akun_kedua === true,
        laporan: parseDaftarBarisUji(raw.laporan, 'data.laporan'),
        ringkasan: raw.ringkasan === undefined || raw.ringkasan === null ? null : parseRingkasanUjiAlur(raw.ringkasan, 'data.ringkasan'),
    };
}

export function parseHasilBersihUjiAlur(raw: unknown): IHasilBersihUjiAlur {
    if (!isRec(raw)) {
        throw kontrakGalat('data bersih uji alur bukan objek');
    }
    const dihapus: Record<string, number> = {};
    if (isRec(raw.dihapus)) {
        for (const [k, v] of Object.entries(raw.dihapus)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
                dihapus[k] = v;
            }
        }
    }
    const dilewati = Array.isArray(raw.dilewati)
        ? raw.dilewati.map((d) => (typeof d === 'string' ? d : isRec(d) ? String(d.pesan ?? d.alasan ?? d.nama ?? d.serial ?? JSON.stringify(d)) : String(d)))
        : [];
    return { dihapus, dilewati };
}

// ---------- Formulir ----------

function strList(raw: unknown): string[] {
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

function numRec(raw: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    if (isRec(raw)) {
        for (const [k, v] of Object.entries(raw)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
                out[k] = v;
            }
        }
    }
    return out;
}

export function parseVersiFormulirRingkas(raw: unknown, ctx: string): IVersiFormulirRingkas {
    if (!isRec(raw)) {
        throw kontrakGalat(`${ctx} bukan objek`);
    }
    return {
        id: reqNum(raw, 'id', ctx),
        nomor: reqNum(raw, 'nomor', ctx),
        status: reqStr(raw, 'status', ctx),
        isi_sha256: optStr(raw, 'isi_sha256', ctx),
        berlaku_mulai: optStr(raw, 'berlaku_mulai', ctx),
        berlaku_sampai: optStr(raw, 'berlaku_sampai', ctx),
        alasan: optStr(raw, 'alasan', ctx),
        dasar_versi_id: optNum(raw, 'dasar_versi_id', ctx),
        disahkan_pada: optStr(raw, 'disahkan_pada', ctx),
    };
}

// ---------- Lembar kerja alat ----------

/** The changes object. PHP sends an empty one as `[]`, so anything that is not an object is "no changes". Unknown keys are dropped. */
export function parsePerubahanLembar(raw: unknown): IPerubahanLembar {
    const out: IPerubahanLembar = {};
    if (!isRec(raw)) {
        return out;
    }
    if (typeof raw.judul === 'string') {
        out.judul = raw.judul;
    }
    if (isRec(raw.bagian)) {
        const bagian: Record<string, { judul?: string }> = {};
        for (const [kode, v] of Object.entries(raw.bagian)) {
            if (isRec(v) && typeof v.judul === 'string') {
                bagian[kode] = { judul: v.judul };
            }
        }
        if (Object.keys(bagian).length > 0) {
            out.bagian = bagian;
        }
    }
    if (isRec(raw.field)) {
        const field: Record<string, { label?: string; satuan?: string }> = {};
        for (const [id, v] of Object.entries(raw.field)) {
            if (!isRec(v)) {
                continue;
            }
            const satu: { label?: string; satuan?: string } = {};
            if (typeof v.label === 'string') {
                satu.label = v.label;
            }
            // The server keeps `null` for "no unit shown": it is kept as an empty text.
            if (typeof v.satuan === 'string') {
                satu.satuan = v.satuan;
            } else if (v.satuan === null) {
                satu.satuan = '';
            }
            if (Object.keys(satu).length > 0) {
                field[id] = satu;
            }
        }
        if (Object.keys(field).length > 0) {
            out.field = field;
        }
    }
    if (isRec(raw.titik)) {
        const titik: Record<string, string[]> = {};
        for (const [kunci, v] of Object.entries(raw.titik)) {
            if (Array.isArray(v)) {
                titik[kunci] = v.filter((x): x is string | number => typeof x === 'string' || typeof x === 'number').map(String);
            }
        }
        if (Object.keys(titik).length > 0) {
            out.titik = titik;
        }
    }
    if (typeof raw.jumlah_pengulangan === 'number' && Number.isFinite(raw.jumlah_pengulangan)) {
        out.jumlah_pengulangan = raw.jumlah_pengulangan;
    }
    return out;
}

function parseBisaDiubahLembar(raw: unknown): IBisaDiubahLembar {
    const o = isRec(raw) ? raw : {};
    return {
        field_terkunci: strList(o.field_terkunci),
        titik: o.titik === true,
        pengulangan: o.pengulangan === true,
        pengulangan_min: optNum(o, 'pengulangan_min', 'bisa_diubah'),
        pengulangan_maks: optNum(o, 'pengulangan_maks', 'bisa_diubah'),
    };
}

export function parseDaftarLembarKerja(raw: unknown): ILembarKerjaRingkas[] {
    if (!Array.isArray(raw)) {
        throw kontrakGalat('data lembar kerja bukan daftar');
    }
    return raw.map((r, i) => {
        const ctx = `data[${i}]`;
        if (!isRec(r)) {
            throw kontrakGalat(`${ctx} bukan objek`);
        }
        return {
            profil: reqStr(r, 'profil', ctx),
            nama: reqStr(r, 'nama', ctx),
            kode_dokumen: optStr(r, 'kode_dokumen', ctx),
            jumlah_perubahan: typeof r.jumlah_perubahan === 'number' ? r.jumlah_perubahan : 0,
            diubah_pada: optStr(r, 'diubah_pada', ctx),
            diubah_oleh: optStr(r, 'diubah_oleh', ctx),
        };
    });
}

export function parseDetailLembarKerja(raw: unknown): IDetailLembarKerja {
    if (!isRec(raw)) {
        throw kontrakGalat('detail lembar kerja bukan objek');
    }
    if (!isRec(raw.bentuk)) {
        throw kontrakGalat('data.bentuk bukan objek');
    }
    if (!isRec(raw.asli)) {
        throw kontrakGalat('data.asli bukan objek');
    }
    return {
        profil: reqStr(raw, 'profil', 'data'),
        nama: reqStr(raw, 'nama', 'data'),
        bentuk: raw.bentuk,
        asli: raw.asli,
        perubahan: parsePerubahanLembar(raw.perubahan),
        bisa_diubah: parseBisaDiubahLembar(raw.bisa_diubah),
        versi: optNum(raw, 'versi', 'data'),
    };
}

export function parseRiwayatLembarKerja(raw: unknown): IVersiLembarKerja[] {
    if (!Array.isArray(raw)) {
        throw kontrakGalat('data riwayat bukan daftar');
    }
    return raw.map((r, i) => {
        const ctx = `data[${i}]`;
        if (!isRec(r)) {
            throw kontrakGalat(`${ctx} bukan objek`);
        }
        return {
            versi: reqNum(r, 'versi', ctx),
            diubah_pada: optStr(r, 'diubah_pada', ctx),
            diubah_oleh: optStr(r, 'diubah_oleh', ctx),
            catatan: optStr(r, 'catatan', ctx),
            ringkas: strList(r.ringkas),
        };
    });
}

export function parseDaftarFormulir(raw: unknown): IFormulirRingkas[] {
    if (!Array.isArray(raw)) {
        throw kontrakGalat('data formulir bukan daftar');
    }
    return raw.map((r, i) => {
        const ctx = `data[${i}]`;
        if (!isRec(r)) {
            throw kontrakGalat(`${ctx} bukan objek`);
        }
        return {
            dasar: reqStr(r, 'dasar', ctx),
            template_id: optStr(r, 'template_id', ctx),
            kode_dokumen: optStr(r, 'kode_dokumen', ctx),
            revisi: r.revisi === undefined || r.revisi === null ? null : String(r.revisi),
            terverifikasi: r.terverifikasi === true,
            ada_berkas: r.ada_berkas === true,
            sumber_dibaca: reqStr(r, 'sumber_dibaca', ctx),
            versi_berlaku: r.versi_berlaku === undefined || r.versi_berlaku === null ? null : parseVersiFormulirRingkas(r.versi_berlaku, `${ctx}.versi_berlaku`),
            jumlah_draf: reqNum(r, 'jumlah_draf', ctx),
            jumlah_diajukan: reqNum(r, 'jumlah_diajukan', ctx),
        };
    });
}

export function parseDetailFormulir(raw: unknown): IDetailFormulir {
    if (!isRec(raw)) {
        throw kontrakGalat('data formulir bukan objek');
    }
    if (!Array.isArray(raw.versi)) {
        throw kontrakGalat('data.versi bukan daftar');
    }
    return {
        dasar: reqStr(raw, 'dasar', 'data'),
        ada_berkas: raw.ada_berkas === true,
        sudah_disemai: raw.sudah_disemai === true,
        versi_berlaku_id: optNum(raw, 'versi_berlaku_id', 'data'),
        versi: raw.versi.map((v, i) => parseVersiFormulirRingkas(v, `data.versi[${i}]`)),
    };
}

function parseSimulasiStatus(raw: unknown): ISimulasiFormulirStatus {
    if (!isRec(raw)) {
        return { status: 'belum_ada', id: null, ringkasan: null, wajib_diakui: [] };
    }
    return {
        status: typeof raw.status === 'string' ? raw.status : 'belum_ada',
        id: typeof raw.id === 'number' ? raw.id : null,
        ringkasan: isRec(raw.ringkasan) ? numRec(raw.ringkasan) : null,
        wajib_diakui: strList(raw.wajib_diakui),
    };
}

function parseIsiFormulir(raw: unknown): IIsiFormulir | null {
    if (!isRec(raw) || !isRec(raw.peta) || !isRec(raw.draf)) {
        return null;
    }
    return { peta: raw.peta, draf: raw.draf };
}

export function parseVersiFormulir(raw: unknown): IVersiFormulir {
    const dasar = parseVersiFormulirRingkas(raw, 'data');
    const r = raw as Rec;
    return {
        ...dasar,
        dasar: optStr(r, 'dasar', 'data'),
        isi_sha256_sekarang: reqStr(r, 'isi_sha256_sekarang', 'data'),
        simulasi: parseSimulasiStatus(r.simulasi),
        isi: parseIsiFormulir(r.isi),
        galat_validasi: strList(r.galat_validasi),
    };
}

export function parseHasilSimulasiFormulir(raw: unknown): IHasilSimulasiFormulir {
    if (!isRec(raw)) {
        throw kontrakGalat('data simulasi bukan objek');
    }
    const selisih: Record<string, string[]> = {};
    const laporan = isRec(raw.laporan) && isRec(raw.laporan.selisih) ? raw.laporan.selisih : {};
    for (const [k, v] of Object.entries(laporan)) {
        selisih[k] = strList(v);
    }
    return {
        id: reqNum(raw, 'id', 'data'),
        isi_sha256: reqStr(raw, 'isi_sha256', 'data'),
        ringkasan: numRec(raw.ringkasan),
        wajib_diakui: strList(raw.wajib_diakui),
        selisih,
    };
}

export function parseRiwayatFormulir(raw: unknown): IRiwayatFormulir {
    if (!isRec(raw) || !Array.isArray(raw.log) || !Array.isArray(raw.suntingan)) {
        throw kontrakGalat('data riwayat formulir tidak lengkap');
    }
    return {
        log: raw.log.filter(isRec).map((l, i) => ({
            id: reqNum(l, 'id', `data.log[${i}]`),
            aksi: reqStr(l, 'aksi', `data.log[${i}]`),
            dari: optStr(l, 'dari', `data.log[${i}]`),
            ke: optStr(l, 'ke', `data.log[${i}]`),
            alasan: optStr(l, 'alasan', `data.log[${i}]`),
            waktu: optStr(l, 'waktu', `data.log[${i}]`),
        })),
        suntingan: raw.suntingan.filter(isRec).map((x, i) => ({
            id: reqNum(x, 'id', `data.suntingan[${i}]`),
            jalur: reqStr(x, 'jalur', `data.suntingan[${i}]`),
            lama: optStr(x, 'lama', `data.suntingan[${i}]`),
            baru: optStr(x, 'baru', `data.suntingan[${i}]`),
            alasan: optStr(x, 'alasan', `data.suntingan[${i}]`),
            waktu: optStr(x, 'waktu', `data.suntingan[${i}]`),
        })),
    };
}

// ---------- client ----------

export function createStudioClient(opts: IStudioClientOptions): IStudioClient {
    const base = normalizeBaseUrl(opts.baseUrl);
    const versiKlien = opts.versiKlien ?? VERSI_KLIEN;
    const doFetch = (...args: Parameters<typeof fetch>): Promise<Response> => (opts.fetchImpl ?? fetch)(...args);

    type MetodeHttp = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

    interface IRequestInit {
        /** JSON body. Use `form` for a multipart upload. */
        json?: unknown;
        form?: FormData;
        query?: Record<string, string | number | undefined>;
        authed?: boolean;
        /** A write that is safe to repeat (the server is idempotent): a cold start is waited out like for a read. */
        ulangiAman?: boolean;
        /** Expect bytes, not JSON (image route). */
        biner?: boolean;
        /** Read the answer with every number kept as text (reference data). The result is a `NodeJson`. */
        angkaTeks?: boolean;
        /** A body that is ready JSON text (numbers written as the user typed them). */
        jsonMentah?: string;
    }

    function bangunUrl(path: string, query?: IRequestInit['query']): string {
        const pairs = Object.entries(query ?? {}).filter((e): e is [string, string | number] => e[1] !== undefined && e[1] !== '');
        const qs = pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
        return `${base}/api${path}${qs === '' ? '' : `?${qs}`}`;
    }

    async function kirim(method: MetodeHttp, path: string, init: IRequestInit = {}): Promise<Response> {
        const authed = init.authed ?? true;
        // `X-Klien` also on login: that is what makes the server issue a Studio token.
        const headers: Record<string, string> = {
            Accept: init.biner ? '*/*' : 'application/json',
            [HEADER_KLIEN]: NILAI_KLIEN_STUDIO,
            [HEADER_VERSI_KLIEN]: versiKlien,
        };
        let body: BodyInit | undefined;
        if (init.form !== undefined) {
            // No manual Content-Type: the browser adds the multipart boundary.
            body = init.form;
        } else if (init.jsonMentah !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = init.jsonMentah;
        } else if (init.json !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(init.json);
        }
        const tokenSent = authed && opts.tokenStore.get() !== null;
        if (tokenSent) {
            headers.Authorization = `Bearer ${opts.tokenStore.get()}`;
        }
        const tunggu = method === 'GET' || path === '/login' || init.ulangiAman === true ? opts.tungguServer : undefined;
        const jeda = tunggu?.jeda ?? JEDA_TUNGGU_BAWAAN_MS;
        const batas = tunggu?.batasTotalMs ?? BATAS_TUNGGU_BAWAAN_MS;
        const tidur = tunggu?.tidur ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
        const sekarang = tunggu?.sekarang ?? Date.now;
        const mulai = sekarang();
        let percobaan = 0;
        let menunggu = false;
        let res: Response | undefined;
        let galatJaringan: unknown;
        try {
            for (;;) {
                res = undefined;
                galatJaringan = undefined;
                try {
                    res = await doFetch(bangunUrl(path, init.query), { method, headers, body });
                } catch (e) {
                    galatJaringan = e;
                }
                const luring = typeof navigator !== 'undefined' && navigator.onLine === false;
                const belumSiap = res === undefined ? !luring : statusServerBelumSiap(res.status);
                const pause = jeda[Math.min(percobaan, jeda.length - 1)] ?? 0;
                if (tunggu === undefined || !belumSiap || sekarang() - mulai + pause > batas) {
                    break;
                }
                if (!menunggu) {
                    menunggu = true;
                    tunggu.onMenyalakan?.(true);
                }
                percobaan += 1;
                await tidur(pause);
            }
        } finally {
            if (menunggu) {
                tunggu?.onMenyalakan?.(false);
            }
        }
        if (res === undefined) {
            const e = galatJaringan;
            throw new ApiError({
                status: 0,
                kind: 'jaringan',
                message: `Tidak dapat menghubungi API di ${base}. Periksa alamat, server, dan CORS. (${e instanceof Error ? e.message : String(e)})`,
            });
        }
        if (!res.ok) {
            const text = await res.text();
            let parsed: unknown;
            try {
                parsed = text === '' ? undefined : JSON.parse(text);
            } catch {
                parsed = undefined;
            }
            if (res.status === 401 && tokenSent) {
                opts.tokenStore.clear();
                opts.onUnauthorized?.();
            }
            throw apiErrorFromResponse(res.status, parsed, res.headers.get('Retry-After'));
        }
        return res;
    }

    async function kirimJson(method: MetodeHttp, path: string, init: IRequestInit = {}): Promise<unknown> {
        const res = await kirim(method, path, init);
        const text = await res.text();
        if (text === '') {
            return undefined;
        }
        try {
            return init.angkaTeks === true ? parseJsonAngkaTeks(text) : JSON.parse(text) as unknown;
        } catch {
            throw kontrakGalat('jawaban sukses bukan JSON');
        }
    }

    return {
        async login(identifier, password) {
            const body = await kirimJson('POST', '/login', { authed: false, json: { identifier, password } });
            const data = unwrapData(body);
            if (!isRec(data)) {
                throw kontrakGalat('data login bukan objek');
            }
            return { token: reqStr(data, 'token', 'data'), user: parsePengguna(data.user) };
        },

        async me() {
            return parseSesi(unwrapData(await kirimJson('GET', '/studio/me')));
        },

        async logout() {
            await kirimJson('POST', '/studio/logout');
        },

        async daftarWorkbook(filter = {}) {
            const data = unwrapData(await kirimJson('GET', '/studio/workbook', {
                query: { cari: filter.cari?.trim(), kode_profil: filter.kodeProfil?.trim() },
            }));
            if (!Array.isArray(data)) {
                throw kontrakGalat('data bukan daftar');
            }
            return data.map((w, i) => parseRingkas(w, `data[${i}]`));
        },

        async detailWorkbook(id) {
            return parseDetail(unwrapData(await kirimJson('GET', `/studio/workbook/${id}`)));
        },

        async jadikanUtama(id, alasan) {
            await kirimJson('POST', `/studio/workbook/${id}/utama`, { json: { alasan } });
        },

        async riwayat(id) {
            const body = await kirimJson('GET', `/studio/workbook/${id}/riwayat`);
            const data = unwrapData(body);
            if (!Array.isArray(data) || !isRec(body)) {
                throw kontrakGalat('data riwayat bukan daftar');
            }
            return {
                kunci_jenis: typeof body.kunci_jenis === 'string' ? body.kunci_jenis : null,
                versi: data.map((w, i) => parseRingkas(w, `data[${i}]`)),
            };
        },

        async halamanSel(workbookId, lembarId, barisDari, barisSampai) {
            const data = unwrapData(await kirimJson('GET', `/studio/workbook/${workbookId}/lembar/${lembarId}`, {
                query: { baris_dari: barisDari, baris_sampai: barisSampai },
            }));
            return parseHalaman(data);
        },

        async gambar(workbookId, sha) {
            const res = await kirim('GET', `/studio/workbook/${workbookId}/gambar/${encodeURIComponent(sha)}`, { biner: true });
            return res.blob();
        },

        async berkasAsli(workbookId) {
            const res = await kirim('GET', `/studio/workbook/${workbookId}/berkas`, { biner: true });
            const nama = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') ?? '')?.[1];
            return {
                bytes: new Uint8Array(await res.arrayBuffer()),
                nama: nama === undefined ? null : decodeURIComponent(nama),
                perluSandi: res.headers.get('X-Sidik-Perlu-Sandi') === '1',
            };
        },

        async berkasTerbuka(workbookId, sandi) {
            const res = await kirim('POST', `/studio/workbook/${workbookId}/berkas`, { json: { sandi }, biner: true });
            return new Uint8Array(await res.arrayBuffer());
        },

        async hitung(workbookId, edit, waktuAcuan) {
            const json: Record<string, unknown> = { edit };
            if (waktuAcuan !== undefined && waktuAcuan !== null) {
                json.waktu_acuan = waktuAcuan;
            }
            return parseHitung(unwrapData(await kirimJson('POST', `/studio/workbook/${workbookId}/hitung`, { json })));
        },

        async parameterMetode() {
            const data = unwrapData(await kirimJson('GET', '/studio/parameter-metode'));
            if (!Array.isArray(data)) {
                throw kontrakGalat('data bukan daftar');
            }
            return data.map((p, i) => parseParameterMetode(p, `data[${i}]`));
        },

        async catatPenetapan(kunci, isi) {
            const json: Record<string, unknown> = { nilai: isi.nilai, berlaku_mulai: isi.berlaku_mulai };
            if (isi.catatan !== undefined && isi.catatan !== null && isi.catatan.trim() !== '') {
                json.catatan = isi.catatan;
            }
            const body = await kirimJson('POST', `/studio/parameter-metode/${encodeURIComponent(kunci)}/penetapan`, { json });
            const penetapan = parsePenetapan(unwrapData(body), 'data');
            const pesan = isRec(body) && typeof body.message === 'string' ? body.message : '';
            return { pesan, penetapan };
        },

        async setujuiPenetapan(id, isi) {
            const body = await kirimJson('POST', `/studio/parameter-metode/penetapan/${encodeURIComponent(String(id))}/setujui`, {
                json: { keputusan_oleh: isi.keputusan_oleh, tanggal_keputusan: isi.tanggal_keputusan },
            });
            return hasilAksiPenetapan(body);
        },

        async tarikPenetapan(id, alasan) {
            const body = await kirimJson('POST', `/studio/parameter-metode/penetapan/${encodeURIComponent(String(id))}/tarik`, {
                json: { alasan },
            });
            return hasilAksiPenetapan(body);
        },

        async alat(query = {}) {
            const body = await kirimJson('GET', '/studio/equipments', {
                query: { search: query.search, page: query.page, per_page: query.per_page },
            });
            return parseHalamanAlat(body, query.page ?? 1);
        },

        async detailAlat(id) {
            return parseAlat(unwrapData(await kirimJson('GET', `/studio/equipments/${id}`)), 'data');
        },

        async tambahAlat(isi) {
            return parseAlat(unwrapData(await kirimJson('POST', '/studio/equipments', { json: isi })), 'data');
        },

        async ubahAlat(id, isi) {
            return parseAlat(unwrapData(await kirimJson('PATCH', `/studio/equipments/${id}`, { json: isi })), 'data');
        },

        async hapusAlat(id) {
            const body = await kirimJson('DELETE', `/studio/equipments/${id}`);
            return isRec(body) && typeof body.message === 'string' ? body.message : '';
        },

        async pengguna(query = {}) {
            const body = await kirimJson('GET', JALUR_AKUN.pengguna, { query: { status: query.status, search: query.search?.trim(), page: query.page, per_page: query.per_page } });
            return parseHalamanServer(body, query.page ?? 1, parsePenggunaLab);
        },

        async tambahPengguna(isi) {
            return parsePenggunaLab(unwrapData(await kirimJson('POST', JALUR_AKUN.pengguna, { json: isi })), 'data');
        },

        async ubahPengguna(id, isi) {
            return parsePenggunaLab(unwrapData(await kirimJson('PUT', JALUR_AKUN.penggunaSatu(id), { json: isi })), 'data');
        },

        async nonaktifkanPengguna(id) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.penggunaAksi(id, 'nonaktifkan')));
        },

        async aktifkanPengguna(id) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.penggunaAksi(id, 'aktifkan')));
        },

        async setujuiPengguna(id, role) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.penggunaAksi(id, 'setujui'), { json: { role } }));
        },

        async tolakPengguna(id) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.penggunaAksi(id, 'tolak')));
        },

        async resetSandiPengguna(id, sandi) {
            // The answer is read for its sentence only; whatever else it holds is dropped here.
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.penggunaAksi(id, 'resetSandi'), { json: { password: sandi } }));
        },

        async akunMenunggu(query = {}) {
            const body = await kirimJson('GET', JALUR_AKUN.akunMenunggu, {
                query: { q: query.q?.trim(), jenis: query.jenis, page: query.page, per_page: query.per_page },
            });
            return parseHalamanServer(body, query.page ?? 1, parseAkunMenunggu);
        },

        async setujuiAkunMenunggu(id, isi) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.akunMenungguAksi(id, 'setujui'), { json: isi }));
        },

        async tolakAkunMenunggu(id, alasan) {
            const json = alasan !== undefined && alasan.trim() !== '' ? { alasan: alasan.trim() } : undefined;
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.akunMenungguAksi(id, 'tolak'), { json }));
        },

        async pengajuanAkun(query = {}) {
            const body = await kirimJson('GET', JALUR_AKUN.pengajuanAkun, {
                query: { status: query.status, page: query.page, per_page: query.per_page },
            });
            return parseHalamanServer(body, query.page ?? 1, parsePengajuanAkun);
        },

        async setujuiPengajuanAkun(id, isi) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.pengajuanAkunAksi(id, 'setujui'), { json: isi }));
        },

        async tolakPengajuanAkun(id, alasan) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.pengajuanAkunAksi(id, 'tolak'), { json: { alasan: alasan.trim() } }));
        },

        async dataTabel(tabel, query = {}) {
            const body = await kirimJson('GET', JALUR_AKUN.dataTabel(tabel), { query: { page: query.page, per_halaman: query.per_page } });
            return parseHalamanServer(body, query.page ?? 1, parseBarisData);
        },

        async tambahData(tabel, isi, alasan) {
            return parseBarisData(unwrapData(await kirimJson('POST', JALUR_AKUN.dataTabel(tabel), { json: { ...isi, alasan } })), 'data');
        },

        async ubahData(tabel, id, isi, alasan) {
            return parseBarisData(unwrapData(await kirimJson('PATCH', JALUR_AKUN.dataBaris(tabel, id), { json: { ...isi, alasan } })), 'data');
        },

        async hapusData(tabel, id, alasan) {
            return pesanJawaban(await kirimJson('DELETE', JALUR_AKUN.dataBaris(tabel, id), { json: { alasan } }));
        },

        async pelanggan(query = {}) {
            const body = await kirimJson('GET', JALUR_AKUN.pelanggan, { query: { search: query.search?.trim(), page: query.page, per_page: query.per_page } });
            return parseHalamanServer(body, query.page ?? 1, parsePelanggan);
        },

        async tambahPelanggan(isi) {
            return parsePelanggan(unwrapData(await kirimJson('POST', JALUR_AKUN.pelanggan, { json: isi })), 'data');
        },

        async ubahPelanggan(id, isi) {
            return parsePelanggan(unwrapData(await kirimJson('PUT', JALUR_AKUN.pelangganSatu(id), { json: isi })), 'data');
        },

        async hapusPelanggan(id) {
            return pesanJawaban(await kirimJson('DELETE', JALUR_AKUN.pelangganSatu(id)));
        },

        async pulihkanPelanggan(id) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.pelangganPulihkan(id)));
        },

        async standar() {
            return parseHalamanServer(await kirimJson('GET', JALUR_AKUN.standar), 1, parseStandar);
        },

        async tambahStandar(isi) {
            return parseStandar(unwrapData(await kirimJson('POST', JALUR_AKUN.standar, { json: isi })), 'data');
        },

        async ubahStandar(id, isi) {
            return parseStandar(unwrapData(await kirimJson('PUT', JALUR_AKUN.standarSatu(id), { json: isi })), 'data');
        },

        async hapusStandar(id) {
            return pesanJawaban(await kirimJson('DELETE', JALUR_AKUN.standarSatu(id)));
        },

        async pulihkanStandar(id) {
            return pesanJawaban(await kirimJson('POST', JALUR_AKUN.standarPulihkan(id)));
        },

        async gantiStandar(id, isi, alasan) {
            const body = unwrapData(await kirimJson('POST', JALUR_AKUN.standarGanti(id), { json: { ...isi, alasan: alasan.trim() } }));
            if (!isRec(body)) {
                throw kontrakGalat('data bukan objek');
            }
            return {
                baru: parseStandar(body.baru, 'data.baru'),
                lama_id: reqNum(body, 'lama_id', 'data'),
                lama_dipensiunkan: body.lama_dipensiunkan === true,
                profil_dipindah: Array.isArray(body.profil_dipindah) ? body.profil_dipindah.filter((k): k is string => typeof k === 'string') : [],
            };
        },

        async kemampuan(query = {}) {
            const body = await kirimJson('GET', JALUR_AKUN.kemampuan, {
                query: { q: query.q?.trim(), kategori: query.kategori?.trim(), page: query.page, per_page: query.per_page },
            });
            return parseHalamanServer(body, query.page ?? 1, parseKemampuan);
        },

        async ubahKemampuan(id, isi) {
            const body = await kirimJson('PUT', JALUR_AKUN.kemampuanSatu(id), { json: isi });
            return {
                pesan: pesanJawaban(body),
                kemampuan: parseKemampuan(unwrapData(body), 'data'),
                dampak: isRec(body) ? parseDampakKemampuan(body.dampak) : null,
                alat_ikut_diganti: jumlahAlatIkutDiganti(body),
                peringatan: isRec(body) && typeof body.peringatan === 'string' && body.peringatan.trim() !== '' ? body.peringatan.trim() : null,
            };
        },

        async tambahKemampuan(isi) {
            return parseKemampuan(unwrapData(await kirimJson('POST', JALUR_AKUN.kemampuan, { json: isi })), 'data');
        },

        async hapusKemampuan(id, alasan, konfirmasiLampiran) {
            return pesanJawaban(await kirimJson('DELETE', JALUR_AKUN.kemampuanSatu(id), {
                json: konfirmasiLampiran ? { alasan, konfirmasi_lampiran: true } : { alasan },
            }));
        },

        async daftarFitur() {
            return parseDaftarFitur(unwrapData(await kirimJson('GET', JALUR_FITUR)), 'data');
        },

        async simpanFitur(isi) {
            return parseHasilSimpanFitur(await kirimJson('PUT', JALUR_FITUR, { json: isi }));
        },

        async daftarRumus() {
            const raw = unwrapData(await kirimJson('GET', JALUR_RUMUS));
            if (!Array.isArray(raw)) {
                throw kontrakGalat('daftar rumus bukan larik');
            }
            return raw.map((r, i) => parseRumus(r, `rumus[${i}]`));
        },

        async versiRumus(id) {
            const raw = unwrapData(await kirimJson('GET', `${JALUR_RUMUS}/${id}/versi`));
            if (!Array.isArray(raw)) {
                throw kontrakGalat('daftar versi rumus bukan larik');
            }
            return raw.map((r, i) => parseVersiRumus(r, `versi[${i}]`));
        },

        async buatVersiRumus(id, isi) {
            return parseVersiRumus(unwrapData(await kirimJson('POST', `${JALUR_RUMUS}/${id}/versi`, { json: { sumber: 'kode', ...isi } })), 'versi');
        },

        async simulasiVersiRumus(id) {
            return parseSimulasiRumus(unwrapData(await kirimJson('POST', `${JALUR_RUMUS}/versi/${id}/simulasi`)));
        },

        async setujuiVersiRumus(id, alasan) {
            return parseVersiRumus(unwrapData(await kirimJson('POST', `${JALUR_RUMUS}/versi/${id}/setujui`, { json: { alasan } })), 'versi');
        },

        async pulihkanVersiRumus(id, berlakuDari, alasan) {
            return parseVersiRumus(unwrapData(await kirimJson('POST', `${JALUR_RUMUS}/versi/${id}/pulihkan`, { json: { berlaku_dari: berlakuDari, alasan } })), 'versi');
        },

        async arsipkanVersiRumus(id, alasan) {
            return parseVersiRumus(unwrapData(await kirimJson('PATCH', `${JALUR_RUMUS}/versi/${id}`, { json: { status: 'arsip', alasan } })), 'versi');
        },

        async setelanStudio() {
            return parseSetelanStudio(unwrapData(await kirimJson('GET', JALUR_SETELAN)));
        },

        async simpanSetelanGemini(isi) {
            await kirimJson('PUT', `${JALUR_SETELAN}/gemini`, { json: isi });
        },

        async simpanSetelanVersi(aplikasi, versiMinimum, wajibUpdate, alasan) {
            await kirimJson('PUT', `${JALUR_SETELAN}/versi`, { json: { aplikasi, versi_minimum: versiMinimum, wajib_update: wajibUpdate, alasan } });
        },

        async simpanTeksNotifikasi(kategori, judul, isi, alasan) {
            await kirimJson('PUT', `${JALUR_SETELAN}/notifikasi`, { json: { kategori, judul, isi, alasan } });
        },

        async laporanUjiAlur() {
            return parseLaporanUjiAlur(unwrapData(await kirimJson('GET', JALUR_UJI_ALUR)));
        },

        async jalankanUjiAlur(isi) {
            return parseHasilUjiAlur(unwrapData(await kirimJson('POST', JALUR_UJI_ALUR, { json: isi, ulangiAman: true })));
        },

        async bersihkanUjiAlur() {
            return parseHasilBersihUjiAlur(unwrapData(await kirimJson('DELETE', JALUR_UJI_ALUR)));
        },

        async daftarFormulir() {
            return parseDaftarFormulir(unwrapData(await kirimJson('GET', JALUR_FORMULIR.daftar)));
        },

        async detailFormulir(dasar) {
            return parseDetailFormulir(unwrapData(await kirimJson('GET', JALUR_FORMULIR.detail(dasar))));
        },

        async versiFormulir(id) {
            return parseVersiFormulir(unwrapData(await kirimJson('GET', JALUR_FORMULIR.versi(id))));
        },

        async buatDrafFormulir(dasar, alasan) {
            return parseVersiFormulir(unwrapData(await kirimJson('POST', JALUR_FORMULIR.draf(dasar), { json: { alasan } })));
        },

        async revisiBaruFormulir(isi) {
            return parseVersiFormulir(unwrapData(await kirimJson('POST', JALUR_FORMULIR.revisiBaru, { json: isi })));
        },

        async suntingJalurFormulir(id, isi) {
            return parseVersiFormulir(unwrapData(await kirimJson('PUT', JALUR_FORMULIR.aksi(id, 'jalur'), { json: isi })));
        },

        async validasiFormulir(id) {
            const body = await kirimJson('POST', JALUR_FORMULIR.aksi(id, 'validasi'));
            if (!isRec(body)) {
                throw kontrakGalat('jawaban validasi bukan objek');
            }
            return { sah: body.sah === true, galat: strList(body.galat) };
        },

        async ajukanFormulir(id, alasan) {
            return parseVersiFormulir(unwrapData(await kirimJson('POST', JALUR_FORMULIR.aksi(id, 'ajukan'), { json: { alasan } })));
        },

        async simulasiFormulir(id) {
            return parseHasilSimulasiFormulir(unwrapData(await kirimJson('POST', JALUR_FORMULIR.aksi(id, 'simulasi'))));
        },

        async aktifkanFormulir(id, isi) {
            return parseVersiFormulir(unwrapData(await kirimJson('POST', JALUR_FORMULIR.aksi(id, 'aktifkan'), { json: isi })));
        },

        async tolakFormulir(id, alasan) {
            return parseVersiFormulir(unwrapData(await kirimJson('POST', JALUR_FORMULIR.aksi(id, 'tolak'), { json: { alasan } })));
        },

        async tarikFormulir(id, alasan) {
            return parseVersiFormulir(unwrapData(await kirimJson('POST', JALUR_FORMULIR.aksi(id, 'tarik'), { json: { alasan } })));
        },

        async riwayatFormulir(id) {
            return parseRiwayatFormulir(unwrapData(await kirimJson('GET', JALUR_FORMULIR.aksi(id, 'riwayat'))));
        },

        async daftarLembarKerja() {
            return parseDaftarLembarKerja(unwrapData(await kirimJson('GET', JALUR_LEMBAR_KERJA.daftar)));
        },

        async detailLembarKerja(profil) {
            return parseDetailLembarKerja(unwrapData(await kirimJson('GET', JALUR_LEMBAR_KERJA.detail(profil))));
        },

        async simpanLembarKerja(profil, perubahan, catatan) {
            const json: Record<string, unknown> = { perubahan };
            if (catatan !== undefined && catatan.trim() !== '') {
                json.catatan = catatan.trim();
            }
            return parseDetailLembarKerja(unwrapData(await kirimJson('PUT', JALUR_LEMBAR_KERJA.detail(profil), { json })));
        },

        async riwayatLembarKerja(profil) {
            return parseRiwayatLembarKerja(unwrapData(await kirimJson('GET', JALUR_LEMBAR_KERJA.riwayat(profil))));
        },

        async kembalikanLembarKerja(profil, versi) {
            return parseDetailLembarKerja(unwrapData(await kirimJson('POST', JALUR_LEMBAR_KERJA.kembalikan(profil), { json: { versi } })));
        },

        async unduhSertifikat(id) {
            const res = await kirim('GET', JALUR_SERTIFIKAT_UNDUH(id), { biner: true });
            return new Blob([await res.arrayBuffer()], { type: 'application/pdf' });
        },

        async sesi(query = {}) {
            const body = await kirimJson('GET', JALUR_SESI.daftar, {
                query: { q: query.q?.trim(), status: query.status, equipment_id: query.equipment_id, customer_id: query.customer_id, ringkas: 1, page: query.page, per_page: query.per_page },
            });
            return parseHalamanServer(body, query.page ?? 1, parseSesiRingkas);
        },

        async detailSesi(id) {
            return parseSesiDetail(unwrapData(await kirimJson('GET', JALUR_SESI.satu(id))), 'data');
        },

        async koreksiSesi(id, isi) {
            return parseSesiDetail(unwrapData(await kirimJson('PUT', JALUR_SESI.satu(id), { json: isi })), 'data');
        },

        async payloadSesi(id) {
            const pohon = await kirimJson('GET', JALUR_SESI.payload(id), { angkaTeks: true }) as NodeJson | undefined;
            const data = pohon instanceof Map ? pohon.get('data') : undefined;
            if (!(data instanceof Map)) {
                throw kontrakGalat('data payload bukan objek');
            }
            const jenis = data.get('jenis');
            const status = data.get('status');
            const payload = data.get('payload');
            if ((jenis !== 'pembacaan' && jenis !== 'autoclave') || typeof status !== 'string' || !(payload instanceof Map)) {
                throw kontrakGalat('data payload tidak lengkap');
            }
            return { jenis, status, payload };
        },

        async simpanPayloadSesi(id, payload, alasan) {
            const jsonMentah = `{"payload":${keTeksJson(payload)},"alasan":${JSON.stringify(alasan)}}`;
            return parseSesiDetail(unwrapData(await kirimJson('PUT', JALUR_SESI.payload(id), { jsonMentah })), 'data');
        },

        async setujuiSesi(id, isi) {
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.aksi(id, 'approve'), { json: isi }));
        },

        async detailSertifikat(id) {
            return parseSertifikatStudio(unwrapData(await kirimJson('GET', JALUR_SESI.sertifikat(id))), 'data');
        },

        async tarikSertifikat(id, alasan, sandi) {
            // The password is sent once and not kept; the answer is read for its sentence only.
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.sertifikatAksi(id, 'tarik'), { json: { alasan, password: sandi } }));
        },

        async batalkanSertifikat(id, alasan) {
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.sertifikatAksi(id, 'batalkan'), { json: { alasan } }));
        },

        async revisiSertifikat(id, perubahan, alasan) {
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.sertifikatAksi(id, 'revisi'), { json: { perubahan, alasan } }));
        },

        async terbitUlangSertifikat(id) {
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.sertifikatAksi(id, 'retry')));
        },

        async ubahNomorSertifikat(id, nomor, alasan) {
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.sertifikatAksi(id, 'nomor'), { json: { nomor, alasan } }));
        },

        async formEditSertifikat(id) {
            const d = unwrapData(await kirimJson('GET', JALUR_SESI.sertifikatAksi(id, 'edit')));
            if (!isRec(d) || typeof d.nomor !== 'string' || !isRec(d.tercetak)) {
                throw kontrakGalat('form edit sertifikat tidak lengkap');
            }
            const tercetak: Record<string, string | null> = {};
            for (const [k, v] of Object.entries(d.tercetak)) {
                tercetak[k] = typeof v === 'string' ? v : null;
            }
            return { nomor: d.nomor, bisa_diedit: d.bisa_diedit === true, tercetak, catatan: typeof d.catatan === 'string' ? d.catatan : null };
        },

        async suntingSertifikat(id, isian) {
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.sertifikatAksi(id, 'edit'), { json: isian }));
        },

        async cetakUlangSertifikat(id, alasan) {
            return pesanJawaban(await kirimJson('POST', JALUR_SESI.sertifikatAksi(id, 'cetak-ulang'), { json: { alasan } }));
        },

        async paketAcuan() {
            const data = unwrapData(await kirimJson('GET', JALUR_ACUAN.paket));
            if (!Array.isArray(data)) {
                throw kontrakGalat('data bukan daftar');
            }
            return data.map((p, i) => parsePaketAcuan(p, `data[${i}]`));
        },

        async detailPaketAcuan(kode) {
            return parsePaketAcuan(unwrapData(await kirimJson('GET', JALUR_ACUAN.paketSatu(kode))), 'data');
        },

        async versiPaketAcuan(kode) {
            const data = unwrapData(await kirimJson('GET', JALUR_ACUAN.paketVersi(kode)));
            if (!Array.isArray(data)) {
                throw kontrakGalat('data bukan daftar');
            }
            return data.map((v, i) => parseVersiAcuan(v, `data[${i}]`));
        },

        async isiVersiAcuan(id) {
            const pohon = await kirimJson('GET', JALUR_ACUAN.versi(id), { angkaTeks: true }) as NodeJson | undefined;
            const data = pohon instanceof Map ? pohon.get('data') : undefined;
            if (!(data instanceof Map)) {
                throw kontrakGalat('tidak ada pembungkus `data`');
            }
            const isi = data.get('isi');
            if (isi === undefined) {
                throw kontrakGalat('versi tanpa `isi`');
            }
            return parseVersiAcuan(kePolos(new Map([...data].filter(([k]) => k !== 'isi'))), 'data', isi);
        },

        async riwayatSelAcuan(id, lembar, kunci, kolom) {
            const pohon = await kirimJson('GET', JALUR_ACUAN.riwayatSel(id, lembar, kunci, kolom), { angkaTeks: true }) as NodeJson | undefined;
            return parseRiwayatSelAcuan(pohon instanceof Map ? pohon.get('data') : undefined);
        },

        async alurPaketAcuan(kode) {
            const data = unwrapData(await kirimJson('GET', JALUR_ALUR_ACUAN.paketAlur(kode)));
            if (!Array.isArray(data)) {
                throw kontrakGalat('data bukan daftar');
            }
            return data.map((v, i) => parseVersiAlurAcuan(v, `data[${i}]`));
        },

        async simulasiVersiAcuan(id) {
            return parseLaporanSimulasiAcuan(unwrapData(await kirimJson('GET', JALUR_ALUR_ACUAN.laporanSimulasi(id))), 'data');
        },

        async hashDrafAcuan(id) {
            const data = unwrapData(await kirimJson('GET', JALUR_ACUAN.hash(id)));
            if (!isRec(data)) {
                throw kontrakGalat('data hash bukan objek');
            }
            const hash = reqStr(data, 'isi_sha256', 'data');
            if (!/^[0-9a-f]{64}$/.test(hash)) {
                throw kontrakGalat('data.isi_sha256 bukan 64 heksadesimal');
            }
            return hash;
        },

        async buatDrafAcuan(kode, alasan) {
            const data = unwrapData(await kirimJson('POST', JALUR_ACUAN.buatDraf(kode), { json: { alasan } }));
            if (!isRec(data)) {
                throw kontrakGalat('data draf bukan objek');
            }
            return {
                versi_id: reqNum(data, 'versi_id', 'data'),
                nomor: optNum(data, 'nomor', 'data'),
                status: reqStr(data, 'status', 'data'),
                dasar_versi_id: optNum(data, 'dasar_versi_id', 'data'),
                isi_sha256: reqStr(data, 'isi_sha256', 'data'),
            };
        },

        async suntingSelAcuan(id, isi) {
            // The number in `isi.nilai` goes out as a JSON number, exactly as the contract asks.
            return parseHasilSuntingSel(unwrapData(await kirimJson('PUT', JALUR_ACUAN.suntingSel(id), { json: isi })));
        },

        async buangDrafAcuan(id, alasan) {
            await kirimJson('DELETE', JALUR_ACUAN.buangDraf(id), { json: { alasan } });
        },

        async ajukanVersiAcuan(id, alasan) {
            return pesanJawaban(await kirimJson('POST', JALUR_ALUR_ACUAN_TULIS.ajukan(id), { json: { alasan } }));
        },

        async jalankanSimulasiAcuan(id) {
            return pesanJawaban(await kirimJson('POST', JALUR_ALUR_ACUAN_TULIS.simulasi(id)));
        },

        async tolakVersiAcuan(id, alasan) {
            return pesanJawaban(await kirimJson('POST', JALUR_ALUR_ACUAN_TULIS.tolak(id), { json: { alasan } }));
        },

        async aktifkanVersiAcuan(id, isi) {
            const json: Record<string, unknown> = { berlaku_mulai: isi.berlaku_mulai, password: isi.password, pengakuan: isi.pengakuan };
            if (isi.catatan !== undefined && isi.catatan.trim() !== '') {
                json.catatan = isi.catatan.trim();
            }
            return pesanJawaban(await kirimJson('POST', JALUR_ALUR_ACUAN_TULIS.aktifkan(id), { json }));
        },

        async gantiSandi(isi) {
            return pesanJawaban(await kirimJson('POST', JALUR_PROFIL.gantiSandi, { json: isi }));
        },

        async organisasi() {
            return parseOrganisasi(unwrapData(await kirimJson('GET', JALUR_PROFIL.organisasi)));
        },

        async simpanOrganisasi(isi) {
            return parseOrganisasi(unwrapData(await kirimJson('PUT', JALUR_PROFIL.organisasi, { json: isi })));
        },

        async unggahLogoOrganisasi(berkas, namaBerkas) {
            const form = new FormData();
            form.append('logo', berkas, namaBerkas);
            await kirimJson('POST', JALUR_PROFIL.logoOrganisasi, { form });
        },

        async hapusLogoOrganisasi() {
            await kirimJson('DELETE', JALUR_PROFIL.logoOrganisasi);
        },

        async daftarAlatStandar() {
            const data = unwrapData(await kirimJson('GET', JALUR_ALAT_STANDAR.daftar));
            if (!Array.isArray(data)) {
                throw kontrakGalat('data alat-standar bukan daftar');
            }
            return data.map((x, i) => parseAlatStandarRingkas(x, `data[${i}]`));
        },

        async detailAlatStandar(kode) {
            return parseAlatStandarDetail(unwrapData(await kirimJson('GET', JALUR_ALAT_STANDAR.satu(kode))), 'data');
        },

        async aturStandarAlat(kode, isi) {
            return parseAlatStandarDetail(unwrapData(await kirimJson('PUT', JALUR_ALAT_STANDAR.standar(kode), { json: isi })), 'data');
        },

        async simulasiAcuan(id) {
            return parseRingkasanSimulasi(unwrapData(await kirimJson('POST', JALUR_SIMPAN_LANGSUNG.simulasi(id))), 'data');
        },

        async simpanLangsungAcuan(id, isi) {
            return parseHasilSimpanLangsung(unwrapData(await kirimJson('POST', JALUR_SIMPAN_LANGSUNG.simpan(id), { json: isi })));
        },

        async ringkasan() {
            const raw = unwrapData(await kirimJson('GET', '/studio/ringkasan'));
            if (!isRec(raw)) {
                throw kontrakGalat('ringkasan bukan objek');
            }
            const ctx = 'ringkasan';
            return {
                akunMenunggu: optNum(raw, 'akun_menunggu', ctx),
                pengajuanAkun: optNum(raw, 'pengajuan_akun', ctx),
                penetapanMenunggu: optNum(raw, 'penetapan_menunggu', ctx),
                pengguna: optNum(raw, 'pengguna', ctx),
                pelanggan: optNum(raw, 'pelanggan', ctx),
                alat: optNum(raw, 'alat', ctx),
                kemampuan: optNum(raw, 'kemampuan', ctx),
                sesiDisetujui: optNum(raw, 'sesi_disetujui', ctx),
                sesiMenungguApproval: optNum(raw, 'sesi_menunggu_approval', ctx),
            };
        },

        async bukaKunciMasterExcel(sandi) {
            await kirimJson('POST', '/studio/kunci-master-excel', { json: { sandi } });
        },

        async bukaBerkasTerkunci(berkas, namaBerkas, sandiBerkas) {
            const form = new FormData();
            form.append('berkas', berkas, namaBerkas);
            form.append('sandi_berkas', sandiBerkas);
            const res = await kirim('POST', '/studio/excel/buka-terkunci', { form, biner: true });
            return new Uint8Array(await res.arrayBuffer());
        },

        async impor(opsi) {
            const form = new FormData();
            form.append('berkas', opsi.berkas, opsi.namaBerkas);
            form.append('alasan', opsi.alasan);
            if (opsi.sandiBerkas !== undefined && opsi.sandiBerkas !== '') {
                form.append('sandi_berkas', opsi.sandiBerkas);
            }
            if (opsi.sandi !== undefined && opsi.sandi !== '') {
                form.append('sandi', opsi.sandi);
            }
            if (opsi.gantikan !== undefined) {
                form.append('gantikan', String(opsi.gantikan));
            }
            if (opsi.enkripsiUlang === true) {
                form.append('enkripsi_ulang', '1');
            }
            if (opsi.kunciJenis !== undefined && opsi.kunciJenis.trim() !== '') {
                form.append('kunci_jenis', opsi.kunciJenis.trim());
            }
            return parseImpor(unwrapData(await kirimJson('POST', '/studio/workbook/impor', { form })));
        },
    };
}
