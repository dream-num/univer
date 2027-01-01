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

import type { NilaiSel, NodeJson } from './angka-teks';

/**
 * Wire types of the Sidik Studio API. The source of truth is the API code on origin/main
 * (`routes/api.php` studio group, `WorkbookController`, `WorkbookMasterResource`,
 * `WorkbookMasterLembarResource`, `HitungWorkbook`, `ImporWorkbook`), not the older fixtures.
 */

export interface IPenggunaStudio {
    id: number;
    nama: string;
    email: string | null;
    /** Employee ID (`employee_id`). The login accepts it in place of the email. */
    idPegawai: string | null;
}

export interface IHasilLogin {
    token: string;
    user: IPenggunaStudio;
}

export interface IIzinStudio {
    role: string;
    boleh: string[];
    batasan: Record<string, string>;
}

export interface ISesiStudio {
    user: IPenggunaStudio;
    izin: IIzinStudio;
}

/** One master workbook in the list (and the base of the detail). */
export interface IWorkbookRingkas {
    id: number;
    nama: string;
    kode_profil: string | null;
    keluarga: string | null;
    /** `xlsm`, `xlsx` or `csv`. Kept as text so an unknown source never breaks the list. */
    sumber: string;
    sha256: string;
    ukuran: number;
    jumlah_lembar: number;
    berkas_asli_tersimpan: boolean;
    berkas_asli_terenkripsi: boolean | null;
    ada_versi_xlsm: boolean;
    versi_xlsm_id: number | null;
    kunci_jenis: string | null;
    aktif: boolean | null;
    /** The main workbook of its tool kind (one per `grup`). The others of the same `grup` are "versi lain". */
    utama: boolean;
    /** The tool kind (`micrometer`, `timbangan`, ...). One main workbook per kind. */
    grup: string;
    /** `aktif` or `riwayat`. */
    status: string;
    versi: number | null;
    digantikan_oleh_id: number | null;
    jumlah_riwayat: number;
    diimpor_pada: string | null;
}

export interface IGambarLembar {
    id: string;
    dari: { kolom: number; baris: number; dx: number; dy: number };
    lebar: number;
    tinggi: number;
    jenis: string;
    ekstensi?: string;
}

/** Layout of one sheet. The two maps arrive as JSON objects (`{}` when empty). */
export interface ITataLetak {
    merge: string[];
    lebar_kolom: Record<string, number>;
    tinggi_baris: Record<string, number>;
    kolom_tersembunyi: string[];
    baris_tersembunyi: number[];
    lebar_kolom_bawaan: number | null;
    tinggi_baris_bawaan: number | null;
    lebar_perkiraan: boolean;
    freeze: string | null;
    garis_kisi: boolean;
    zoom: number | null;
    jumlah_komentar: number;
    gambar: IGambarLembar[];
    dilindungi: boolean;
    sel_tidak_terkunci: string[];
}

export interface ILembarMeta {
    id: number;
    urutan: number;
    nama: string;
    /** `tidak`, `hidden` or `veryHidden`. */
    tersembunyi: string;
    dikecualikan: boolean;
    alasan_dikecualikan: string | null;
    tautan_tabel: string | null;
    jumlah_baris: number;
    jumlah_kolom: number;
    jumlah_sel: number;
    jumlah_rumus: number;
    tata_letak: ITataLetak;
}

export interface IWorkbookDetail extends IWorkbookRingkas {
    catatan: string | null;
    boleh_edit_sel_terkunci: boolean;
    lembar: ILembarMeta[];
}

export interface IRiwayatWorkbook {
    kunci_jenis: string | null;
    versi: IWorkbookRingkas[];
}

/** Canonical cell: `a` A1 address, `b` row and `k` column (1-based), `t` type, `n` number, `s` shown text, `r` formula, `f` number format, `g` style. */
export interface ISelKanonik {
    a: string;
    b: number;
    k: number;
    t: string;
    n: number | null;
    s: string | null;
    r: string | null;
    f: string | null;
    g: Record<string, unknown> | null;
}

export interface IHalamanSel {
    sel: ISelKanonik[];
    baris_dari: number;
    baris_sampai: number;
    jumlah_baris: number;
}

export interface IEditSel {
    lembar_id: number;
    a: string;
    /** `null` or `''` clears the cell. */
    isi: string | null;
}

export interface IHitungGalat {
    lembar_id: number;
    a: string;
    pesan: string;
}

export interface IHasilHitung {
    lembar: Array<{ lembar_id: number; sel: Array<Record<string, unknown>> }>;
    jumlah_dihitung: number;
    durasi_ms: number;
    galat: IHitungGalat[];
}

/** Import summary. Only the fields the UI reads are typed; the rest is passed through. */
export interface IRingkasanImpor {
    /** For example `baru`, `sudah_ada`, `diganti`. Kept as text: the server owns this vocabulary. */
    status: string;
    id: number | null;
    nama: string;
    sumber: string;
    sha256: string;
    kode_profil: string | null;
    keluarga: string | null;
    kunci_jenis: string;
    versi: number | null;
    status_jenis: string | null;
    menggantikan: number | null;
    peta_sel: string | null;
    lembar: number;
    sel: number;
    rumus: number;
    dikecualikan: number;
}

