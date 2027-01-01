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
 * Touch gestures for the sheet. A finger tap or drag only selects; the keyboard opens on a DOUBLE tap.
 * Univer opens the keyboard on every pointer down (it focuses a hidden input), which is right for a mouse but wrong for a
 * finger. The context value `DISABLE_AUTO_FOCUS_KEY` stops that, but it also stops the editor from taking focus when an
 * edit starts. So the flag is on while a finger is the pointer, and off only for the moment a double tap starts an edit.
 * A mouse never goes through this path: its pointer down turns the flag off and Univer behaves as it always did.
 */

/** Two taps count as a double tap when they come within this many milliseconds. */
export const JEDA_KETUK_GANDA_MS = 300;
/** ... and land within this many pixels of each other. */
export const JARAK_KETUK_GANDA_PX = 10;
/** A finger that moved further than this between down and up was a drag, not a tap. */
export const JARAK_GESER_PX = 10;
/** A native dblclick this soon after a handled double tap is swallowed (it would open the editor a second time). */
const JEDA_TELAN_DBLCLICK_MS = 600;

export interface IKetukPointer {
    readonly pointerType: string;
    readonly clientX: number;
    readonly clientY: number;
    readonly timeStamp: number;
    readonly target: unknown;
    readonly isPrimary?: boolean;
    stopPropagation?: () => void;
    stopImmediatePropagation?: () => void;
}

export interface IKetukTarget {
    addEventListener: (type: string, listener: (event: any) => void, options?: boolean | AddEventListenerOptions) => void;
    removeEventListener: (type: string, listener: (event: any) => void, options?: boolean | AddEventListenerOptions) => void;
}

export interface IKetukGandaDeps {
    /** The element around the sheet canvas. */
    host: IKetukTarget;
    /** Sets the Univer context value that stops auto focus (true = keyboard never opens by itself). */
    setTanpaFokusOtomatis: (nilai: boolean) => void;
    /** Scrolls the viewport by this offset (a finger dragging down by 30 px calls it with offsetY -30). */
    gulir: (offsetX: number, offsetY: number) => void;
    /** Focuses the hidden cell-editor input. Called synchronously inside the second tap's handler (a browser only opens the keyboard from a user gesture). */
    fokusInput: () => void;
    /** Starts editing the selected cell. The editor must take focus (the keyboard opens). */
    mulaiEdit: () => void;
    /** Whether the page is driven by a finger from the start (`(pointer: coarse)`). */
    layarSentuh: () => boolean;
    /** Whether the event target is the sheet canvas itself (not the toolbar, menus, find box or the open editor). Only touches that start here tap or scroll. */
    kanvasSheet: (target: unknown) => boolean;
    /** Key of the selected cell right now (e.g. "Sheet1:3:4"), or undefined when unknown. Two taps must land on the same cell. */
    selTerpilih?: () => string | undefined;
    /** Whether the event target is inside the cell editor (a tap there moves the caret and must not touch the flag). */
    dalamEditor: (target: unknown) => boolean;
    /** Registers a callback for when a cell edit ends; returns its remover. */
    saatEditSelesai: (panggil: () => void) => () => void;
}

