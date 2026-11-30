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
 * BCP 47 tags used by Univer. Use BUILT_IN_LOCALES for the bundled interface languages.
 */
export enum LocaleType {
    EN_US = 'en-US',
    FR_FR = 'fr-FR',
    ZH_CN = 'zh-CN',
    RU_RU = 'ru-RU',
    ZH_TW = 'zh-TW',
    ZH_HK = 'zh-HK',
    VI_VN = 'vi-VN',
    FA_IR = 'fa-IR',
    JA_JP = 'ja-JP',
    KO_KR = 'ko-KR',
    ES_ES = 'es-ES',
    CA_ES = 'ca-ES',
    SK_SK = 'sk-SK',
    PT_BR = 'pt-BR',
    DE_DE = 'de-DE',
    IT_IT = 'it-IT',
    ID_ID = 'id-ID',
    PL_PL = 'pl-PL',
    AR_SA = 'ar-SA',

    // Additional tags used by formatting, document language rules and package-specific locales.
    AM_ET = 'am-ET',
    AM_ETHI_ET = 'am-Ethi-ET',
    AR_ARAB_DZ = 'ar-Arab-DZ',
    AR_ARAB_MA = 'ar-Arab-MA',
    AR_ARAB_MR = 'ar-Arab-MR',
    AR_DZ = 'ar-DZ',
    AR_MA = 'ar-MA',
    AR_MR = 'ar-MR',
    AS_IN = 'as-IN',
    BE_BY_TARASK = 'be-BY-tarask',
    BN_BD = 'bn-BD',
    BN_IN = 'bn-IN',
    BRX_IN = 'brx-IN',
    BS_CYRL_BA = 'bs-Cyrl-BA',
    CCP_CAKM = 'ccp-Cakm',
    CCP_CAKM_BD = 'ccp-Cakm-BD',
    CCP_CAKM_IN = 'ccp-Cakm-IN',
    CS_CZ = 'cs-CZ',
    DE_1901 = 'de-1901',
    DE_1996 = 'de-1996',
    DE_CH = 'de-CH',
    DE_CH_1901 = 'de-CH-1901',
    DV_LATN_MV = 'dv-Latn-MV',
    DV_MV = 'dv-MV',
    DZ_BT = 'dz-BT',
    EL_MONOTON = 'el-monoton',
    EL_POLYTON = 'el-polyton',
    EN_AE = 'en-AE',
    EN_AU = 'en-AU',
    EN_CA = 'en-CA',
    EN_GB = 'en-GB',
    EN_IE = 'en-IE',
    EN_IN = 'en-IN',
    EN_LATN_AE = 'en-Latn-AE',
    EN_LATN_MV = 'en-Latn-MV',
    EN_LATN_SD = 'en-Latn-SD',
    EN_LATN_ZW = 'en-Latn-ZW',
    EN_MV = 'en-MV',
    EN_SD = 'en-SD',
    EN_US_POSIX = 'en-US-posix',
    EN_US_U_VA_POSIX = 'en-US-u-va-posix',
    EN_ZW = 'en-ZW',
    ES_419 = 'es-419',
    ES_AR = 'es-AR',
    ES_BO = 'es-BO',
    ES_CL = 'es-CL',
    ES_CO = 'es-CO',
    ES_EC = 'es-EC',
    ES_MX = 'es-MX',
    ES_PY = 'es-PY',
    ES_UY = 'es-UY',
    ES_VE = 'es-VE',
    FA_ARAB_IR = 'fa-Arab-IR',
    FF_ADLM_BF = 'ff-Adlm-BF',
    FF_ADLM_CM = 'ff-Adlm-CM',
    FF_ADLM_GN = 'ff-Adlm-GN',
    FF_ADLM_GW = 'ff-Adlm-GW',
    FF_ADLM_NE = 'ff-Adlm-NE',
    FF_ADLM_SN = 'ff-Adlm-SN',
    FF_LATN_SN = 'ff-Latn-SN',
    FI_FI = 'fi-FI',
    FR_CA = 'fr-CA',
    FR_CH = 'fr-CH',
    FR_LATN_MA = 'fr-Latn-MA',
    FR_LATN_SY = 'fr-Latn-SY',
    FR_LATN_TN = 'fr-Latn-TN',
    FR_MA = 'fr-MA',
    FR_SY = 'fr-SY',
    FR_TN = 'fr-TN',
    GU_IN = 'gu-IN',
    HI_IN = 'hi-IN',
    HI_LATN = 'hi-Latn',
    HI_LATN_IN = 'hi-Latn-IN',
    IS_IS = 'is-IS',
    IT_CH = 'it-CH',
    LA_X_CLASSIC = 'la-x-classic',
    LA_X_LITURGIC = 'la-x-liturgic',
    ML_IN = 'ml-IN',
    MN_CYRL = 'mn-Cyrl',
    MN_CYRL_X_LMC = 'mn-Cyrl-x-lmc',
    MR_IN = 'mr-IN',
    MUL_ETHI = 'mul-Ethi',
    NE_IN = 'ne-IN',
    NE_NP = 'ne-NP',
    NL_NL = 'nl-NL',
    NQO_GN = 'nqo-GN',
    NQO_NKOO_GN = 'nqo-Nkoo-GN',
    OR_IN = 'or-IN',
    PA_GURU = 'pa-Guru',
    PA_IN = 'pa-IN',
    PAP_029 = 'pap-029',
    PAP_LATN_029 = 'pap-Latn-029',
    QU_LATN_BO = 'qu-Latn-BO',
    QUZ_BO = 'quz-BO',
    SA_IN = 'sa-IN',
    SH_CYRL = 'sh-Cyrl',
    SH_LATN = 'sh-Latn',
    SQ_LATN_MK = 'sq-Latn-MK',
    SQ_MK = 'sq-MK',
    SR_CYRL = 'sr-Cyrl',
    SR_CYRL_BA = 'sr-Cyrl-BA',
    SR_LATN_RS = 'sr-Latn-RS',
    SV_SE = 'sv-SE',
    SYR_SY = 'syr-SY',
    SYR_SYRC_SY = 'syr-Syrc-SY',
    TA_IN = 'ta-IN',
    TA_LK = 'ta-LK',
    TA_TAML_LK = 'ta-Taml-LK',
    TE_IN = 'te-IN',
    TH_TH = 'th-TH',
    TR_TR = 'tr-TR',
    TZM_ARAB_MA = 'tzm-Arab-MA',
    TZM_TFNG_MA = 'tzm-Tfng-MA',
    UK_UA = 'uk-UA',
    UZ_LATN_UZ = 'uz-Latn-UZ',
    YRL_LATN_CO = 'yrl-Latn-CO',
    YRL_LATN_VE = 'yrl-Latn-VE',
    ZH_HANS_CN = 'zh-Hans-CN',
    ZH_HANT_HK = 'zh-Hant-HK',
    ZH_HANT_MO = 'zh-Hant-MO',
    ZH_LATN_PINYIN = 'zh-Latn-pinyin',
    ZH_MO = 'zh-MO',
}

