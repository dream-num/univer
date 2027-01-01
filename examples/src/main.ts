import { LOCALE_META } from '@univerjs/core';
import type { ExampleLoader } from './mount-example';
import { createExampleSwitcher } from './mount-example';
import { NAMA_STUDIO } from './sidik/nama';
import { getDefaultWorkbenchSettings, getWorkbenchTheme } from './workbench-settings';
import './global.css';

const loaders = {
    sidik: () => import('./sidik/mount'),
} satisfies Record<string, ExampleLoader>;

type ExampleName = keyof typeof loaders;

function getRequiredElement<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) {
        throw new Error(`Workbench element ${selector} was not found.`);
    }

    return element;
}

const host = getRequiredElement<HTMLElement>('#app');
const status = getRequiredElement<HTMLElement>('#workbench-status');
const switcher = createExampleSwitcher(host, loaders);
let navigation = 0;

// Studio has no settings menu: the language, region and look are fixed. Light or dark is the user's own choice
// inside Studio and is read there.
const settings = getDefaultWorkbenchSettings();

if (location.search) {
    const url = new URL(location.href);
    url.search = '';
    history.replaceState(null, '', url);
}

function getExampleName(): ExampleName {
    const name = location.hash.slice(1);
    if (Object.prototype.hasOwnProperty.call(loaders, name)) {
        return name as ExampleName;
    }

    history.replaceState(null, '', '#sidik');
    return 'sidik';
}

function showError(error: unknown) {
    status.hidden = false;
    status.dataset.error = 'true';
    status.textContent = error instanceof Error ? error.message : String(error);
}

function getMountOptions() {
    return {
        ...settings,
        theme: getWorkbenchTheme(settings.theme),
    };
}

function applyDocumentSettings() {
    const theme = getWorkbenchTheme(settings.theme);

    document.documentElement.lang = LOCALE_META[settings.locale].tag;
    document.documentElement.dir = settings.direction;
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.setProperty('--workbench-accent', theme.primary[600]);
}

async function openCurrentExample() {
    const request = ++navigation;
    const name = getExampleName();
    applyDocumentSettings();

    document.title = NAMA_STUDIO;
    host.setAttribute('aria-busy', 'true');
    status.hidden = false;
    delete status.dataset.error;
    status.textContent = `Memuat ${NAMA_STUDIO}…`;

    try {
        await switcher.open(name, getMountOptions());
    } catch (error) {
        if (request === navigation) {
            host.removeAttribute('aria-busy');
            showError(error);
        }
        return;
    }

    if (request === navigation) {
        host.removeAttribute('aria-busy');
        status.hidden = true;
    }
}

const onLocationChange = () => {
    openCurrentExample().catch((error) => {
        host.removeAttribute('aria-busy');
        showError(error);
    });
};

window.addEventListener('hashchange', onLocationChange);
onLocationChange();

import.meta.hot?.dispose(() => {
    navigation += 1;
    window.removeEventListener('hashchange', onLocationChange);
    switcher.dispose();
});