/** Returns a function that removes everything it attached. */
export function pasangKetukGanda(deps: IKetukGandaDeps): () => void {
    let tanpaFokus = false;
    let modeSentuh = deps.layarSentuh();
    let awal: { x: number; y: number } | undefined;
    let geser = false;
    let terakhir: { x: number; y: number } | undefined;
    let jariBanyak = false;
    let ketukTerakhir: { x: number; y: number; t: number; sel?: string } | undefined;
    let telanSampai = Number.NEGATIVE_INFINITY;

    function atur(nilai: boolean): void {
        if (tanpaFokus !== nilai) {
            tanpaFokus = nilai;
            deps.setTanpaFokusOtomatis(nilai);
        }
    }

    if (modeSentuh) {
        atur(true);
    }

    function saatTurun(e: IKetukPointer): void {
        if (e.pointerType !== 'touch') {
            // Mouse and pen keep Univer's own behaviour.
            modeSentuh = false;
            atur(false);
            return;
        }
        modeSentuh = true;
        if (e.isPrimary === false) {
            // A second finger (pinch): leave it to the default and stop treating this as a drag or a tap.
            jariBanyak = true;
            saatBatal();
            return;
        }
        jariBanyak = false;
        geser = false;
        if (!deps.dalamEditor(e.target)) {
            atur(true);
        }
        if (deps.kanvasSheet(e.target) && !deps.dalamEditor(e.target)) {
            awal = { x: e.clientX, y: e.clientY };
            terakhir = awal;
        } else {
            // Editor, toolbar, menus, find box: their own touch behaviour. Not a tap and not a scroll.
            awal = undefined;
            terakhir = undefined;
            ketukTerakhir = undefined;
        }
    }

    function saatGeser(e: IKetukPointer): void {
        if (e.pointerType !== 'touch' || awal === undefined || terakhir === undefined || jariBanyak) {
            return;
        }
        if (!geser && Math.hypot(e.clientX - awal.x, e.clientY - awal.y) > JARAK_GESER_PX) {
            geser = true;
            ketukTerakhir = undefined;
            // The scroll counts from where the finger first touched, so 100 px of drag is 100 px of scroll.
        }
        if (geser) {
            // The drag scrolls; the canvas never sees it, so no range is selected.
            e.stopPropagation?.();
            e.stopImmediatePropagation?.();
            deps.gulir(terakhir.x - e.clientX, terakhir.y - e.clientY);
            terakhir = { x: e.clientX, y: e.clientY };
        }
    }

    function saatNaik(e: IKetukPointer): void {
        if (e.pointerType !== 'touch' || awal === undefined) {
            return;
        }
        const adalahGeseran = geser;
        awal = undefined;
        geser = false;
        if (adalahGeseran || deps.dalamEditor(e.target)) {
            ketukTerakhir = undefined;
            return;
        }
        const sebelumnya = ketukTerakhir;
        const sel = deps.selTerpilih?.();
        if (
            sebelumnya !== undefined
            && sebelumnya.sel === sel
            && e.timeStamp - sebelumnya.t <= JEDA_KETUK_GANDA_MS
            && Math.hypot(e.clientX - sebelumnya.x, e.clientY - sebelumnya.y) <= JARAK_KETUK_GANDA_PX
        ) {
            ketukTerakhir = undefined;
            telanSampai = e.timeStamp + JEDA_TELAN_DBLCLICK_MS;
            // The flag must be off before the edit starts, so the editor takes focus. It goes back on when the edit ends.
            atur(false);
            // Focus inside this very handler, then start the edit: the keyboard needs the focus to come from the gesture.
            deps.fokusInput();
            deps.mulaiEdit();
            return;
        }
        ketukTerakhir = { x: e.clientX, y: e.clientY, t: e.timeStamp, sel };
    }

    function saatBatal(): void {
        awal = undefined;
        terakhir = undefined;
        geser = false;
        ketukTerakhir = undefined;
    }

    function saatDblclick(e: { timeStamp: number; stopPropagation?: () => void }): void {
        if (modeSentuh && e.timeStamp <= telanSampai) {
            e.stopPropagation?.();
        }
    }

    const lepasEdit = deps.saatEditSelesai(() => {
        if (modeSentuh) {
            atur(true);
        }
    });

    // Capture phase on the host runs before the canvas handlers, so the flag is right by the time Univer reads it.
    deps.host.addEventListener('pointerdown', saatTurun, true);
    deps.host.addEventListener('pointermove', saatGeser, true);
    deps.host.addEventListener('pointerup', saatNaik, true);
    deps.host.addEventListener('pointercancel', saatBatal, true);
    deps.host.addEventListener('dblclick', saatDblclick, true);

    return () => {
        deps.host.removeEventListener('pointerdown', saatTurun, true);
        deps.host.removeEventListener('pointermove', saatGeser, true);
        deps.host.removeEventListener('pointerup', saatNaik, true);
        deps.host.removeEventListener('pointercancel', saatBatal, true);
        deps.host.removeEventListener('dblclick', saatDblclick, true);
        lepasEdit();
    };
}
