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

export interface IDiagnosticEntry {
    readonly code: `U${number}`;
    readonly action: 'fail' | 'report';
    readonly summary: string;
    readonly format: (...args: never[]) => string;
    readonly createError?: (message: string, ...args: never[]) => Error;
}

export interface IDiagnosticError extends Error {
    readonly diagnosticCode: IDiagnosticEntry['code'];
}

// Operational failures never receive a developer code. Do not attach exception text or document data.
export interface IRecoveryEvent {
    readonly operation: string;
    readonly outcome: 'fallback' | 'skipped' | 'failed';
}

/** Supplied by the host, never inferred from a global instance. Only public fields reach onReport. */
export interface IDiagnosticContext {
    readonly source?: string;
    readonly output?: (error: IDiagnosticError) => void | Promise<void>;
    onRecovery?: (event: IRecoveryEvent) => void | Promise<void>;
    onReport?: (event: Pick<IDiagnosticEntry, 'code' | 'summary'>) => void | Promise<void>;
}

type TModule = Record<string, IDiagnosticEntry>;
type TModules = Record<string, TModule>;
export type TErrorModules<T extends TModules> = T;

const groups = {
    Plugin: {
        DuplicateRegistration: {
            code: 'U10001',
            action: 'fail',
            summary: 'Duplicate plugin registration.',
            format: (pluginName: string) => `[PluginService]: duplicated plugin name for "${pluginName}". Register the plugin once, before any plugin that depends on it.`,
        },
        MissingName: {
            code: 'U10002',
            action: 'fail',
            summary: 'Missing plugin name.',
            format: (className: string) => `[PluginService]: no plugin name for ${className}. Please assign a "pluginName" to your plugin.`,
        },
        InvalidType: {
            code: 'U10003',
            action: 'fail',
            summary: 'Invalid plugin type.',
            format: (className: string) => `[PluginService]: invalid plugin type for ${className}. Please assign a "type" to your plugin.`,
        },
        IncompatibleDependencyType: {
            code: 'U10004',
            action: 'fail',
            summary: 'Incompatible plugin dependency.',
            format: (plugin: string, dependency: string) =>
                `[PluginService]: cannot register a plugin with Univer type that depends on a plugin with other type. The dependent is ${plugin} and the dependency is ${dependency}.`,
        },
        VersionMismatch: {
            code: 'U10036',
            action: 'report',
            summary: 'Univer package versions differ.',
            format: (version: string, coreVersion: string) =>
                `Plugin version mismatch. Plugin ${version} differs from @univerjs/core ${coreVersion}. Registration will continue. Use the same version for all Univer packages.`,
        },
    },
    Command: {
        NotRegistered: {
            code: 'U10005',
            action: 'fail',
            summary: 'Command is not registered.',
            format: (id: string) => `[CommandService]: command "${id}" is not registered.`,
        },
        DuplicateRegistration: {
            code: 'U10006',
            action: 'fail',
            summary: 'Duplicate command registration.',
            format: (id: string) => `[CommandRegistry]: command "${id}" has been registered before.`,
        },
        DuplicateListener: {
            code: 'U10007',
            action: 'fail',
            summary: 'Duplicate command listener.',
            format: (listener: 'command' | 'collaboration') =>
                listener === 'collaboration' ? '[CommandService]: could not add a collab mutation listener twice.' : '[CommandService]: could not add a listener twice.',
        },
        RegistrationModeConflict: {
            code: 'U10008',
            action: 'fail',
            summary: 'Conflicting command registration modes.',
            format: () => 'Command has registered as a single command.',
            createError: (message: string) => new TypeError(message),
        },
        AsyncHandlerInSyncExecution: {
            code: 'U10009',
            action: 'fail',
            summary: 'Async handler in a synchronous command.',
            format: () => '[CommandService]: Command handler should not return a promise.',
            createError: (message: string) => new TypeError(message),
        },
    },
    Lifecycle: {
        StageRegression: {
            code: 'U10010',
            action: 'fail',
            summary: 'Lifecycle stage moved backwards.',
            format: () => '[LifecycleService]: lifecycle stage cannot go backward!',
        },
        StageLocked: {
            code: 'U10026',
            action: 'fail',
            summary: 'Reentrant stage change.',
            format: () => '[LifecycleService]: cannot set new stage when related logic is all handled!',
        },
    },
    Locale: {
        NotInitialized: {
            code: 'U10011',
            action: 'fail',
            summary: 'Locale resources unavailable.',
            format: () => '[LocaleService]: Locale not initialized',
        },
        InvalidLanguageTag: {
            code: 'U10027',
            action: 'fail',
            summary: 'Invalid language tag.',
            format: (input: string) => `Invalid BCP 47 language tag: ${input}`,
            createError: (message: string) => new RangeError(message),
        },
    },
    Univer: {
        UnitConstructorMissing: {
            code: 'U10012',
            action: 'fail',
            summary: 'Missing document constructor.',
            format: (type: number) => `[Univer]: No constructor registered for unit type ${type}.`,
        },
        MissingEventOrCallback: {
            code: 'U10035',
            action: 'fail',
            summary: 'Missing event or callback.',
            format: () => 'Cannot add empty event',
        },
    },
    Interceptor: {
        DuplicateRegistration: {
            code: 'U10013',
            action: 'fail',
            summary: 'Duplicate interceptor.',
            format: (service: 'SheetInterceptorService' | 'HTTPService') =>
                service === 'HTTPService' ? '[HTTPService]: The interceptor has already been registered!' : '[SheetInterceptorService]: Interceptor already exists!',
        },
    },
    Image: {
        SourceRequired: {
            code: 'U10014',
            action: 'fail',
            summary: 'Missing image source.',
            format: () => 'Image source is required. Please call setSource() before build().',
        },
        InvalidOpacity: {
            code: 'U10016',
            action: 'fail',
            summary: 'Invalid image opacity.',
            format: (host: 'Sheet' | 'PDF') => `${host} image opacity must be between 0 and 1.`,
            createError: (message: string) => new RangeError(message),
        },
    },
    DocumentModel: {
        InvalidColumnCount: {
            code: 'U10015',
            action: 'fail',
            summary: 'Invalid column count.',
            format: (section: 'Rich text' | 'Section') => `${section} column count must be a positive integer.`,
            createError: (message: string) => new RangeError(message),
        },
        InvalidDeleteRange: {
            code: 'U10017',
            action: 'fail',
            summary: 'Invalid text deletion range.',
            format: (field: 'count' | 'range') => `Delete ${field} cannot be negative.`,
            createError: (message: string) => new RangeError(message),
        },
        MissingBody: {
            code: 'U10018',
            action: 'fail',
            summary: 'Missing rich text body.',
            format: () => 'Invalid document data, body is required',
        },
        MissingInverseData: {
            code: 'U10019',
            action: 'fail',
            summary: 'Missing data for inverse text operations.',
            format: (action: 'DELETE' | 'RETAIN') =>
                `Can not invert ${action} action without ${action === 'DELETE' ? 'body' : 'oldBody'} property, makeInvertible must be called first.`,
        },
        ResetUnitMismatch: {
            code: 'U10020',
            action: 'fail',
            summary: 'Snapshot belongs to another document.',
            format: () => 'Cannot reset a document model with a different unit id!',
        },
        ReversedSelection: {
            code: 'U10021',
            action: 'fail',
            summary: 'Reversed text selection.',
            format: (endOffset: number, startOffset: number) =>
                `Cannot make a doc selection when endOffset ${endOffset} is less than startOffset ${startOffset}.`,
        },
        RunContainsBreak: {
            code: 'U10022',
            action: 'fail',
            summary: 'Break inside a text run.',
            format: () => 'Rich text run replacement cannot contain paragraph or section breaks.',
            createError: (message: string) => new RangeError(message),
        },
        StaleChildHandle: {
            code: 'U10023',
            action: 'fail',
            summary: 'Stale rich text child.',
            format: () => 'Rich text child handle is no longer valid.',
        },
        StaleRunHandle: {
            code: 'U10024',
            action: 'fail',
            summary: 'Stale text run.',
            format: () => 'Rich text run handle is no longer valid.',
        },
    },
    Instance: {
        DuplicateUnitId: {
            code: 'U10025',
            action: 'fail',
            summary: 'Duplicate document ID.',
            format: (newUnitId: string) =>
                `[UniverInstanceService]: cannot create a unit with the same unit id: ${newUnitId}.`,
        },
    },
    ObjectPermission: {
        DuplicateRuleModel: {
            code: 'U10028',
            action: 'fail',
            summary: 'Duplicate permission rule model.',
            format: () => 'Object permission rule model already registered.',
        },
        RuleModelMissing: {
            code: 'U10029',
            action: 'fail',
            summary: 'Missing permission rule model.',
            format: () => 'Object permission rule model is not registered.',
        },
    },
    Permission: {
        PointNotRegistered: {
            code: 'U10030',
            action: 'fail',
            summary: 'Unknown permission point.',
            format: (id: string) => `[PermissionService]: ${id} permissionPoint does not exist!`,
        },
    },
    Resource: {
        DuplicateRegistration: {
            code: 'U10031',
            action: 'fail',
            summary: 'Duplicate resource handler.',
            format: (resourceName: string) => `the pluginName is registered {${resourceName}}`,
        },
    },
    SheetModel: {
        DuplicateInterceptor: {
            code: 'U10032',
            action: 'fail',
            summary: 'Sheet view interceptor already installed.',
            format: () => '[SheetViewModel]: Interceptor already registered.',
        },
    },
    UndoRedo: {
        NestedBatch: {
            code: 'U10033',
            action: 'fail',
            summary: 'Nested undo batch.',
            format: () => '[LocalUndoRedoService]: cannot batching undo redo twice at the same time!',
        },
        NestedGroup: {
            code: 'U10034',
            action: 'fail',
            summary: 'Nested undo group.',
            format: () => '[LocalUndoRedoService]: cannot group undo redo twice at the same time!',
        },
    },
} as const satisfies TModules;

