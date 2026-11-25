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

import type { HasilImpor } from '@sidik/xlsx-import';
import type { IWorkbookData } from '@univerjs/core';
import type { FUniver } from '@univerjs/core/facade';
import { imporFile } from '@sidik/xlsx-import';
import { LocaleType } from '@univerjs/core';
import { CalculationMode, UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import { UniverSheetsFindReplacePreset } from '@univerjs/preset-sheets-find-replace';
import { createUniver } from '@univerjs/presets';
import { loadSheetLocale } from 'virtual:univer-examples-sheet-locale';
import type { MountExample } from '../mount-example';
import type { IStudioTab } from './studio-shell';
import { applyWorkbenchUIChrome, createMountedUniver } from '../mount-example';
import { applyWorkbookZoom } from '../sheets/apply-workbook-zoom';
import { getEffectiveWorkbenchRegion } from '../workbench-settings';
import { alamatApi } from './api/konfigurasi';
import { createTokenStore } from './api/sesi';
import { createServerController } from './server-controller';
import { createServerPanel } from './server-panel';
import { createStudioShell } from './studio-shell';
import '../sheets/global.css';
import './studio.css';

interface IStudioEntry {
    key: string;
    result: HasilImpor;
    /** Latest state of the workbook, captured when the user leaves the tab. Undefined until then. */
    snapshot?: IWorkbookData;
}

/** Workbench locale ids are the same strings as `LocaleType`; resolve through the enum so the types agree. */
function toUniverLocale(locale: string): LocaleType {
    return Object.values(LocaleType).find((value) => value === locale) ?? LocaleType.EN_US;
}

let entryCounter = 0;

function nextEntryKey(): string {
    entryCounter += 1;
    return `berkas-${entryCounter}`;
}

async function importOne(file: File): Promise<HasilImpor> {
    try {
        return await imporFile(file);
    } catch (error) {
        // Reading the file itself failed (for example a directory or a revoked handle).
        return {
            status: 'galat',
            nama: file.name,
            ukuran: file.size,
            pesan: error instanceof Error ? error.message : String(error),
        };
    }
}

export const mount: MountExample = async (host, options) => {
    const univerLocale = toUniverLocale(options.locale);
    const localePack = await loadSheetLocale(options.locale);

    const entries: IStudioEntry[] = [];
    let activeKey: string | undefined;
    let currentZoom = options.zoomRatio;
    let disposed = false;
    // Imports and tab switches touch the one Univer instance, so they run one at a time.
    let queue: Promise<void> = Promise.resolve();

    const shell = createStudioShell(host, {
        onFiles: (files) => enqueue(() => addFiles(files)),
        onSelect: (key) => enqueue(() => activate(key)),
        onClose: (key) => enqueue(() => closeEntry(key)),
    });

    // Signing in to the Sidik API is optional: it only adds the master list. Local import works without it.
    const serverAddress = alamatApi();
    const server = createServerController({ baseUrl: serverAddress, tokenStore: createTokenStore() });
    const serverPanel = createServerPanel(shell.serverHost, server, serverAddress);
    void server.start();

    const { univer, univerAPI } = createUniver({
        locale: univerLocale,
        region: toUniverLocale(getEffectiveWorkbenchRegion(options)),
        locales: {
            [univerLocale]: localePack,
        },
        theme: options.theme,
        darkMode: options.darkMode,
        direction: options.direction,
        presets: [
            UniverSheetsCorePreset({ container: shell.sheetHost, ribbonType: options.ribbonType }),
            UniverSheetsFindReplacePreset(),
        ],
    });

    function enqueue(task: () => Promise<void>): void {
        queue = queue.then(task).catch((error) => {
            if (!disposed) {
                shell.setStatus(`Galat: ${error instanceof Error ? error.message : String(error)}`);
            }
        });
    }

    function findEntry(key: string | undefined): IStudioEntry | undefined {
        return key === undefined ? undefined : entries.find((entry) => entry.key === key);
    }

    function refreshTabs(): void {
        const tabs: IStudioTab[] = entries.map((entry) => ({
            key: entry.key,
            name: entry.result.nama,
            status: entry.result.status,
        }));
        shell.setTabs(tabs, activeKey);
    }

    /** Keep edits: read the open workbook back into its entry, then remove it from Univer. */
    function leaveCurrentWorkbook(univerApi: FUniver): void {
        const open = univerApi.getActiveWorkbook();
        if (!open) {
            return;
        }
        const owner = findEntry(activeKey);
        if (owner?.result.status === 'ok') {
            owner.snapshot = open.save();
        }
        univerApi.disposeUnit(open.getId());
    }

    async function showEntry(entry: IStudioEntry | undefined): Promise<void> {
        leaveCurrentWorkbook(univerAPI);
        activeKey = entry?.key;
        refreshTabs();
        shell.setSummary(entry?.result);

        if (!entry) {
            shell.setOverlay({ kind: 'empty' });
            return;
        }

        const { result } = entry;
        if (result.status !== 'ok') {
            shell.setOverlay({
                kind: 'message',
                title: result.status === 'ditolak' ? 'Berkas ini tidak dibuka' : 'Berkas ini gagal dibaca',
                text: result.pesan,
            });
            return;
        }

        // First open: show exactly what Excel saved when every formula has a cached value.
        // Reopened after edits: the snapshot already holds computed values, so only fill what is empty.
        univerAPI.getFormula().setInitialFormulaComputing(
            entry.snapshot ? CalculationMode.WHEN_EMPTY : CalculationMode[result.modeHitung]
        );
        univerAPI.createWorkbook(entry.snapshot ?? result.data);
        shell.setOverlay({ kind: 'none' });
        if (currentZoom !== 1) {
            await applyZoomWhenRendered(currentZoom);
        }
    }

    /**
     * Zoom is cosmetic. Right after createWorkbook the render unit is not ready yet, so the first
     * attempt can fail; retry a few frames later and never surface a zoom failure as an import error.
     */
    async function applyZoomWhenRendered(zoomRatio: typeof options.zoomRatio): Promise<void> {
        for (let attempt = 0; attempt < 5; attempt += 1) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            if (disposed) {
                return;
            }
            try {
                await applyWorkbookZoom(univerAPI, { ...options, zoomRatio });
                return;
            } catch {
                // Rollback already restored the previous zoom; try again on the next frame.
            }
        }
    }

    async function activate(key: string): Promise<void> {
        const entry = findEntry(key);
        if (!entry || key === activeKey) {
            return;
        }
        await showEntry(entry);
    }

    async function closeEntry(key: string): Promise<void> {
        const index = entries.findIndex((entry) => entry.key === key);
        if (index < 0) {
            return;
        }
        if (key !== activeKey) {
            entries.splice(index, 1);
            refreshTabs();
            return;
        }
        leaveCurrentWorkbook(univerAPI);
        entries.splice(index, 1);
        activeKey = undefined;
        await showEntry(entries[Math.min(index, entries.length - 1)]);
    }

    async function addFiles(files: File[]): Promise<void> {
        let firstAdded: IStudioEntry | undefined;
        let firstOpenable: IStudioEntry | undefined;
        for (const [index, file] of files.entries()) {
            shell.setStatus(`Mengimpor ${index + 1} dari ${files.length}: ${file.name}`);
            const result = await importOne(file);
            if (disposed) {
                return;
            }
            const entry: IStudioEntry = { key: nextEntryKey(), result };
            entries.push(entry);
            firstAdded ??= entry;
            if (result.status === 'ok') {
                firstOpenable ??= entry;
            }
            refreshTabs();
        }
        shell.setStatus(undefined);
        // Open the first file that actually has a workbook; if none does, show why the first one was refused.
        await showEntry(firstOpenable ?? firstAdded);
    }

    try {
        applyWorkbenchUIChrome(univerAPI, options.uiChrome);
        const mounted = createMountedUniver(
            host,
            univer,
            univerAPI,
            options,
            loadSheetLocale,
            (nextOptions) => {
                currentZoom = nextOptions.zoomRatio;
                return applyWorkbookZoom(univerAPI, nextOptions);
            }
        );
        return {
            ...mounted,
            dispose() {
                disposed = true;
                serverPanel.dispose();
                shell.dispose();
                mounted.dispose();
            },
        };
    } catch (error) {
        disposed = true;
        serverPanel.dispose();
        shell.dispose();
        univer.dispose();
        host.replaceChildren();
        throw error;
    }
};
