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

import type { IWorkbookRingkas } from './api/tipe';
import type { IServerController, ServerState } from './server-controller';

export interface IServerPanel {
    dispose: () => void;
}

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

function field(label: string, input: HTMLInputElement): HTMLElement {
    const wrap = el('label', 'sidik-field');
    wrap.append(el('span', 'sidik-field-label', label), input);
    return wrap;
}

function metaOf(master: IWorkbookRingkas): string {
    const parts = [master.sumber.toUpperCase(), `${master.jumlah_lembar} lembar`];
    if (master.versi !== null) {
        parts.push(`versi ${master.versi}`);
    }
    return parts.join(' · ');
}

/**
 * The "Server Sidik" panel: sign in, then the list of master workbooks. It only renders the state of
 * the controller and forwards what the user does. It sits beside the local import and never blocks it.
 */
export function createServerPanel(host: HTMLElement, controller: IServerController, serverAddress: string): IServerPanel {
    const root = el('section', 'sidik-server');
    root.setAttribute('aria-label', 'Server Sidik');
    const title = el('h2', 'sidik-server-title', 'Server Sidik');

    // Checking the stored session.
    const checking = el('p', 'sidik-muted', 'Memeriksa sesi…');
    checking.setAttribute('role', 'status');

    // Signed out.
    const loginForm = el('form', 'sidik-login');
    loginForm.noValidate = true;
    const identifier = el('input', 'sidik-input');
    identifier.type = 'text';
    identifier.name = 'identifier';
    identifier.autocomplete = 'username';
    identifier.spellcheck = false;
    identifier.autocapitalize = 'none';
    const password = el('input', 'sidik-input');
    password.type = 'password';
    password.name = 'password';
    password.autocomplete = 'current-password';
    const loginError = el('p', 'sidik-error');
    loginError.setAttribute('role', 'alert');
    loginError.hidden = true;
    const submit = el('button', 'sidik-button', 'Masuk');
    submit.type = 'submit';
    loginForm.append(
        el('p', 'sidik-muted', 'Masuk untuk membuka master dari server. Impor berkas lokal tetap bisa dipakai tanpa masuk.'),
        field('Email atau ID pegawai', identifier),
        field('Kata sandi', password),
        loginError,
        submit,
        el('p', 'sidik-muted sidik-server-address', `Server: ${serverAddress}`)
    );

    // Signed in.
    const session = el('div', 'sidik-session');
    const who = el('div', 'sidik-who');
    const whoName = el('strong');
    const whoMail = el('span', 'sidik-muted');
    who.append(whoName, whoMail);
    const logout = el('button', 'sidik-button sidik-button-quiet', 'Keluar');
    logout.type = 'button';
    const topRow = el('div', 'sidik-session-row');
    topRow.append(who, logout);

    const searchRow = el('div', 'sidik-search-row');
    const search = el('input', 'sidik-input');
    search.type = 'search';
    search.name = 'cari';
    search.placeholder = 'Cari master';
    search.setAttribute('aria-label', 'Cari master');
    const reload = el('button', 'sidik-button sidik-button-quiet', 'Muat ulang');
    reload.type = 'button';
    searchRow.append(search, reload);

    const listError = el('p', 'sidik-error');
    listError.setAttribute('role', 'alert');
    listError.hidden = true;
    const listStatus = el('p', 'sidik-muted');
    listStatus.setAttribute('role', 'status');
    const list = el('ul', 'sidik-master-list');
    session.append(topRow, searchRow, listError, listStatus, list);

    root.append(title, checking, loginForm, session);
    host.replaceChildren(root);

    function renderList(state: Extract<ServerState, { kind: 'masuk' }>): void {
        list.replaceChildren();
        for (const master of state.daftar) {
            const item = el('li', 'sidik-master');
            const body = el('span', 'sidik-master-body');
            const name = el('span', 'sidik-master-name', master.nama);
            const meta = el('span', 'sidik-muted sidik-master-meta', metaOf(master));
            body.append(name, meta);
            if (master.kode_profil !== null) {
                body.append(el('span', 'sidik-master-code', master.kode_profil));
            }
            if (controller.bisaMembuka) {
                const open = el('button', 'sidik-master-open');
                open.type = 'button';
                open.append(body);
                open.disabled = state.membukaId !== undefined;
                open.setAttribute('aria-busy', String(state.membukaId === master.id));
                if (state.membukaId === master.id) {
                    open.append(el('span', 'sidik-master-opening', 'Membuka…'));
                }
                open.setAttribute('aria-label', `Buka ${master.nama}`);
                open.addEventListener('click', () => void controller.buka(master.id));
                item.append(open);
            } else {
                item.append(body);
            }
            list.append(item);
        }
    }

    function render(state: ServerState): void {
        checking.hidden = state.kind !== 'memeriksa';
        loginForm.hidden = state.kind !== 'keluar';
        session.hidden = state.kind !== 'masuk';
        // Never keep the password once an attempt is over, whatever the outcome; the identifier stays
        // so a typo is quick to fix.
        if (state.kind !== 'keluar' || !state.sibuk) {
            password.value = '';
        }

        if (state.kind === 'keluar') {
            submit.disabled = state.sibuk;
            submit.textContent = state.sibuk ? 'Masuk…' : 'Masuk';
            identifier.disabled = state.sibuk;
            password.disabled = state.sibuk;
            loginError.hidden = state.galat === undefined;
            loginError.textContent = state.galat ?? '';
        } else if (state.kind === 'masuk') {
            whoName.textContent = state.pengguna.nama;
            whoMail.textContent = state.pengguna.email ?? '';
            if (search.value !== state.cari && document.activeElement !== search) {
                search.value = state.cari;
            }
            reload.disabled = state.memuat;
            listError.hidden = state.galat === undefined;
            listError.textContent = state.galat ?? '';
            if (state.memuat) {
                listStatus.textContent = 'Memuat daftar…';
            } else if (state.daftar.length === 0) {
                listStatus.textContent = state.cari === '' ? 'Belum ada master aktif di server.' : 'Tidak ada master yang cocok.';
            } else {
                listStatus.textContent = `${state.daftar.length} master aktif`;
            }
            renderList(state);
        }
    }

    function onSubmit(event: SubmitEvent): void {
        event.preventDefault();
        void controller.login(identifier.value, password.value);
    }
    function onSearch(): void {
        void controller.muatUlang(search.value.trim());
    }
    const onReload = () => void controller.muatUlang(search.value.trim());
    const onLogout = () => void controller.logout();

    loginForm.addEventListener('submit', onSubmit);
    search.addEventListener('search', onSearch);
    reload.addEventListener('click', onReload);
    logout.addEventListener('click', onLogout);

    const unsubscribe = controller.subscribe(render);

    return {
        dispose() {
            unsubscribe();
            loginForm.removeEventListener('submit', onSubmit);
            search.removeEventListener('search', onSearch);
            reload.removeEventListener('click', onReload);
            logout.removeEventListener('click', onLogout);
        },
    };
}