/** The original file of a master, as `GET /studio/workbook/{id}/berkas` sends it. */
export interface IBerkasAsli {
    bytes: Uint8Array;
    nama: string | null;
    /** The file is password protected (header `X-Sidik-Perlu-Sandi: 1`). */
    perluSandi: boolean;
}

export interface IOpsiImpor {
    berkas: Blob;
    /** Original file name; the server derives the workbook name and type from it. */
    namaBerkas: string;
    /** Required by the server (at least 5 letters); it lands in the audit trail. */
    alasan: string;
    /** Workbook password, only for an encrypted .xlsm. Never stored. */
    sandi?: string;
    /** Password of an encrypted file the user opens or imports (`sandi_berkas`). Memory only, for this one request. */
    sandiBerkas?: string;
    /** Id of the active master this import replaces. */
    gantikan?: number;
    kunciJenis?: string;
    /** The upload is plain bytes of a master that must stay encrypted: the server encrypts it with `sandi` again. */
    enkripsiUlang?: boolean;
}

/** `GET /studio/ringkasan`: the nine counts of Beranda in one call. A count the server could not read is `null`. */
export interface IRingkasanStudio {
    akunMenunggu: number | null;
    pengajuanAkun: number | null;
    penetapanMenunggu: number | null;
    pengguna: number | null;
    pelanggan: number | null;
    alat: number | null;
    kemampuan: number | null;
    sesiDisetujui: number | null;
    sesiMenungguApproval: number | null;
}

export interface IFilterDaftar {
    cari?: string;
    kodeProfil?: string;
}

/** One choice of a method parameter (`pilihan[]` of `GET /studio/parameter-metode`). */
export interface IPilihanParameter {
    kode: string;
    label: string;
    keterangan: string;
    setara_master: string;
    bukti_singkat: string;
}

/** One decision recorded for a method parameter. `id` is null for an old entry that lives in the registry file. */
export interface IPenetapanParameter {
    id: number | null;
    nomor: number;
    nilai: string;
    /** `Y-m-d`. */
    berlaku_mulai: string;
    dicatat_pada: string | null;
    /** `menunggu_tm`, `disetujui` or `ditarik`. Kept as text: the server owns this vocabulary. */
    status: string;
    keputusan_oleh: string | null;
    tanggal_keputusan: string | null;
    catatan: string | null;
    /** Account that recorded it (first entry of the trail, `dari_status` null). Null for an old entry of the registry file. */
    pengaju: string | null;
    /** `db` (recorded from Studio) or `berkas` (history in the registry file). */
    sumber: string;
}

/** One method parameter of the registry with all its decisions (`GET /studio/parameter-metode`). */
export interface IParameterMetode {
    kunci: string;
    alat: string;
    nama: string;
    keterangan: string;
    /** `hitung` (moves a result) or `cetak` (only a date on the certificate). */
    lingkup: string;
    butir_tm: string[];
    dampak: string;
    pilihan: IPilihanParameter[];
    bawaan: string;
    aktif_sekarang: string;
    penetapan: IPenetapanParameter[];
}

/** Body of `POST /studio/parameter-metode/{kunci}/penetapan`. */
export interface ICatatPenetapan {
    nilai: string;
    /** `Y-m-d`; the server decides whether the date is allowed. */
    berlaku_mulai: string;
    catatan?: string | null;
}

/** Body of `POST /studio/parameter-metode/penetapan/{id}/setujui`. `keputusan_oleh` is the TM who decided, not the Studio account. */
export interface ISetujuiPenetapan {
    keputusan_oleh: string;
    /** `Y-m-d`; the server refuses a date after its own date. */
    tanggal_keputusan: string;
}

/** The answer of an approve or a withdraw: the sentence of the server, its warning (withdraw only) and the new row. */
export interface IHasilAksiPenetapan {
    pesan: string;
    peringatan: string | null;
    penetapan: IPenetapanParameter;
}

export interface IHasilCatatPenetapan {
    /** The sentence the server sent with the 201. */
    pesan: string;
    penetapan: IPenetapanParameter;
}

// ---------- Alat (equipment master, `/studio/equipments`) ----------

/** A number the server may send as a JSON number or as a numeric string; shown as text, never calculated. */
export type NilaiAngka = number | string | null;

export interface IPelangganAlat {
    id: number | null;
    nama: string | null;
    alamat: string | null;
}

/** One equipment as the server answers it. `catatan` is write-only: the server does not send it back. */
export interface IAlat {
    id: number;
    nama_alat: string;
    serial_number: string;
    /** Category CODE. */
    kategori: string | null;
    merk: string | null;
    pelanggan: IPelangganAlat | null;
    /** `Y-m-d` (the server may add a time part). */
    tanggal_kalibrasi_terakhir: string | null;
    tanggal_jatuh_tempo: string | null;
    /** `aktif`, `nonaktif` or `overdue` (the last one is worked out by the server). */
    status: string | null;
    model: string | null;
    no_identifikasi: string | null;
    range_min: NilaiAngka;
    range_max: NilaiAngka;
    satuan: string | null;
    rentang_ukur: string | null;
    resolusi: NilaiAngka;
    /** List of `{ titik | maks, resolusi, satuan }`. Kept as the server sent it. */
    resolusi_rentang: unknown[] | null;
    toleransi: NilaiAngka;
    lokasi: string | null;
    nama_alat_kemampuan: string | null;
}