/** Plugin packages augment this interface and call UniverError.extend in the same module. */
export interface IUniverErrorModules extends TErrorModules<typeof groups> {}

type TMembers<M, A> = {
    readonly [K in keyof M as M[K] extends { action: A } ? K : never]: M[K]
};

type TBranch<A> = {
    readonly [M in keyof IUniverErrorModules as
    keyof TMembers<IUniverErrorModules[M], A> extends never ? never : M]: TMembers<IUniverErrorModules[M], A>
};

const fail: TModules = Object.create(null);
const report: TModules = Object.create(null);
const entries = new Map<string, IDiagnosticEntry>();
const modules = new Map<string, TModule>();

function sameDefinition(a: IDiagnosticEntry, b: IDiagnosticEntry): boolean {
    return a.code === b.code && a.action === b.action && a.summary === b.summary &&
        a.format === b.format && a.createError === b.createError;
}

const validName = /^[A-Z][A-Za-z0-9]*$/;

function validateDefinition(name: string, key: string, value: IDiagnosticEntry): IDiagnosticEntry {
    const entry = Object.freeze({ ...value });
    const { code, action, summary, format, createError } = entry;

    // Core has three sequence digits. Other packages have two. Zero is reserved.
    const validCode = typeof code === 'string' && /^U[1-9]\d{4}$/.test(code) &&
        (code.startsWith('U10') ? code !== 'U10000' : !code.endsWith('00'));
    if (!validName.test(key) || !validCode || (action !== 'fail' && action !== 'report') ||
        typeof summary !== 'string' || !summary.trim() || typeof format !== 'function' ||
        (createError !== undefined && typeof createError !== 'function')) {
        throw new Error(`[UniverError] Invalid definition for ${name}.${key}.`);
    }
    return entry;
}

