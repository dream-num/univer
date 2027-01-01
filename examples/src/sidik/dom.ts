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

/** Small DOM helpers shared by the Studio panels. The Studio UI is plain DOM, not React. */

export function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) {
        node.className = className;
    }
    if (text !== undefined) {
        node.textContent = text;
    }
    return node;
}

export function button(label: string, className = 'sidik-tombol'): HTMLButtonElement {
    const node = el('button', className, label);
    node.type = 'button';
    return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A 24x24 stroke icon built from SVG markup that is written in this code base, never from user data. */
export function icon(paths: string, size = 18): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = paths;
    return svg;
}

const TANGGAL = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

/** "20 Nov 2026" from an ISO time, or null when the text is empty or not a date. */
export function formatTanggal(iso: string | null): string | null {
    if (iso === null) {
        return null;
    }
    const waktu = new Date(iso);
    return Number.isNaN(waktu.getTime()) ? null : TANGGAL.format(waktu);
}

export type NadaBadge = 'netral' | 'aksen' | 'redup' | 'info' | 'lulus' | 'awas';

export function badge(text: string, tone: NadaBadge = 'netral'): HTMLElement {
    return el('span', `sidik-badge sidik-badge-${tone}`, text);
}