/** Query of `GET /studio/equipments`. Only what Studio uses. */
export interface IQueryAlat {
    search?: string;
    page?: number;
    per_page?: number;
}

/** One page of a list. `meta` is read leniently: the contract names `meta` and `links` but not their keys. */
export interface IHalamanServer<T> {
    data: T[];
    halaman: number;
    terakhir: number | null;
    total: number | null;
    perHalaman: number | null;
    adaBerikut: boolean;
}

/** One page of the equipment list. */
export type IHalamanAlat = IHalamanServer<IAlat>;

/** Body of `POST` and `PATCH /studio/equipments`. `null` clears a nullable column; unsent columns are not touched. */
export interface IIsiAlat {
    nama_alat?: string;
    serial_number?: string;
    kategori?: string;
    pelanggan_id?: number | string;
    nama_alat_kemampuan?: string | null;
    merk?: string | null;
    model?: string | null;
    no_identifikasi?: string | null;
    satuan?: string | null;
    lokasi?: string | null;
    range_min?: NilaiAngka;
    range_max?: NilaiAngka;
    resolusi?: NilaiAngka;
    resolusi_rentang?: unknown[];
    toleransi?: NilaiAngka;
    tanggal_kalibrasi_terakhir?: string | null;
    tanggal_jatuh_tempo?: string | null;
    status?: string;
    catatan?: string | null;
}

// ---------- Pengguna, akun menunggu, pelanggan (paths in `jalur.ts`) ----------

/** One lab account as `UserResource` answers it. `status` is `aktif`, `pending` or `nonaktif`; `role` is kept as text. */
export interface IPengguna {
    id: number;
    nama: string;
    email: string | null;
    employee_id: string | null;
    kode_teknisi: string | null;
    role: string;
    status: string;
    department: string | null;
}

export interface IQueryPengguna {
    /** `aktif`, `pending` or `nonaktif`. */
    status?: string;
    /** Free text; the server matches name, email and employee ID (`search` of `GET /studio/users`). */
    search?: string;
    page?: number;
    per_page?: number;
}

/** Body of `POST` and `PUT /studio/users`. Only the columns that change are sent on an update. */
export interface IIsiPengguna {
    nama?: string;
    email?: string;
    employee_id?: string;
    department?: string | null;
    role?: string;
    /** Create only. Never kept, never logged. */
    password?: string;
}

/** One self-registered account that waits for a decision (`GET /studio/akun-menunggu`). */
export interface IAkunMenunggu {
    id: number;
    name: string;
    email: string | null;
    /** `pelanggan` or `lab`. Kept as text: the server owns this vocabulary. */
    jenis: string;
    employee_id: string | null;
    departemen: string | null;
    created_at: string | null;
    role: string | null;
    lewat_google: boolean;
}

export interface IQueryAkunMenunggu {
    q?: string;
    /** `pelanggan` or `lab`. */
    jenis?: string;
    page?: number;
    per_page?: number;
}

/** Body of `POST /studio/akun-menunggu/{id}/setujui`: a customer account needs `customer_id`, a lab account needs `role`. */
export interface IIsiSetujuiAkun {
    customer_id?: number;
    role?: string;
}

/** A customer the server suggests for a claimed company name (`saran_pelanggan` of a request). */
export interface ISaranPelanggan {
    id: number;
    nama: string;
    alamat: string | null;
    sama_persis: boolean;
}

/** One request of the old customer-account flow, as `PengajuanAkunResource` answers it. */
export interface IPengajuanAkun {
    id: number;
    /** `menunggu`, `disetujui` or `ditolak`. Kept as text: the server owns this vocabulary. */
    status: string;
    diajukan_pada: string | null;
    nama_perusahaan: string | null;
    alamat_perusahaan: string | null;
    jabatan: string | null;
    pemohon: { id: number; nama: string; email: string | null; telepon: string | null; status: string | null } | null;
    /** Null while the request waits. */
    keputusan: { oleh: string | null; pada: string | null; alasan_tolak: string | null; customer_id: number | null } | null;
    saran_pelanggan: ISaranPelanggan[];
}

export interface IQueryPengajuanAkun {
    /** `menunggu` (the server default), `disetujui` or `ditolak`. */
    status?: string;
    page?: number;
    /** The server reads no `per_page` here (fixed 20 a page); it is sent anyway and ignored. */
    per_page?: number;
}

/** Body of `POST /studio/admin/pengajuan-akun/{id}/setujui`: exactly one of the two. */
export interface IIsiSetujuiPengajuan {
    customer_id?: number;
    pelanggan_baru?: {
        nama: string;
        alamat?: string;
        contact_person?: string;
        telepon?: string;
        email?: string;
    };
}