type LocaleDirection = 'ltr' | 'rtl';

interface ILocaleMeta {
    name: string;
    tag: string;
    direction: LocaleDirection;
    numberingSystem?: string;
}

/** Metadata for the bundled interface language packs. */
const builtInLocaleMeta = {
    [LocaleType.EN_US]: {
        name: 'English',
        tag: LocaleType.EN_US,
        direction: 'ltr',
    },
    [LocaleType.FR_FR]: {
        name: 'Français',
        tag: LocaleType.FR_FR,
        direction: 'ltr',
    },
    [LocaleType.ZH_CN]: {
        name: '简体中文',
        tag: LocaleType.ZH_CN,
        direction: 'ltr',
    },
    [LocaleType.RU_RU]: {
        name: 'Русский',
        tag: LocaleType.RU_RU,
        direction: 'ltr',
    },
    [LocaleType.ZH_TW]: {
        name: '繁體中文',
        tag: LocaleType.ZH_TW,
        direction: 'ltr',
    },
    [LocaleType.ZH_HK]: {
        name: '繁體中文（香港）',
        tag: LocaleType.ZH_HK,
        direction: 'ltr',
    },
    [LocaleType.VI_VN]: {
        name: 'Tiếng Việt',
        tag: LocaleType.VI_VN,
        direction: 'ltr',
    },
    [LocaleType.FA_IR]: {
        name: 'فارسی',
        tag: LocaleType.FA_IR,
        direction: 'rtl',
        numberingSystem: 'arabext',
    },
    [LocaleType.JA_JP]: {
        name: '日本語',
        tag: LocaleType.JA_JP,
        direction: 'ltr',
    },
    [LocaleType.KO_KR]: {
        name: '한국어',
        tag: LocaleType.KO_KR,
        direction: 'ltr',
    },
    [LocaleType.ES_ES]: {
        name: 'Español',
        tag: LocaleType.ES_ES,
        direction: 'ltr',
    },
    [LocaleType.CA_ES]: {
        name: 'Català',
        tag: LocaleType.CA_ES,
        direction: 'ltr',
    },
    [LocaleType.SK_SK]: {
        name: 'Slovenčina',
        tag: LocaleType.SK_SK,
        direction: 'ltr',
    },
    [LocaleType.PT_BR]: {
        name: 'Português (Brasil)',
        tag: LocaleType.PT_BR,
        direction: 'ltr',
    },
    [LocaleType.DE_DE]: {
        name: 'Deutsch',
        tag: LocaleType.DE_DE,
        direction: 'ltr',
    },
    [LocaleType.IT_IT]: {
        name: 'Italiano',
        tag: LocaleType.IT_IT,
        direction: 'ltr',
    },
    [LocaleType.ID_ID]: {
        name: 'Bahasa Indonesia',
        tag: LocaleType.ID_ID,
        direction: 'ltr',
    },
    [LocaleType.PL_PL]: {
        name: 'Polski',
        tag: LocaleType.PL_PL,
        direction: 'ltr',
    },
    [LocaleType.AR_SA]: {
        name: 'العربية',
        tag: LocaleType.AR_SA,
        direction: 'rtl',
        numberingSystem: 'arab',
    },
} satisfies Partial<Record<LocaleType, ILocaleMeta>>;

