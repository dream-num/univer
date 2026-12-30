import { Injector } from '@univerjs/core';
import { ConfigProvider, render, unmount } from '@univerjs/design';
import enUS from '@univerjs/design/locale/en-US';
import { ThemeSwitcherService } from '@univerjs/ui';
import type { MountExample } from '../mount-example';
import type { IWorkbenchMountOptions } from '../workbench-settings';
import { Playground } from './Playground';
import './global.css';

export const mount: MountExample = (host, options) => {
    const injector = new Injector([[ThemeSwitcherService]]);
    const themes = injector.get(ThemeSwitcherService);
    let disposed = false;

    function update({ theme, direction }: IWorkbenchMountOptions) {
        themes.injectThemeToHead(theme);
        render(
            <ConfigProvider direction={direction} locale={enUS.design} mountContainer={document.body}>
                <Playground />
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
        update(options);
        return {
            dispose,
            async updateSettings(next) {
                if (!disposed) update(next);
            },
        };
    } catch (error) {
        dispose();
        throw error;
    }
};