/** One customer company as `CustomerResource` answers it. */
export interface IPelanggan {
    id: number;
    nama: string;
    alamat: string | null;
    contact_person: string | null;
    telepon: string | null;
    email: string | null;
    jumlah_alat: number | null;
}

export interface IQueryPelanggan {
    search?: string;
    page?: number;
    per_page?: number;
}

/** Body of `POST` and `PATCH /studio/customers`. `null` clears a nullable column. */
export interface IIsiPelanggan {
    nama?: string;
    alamat?: string | null;
    contact_person?: string | null;
    telepon?: string | null;
    email?: string | null;
}

/** One calibration capability (CMC row) as `StudioKemampuanController` answers it. Numbers stay TEXT: no rounding on the way. */
export interface IKemampuan {
    id: number;
    kategori_kode: string | null;
    kategori_nama: string | null;
    nama_alat: string;
    parameter: string | null;
    range_min: string | null;
    range_max: string | null;
    range_note: string | null;
    satuan: string | null;
    ketidakpastian_terbaik: string | null;
    satuan_ketidakpastian: string | null;
    faktor_cakupan: string | null;
    metode: string | null;
    keterangan: string | null;
    sumber: string | null;
    tanpa_cmc: boolean;
    dari_akreditasi: boolean;
    /** Where the CMC floor of this tool is read from. Absent when the server is older than the field. */
    sumber_cmc?: SumberCmc;
    /** Code of the Data Acuan package when `sumber_cmc` is `acuan`. */
    paket_acuan?: string | null;
}

/** `kemampuan`: the CMC table (this screen). `acuan`: Data Acuan, so a change here does not count. `tidak_ada`: no CMC floor. */
export type SumberCmc = 'kemampuan' | 'acuan' | 'tidak_ada';

export interface IQueryKemampuan {
    q?: string;
    kategori?: string;
    page?: number;
    per_page?: number;
}

/** Body of `PUT /studio/kemampuan/{id}`: only the changed columns, plus the reason the server writes to the audit trail. */
export interface IIsiKemampuan {
    alasan: string;
    konfirmasi_lampiran?: boolean;
    /** Identity of the row. A new `nama_alat` renames the equipment of the lab that used the old name, in one transaction. */
    kategori_kode?: string;
    nama_alat?: string;
    parameter?: string | null;
    ketidakpastian_terbaik?: number;
    faktor_cakupan?: number;
    satuan_ketidakpastian?: string;
    satuan?: string | null;
    range_min?: number | null;
    range_max?: number | null;
    range_note?: string | null;
    metode?: string | null;
    keterangan?: string | null;
}

/** Body of `POST /studio/kemampuan`: a new capability row. Numbers go out as JSON numbers. */
export interface IIsiTambahKemampuan {
    kategori_kode: string;
    nama_alat: string;
    alasan: string;
    parameter?: string;
    satuan?: string;
    keterangan?: string;
    range_min?: number;
    range_max?: number;
    range_note?: string;
    ketidakpastian_terbaik?: number;
    satuan_ketidakpastian?: string;
    faktor_cakupan?: number;
    metode?: string;
}

/** Counts of sessions not yet approved that use the capability (their numbers are NOT recomputed by an edit). */
export interface IDampakKemampuan {
    sesi_belum_disetujui: number;
    per_status: Record<string, number>;
}

export interface IHasilUbahKemampuan {
    pesan: string;
    kemampuan: IKemampuan;
    dampak: IDampakKemampuan | null;
    /** How many equipment of the lab were renamed with a new `nama_alat` (0 when the name did not change). */
    alat_ikut_diganti: number;
    /** Short sentence of the server when the saved number is not read by the calculation (null when it is). */
    peringatan?: string | null;
}

/** One reference standard of the lab as `StandardResource` answers it. Numbers stay TEXT: no rounding on the way. */
export interface IStandar {
    id: number;
    nama: string;
    merk: string | null;
    model: string | null;
    serial_number: string | null;
    no_sertifikat: string | null;
    tertelusur_ke: string | null;
    berlaku_sampai: string | null;
    masih_berlaku: boolean;
    status_kalibrasi: string | null;
    hari_menuju_kadaluarsa: number | null;
    ketidakpastian: string | null;
    satuan_ketidakpastian: string | null;
    faktor_cakupan: string | null;
    drift: string | null;
    /** True when the standard carries the three coefficients of a buffer temperature curve. They are not edited here. */
    punya_kurva_suhu: boolean;
}

/** Body of `POST` and `PUT /studio/standards`. `null` clears a nullable column; the coefficient blocks are not part of it. */
export interface IIsiStandar {
    nama?: string;
    merk?: string | null;
    model?: string | null;
    serial_number?: string | null;
    no_sertifikat?: string | null;
    tertelusur_ke?: string | null;
    berlaku_sampai?: string | null;
    ketidakpastian?: number | null;
    satuan_ketidakpastian?: string | null;
    faktor_cakupan?: number;
    drift?: number | null;
}

