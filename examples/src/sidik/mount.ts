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

import { loadSheetLocale } from 'virtual:univer-examples-sheet-locale';
import type { MountExample } from '../mount-example';
import type { IRuangKerja } from './ruang-kerja';
import type { ServerState } from './server-controller';
import type { IMasuk } from './ui/masuk';
import { alamatApi, VERSI_KLIEN } from './api/konfigurasi';
import { createTokenStore } from './api/sesi';
import { hostServer } from './bagian';
import { aturBarMenyalakan } from './bar-menyalakan';
import { el } from './dom';
import { mulaiPantauVersi } from './pembaruan-versi';
import { createRuangKerja } from './ruang-kerja';
import { createServerController } from './server-controller';
import { buatLayarKlienLama, buatLayarMemeriksa } from './ui/layar-polos';
import { createMasuk } from './ui/masuk';
import { bacaTema, terapkanTema } from './ui/tema';
import '../sheets/global.css';
import './studio.css';

export const PESAN_STUDIO_BELUM_SIAP = 'Studio belum siap membuka master. Muat ulang halaman.';

type JenisLayar = 'memeriksa' | 'keluar' | 'kedaluwarsa' | 'masuk';

/**
 * Studio for the Sidik lab. Nothing opens before the account has signed in: the screen follows the state of the
 * session controller (checking, signed out, outdated Studio, signed in). The signed in part is created on sign in
 * and removed on sign out, an ended session or an outdated client, so no master stays in the page afterwards.
 */
export const mount: MountExample = async (host, options) => {
    const localePack = await loadSheetLocale(options.locale);
    const alamat = alamatApi();
    // Screens show the host only. The full address is for the client, never for the user.
    const hostAlamat = hostServer(alamat);

    const akar = el('div', 'sidik-app');
    terapkanTema(akar, bacaTema());
    host.replaceChildren(akar);

    let ruang: IRuangKerja | undefined;
    let layarMasuk: IMasuk | undefined;
    let jenisKini: JenisLayar | undefined;
    let disposed = false;

    const controller = createServerController({
        baseUrl: alamat,
        tokenStore: createTokenStore(),
        versiKlien: VERSI_KLIEN,
        onMenyalakan: aturBarMenyalakan,
        onBukaMaster: async (id, client) => {
            if (ruang === undefined) {
                throw new Error(PESAN_STUDIO_BELUM_SIAP);
            }
            await ruang.bukaMaster(id, client);
        },
    });

    function lepasRuang(): void {
        ruang?.dispose();
        ruang = undefined;
    }

    function tampilkan(jenis: JenisLayar, layar: HTMLElement): void {
        jenisKini = jenis;
        akar.replaceChildren(layar);
    }

    function gambar(state: ServerState): void {
        if (state.kind === 'masuk') {
            layarMasuk = undefined;
            if (ruang === undefined) {
                ruang = createRuangKerja({
                    state,
                    controller,
                    host: hostAlamat,
                    akarTema: akar,
                    options,
                    localePack,
                });
                tampilkan('masuk', ruang.el);
            } else {
                ruang.perbarui(state);
            }
            return;
        }

        lepasRuang();
        if (state.kind === 'memeriksa') {
            if (jenisKini !== 'memeriksa') {
                layarMasuk = undefined;
                tampilkan('memeriksa', buatLayarMemeriksa());
            }
        } else if (state.kind === 'kedaluwarsa') {
            if (jenisKini !== 'kedaluwarsa') {
                layarMasuk = undefined;
                tampilkan('kedaluwarsa', buatLayarKlienLama(VERSI_KLIEN, hostAlamat));
            }
        } else {
            if (jenisKini !== 'keluar' || layarMasuk === undefined) {
                layarMasuk = createMasuk({
                    host: hostAlamat,
                    versi: VERSI_KLIEN,
                    onMasuk: (identifier, password) => void controller.login(identifier, password),
                });
                tampilkan('keluar', layarMasuk.el);
            }
            layarMasuk.perbarui({ sibuk: state.sibuk, galat: state.galat });
        }
    }

    // Subscribing draws the first screen at once. `start` then restores a stored session, if there is one.
    const berhenti = controller.subscribe((state) => {
        if (!disposed) {
            gambar(state);
        }
    });
    void controller.start();
    const pantau = mulaiPantauVersi({ terpasang: __SIDIK_VERSI__ });

    return {
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            berhenti();
            pantau.dispose();
            lepasRuang();
            layarMasuk = undefined;
            host.replaceChildren();
        },
        // Studio has no settings menu: language, region and look are fixed, and light or dark is chosen inside.
        updateSettings: () => Promise.resolve(),
    };
};
