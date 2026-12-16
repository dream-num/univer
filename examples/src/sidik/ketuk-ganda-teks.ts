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
 * Tap rules for the texts of the "Lembar kerja alat" screen (same numbers as `ketuk-ganda.ts` of the grid):
 * a tap only highlights, two taps on the same text open the edit, and a drag or scroll (mouse, pen or finger) never does.
 * Pure state machine without DOM so the tests run in node.
 */

/** Two taps count as a double tap when they come within this many milliseconds. */
export const JEDA_KETUK_GANDA_TEKS_MS = 300;
/** ... and land within this many pixels of each other. */
export const JARAK_KETUK_GANDA_TEKS_PX = 10;
/** A pointer that moved further than this between down and up was a drag, not a tap. */
export const JARAK_GESER_TEKS_PX = 10;

export interface ITitikKetuk {
    x: number;
    y: number;
    /** Time in milliseconds (`event.timeStamp`). */
    t: number;
}

export interface IPengetukGanda {
    turun: (p: ITitikKetuk) => void;
    geser: (p: ITitikKetuk) => void;
    /** Returns what the tap was: `sorot` (a single tap), `edit` (the second tap) or `geser` (it was a drag, nothing happens). */
    naik: (p: ITitikKetuk) => 'sorot' | 'edit' | 'geser';
    /** The browser took the gesture (a scroll started, a second finger came): forget the taps. */
    batal: () => void;
}

export function buatPengetukGanda(): IPengetukGanda {
    let awal: ITitikKetuk | undefined;
    let geser = false;
    let ketukTerakhir: ITitikKetuk | undefined;

    return {
        turun(p) {
            awal = p;
            geser = false;
        },
        geser(p) {
            if (awal !== undefined && !geser && Math.hypot(p.x - awal.x, p.y - awal.y) > JARAK_GESER_TEKS_PX) {
                geser = true;
                ketukTerakhir = undefined;
            }
        },
        naik(p) {
            if (awal === undefined) {
                return 'geser';
            }
            const dari = awal;
            awal = undefined;
            if (geser || Math.hypot(p.x - dari.x, p.y - dari.y) > JARAK_GESER_TEKS_PX) {
                geser = false;
                ketukTerakhir = undefined;
                return 'geser';
            }
            const sebelumnya = ketukTerakhir;
            if (
                sebelumnya !== undefined
                && p.t - sebelumnya.t <= JEDA_KETUK_GANDA_TEKS_MS
                && Math.hypot(p.x - sebelumnya.x, p.y - sebelumnya.y) <= JARAK_KETUK_GANDA_TEKS_PX
            ) {
                ketukTerakhir = undefined;
                return 'edit';
            }
            ketukTerakhir = p;
            return 'sorot';
        },
        batal() {
            awal = undefined;
            geser = false;
            ketukTerakhir = undefined;
        },
    };
}