/** Answer of `POST /studio/standards/{id}/ganti`. */
export interface IHasilGantiStandar {
    baru: IStandar;
    lama_id: number;
    lama_dipensiunkan: boolean;
    /** Codes of the instruments whose standard list moved from the old standard to the new one. */
    profil_dipindah: string[];
}

// ---------- Data Acuan (reference data: packages, versions, cells) ----------

/** The short form of a version the server puts in lists and histories. */
export interface IVersiAcuanRingkas {
    id: number;
    nomor: number;
    status: string;
    berlaku_mulai: string | null;
    berlaku_sampai: string | null;
    sha256: string | null;
}

export interface IKolomAcuan {
    kode: string;
    label: string;
    /** `desimal`, `desimal_opsional`, `desimal_kosong`, `bulat`, `teks`, `teks_kosong`, `tanggal`, `boolean`, `angka_atau_teks`, `daftar_angka`, `daftar_teks`. */
    tipe: string;
    satuan: string | null;
    asal: string | null;
    perlu_konfirmasi: boolean;
}

export interface ILembarAcuan {
    kode: string;
    label: string;
    /** Where the sheet sits in the file of the package: segments split by `/`, `*` for each element. */
    jalur: string;
    /** `objek` (one row), `baris` (keys of a map are the rows) or `daftar` (a list is the rows). */
    jenis: string;
    /** Code of the column that names a row. That column cannot be edited. */
    kunci: string | null;
    boleh_tambah_baris: boolean;
    kolom: IKolomAcuan[];
}

export interface ISkemaAcuan {
    skema_versi: string | null;
    lembar: ILembarAcuan[];
}

/** A package of reference data. `skema` is only in the answer of one package. */
export interface IPaketAcuan {
    kode: string;
    nama: string;
    skema_versi: string | null;
    diimpor: boolean;
    versi_aktif: IVersiAcuanRingkas | null;
    versi_terjadwal: IVersiAcuanRingkas[];
    jumlah_draf: number;
    jumlah_diajukan: number;
    skema: ISkemaAcuan | null;
}

export interface IVersiAcuan {
    id: number;
    paket: string | null;
    jenis: string;
    nomor: number;
    status: string;
    skema_versi: string | null;
    dasar_versi_id: number | null;
    berlaku_mulai: string | null;
    berlaku_sampai: string | null;
    /** Null while the version is a draft. */
    isi_sha256: string | null;
    alasan: string | null;
    /** The file of the package with every number as text. Only the answer of one version has it. */
    isi: NodeJson | null;
}

export interface ISuntinganSel {
    id: number;
    nomor_versi: number | null;
    nilai_lama: string | null;
    nilai_baru: string | null;
    sumber: string | null;
    alasan: string | null;
    pengguna: string | null;
    created_at: string | null;
}

export interface IRiwayatSelAcuan {
    versi: IVersiAcuanRingkas | null;
    ada: boolean;
    nilai: NilaiSel;
    riwayat: Array<{ versi: IVersiAcuanRingkas | null; ada: boolean; nilai: NilaiSel }>;
    suntingan: ISuntinganSel[];
}

export interface IHasilBuatDraf {
    versi_id: number;
    nomor: number | null;
    status: string;
    dasar_versi_id: number | null;
    isi_sha256: string;
}

/** A JSON value of a cell as it is sent: a number is sent as a number, never as text. */
export type NilaiKirimSel = number | string | boolean | null;

/** Body of `PUT /studio/data-acuan/versi/{id}/sel`: one cell, one reason, the hash the screen last saw. */
export interface IIsiSuntingSel {
    lembar: string;
    kunci_baris: string | null;
    kolom: string;
    nilai: NilaiKirimSel;
    alasan: string;
    base_isi_sha256: string;
    konfirmasi_kolom: boolean;
}

export interface IHasilSuntingSel {
    versi_id: number;
    /** The hash of the draft after this edit; the next edit sends it as `base_isi_sha256`. */
    isi_sha256: string;
    lembar: string;
    kunci_baris: string;
    kolom: string;
}

// ---------- Data Acuan version flow (read side: queue and simulation) ----------

/**
 * Summary of the last simulation of a version (`simulasi` of `GET /data-acuan/paket/{kode}/alur`). `status` is
 * `belum_ada`, `terbaru`, `kedaluwarsa` or `gagal`; kept as text because the server owns the words.
 * `ringkasan` is the server's counters object as it came (`sesi_total`, `sesi_berubah`, ...), read with `angkaRingkasan`.
 */
export interface IRingkasanSimulasiAcuan {
    status: string;
    id: number | null;
    dijalankan_oleh: string | null;
    selesai: string | null;
    ringkasan: Record<string, unknown> | null;
    /** Items the approver must acknowledge before activating (`terbit_cetak_berubah`, `sesi_gagal`, ...). */
    wajib_diakui: string[];
}

export interface ILogAlurAcuan {
    aksi: string;
    status_dari: string | null;
    status_ke: string | null;
    alasan: string | null;
    pada: string | null;
}