function extend(definitions: TModules): void {
    const pending = new Map<string, TModule>();
    const codes = new Set<string>();

    for (const [name, members] of Object.entries(definitions)) {
        const previous = modules.get(name);
        const next: TModule = Object.create(null);
        if (!validName.test(name) || !members || !Object.keys(members).length) {
            throw new Error(`[UniverError] Invalid diagnostic module "${name}".`);
        }
        for (const [key, value] of Object.entries(members)) {
            const entry = validateDefinition(name, key, value);
            if (previous && (!previous[key] || !sameDefinition(previous[key], entry))) {
                throw new Error(`[UniverError] Conflicting provider for ${name}.${key}. Check package versions and entry points.`);
            }
            if (codes.has(entry.code) || (!previous && entries.has(entry.code))) {
                throw new Error(`[UniverError] Duplicate code ${entry.code} at ${name}.${key}.`);
            }
            codes.add(entry.code);
            next[key] = entry;
        }
        if (!previous) {
            pending.set(name, next);
        } else if (Object.keys(previous).length !== Object.keys(next).length) {
            throw new Error(`[UniverError] Conflicting provider for ${name}.`);
        }
    }

    // Publish only after the entire batch passes. Never replace an existing module.
    for (const [name, members] of pending) {
        modules.set(name, members);
        for (const entry of Object.values(members)) {
            entries.set(entry.code, entry);
        }
        for (const action of ['fail', 'report'] as const) {
            const selected = Object.entries(members).filter(([, entry]) => entry.action === action);
            if (selected.length) {
                Object.defineProperty(action === 'fail' ? fail : report, name, {
                    enumerable: true,
                    value: Object.freeze(Object.fromEntries(selected)),
                });
            }
        }
    }
}

