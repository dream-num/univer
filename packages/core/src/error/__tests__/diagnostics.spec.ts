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

import { afterEach, describe, expect, it, vi } from 'vitest';
import { diagnose, UniverError } from '../diagnostics';

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

describe('SDK diagnostics', () => {
    it('preserves the namespace, validates a complete batch and rejects forged members', () => {
        const entry = UniverError.Fail.Plugin.DuplicateRegistration;
        const before = UniverError.Fail;
        const extension = { LatePlugin: { InvalidName: { ...entry, code: 'U90001' } } } as const;
        expect(() => UniverError.extend({ ...extension, OtherPlugin: { Duplicate: entry } })).toThrow(/U10001/);
        expect(before).not.toHaveProperty('LatePlugin');
        UniverError.extend(extension);
        const registered = Reflect.get(before, 'LatePlugin').InvalidName;
        UniverError.extend(extension);
        expect(Reflect.get(before, 'LatePlugin').InvalidName).toBe(registered);
        expect(UniverError.Report).not.toHaveProperty('LatePlugin');
        expect(() => UniverError.extend({ LatePlugin: { InvalidName: { ...registered, action: 'report' } } })).toThrow(/LatePlugin/);
        expect(() => diagnose({ ...entry }, 'demo')).toThrow(/provider/);
        expect(() => diagnose(registered, 'demo')).toThrow(expect.objectContaining({ diagnosticCode: 'U90001' }));
    });

    it('rejects reserved sequence numbers before registering the provider', () => {
        const entry = UniverError.Fail.Plugin.MissingName;
        for (const code of ['U10000', 'U11000', 'U90100', 'U1234', 'U123456'] as const) {
            expect(() => UniverError.extend({ Invalid: { Name: { ...entry, code } } })).toThrow(/Invalid.Name/);
        }
        expect(UniverError.Fail).not.toHaveProperty('Invalid');
    });

    it('throws once without printing and keeps dynamic values out of production messages', () => {
        const output = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const fail = () => diagnose(UniverError.Fail.Plugin.DuplicateRegistration, 'private-name');
        expect(fail).toThrow(/private-name/);
        vi.stubEnv('NODE_ENV', 'production');
        expect(fail).toThrow(expect.objectContaining({
            diagnosticCode: 'U10001',
            message: '[Univer U10001] Duplicate plugin registration. https://docs.univer.ai/errors/U10001',
        }));
        expect(output).not.toHaveBeenCalled();
    });

    it('keeps the native exception and code if formatting fails', () => {
        UniverError.extend({
            Formatter: {
                Invalid: {
                    code: 'U90002',
                    action: 'fail',
                    summary: 'Invalid input.',
                    format: () => { throw new Error('bad formatter'); },
                    createError: (message) => new RangeError(message),
                },
            },
        });
        const entry = Reflect.get(UniverError.Fail, 'Formatter').Invalid;
        expect.assertions(4);
        try {
            diagnose(entry);
        } catch (error) {
            expect(error).toBeInstanceOf(RangeError);
            expect(error).toMatchObject({ diagnosticCode: 'U90002', message: expect.stringContaining('Invalid input.') });
            expect(Reflect.set(error as Error, 'diagnosticCode', 'U90003')).toBe(false);
            expect((error as Error).stack).toBeTruthy();
        }
    });

    it('reports a safe summary when an extension cannot construct its custom error', () => {
        UniverError.extend({
            BrokenFactory: {
                Invalid: {
                    code: 'U90003',
                    action: 'report',
                    summary: 'Invalid configuration.',
                    format: () => 'Invalid configuration.',
                    createError() {
                        throw new Error('broken factory');
                    },
                },
            },
        });
        const output = vi.fn();
        diagnose({ output }, Reflect.get(UniverError.Report, 'BrokenFactory').Invalid);
        expect(output).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ diagnosticCode: 'U90003' }));
    });

    it('reports once, isolates broken sinks and sends only safe fields to the host', () => {
        const entry = UniverError.Report.Plugin.VersionMismatch;
        const output = vi.spyOn(console, 'error').mockImplementation(() => {
            throw new Error('broken console');
        });
        const onReport = vi.fn().mockRejectedValue(new Error('offline'));
        expect(() => diagnose({ onReport }, entry, 'private-version', '2')).not.toThrow();
        expect(output).toHaveBeenCalledTimes(1);
        expect(onReport).toHaveBeenCalledExactlyOnceWith({ code: 'U10036', summary: 'Univer package versions differ.' });
        const broken = () => {
            throw new Error('offline');
        };
        expect(() => diagnose({ onReport: broken }, entry, '1', '2')).not.toThrow();
    });
});