/** One version of a package in the flow list (`GET /data-acuan/paket/{kode}/alur`). */
export interface IVersiAlurAcuan {
    id: number;
    paket: string | null;
    nomor: number;
    status: string;
    berlaku_mulai: string | null;
    alasan: string | null;
    dibuat_oleh: string | null;
    diajukan_oleh: string | null;
    diajukan_pada: string | null;
    simulasi: IRingkasanSimulasiAcuan;
    log: ILogAlurAcuan[];
}

/** One calibration session in a simulation report: whether the new version would change its numbers. */
export interface ISesiSimulasiAcuan {
    sesi_id: number;
    nomor_sesi: string | null;
    status_sesi: string | null;
    tanggal_kalibrasi: string | null;
    sudah_terbit: boolean;
    nomor_sertifikat_terbit: string[];
    berubah: boolean;
    cetak_berubah: boolean;
    vonis_berubah: boolean;
    /** How many points differ and how many printed lines differ. Only counted here, never recalculated. */
    jumlah_selisih: number;
    jumlah_cetak: number;
    galat: string | null;
}

/** `GET /data-acuan/versi/{id}/simulasi`: the summary plus the sessions of the last report. */
export interface ILaporanSimulasiAcuan extends IRingkasanSimulasiAcuan {
    sesi: ISesiSimulasiAcuan[];
}

/** Body of `POST /studio/data-acuan/versi/{id}/aktifkan`. `pengakuan` maps each item the simulation lists to the approver's reason. */
export interface IIsiAktifkanAcuan {
    berlaku_mulai: string;
    password: string;
    pengakuan: Record<string, string>;
    catatan?: string;
}

/** Body of `POST /studio/me/ganti-sandi`. */
export interface IIsiGantiSandi {
    sandi_lama: string;
    sandi: string;
    sandi_confirmation: string;
}

/** The organisation of the lab as `GET /studio/organisasi` answers it (the fields the Studio edits). */
export interface IOrganisasi {
    nama: string;
    alamat: string | null;
    telepon: string | null;
    email: string | null;
    no_akreditasi: string | null;
    standar_akreditasi: string | null;
    akreditasi_mulai: string | null;
    akreditasi_berakhir: string | null;
    akreditasi_masih_berlaku: boolean | null;
    /** Address of the logo the lab uploaded, or null when there is none. */
    logo_url: string | null;
    /** The certificate settings the lab has set. A key that was never set is absent (the server default applies). */
    settings: Record<string, string | number | boolean>;
}

/** A value of one certificate setting in a PUT: `null` drops the key (the server default applies again). */
export type NilaiSettingOrganisasi = string | number | boolean | null;

/** Body of `PUT /studio/organisasi`: a partial update; only the keys sent change. `settings` is a patch per key. */
export type IIsiOrganisasi = Partial<Pick<IOrganisasi, 'nama' | 'alamat' | 'telepon' | 'email' | 'no_akreditasi' | 'standar_akreditasi' | 'akreditasi_mulai' | 'akreditasi_berakhir'>> & {
    settings?: Record<string, NilaiSettingOrganisasi>;
};

/** One feature switch of the lab as `GET /studio/fitur` answers it. Core features are never in this list. */
export interface IFiturSaklar {
    kode: string;
    label: string;
    deskripsi: string;
    /** True when the feature is ON for every user of this lab. */
    aktif: boolean;
}

export interface IDaftarFitur {
    fitur: IFiturSaklar[];
    /** Codes of the features that are OFF, as the server holds them. */
    fitur_nonaktif: string[];
}

/** Body of `PUT /studio/fitur`: the WHOLE list of features that are off (it replaces the list), plus a reason of 5 to 400 characters. */
export interface IIsiFitur {
    fitur_nonaktif: string[];
    alasan: string;
}

export interface IHasilSimpanFitur {
    pesan: string;
    dimatikan: string[];
    dinyalakan: string[];
    daftar: IDaftarFitur;
}

// ---------- Standar & acuan per alat ----------

/** One instrument in `GET /studio/alat-standar`. `sumber` is `bawaan` (the default list) or `tabel` (the lab's own links). */
export interface IAlatStandarRingkas {
    kode: string;
    nama: string;
    kode_paket_acuan: string | null;
    sumber: string;
    jumlah_standar: number;
}

/** One standard linked to an instrument, with the identity the certificate prints. */
export interface IStandarTertaut {
    standard_id: number;
    nama: string;
    merk: string | null;
    model: string | null;
    serial_number: string | null;
    no_sertifikat: string | null;
    tertelusur_ke: string | null;
    berlaku_sampai: string | null;
    masih_berlaku: boolean;
    label: string | null;
    label_cetak: string | null;
    urutan: number;
    dihapus: boolean;
}

/** `GET /studio/alat-standar/{kode}`. */
export interface IAlatStandarDetail {
    kode: string;
    nama: string;
    kode_paket_acuan: string | null;
    paket_acuan: { id: number; versi_aktif_id: number | null; nomor_versi_aktif: number | null } | null;
    sumber: string;
    standar: IStandarTertaut[];
    /** Rows of the default list that match no standard of the lab (count, plus the names when the server sends them). */
    baris_tidak_terdaftar: { jumlah: number; daftar: string[] };
}