export type BuiltInLocale = keyof typeof builtInLocaleMeta;

export const LOCALE_META: Record<BuiltInLocale, ILocaleMeta> & Partial<Record<LocaleType, ILocaleMeta>> = builtInLocaleMeta;

export const BUILT_IN_LOCALES: readonly BuiltInLocale[] = Object.freeze(Object.keys(LOCALE_META) as BuiltInLocale[]);

// Currently registered primary language subtags have two or three letters.
// Capture the formatting fields separately from variants, extensions and private use.
const localeTagPattern = /^([a-z]{2,3}(?:-[a-z]{3}){0,3})(?:-([a-z]{4}))?(?:-([a-z]{2}|[0-9]{3}))?((?:-(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3}))*)((?:-[0-9a-wy-z](?:-[a-z0-9]{2,8})+)*)(-x(?:-[a-z0-9]{1,8})+)?$/i;

// Only the irregular grandfathered tags need a separate grammar (RFC 5646 §2.1).
const irregularTags = ('en-GB-oed i-ami i-bnn i-default i-enochian i-hak i-klingon i-lux i-mingo i-navajo ' +
    'i-pwn i-tao i-tay i-tsu sgn-BE-FR sgn-BE-NL sgn-CH-DE').split(' ');

function parseLocaleTag(region: string | undefined): string | undefined {
    if (typeof region !== 'string') return undefined;
    if (/^[a-z0-9-]+$/i.test(region)) {
        const parts = region.match(localeTagPattern);
        if (parts) {
            const [, language, script, territory, variants, extensions, privateUse = ''] = parts;
            const variantTags = variants.toLowerCase().split('-');
            const singletons = extensions.toLowerCase().match(/-[a-z0-9](?=-)/g) ?? [];
            if (new Set(variantTags).size === variantTags.length && new Set(singletons).size === singletons.length) {
                return language.toLowerCase() + (script ? `-${script[0].toUpperCase()}${script.slice(1).toLowerCase()}` : '') +
                    (territory ? `-${territory.toUpperCase()}` : '') + (variants + extensions + privateUse).toLowerCase();
            }
        } else {
            if (/^x(?:-[a-z0-9]{1,8})+$/i.test(region)) return region.toLowerCase();
            const grandfathered = irregularTags.find((tag) => tag.toLowerCase() === region.toLowerCase());
            if (grandfathered) return grandfathered;
        }
    }
    return undefined;
}

/**
 * Normalize the casing of a recognized tag.
 * Preserve unrecognized strings for callers that provide their own fallback.
 * @example getRegionTag('zh-cn') // 'zh-CN'
 */
export function getRegionTag(region: string = ''): string {
    return parseLocaleTag(region) ?? region;
}

/**
 * Validate a locale or region input and normalize BCP 47 subtag casing without host locale data.
 * @throws {RangeError} If the input is malformed.
 * @example normalizeLocaleTag('sr-latn-rs') // 'sr-Latn-RS'
 * @internal
 */
export function normalizeLocaleTag(input: string): string {
    const tag = parseLocaleTag(input);
    if (tag === undefined) throw new RangeError(`Invalid BCP 47 language tag: ${input}`);
    return tag;
}

/**
 * Read a tag from a snapshot or saved preference without changing its serialized spelling.
 * Missing, malformed and unassigned long primary language subtags yield undefined.
 * Private-use and grandfathered tags remain valid identifiers for custom language packs.
 * @example getStoredLocaleTag(workbook.getSnapshot().locale) === LocaleType.ZH_CN
 * @public
 */
export function getStoredLocaleTag(input: unknown): string | undefined {
    // Compatibility: remove compact spelling conversion when legacy snapshots and preferences are retired.
    return typeof input === 'string' ? parseLocaleTag(input.replace(/^([a-z]{2,3})([A-Z]{2})$/, '$1-$2')) : undefined;
}

// Formatting typically reuses one region across a sheet.
let lastRegion: string | undefined;
let lastLocale: Intl.Locale | undefined;

export function getRegionLocale(region: string): Intl.Locale | undefined {
    if (region !== lastRegion) {
        lastRegion = region;
        try {
            lastLocale = new Intl.Locale(getRegionTag(region));
        } catch (error) {
            if (!(error instanceof RangeError)) throw error;
            lastLocale = undefined;
        }
    }
    return lastLocale;
}

/**
 * Select the tag for native formatting. Tags the host cannot represent, including private-use-only
 * tags, use en-US. The configured UI language and region retain their original identities.
 * @example getIntlLocaleTag('x-univer') // 'en-US'
 * @internal
 */
export function getIntlLocaleTag(locale: string): string {
    return getRegionLocale(locale)?.toString() ?? LocaleType.EN_US;
}
