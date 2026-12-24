import { Injector, LocaleService } from '@univerjs/core';
import { ConfigProvider, render, unmount } from '@univerjs/design';
import { ThemeSwitcherService } from '@univerjs/ui';
import type { MountExample } from '../mount-example';
import type { IWorkbenchMountOptions, WorkbenchLocale } from '../workbench-settings';
import type enUS from './locale/en-US';
import { Playground } from './Playground';
import './global.css';

async function loadLocale(locale: WorkbenchLocale): Promise<typeof enUS> {
    return (await import(`./locale/${locale}.ts`)).default;
}

export const mount: MountExample = async (host, options) => {
    let pack = await loadLocale(options.locale);
    const injector = new Injector([[ThemeSwitcherService], [LocaleService]]);
    const localeService = injector.get(LocaleService);
    const themes = injector.get(ThemeSwitcherService);
    let disposed = false;

    function update({ theme, locale, direction }: IWorkbenchMountOptions) {
        themes.injectThemeToHead(theme);
        localeService.setLocale(locale);
        localeService.setDirection(direction);
        render(
            <ConfigProvider direction={direction} locale={pack.design} mountContainer={document.body}>
                <Playground localeService={localeService} />
            </ConfigProvider>,
            host
        );
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        unmount(host);
        injector.dispose();
    }

    try {
        localeService.load({ [options.locale]: pack });
        update(options);
        return {
            dispose,
            async updateSettings(next) {
                if (disposed) return;
                if (next.locale !== localeService.getCurrentLocale()) {
                    const nextPack = await loadLocale(next.locale);
                    if (disposed) return;
                    pack = nextPack;
                    localeService.load({ [next.locale]: pack });
                }
                update(next);
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
};