/** Body of `PUT /studio/alat-standar/{kode}/standar`. An empty list returns the instrument to its default list. */
export interface IIsiAlatStandar {
    standar: Array<{ standard_id: number; label_cetak?: string | null; urutan?: number }>;
    alasan: string;
}

/** Body of `POST /studio/data-acuan/versi/{id}/simpan-langsung`. */
export interface IIsiSimpanLangsung {
    /** Info only (15 Dec 2026): optional, never blocks. */
    simulasi_id?: number;
    alasan: string;
    pengakuan?: Record<string, string>;
}

export interface IHasilSimpanLangsung {
    versi_id: number;
    paket: string | null;
    nomor: number | null;
    status: string;
    berlaku_mulai: string | null;
    simulasi_id: number | null;
    jalur: string | null;
}

// ---------- Uji alur (full flow test per profile) ----------

/** Result of one profile: the step where it stopped (`ok` = all passed) and the outcome. */
export interface IBarisUjiAlur {
    profil: string;
    nama: string;
    langkah: string;
    hasil: string;
    pesan: string | null;
    sesi_id: number | null;
    sertifikat_id: number | null;
}

export interface IRingkasanUjiAlur {
    total: number;
    ok: number;
    gagal: number;
    belum: number;
}

/** `GET /studio/uji/alur`. */
export interface ILaporanUjiAlur {
    ringkasan: IRingkasanUjiAlur;
    laporan: IBarisUjiAlur[];
}

/** Body of `POST /studio/uji/alur`; every field is optional. */
export interface IIsiUjiAlur {
    potongan?: number;
    profil?: string;
    ulangi_gagal?: boolean;
}

/** `data` of `POST /studio/uji/alur`: one call handles one profile. */
export interface IHasilUjiAlur {
    selesai: boolean;
    diproses: number;
    sisa: number;
    butuh_akun_kedua: boolean;
    laporan: IBarisUjiAlur[];
    ringkasan: IRingkasanUjiAlur | null;
}

/** `data` of `DELETE /studio/uji/alur`. */
export interface IHasilBersihUjiAlur {
    dihapus: Record<string, number>;
    dilewati: string[];
}

// ---------- Formulir (worksheet form revisions) ----------

/** One version of a worksheet form without its content. */
export interface IVersiFormulirRingkas {
    id: number;
    nomor: number;
    status: string;
    isi_sha256: string | null;
    berlaku_mulai: string | null;
    berlaku_sampai: string | null;
    alasan: string | null;
    dasar_versi_id: number | null;
    disahkan_pada: string | null;
}

/** A row of `GET /studio/formulir`. */
export interface IFormulirRingkas {
    dasar: string;
    template_id: string | null;
    kode_dokumen: string | null;
    revisi: string | null;
    terverifikasi: boolean;
    ada_berkas: boolean;
    /** `db` = served from the active Studio version, `berkas` = the repo file (fallback). */
    sumber_dibaca: string;
    versi_berlaku: IVersiFormulirRingkas | null;
    jumlah_draf: number;
    jumlah_diajukan: number;
}

/** `data` of `GET /studio/formulir/{dasar}`. */
export interface IDetailFormulir {
    dasar: string;
    ada_berkas: boolean;
    sudah_disemai: boolean;
    versi_berlaku_id: number | null;
    versi: IVersiFormulirRingkas[];
}

/** The content of a version: the mapping (`peta`) and the printed boxes (`draf`). */
export interface IIsiFormulir {
    peta: Record<string, unknown>;
    draf: Record<string, unknown>;
}

export interface ISimulasiFormulirStatus {
    /** `belum_ada`, `kedaluwarsa` or `terbaru`. */
    status: string;
    id: number | null;
    ringkasan: Record<string, number> | null;
    wajib_diakui: string[];
}

/** One version with its content (`GET .../versi/{id}`) or without (after an action). */
export interface IVersiFormulir extends IVersiFormulirRingkas {
    dasar: string | null;
    isi_sha256_sekarang: string;
    simulasi: ISimulasiFormulirStatus;
    isi: IIsiFormulir | null;
    galat_validasi: string[];
}

/** `data` of `POST .../simulasi`. */
export interface IHasilSimulasiFormulir {
    id: number;
    isi_sha256: string;
    ringkasan: Record<string, number>;
    wajib_diakui: string[];
    selisih: Record<string, string[]>;
}

export interface IHasilValidasiFormulir {
    sah: boolean;
    galat: string[];
}

export interface ILogFormulir {
    id: number;
    aksi: string;
    dari: string | null;
    ke: string | null;
    alasan: string | null;
    waktu: string | null;
}

export interface ISuntinganFormulir {
    id: number;
    jalur: string;
    lama: string | null;
    baru: string | null;
    alasan: string | null;
    waktu: string | null;
}

export interface IRiwayatFormulir {
    log: ILogFormulir[];
    suntingan: ISuntinganFormulir[];
}

export interface IIsiSuntingJalurFormulir {
    jalur: string;
    aksi: 'ubah' | 'tambah' | 'hapus';
    nilai: unknown;
    alasan: string;
    base_isi_sha256: string;
}