export const UniverError = Object.freeze({
    Fail: fail as TBranch<'fail'>,
    Report: report as TBranch<'report'>,
    extend,
});

extend(groups);

// Inlined by the SDK build. A standalone browser without a build flag uses the safe message.
declare const process: { env: { NODE_ENV?: string } };

function messageFor(entry: IDiagnosticEntry, args: unknown[], source?: string): string {
    let text = entry.summary;
    try {
        if (process.env.NODE_ENV !== 'production') {
            text = entry.format(...args as never[]);
            if (source) text += `\n${source}`;
        }
    } catch {
        // A missing build flag or a broken formatter must not hide the diagnostic.
    }
    return `[Univer ${entry.code}] ${text} https://docs.univer.ai/errors/${entry.code}`;
}

function createDiagnostic(entry: IDiagnosticEntry, message: string, args: unknown[]): IDiagnosticError {
    const descriptor = { value: entry.code, enumerable: true };
    if (entry.createError) {
        try {
            const error = entry.createError(message, ...args as never[]);
            return Object.defineProperty(error, 'diagnosticCode', descriptor) as IDiagnosticError;
        } catch {
            // A broken custom factory cannot turn a report into an exception or mask the code.
        }
    }
    return Object.defineProperty(new Error(message), 'diagnosticCode', descriptor) as IDiagnosticError;
}

/**
 * Observe a failure handled locally. Use a static operation name. Never forward the cause,
 * request, identifiers or retry payload to a remote observer.
 */
export function trackRecovery(event: IRecoveryEvent, context?: IDiagnosticContext): void {
    const { operation, outcome } = event;
    try {
        if (context?.onRecovery) {
            context.onRecovery({ operation, outcome })?.catch(() => undefined);
        } else {
            console.warn(`[Univer] ${operation}: ${outcome}`);
        }
    } catch {
        // Monitoring must never interrupt the fallback or turn it into a rejected promise.
    }
}

function deliver(context: IDiagnosticContext, entry: IDiagnosticEntry, error: IDiagnosticError): void {
    try {
        if (context.output) {
            context.output(error)?.catch(() => undefined);
        } else {
            console.error(error.message);
        }
    } catch {
        // A failed console sink must not suppress an independent host report.
    }
    try {
        context.onReport?.({ code: entry.code, summary: entry.summary })?.catch(() => undefined);
    } catch {
        // Reporting is best effort and must not change the caller's control flow.
    }
}

type TEntry<A> = IDiagnosticEntry & { readonly action: A };

export function diagnose<E extends TEntry<'fail'>>(entry: E, ...args: Parameters<NoInfer<E>['format']>): never;
export function diagnose<E extends TEntry<'report'>>(entry: E, ...args: Parameters<NoInfer<E>['format']>): void;
export function diagnose<E extends TEntry<'report'>>(context: IDiagnosticContext, entry: E, ...args: Parameters<NoInfer<E>['format']>): void;
/** Reject at an existing Promise boundary, without turning a rejection into a synchronous throw. */
export function diagnose<E extends TEntry<'fail'>>(context: { reject: true }, entry: E, ...args: Parameters<NoInfer<E>['format']>): Promise<never>;
export function diagnose(first: IDiagnosticEntry | IDiagnosticContext | { reject: true }, ...args: unknown[]): void | Promise<never> {
    const context = first && !('code' in first) ? first : undefined;
    const entry = (context ? args.shift() : first) as IDiagnosticEntry;
    const reject = context && 'reject' in context;
    if (!entry || entries.get(entry.code) !== entry || (context && entry.action !== (reject ? 'fail' : 'report'))) {
        throw new Error('[UniverError] Unknown diagnostic. Load its provider entry point using the same copy of @univerjs/core.');
    }

    const message = messageFor(entry, args, reject ? undefined : context?.source);
    const diagnostic = createDiagnostic(entry, message, args);
    if (reject) return Promise.reject(diagnostic);
    if (entry.action === 'fail') {
        throw diagnostic;
    }
    deliver(context ?? {}, entry, diagnostic);
}
