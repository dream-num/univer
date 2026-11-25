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

import type { HasilImpor, ImporBerhasil } from '@sidik/xlsx-import';

/** What a tab needs to know about one imported file. */
export interface IStudioTab {
    key: string;
    name: string;
    status: HasilImpor['status'];
}

export interface IStudioShellHandlers {
    onFiles: (files: File[]) => void;
    onSelect: (key: string) => void;
    onClose: (key: string) => void;
}

export type StudioOverlay = { kind: 'none' } | { kind: 'empty' } | { kind: 'message'; title: string; text: string };

export interface IStudioShell {
    /** Empty element that Univer mounts into. The shell never touches its children. */
    readonly sheetHost: HTMLElement;
    /** Empty element for the server panel (sign in and master list). */
    readonly serverHost: HTMLElement;
    setTabs: (tabs: IStudioTab[], activeKey: string | undefined) => void;
    setSummary: (result: HasilImpor | undefined) => void;
    setOverlay: (overlay: StudioOverlay) => void;
    setStatus: (text: string | undefined) => void;
    dispose: () => void;
}

const NUMBER_FORMAT = new Intl.NumberFormat('id-ID');

function el<K extends keyof HTMLElementTagNameMap>(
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

function formatSize(bytes: number): string {
    if (bytes < 1024) {
        return `${NUMBER_FORMAT.format(bytes)} B`;
    }
    if (bytes < 1024 * 1024) {
        return `${NUMBER_FORMAT.format(Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function hasFiles(event: DragEvent): boolean {
    return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

function statNode(label: string, value: number): HTMLElement {
    const row = el('div', 'sidik-stat');
    row.append(el('dt', undefined, label), el('dd', undefined, NUMBER_FORMAT.format(value)));
    return row;
}

function featureList(items: { label: string; jumlah: number }[]): HTMLElement {
    const list = el('ul', 'sidik-feature-list');
    for (const item of items) {
        const li = el('li');
        li.append(el('span', undefined, item.label), el('b', undefined, NUMBER_FORMAT.format(item.jumlah)));
        list.append(li);
    }
    return list;
}

function section(title: string, tone: 'ok' | 'warn' | 'note', body: HTMLElement): HTMLElement {
    const box = el('section', `sidik-section sidik-section-${tone}`);
    box.append(el('h3', undefined, title), body);
    return box;
}

function describeCalculation(result: ImporBerhasil): string {
    const { rumus, rumusTanpaCache } = result.ringkasan;
    if (rumus === 0) {
        return 'Tidak ada rumus di berkas ini.';
    }
    if (result.modeHitung === 'NO_CALCULATION') {
        return 'Semua rumus punya hasil tersimpan dari Excel. Nilai ditampilkan apa adanya; saat sel diubah, rumus yang bergantung dihitung ulang.';
    }
    return `${NUMBER_FORMAT.format(rumusTanpaCache)} rumus belum punya hasil tersimpan. Hasilnya dihitung oleh mesin Univer saat dibuka dan bisa berbeda dari Excel.`;
}

function renderSummary(container: HTMLElement, result: HasilImpor | undefined): void {
    container.replaceChildren();
    if (!result) {
        container.append(el('p', 'sidik-muted', 'Belum ada berkas. Ringkasan impor muncul di sini setelah berkas dilepas.'));
        return;
    }

    container.append(el('h2', 'sidik-file-name', result.nama));
    container.append(el('p', 'sidik-muted', formatSize(result.ukuran)));

    if (result.status !== 'ok') {
        const body = el('p', undefined, result.pesan);
        container.append(section(result.status === 'ditolak' ? 'Tidak dibuka' : 'Gagal dibaca', 'warn', body));
        return;
    }

    const { ringkasan } = result;
    const stats = el('dl', 'sidik-stats');
    stats.append(
        statNode('Lembar', ringkasan.jumlahLembar),
        statNode('Lembar tersembunyi', ringkasan.lembarTersembunyi),
        statNode('Sel terisi', ringkasan.selTerisi),
        statNode('Rumus', ringkasan.rumus),
        statNode('Rumus array', ringkasan.rumusArray),
        statNode('Sel digabung', ringkasan.merge),
        statNode('Nama terdefinisi', ringkasan.namaTerdefinisi)
    );
    container.append(section('Terbaca dan dibawa', 'ok', stats));
    container.append(section('Nilai rumus', 'note', el('p', undefined, describeCalculation(result))));

    if (ringkasan.tidakTerbawa.length > 0) {
        container.append(section('Tidak terbawa', 'warn', featureList(ringkasan.tidakTerbawa)));
    }
    if (ringkasan.disederhanakan.length > 0) {
        container.append(section('Disederhanakan', 'note', featureList(ringkasan.disederhanakan)));
    }

    container.append(
        el(
            'p',
            'sidik-muted sidik-footnote',
            'Ringkasan ini dibuat otomatis oleh kode, tanpa model bahasa. Hanya fitur yang dikenali kode impor yang dicantumkan; sisanya belum diperiksa.'
        )
    );
}

function statusLabel(status: HasilImpor['status']): string {
    if (status === 'ok') {
        return '';
    }
    return status === 'ditolak' ? 'tidak dibuka' : 'gagal';
}

export function createStudioShell(host: HTMLElement, handlers: IStudioShellHandlers): IStudioShell {
    const root = el('div', 'sidik-studio');
    const bar = el('div', 'sidik-bar');
    const tablist = el('div', 'sidik-tabs');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', 'Berkas yang diimpor');

    const pick = el('button', 'sidik-button', 'Pilih berkas Excel');
    pick.type = 'button';
    const hint = el('span', 'sidik-hint', 'atau seret berkas .xlsx ke jendela ini');
    const input = el('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    input.hidden = true;
    input.setAttribute('aria-label', 'Pilih berkas Excel');
    const status = el('span', 'sidik-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.hidden = true;
    bar.append(pick, hint, status, input);

    const main = el('div', 'sidik-main');
    const summary = el('aside', 'sidik-summary');
    summary.setAttribute('aria-label', 'Server dan ringkasan impor');
    // The server panel (sign in, master list) sits above the import summary and never replaces it.
    const serverHost = el('div', 'sidik-server-host');
    const summaryBody = el('div', 'sidik-summary-body');
    summaryBody.setAttribute('role', 'region');
    summaryBody.setAttribute('aria-label', 'Ringkasan impor');
    summary.append(serverHost, summaryBody);
    const stage = el('div', 'sidik-stage');
    const sheetHost = el('div', 'sidik-sheet');
    const overlay = el('div', 'sidik-overlay');
    stage.append(sheetHost, overlay);
    main.append(summary, stage);

    const dropVeil = el('div', 'sidik-drop-veil', 'Lepas berkas di sini untuk mengimpor');
    dropVeil.hidden = true;
    root.append(bar, tablist, main, dropVeil);
    host.replaceChildren(root);

    function submit(list: FileList | null | undefined): void {
        const files = Array.from(list ?? []);
        if (files.length > 0) {
            handlers.onFiles(files);
        }
    }

    pick.addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
        submit(input.files);
        // Allow picking the same file again later.
        input.value = '';
    });

    let dragDepth = 0;
    const onDragEnter = (event: DragEvent) => {
        if (!hasFiles(event)) {
            return;
        }
        event.preventDefault();
        dragDepth += 1;
        dropVeil.hidden = false;
    };
    const onDragOver = (event: DragEvent) => {
        if (!hasFiles(event)) {
            return;
        }
        // Without preventDefault on dragover the browser would open the file instead of dropping it.
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'copy';
        }
    };
    const onDragLeave = (event: DragEvent) => {
        if (!hasFiles(event)) {
            return;
        }
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
            dropVeil.hidden = true;
        }
    };
    const onDrop = (event: DragEvent) => {
        if (!hasFiles(event)) {
            return;
        }
        event.preventDefault();
        dragDepth = 0;
        dropVeil.hidden = true;
        submit(event.dataTransfer?.files);
    };
    root.addEventListener('dragenter', onDragEnter);
    root.addEventListener('dragover', onDragOver);
    root.addEventListener('dragleave', onDragLeave);
    root.addEventListener('drop', onDrop);

    function setTabs(tabs: IStudioTab[], activeKey: string | undefined): void {
        tablist.replaceChildren();
        tablist.hidden = tabs.length === 0;
        for (const tab of tabs) {
            const selected = tab.key === activeKey;
            const item = el('div', 'sidik-tab');
            item.dataset.status = tab.status;
            item.setAttribute('aria-selected', String(selected));

            const select = el('button', 'sidik-tab-select');
            select.type = 'button';
            select.setAttribute('role', 'tab');
            select.setAttribute('aria-selected', String(selected));
            select.append(el('span', 'sidik-tab-name', tab.name));
            const label = statusLabel(tab.status);
            if (label) {
                select.append(el('span', 'sidik-tab-badge', label));
            }
            select.addEventListener('click', () => handlers.onSelect(tab.key));

            const close = el('button', 'sidik-tab-close', '×');
            close.type = 'button';
            close.setAttribute('aria-label', `Tutup ${tab.name}`);
            close.addEventListener('click', () => handlers.onClose(tab.key));

            item.append(select, close);
            tablist.append(item);
        }
    }

    function setOverlay(next: StudioOverlay): void {
        overlay.replaceChildren();
        overlay.hidden = next.kind === 'none';
        if (next.kind === 'empty') {
            const zone = el('div', 'sidik-empty');
            zone.append(
                el('h2', undefined, 'Impor Excel'),
                el('p', undefined, 'Seret satu atau beberapa berkas .xlsx ke sini. Setiap berkas dibuka sebagai buku kerja yang bisa diedit, rumusnya terlihat di bilah rumus.')
            );
            const choose = el('button', 'sidik-button', 'Pilih berkas Excel');
            choose.type = 'button';
            choose.addEventListener('click', () => input.click());
            zone.append(choose, el('p', 'sidik-muted', 'Berkas terenkripsi tidak dibuka; Studio tidak meminta atau membaca sandi.'));
            overlay.append(zone);
        } else if (next.kind === 'message') {
            const box = el('div', 'sidik-empty sidik-empty-warn');
            box.append(el('h2', undefined, next.title), el('p', undefined, next.text));
            overlay.append(box);
        }
    }

    function setStatus(text: string | undefined): void {
        status.hidden = text === undefined;
        status.textContent = text ?? '';
    }

    setTabs([], undefined);
    renderSummary(summaryBody, undefined);
    setOverlay({ kind: 'empty' });

    return {
        sheetHost,
        serverHost,
        setTabs,
        setSummary: (result) => renderSummary(summaryBody, result),
        setOverlay,
        setStatus,
        dispose() {
            root.removeEventListener('dragenter', onDragEnter);
            root.removeEventListener('dragover', onDragOver);
            root.removeEventListener('dragleave', onDragLeave);
            root.removeEventListener('drop', onDrop);
        },
    };
}