export interface IIsiRevisiBaruFormulir {
    dari: string;
    kode_dokumen: string;
    alasan: string;
}

export interface IIsiAktifkanFormulir {
    berlaku_mulai: string;
    /** Info only (15 Dec 2026): optional, never blocks. */
    simulasi_id?: number;
    alasan: string;
    pengakuan?: Record<string, string>;
}

/** One row of a table of the generic data editor (`/studio/data/{tabel}`): the id and the columns the server lists. */
export interface IBarisData {
    id: number;
    nilai: Record<string, unknown>;
}

// ---------- sessions and certificates (API PR 419) ----------

/** One row of `GET /studio/sesi`. */
export interface ISesiRingkas {
    id: number;
    nomor_sesi: string;
    nomor_order: string | null;
    status: string;
    tanggal_kalibrasi: string | null;
    alat: string | null;
    pelanggan: string | null;
    teknisi: string | null;
    certificate_id: number | null;
}

/** One stored reading (`pembacaan_mentah`). The edit sends the numbers back; the other columns only say which row it is. */
export interface IPembacaanMentah {
    id: number;
    titik_ke: number;
    pembacaan_ke: number;
    titik_ukur: number | null;
    pembacaan: number | null;
    satuan: string | null;
    tahap: string | null;
    sensor_ke: number | null;
    peran_sensor: string | null;
}

export interface ISesiDetail extends ISesiRingkas {
    equipment_id: number | null;
    standard_id: number | null;
    pembacaan: IPembacaanMentah[];
}

/** The certificate of a session or one row of the certificate list. */
/** `GET /studio/sertifikat/{id}/edit`: what is printed now, to fill the "Edit sertifikat" form. */
export interface IFormEditSertifikat {
    nomor: string;
    bisa_diedit: boolean;
    tercetak: Record<string, string | null>;
    catatan: string | null;
}

/** `POST /studio/sertifikat/{id}/edit`: only the fields to write; the server compares with what is printed. */
export type IsianEditSertifikat = Partial<Record<'nomor' | 'pemilik' | 'alamat' | 'merk' | 'tipe' | 'nomor_seri' | 'lokasi_kalibrasi' | 'catatan', string>>;

export interface ISertifikatStudio {
    id: number;
    calibration_session_id: number | null;
    nomor: string;
    status: string;
    berlaku_sampai: string | null;
    diterbitkan_pada: string | null;
}

export interface IQuerySesi {
    q?: string;
    status?: string;
    equipment_id?: number;
    customer_id?: number;
    page?: number;
    per_page?: number;
}

/** Body of `PUT /studio/sesi/{id}` for a plain worksheet: one entry per point, the readings of that point in order. */
export interface IIsiKoreksiSesi {
    equipment_id: number;
    standard_id?: number | null;
    tanggal_kalibrasi: string;
    measurements: Array<{ titik_ukur: number; satuan?: string | null; pembacaan: Array<number | null> }>;
    alasan_koreksi: string;
}

/** `GET /studio/sesi/{id}/payload`: the payload the lab app sends for this session, every number kept as text. */
export interface IPayloadSesi {
    jenis: 'pembacaan' | 'autoclave';
    status: string;
    payload: NodeJson;
}

/** Body of `POST /studio/sesi/{id}/approve`. */
export interface IIsiSetujuiSesi {
    nomor_sertifikat: string;
    berlaku_sampai?: string;
    abaikan_peringatan?: boolean;
}

// ---------- Lembar kerja alat (contract: KONTRAK "Studio Lembar kerja alat", 16 Dec 2026) ----------

/** One row of `GET /studio/lembar-kerja`. */
export interface ILembarKerjaRingkas {
    profil: string;
    nama: string;
    kode_dokumen: string | null;
    jumlah_perubahan: number;
    diubah_pada: string | null;
    diubah_oleh: string | null;
}

/** The changes on top of the original worksheet shape. Field and section ids never change; only texts, points and repeat count. */
export interface IPerubahanLembar {
    judul?: string;
    bagian?: Record<string, { judul?: string }>;
    field?: Record<string, { label?: string; satuan?: string }>;
    /** Whole list of points per table (or section) key, as text. */
    titik?: Record<string, string[]>;
    jumlah_pengulangan?: number;
}

export interface IBisaDiubahLembar {
    /** Field ids a formula uses: they can never be removed or hidden. */
    field_terkunci: string[];
    titik: boolean;
    pengulangan: boolean;
    pengulangan_min: number | null;
    pengulangan_maks: number | null;
}

/** `GET`/`PUT /studio/lembar-kerja/{profil}`. `bentuk` and `asli` are the shape the lab app reads, kept as the server sent it. */
export interface IDetailLembarKerja {
    profil: string;
    nama: string;
    bentuk: Record<string, unknown>;
    asli: Record<string, unknown>;
    perubahan: IPerubahanLembar;
    bisa_diubah: IBisaDiubahLembar;
    versi: number | null;
}

export interface IVersiLembarKerja {
    versi: number;
    diubah_pada: string | null;
    diubah_oleh: string | null;
    catatan: string | null;
    ringkas: string[];
}
