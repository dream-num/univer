import { LocaleType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import {
    clearWorkbenchSettings,
    getDefaultWorkbenchSettings,
    getEffectiveWorkbenchRegion,
    getWorkbenchUIChromeVisibility,
    readWorkbenchSettings,
    WORKBENCH_LOCALES,
    writeWorkbenchSettings,
} from '../workbench-settings';

function readStoredSettings(value: unknown) {
    return readWorkbenchSettings({
        getItem: () => JSON.stringify(value),
    });
}

describe('readWorkbenchSettings', () => {
    it('keeps supported settings and rejects unknown stored values', () => {
        expect(readStoredSettings({
            device: 'mobile',
            locale: 'arSA',
            region: 'frFR',
            direction: 'rtl',
            theme: 'green',
            darkMode: true,
            ribbonType: 'simple',
            uiChrome: 'no-ribbon',
            zoomRatio: 1.25,
        })).toEqual({
            device: 'mobile',
            locale: 'ar-SA',
            region: 'fr-FR',
            direction: 'rtl',
            theme: 'green',
            darkMode: true,
            ribbonType: 'simple',
            uiChrome: 'no-ribbon',
            zoomRatio: 1.25,
        });
        expect(readStoredSettings({
            device: 'tablet',
            locale: 'unknown',
            region: 'moon',
            direction: 'sideways',
            theme: 'custom',
            darkMode: 'yes',
            ribbonType: 'compact',
            uiChrome: 'minimal',
            zoomRatio: 1.1,
        })).toEqual(getDefaultWorkbenchSettings());
        expect(readWorkbenchSettings({ getItem: () => '{invalid-json' })).toEqual(getDefaultWorkbenchSettings());
    });

    it('offers the interface packs shipped for both workbench products', () => {
        const sheets = Object.keys(import.meta.glob('../sheets/locales/*.ts'));
        const docs = Object.keys(import.meta.glob('../docs/locales/*.ts'));
        for (const paths of [sheets, docs]) {
            const tags = paths.map((path) => path.split('/').pop()!.slice(0, -3));
            expect([...WORKBENCH_LOCALES].sort()).toEqual(tags.sort());
        }
    });

    it('allows region-specific formatting without offering a missing interface pack', () => {
        const settings = readStoredSettings({ locale: LocaleType.ML_IN, region: LocaleType.ML_IN });
        expect(settings.locale).toBe(getDefaultWorkbenchSettings().locale);
        expect(settings.region).toBe(LocaleType.ML_IN);
    });

    it('supports every built-in locale and follows its default direction', () => {
        expect(readStoredSettings({ locale: 'fa-IR' }).direction).toBe('rtl');
        expect(readStoredSettings({ locale: 'fr-FR' }).direction).toBe('ltr');
        expect(readStoredSettings({ locale: 'ar-SA', direction: 'ltr' }).direction).toBe('ltr');
    });

    it('persists settings through local storage', () => {
        let storedValue: string | null = null;
        const storage = {
            getItem: () => storedValue,
            setItem: (_key: string, value: string) => {
                storedValue = value;
            },
        };
        const settings = {
            device: 'mobile',
            locale: 'en-US',
            region: 'fr-FR',
            direction: 'rtl',
            theme: 'purple',
            darkMode: true,
            ribbonType: 'collapsed',
            uiChrome: 'canvas-only',
            zoomRatio: 1.75,
        } as const;

        writeWorkbenchSettings(storage, settings);

        expect(readWorkbenchSettings(storage)).toEqual(settings);

        clearWorkbenchSettings({
            removeItem: () => {
                storedValue = null;
            },
        });
        expect(readWorkbenchSettings(storage)).toEqual(getDefaultWorkbenchSettings());
    });

    it('resolves automatic regions from language while preserving explicit regions', () => {
        expect(getEffectiveWorkbenchRegion({ locale: 'en-US', region: 'auto' })).toBe('en-US');
        expect(getEffectiveWorkbenchRegion({ locale: 'en-US', region: 'fr-FR' })).toBe('fr-FR');
    });

    it('maps UI chrome modes to the parts developers expect to keep visible', () => {
        expect(getWorkbenchUIChromeVisibility('full')).toEqual({
            footer: true,
            header: true,
            leftSidebar: true,
            toolbar: true,
        });
        expect(getWorkbenchUIChromeVisibility('no-ribbon')).toEqual({
            footer: true,
            header: true,
            leftSidebar: true,
            toolbar: false,
        });
        expect(getWorkbenchUIChromeVisibility('canvas-only')).toEqual({
            footer: false,
            header: false,
            leftSidebar: false,
            toolbar: false,
        });
    });
});
