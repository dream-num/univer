/**
 * Pemeriksa kedua angka: hitung ulang buku kerja dengan mesin rumus Univer tanpa layar (tanpa render, tanpa DOM).
 *
 * Bukan bagian bundel Studio: dipakai skrip CLI dan tes saja. Nilai cache Excel pada sel rumus DIBUANG sebelum
 * dihitung supaya mesin tidak bisa "mengintip" jawabannya; hasil Univer murni dari rumus + sel masukan.
 */

import type { ICellData, IWorkbookData } from '@univerjs/core';
import { FormulaType, LocaleType } from '@univerjs/core';
import type { CalculateFormulaService } from '../../../../packages/engine-formula/src/services/calculate-formula.service';
import type { DefinedNamesService, IDefinedNameMapItem } from '../../../../packages/engine-formula/src/services/defined-names.service';
import { ALL_IMPLEMENTED_FUNCTIONS } from '../../../../packages/engine-formula/src/functions';
import { createFunctionTestBed } from '../../../../packages/engine-formula/src/functions/__tests__/create-function-test-bed';
import { NotImplementedFunction } from '../../../../packages/engine-formula/src/functions/not-implemented-function';
import { FormulaDataModel } from '../../../../packages/engine-formula/src/models/formula-data.model';
import { ICalculateFormulaService } from '../../../../packages/engine-formula/src/services/calculate-formula.service';
import { IDefinedNamesService } from '../../../../packages/engine-formula/src/services/defined-names.service';
import { DependencyManagerService, IDependencyManagerService } from '../../../../packages/engine-formula/src/services/dependency-manager.service';
import { FeatureCalculationManagerService, IFeatureCalculationManagerService } from '../../../../packages/engine-formula/src/services/feature-calculation-manager.service';
import { IFunctionService } from '../../../../packages/engine-formula/src/services/function.service';

/** Mesin memakai unit "test" pada bed bawaan engine-formula; id asli buku kerja tidak berpengaruh pada hasil. */
const ID_UNIT = 'test';
const NAMA_RESOURCE_NAMA_TERDEFINISI = 'SHEET_DEFINED_NAME_PLUGIN';

export interface NilaiUniver {
    v: string | number | boolean | null | undefined;
    t?: number;
}

export interface HasilUniver {
    /** nilai hasil hitung per id lembar -> baris -> kolom (sel rumus, termasuk sel tumpahan array) */
    ambil: (idLembar: string, baris: number, kolom: number) => NilaiUniver | undefined;
    /** nama fungsi (huruf besar) yang terdaftar dan benar-benar diimplementasi Univer */
    fungsiDidukung: ReadonlySet<string>;
    /** nama fungsi yang terdaftar tetapi hanya kerangka (selalu #N/A) */
    fungsiKerangka: ReadonlySet<string>;
}

interface MatriksSel { getValue: (r: number, c: number) => ICellData | null | undefined }

function bacaNilaiMatriks(m: unknown, baris: number, kolom: number): ICellData | undefined {
    const matriks = m as MatriksSel | undefined;
    return matriks?.getValue(baris, kolom) ?? undefined;
}

/** `Object.entries` pada cellData Univer kehilangan tipenya (indeks angka); bungkus sekali di sini. */
export function barisSel(cellData: Record<number, Record<number, ICellData>> | undefined): Array<[string, Record<string, ICellData | undefined>]> {
    return Object.entries(cellData ?? {}) as unknown as Array<[string, Record<string, ICellData | undefined>]>;
}

