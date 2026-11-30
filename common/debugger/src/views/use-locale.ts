import type { BuiltInLocale } from '@univerjs/core';
import { BUILT_IN_LOCALES, IConfigService, LocaleService, LocaleType } from '@univerjs/core';
import { useDependency } from '@univerjs/ui';
import { useCallback, useEffect } from 'react';
import type { IUniverDebuggerConfig } from '../config/config';
import { DEBUGGER_PLUGIN_CONFIG_KEY } from '../config/config';

const localeLabels: Record<BuiltInLocale, string> = {
    [LocaleType.AR_SA]: 'العربية',
    [LocaleType.CA_ES]: 'Català',
    [LocaleType.DE_DE]: 'Deutsch',
    [LocaleType.EN_US]: 'English',
    [LocaleType.ES_ES]: 'Español',
    [LocaleType.FA_IR]: 'فارسی',
    [LocaleType.FR_FR]: 'Français',
    [LocaleType.ID_ID]: 'Bahasa Indonesia',
    [LocaleType.IT_IT]: 'Italiano',
    [LocaleType.JA_JP]: '日本語',
    [LocaleType.KO_KR]: '한국어',
    [LocaleType.PL_PL]: 'Polski',
    [LocaleType.PT_BR]: 'Português (Brasil)',
    [LocaleType.RU_RU]: 'Русский',
    [LocaleType.SK_SK]: 'Slovenčina',
    [LocaleType.VI_VN]: 'Tiếng Việt',
    [LocaleType.ZH_CN]: '简体中文',
    [LocaleType.ZH_HK]: '繁體中文（香港）',
    [LocaleType.ZH_TW]: '繁體中文（台灣）',
};

export function useLocale() {
    const configService = useDependency(IConfigService);
    const localeService = useDependency(LocaleService);
    const configs = configService.getConfig<IUniverDebuggerConfig>(DEBUGGER_PLUGIN_CONFIG_KEY);
    const localeLoader = configs?.localeLoader;

    const loadLocales = useCallback(async (locale: BuiltInLocale) => {
        if (!localeLoader) {
            throw new Error('[UniverDebuggerPlugin]: localeLoader is required.');
        }
        const localePack = await localeLoader(locale);

        localeService.load({
            [locale]: localePack,
        });
    }, [localeLoader, localeService]);

    useEffect(() => {
        const stored = localStorage.getItem('local.locale');
        const locale = BUILT_IN_LOCALES.find((tag) => tag === stored);

        if (locale) {
            loadLocales(locale).then(() => {
                localeService.setLocale(locale);
            });
        }
    }, [loadLocales, localeService]);

    const onSelect = async (value: BuiltInLocale) => {
        await loadLocales(value);

        localeService.setLocale(value);

        localStorage.setItem('local.locale', value);
    };

    return {
        type: 'subItem' as const,
        children: '🌐 Languages',
        options: BUILT_IN_LOCALES.map((locale) => ({
            type: 'radio' as const,
            value: localeService.getCurrentLocale(),
            options: [{
                label: localeLabels[locale],
                value: locale,
            }],
            onSelect: () => onSelect(locale),
        })),
    };
}