/** 'A1:C3' -> indeks berbasis nol. */
export function urai(ref: string): { b1: number; k1: number; b2: number; k2: number } | null {
    const m = /^\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/i.exec(ref.trim());
    if (!m) return null;
    const kolom = (h: string) => [...h.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
    const k1 = kolom(m[1]);
    const b1 = Number(m[2]) - 1;
    return { b1, k1, b2: m[4] ? Number(m[4]) - 1 : b1, k2: m[3] ? kolom(m[3]) : k1 };
}

/** Salinan buku kerja tanpa nilai cache pada sel rumus (nilai sel masukan tetap). */
export function tanpaCacheRumus(data: IWorkbookData): IWorkbookData {
    const salinan = structuredClone(data) as IWorkbookData;
    salinan.id = ID_UNIT;
    salinan.locale = salinan.locale ?? LocaleType.EN_US;
    for (const sheet of Object.values(salinan.sheets)) {
        const cellData = sheet.cellData ?? {};
        for (const [barisKunci, baris] of barisSel(cellData)) {
            for (const [kolomKunci, sel] of Object.entries(baris)) {
                if (!sel || typeof sel.f !== 'string' || sel.f.length === 0) continue;
                delete sel.v;
                delete sel.t;
                // Rumus array: sel tumpahan di berkas membawa nilai cache biasa; kosongkan supaya mesin menumpahkannya sendiri.
                if (sel.ft === FormulaType.ARRAY && sel.ref) {
                    const r = urai(sel.ref);
                    if (!r) continue;
                    for (let b = r.b1; b <= r.b2; b++) {
                        for (let k = r.k1; k <= r.k2; k++) {
                            if (b === Number(barisKunci) && k === Number(kolomKunci)) continue;
                            const lain = cellData[b]?.[k];
                            if (lain && !lain.f) {
                                delete lain.v;
                                delete lain.t;
                            }
                        }
                    }
                }
            }
        }
    }
    return salinan;
}

function petaNamaTerdefinisi(data: IWorkbookData): IDefinedNameMapItem {
    const sumber = data.resources?.find((r) => r.name === NAMA_RESOURCE_NAMA_TERDEFINISI);
    if (!sumber) return {};
    try {
        return JSON.parse(sumber.data) as IDefinedNameMapItem;
    } catch {
        return {};
    }
}

export function infoFungsi(): { didukung: Set<string>; kerangka: Set<string> } {
    const didukung = new Set<string>();
    const kerangka = new Set<string>();
    for (const [Kelas, nama] of ALL_IMPLEMENTED_FUNCTIONS) {
        const fungsi = new (Kelas as unknown as new (n: string) => object)(nama as string);
        (fungsi instanceof NotImplementedFunction ? kerangka : didukung).add(String(nama).toUpperCase());
    }
    return { didukung, kerangka };
}

/** Hitung ulang SEMUA sel rumus. Mesin memakai `forceCalculate`, jadi tidak ada nilai cache yang dipercaya. */
export async function hitungUlangUniver(data: IWorkbookData): Promise<HasilUniver> {
    const bukuTanpaCache = tanpaCacheRumus(data);
    const bed = createFunctionTestBed(bukuTanpaCache, [
        [IFeatureCalculationManagerService, { useClass: FeatureCalculationManagerService }],
        [IDependencyManagerService, { useClass: DependencyManagerService }],
    ]);
    try {
        const info = infoFungsi();
        const fungsi = ALL_IMPLEMENTED_FUNCTIONS.map(([Kelas, nama]) => new (Kelas as unknown as new (n: string) => never)(nama as string));
        bed.get(IFunctionService).registerExecutors(...fungsi);

        const nama = petaNamaTerdefinisi(data);
        if (Object.keys(nama).length > 0) (bed.get(IDefinedNamesService) as DefinedNamesService).registerDefinedNames(ID_UNIT, nama);

        const model = bed.get(FormulaDataModel);
        const layanan = bed.get(ICalculateFormulaService) as CalculateFormulaService;
        const selesai = new Promise<Awaited<ReturnType<typeof ambilHasil>>>((resolve) => {
            const langganan = layanan.executionCompleteListener$.subscribe((hasil) => {
                langganan.unsubscribe();
                resolve(hasil as never);
            });
        });
        await layanan.execute({
            ...model.getCalculateData(),
            formulaData: model.getFormulaData(),
            arrayFormulaCellData: {},
            arrayFormulaRange: {},
            forceCalculate: true,
            dirtyRanges: [],
            dirtyNameMap: {},
            dirtyDefinedNameMap: {},
            dirtyUnitFeatureMap: {},
            dirtyUnitOtherFormulaMap: {},
        } as never);
        const hasil = await selesai;
        const unit = ambilHasil(hasil as Parameters<typeof ambilHasil>[0]);
        return {
            ambil: (idLembar, baris, kolom) => {
                const sel = bacaNilaiMatriks(unit.data?.[idLembar], baris, kolom) ?? bacaNilaiMatriks(unit.array?.[idLembar], baris, kolom);
                return sel ? { v: sel.v as NilaiUniver['v'], t: sel.t ?? undefined } : undefined;
            },
            fungsiDidukung: info.didukung,
            fungsiKerangka: info.kerangka,
        };
    } finally {
        bed.univer.dispose();
    }
}

function ambilHasil(hasil: { unitData?: Record<string, Record<string, unknown>>; arrayFormulaCellData?: Record<string, Record<string, unknown>> }) {
    return { data: hasil.unitData?.[ID_UNIT], array: hasil.arrayFormulaCellData?.[ID_UNIT] };
}
