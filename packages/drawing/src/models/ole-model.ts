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

import type { IBaseAttachment, IDisposable } from '@univerjs/core';
import { sha256, UniverInstanceType } from '@univerjs/core';
import type { IImageData } from './image-model-interface';

export const OLE_RESOURCE_NAME = 'UNIVER_OLE_ATTACHMENT_PLUGIN';
export const OLE_MAX_RESOURCE_BYTES = 50 * 1024 * 1024;

export interface IOleDrawing extends IImageData {
    oleAttachmentId: string;
    /** Per-occurrence display and download name; original attachment metadata stays intact. */
    oleFileName?: string;
    oleOnlineUnit?: IOleOnlineUnit;
}

export interface IOleOnlineUnit {
    unitId: string;
    type: UniverInstanceType;
}

export function getOleOfficeType(mimeType: string): UniverInstanceType | undefined {
    switch (mimeType) {
        case 'application/vnd.ms-excel':
        case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
            return UniverInstanceType.UNIVER_SHEET;
        case 'application/msword':
        case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
            return UniverInstanceType.UNIVER_DOC;
        case 'application/vnd.ms-powerpoint':
        case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
            return UniverInstanceType.UNIVER_SLIDE;
        default:
            return undefined;
    }
}

export interface IOleFile {
    name: string;
    mimeType: string;
    size: number;
    sha256: string;
    data?: string;
    attachment?: IBaseAttachment;
}

export interface IOleRelationship {
    id: string;
    relationshipType: string;
    target: string;
    external: boolean;
}

export interface IOleObject {
    id: string;
    hostPart: string;
    fileName?: string;
    subUnitId: string;
    drawingId: string;
    initialGeometry?: object;
    shapeId: string;
    progId: string;
    relationshipId: string;
    external: boolean;
    status: 'ready' | 'opaque' | 'missing' | 'external-unavailable';
    rawFileId: string | null;
    fileId: string | null;
    xml: string;
    relationships: IOleRelationship[];
    parts: Record<string, string>;
    legacy?: {
        hostPart: string;
        xml: string;
        shapeTypes: string[];
        relationships: IOleRelationship[];
    };
}

export interface IOleResource {
    files: Record<string, IOleFile>;
    objects: Record<string, IOleObject>;
}

export interface IOleAttachmentContext {
    unitId?: string;
    unitType?: UniverInstanceType;
}

export interface IOlePrepareContext {
    sourceUnitId?: string;
    sourceUnitType?: UniverInstanceType;
    targetUnitType?: UniverInstanceType;
}

/** The online adapter follows the application's existing attachment upload/read contract. */
export interface IOleAttachmentIo {
    upload: (file: File, targetUnitId: string, context?: IOleAttachmentContext) => Promise<IBaseAttachment>;
    read: (attachment: IBaseAttachment, signal?: AbortSignal, context?: IOleAttachmentContext) => Promise<Uint8Array>;
}

export interface IOlePreviewRequest {
    unitId: string;
    attachmentId: string;
    name: string;
    mimeType: string;
    bytes: Uint8Array;
    signal: AbortSignal;
}

export type OleConversionStage = 'reading' | 'uploading' | 'converting' | 'creating' | 'saving';

/** Existing Unit attachments are converted by reference. JSON attachments upload their bytes once. */
export type IOleOnlineConversionRequest = Omit<IOlePreviewRequest, 'bytes'> & {
    onProgress?: (stage: OleConversionStage) => void;
} & ({ fileId: string; bytes?: never } | { bytes: Uint8Array; fileId?: never });

export interface IOleConfig {
    /** Whether this exact host Unit is backed by the collaboration server. */
    isCollaborative?: (unitId: string) => boolean;
    /** Resolve the current application URL on each Open action; URLs are never persisted. */
    getLink?: (unitId: string, type: UniverInstanceType) => string;
    /** Explicitly create an independent online Unit and return its durable identity. */
    convertToOnline?: (request: IOleOnlineConversionRequest) => Promise<IOleOnlineUnit>;
    attachmentIo?: IOleAttachmentIo;
    /** Open a temporary read-only Office preview. The handler must not create a persisted child Unit. */
    previewOffice?: (request: IOlePreviewRequest) => Promise<void>;
    /** Convert on demand to UnitData, using JSON output without persisting a child Unit. */
    createOfficePreview?: (container: HTMLElement, view: { type: UniverInstanceType; data: object }) => Promise<IDisposable>;
    convertOffice?: (request: IOlePreviewRequest) => Promise<{ type: UniverInstanceType; data: object }>;
}

export function parseOleResource(json: string): IOleResource {
    if (new TextEncoder().encode(json).byteLength > OLE_MAX_RESOURCE_BYTES) {
        throw new Error('OLE resource exceeds size limit');
    }
    const value = JSON.parse(json) as IOleResource;
    if (!value.files || !value.objects || Array.isArray(value.files) || Array.isArray(value.objects)) {
        throw new Error('Invalid OLE resource');
    }
    let total = 0;
    for (const [id, file] of Object.entries(value.files)) {
        if (!/^[a-f0-9]{64}$/.test(id) || id !== file.sha256 || !Number.isSafeInteger(file.size) || file.size < 0 || typeof file.name !== 'string' || typeof file.mimeType !== 'string') {
            throw new Error('Invalid OLE file record');
        }
        total += file.size;
        if (total > OLE_MAX_RESOURCE_BYTES || (file.data != null && (typeof file.data !== 'string' || file.data.length > Math.ceil(file.size / 3) * 4))) {
            throw new Error('OLE files exceed size limit');
        }
        if (file.data == null && (!file.attachment?.source || file.attachment.sourceType !== 'UUID')) {
            throw new Error('Missing OLE attachment source');
        }
    }
    for (const [id, object] of Object.entries(value.objects)) {
        if (object.id !== id || typeof object.drawingId !== 'string' || typeof object.subUnitId !== 'string' || (object.fileName != null && typeof object.fileName !== 'string')) {
            throw new Error('Invalid OLE object identity');
        }
        for (const fileId of [object.fileId, object.rawFileId, ...Object.values(object.parts)]) {
            if (fileId != null && !Object.prototype.hasOwnProperty.call(value.files, fileId)) {
                throw new Error('Missing OLE file record');
            }
        }
    }
    return {
        files: value.files,
        objects: value.objects,
    };
}

export async function readOleFile(
    file: IOleFile,
    io?: IOleAttachmentIo,
    signal?: AbortSignal,
    context?: IOleAttachmentContext
): Promise<Uint8Array> {
    if (signal?.aborted) {
        throw new Error('OLE request aborted');
    }
    let bytes: Uint8Array;
    if (file.data != null) {
        const binary = atob(file.data);
        bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    } else if (file.attachment && io) {
        bytes = context ? await io.read(file.attachment, signal, context) : await io.read(file.attachment, signal);
    } else {
        throw new Error('OLE attachment reader is unavailable');
    }
    if (signal?.aborted) {
        throw new Error('OLE request aborted');
    }
    if (bytes.byteLength !== file.size || bytes.byteLength > OLE_MAX_RESOURCE_BYTES) {
        throw new Error('OLE attachment size mismatch');
    }
    const hash = await sha256(bytes);
    if (signal?.aborted) {
        throw new Error('OLE request aborted');
    }
    const digest = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (digest !== file.sha256) {
        throw new Error('OLE attachment integrity mismatch');
    }
    return bytes;
}

/** Atomic model conversion: failures leave the caller's resource unchanged. */
export async function prepareOleResource(
    resource: IOleResource,
    mode: 'json' | 'unit',
    targetUnitId?: string,
    io?: IOleAttachmentIo,
    context?: IOlePrepareContext
): Promise<IOleResource> {
    const candidate = parseOleResource(JSON.stringify(resource));
    if (mode === 'unit' && (!targetUnitId || !io)) {
        throw new Error('OLE online import requires a target Unit and attachment IO');
    }
    const readContext: IOleAttachmentContext | undefined =
        context?.sourceUnitId !== undefined || context?.sourceUnitType !== undefined
            ? { unitId: context.sourceUnitId, unitType: context.sourceUnitType }
            : undefined;
    const uploadContext: IOleAttachmentContext | undefined =
        context?.targetUnitType !== undefined
            ? { unitId: targetUnitId, unitType: context.targetUnitType }
            : undefined;
    // Upload sequentially to bound memory and follow the existing endpoint's rate limits.
    for (const file of Object.values(candidate.files)) {
        const bytes = await readOleFile(file, io, undefined, readContext);
        if (mode === 'unit') {
            const uploadFile = new File([bytes as Uint8Array<ArrayBuffer>], file.name, { type: file.mimeType });
            const attachment = uploadContext
                ? await io!.upload(uploadFile, targetUnitId!, uploadContext)
                : await io!.upload(uploadFile, targetUnitId!);
            if (!attachment.source || attachment.sourceType !== 'UUID' || attachment.size !== file.size) {
                throw new Error('Invalid persisted OLE attachment response');
            }
            file.attachment = attachment;
            delete file.data;
        } else {
            // Avoid spreading a large binary into a function call's argument list.
            let binary = '';
            for (let offset = 0; offset < bytes.length; offset += 8192) {
                binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
            }
            file.data = btoa(binary);
            delete file.attachment;
        }
    }
    return parseOleResource(JSON.stringify(candidate));
}

function pickNonEmptyString(...values: Array<string | undefined>): string | undefined {
    for (const value of values) {
        if (typeof value === 'string' && value.trim()) {
            return value;
        }
    }
    return undefined;
}

interface IOleSnapshotHost {
    id?: string;
    unitID?: string;
    resources?: Array<{ name: string; data: string | Uint8Array }>;
    originalMeta?: string | Uint8Array;
    sheets?: unknown;
    sheetOrder?: unknown;
    body?: unknown;
    documentStyle?: unknown;
    pages?: unknown;
    pageOrder?: unknown;
}

interface IOleSnapshotEnvelope extends IOleSnapshotHost {
    type?: UniverInstanceType;
    snapshot?: IOleSnapshotEnvelope;
    workbook?: IOleSnapshotHost;
    doc?: IOleSnapshotHost;
    slide?: IOleSnapshotHost;
}

function isPopulatedHost(host: IOleSnapshotHost | undefined): host is IOleSnapshotHost {
    return Boolean(host && Object.keys(host).length > 0);
}

function inferUnitDataType(host: IOleSnapshotHost): UniverInstanceType | undefined {
    const isPlainRecord = (value: unknown): boolean => typeof value === 'object' && value !== null && !Array.isArray(value);
    if (isPlainRecord(host.sheets) || Array.isArray(host.sheetOrder)) {
        return UniverInstanceType.UNIVER_SHEET;
    }
    if (isPlainRecord(host.body) || isPlainRecord(host.documentStyle)) {
        return UniverInstanceType.UNIVER_DOC;
    }
    if (isPlainRecord(host.pages) || Array.isArray(host.pageOrder)) {
        return UniverInstanceType.UNIVER_SLIDE;
    }
    return undefined;
}

function inferUnitTypeFromOleResource(resource: IOleResource): UniverInstanceType | undefined {
    let detected: UniverInstanceType | undefined;
    for (const object of Object.values(resource.objects)) {
        const part = typeof object.hostPart === 'string' ? object.hostPart.toLowerCase() : '';
        let current: UniverInstanceType | undefined;
        if (part.startsWith('xl/')) {
            current = UniverInstanceType.UNIVER_SHEET;
        } else if (part.startsWith('word/')) {
            current = UniverInstanceType.UNIVER_DOC;
        } else if (part.startsWith('ppt/')) {
            current = UniverInstanceType.UNIVER_SLIDE;
        }
        if (current === undefined) {
            continue;
        }
        if (detected !== undefined && detected !== current) {
            return undefined;
        }
        detected = current;
    }
    return detected;
}

function selectOleSnapshotHost(envelope: IOleSnapshotEnvelope): {
    host: IOleSnapshotHost;
    unitType?: UniverInstanceType;
    isSlide: boolean;
} {
    const hasWorkbook = isPopulatedHost(envelope.workbook);
    const hasDoc = isPopulatedHost(envelope.doc);
    const hasSlide = isPopulatedHost(envelope.slide);

    if (envelope.type === UniverInstanceType.UNIVER_SHEET && hasWorkbook) {
        return { host: envelope.workbook!, unitType: UniverInstanceType.UNIVER_SHEET, isSlide: false };
    }
    if (envelope.type === UniverInstanceType.UNIVER_DOC && hasDoc) {
        return { host: envelope.doc!, unitType: UniverInstanceType.UNIVER_DOC, isSlide: false };
    }
    if (envelope.type === UniverInstanceType.UNIVER_SLIDE && hasSlide) {
        return { host: envelope.slide!, unitType: UniverInstanceType.UNIVER_SLIDE, isSlide: true };
    }
    if (hasWorkbook) {
        return { host: envelope.workbook!, unitType: UniverInstanceType.UNIVER_SHEET, isSlide: false };
    }
    if (hasDoc) {
        return { host: envelope.doc!, unitType: UniverInstanceType.UNIVER_DOC, isSlide: false };
    }
    if (hasSlide) {
        return { host: envelope.slide!, unitType: UniverInstanceType.UNIVER_SLIDE, isSlide: true };
    }
    const explicitType = typeof envelope.type === 'number'
        && Number.isInteger(envelope.type)
        && envelope.type !== UniverInstanceType.UNRECOGNIZED
        && envelope.type !== UniverInstanceType.UNIVER_UNKNOWN
        ? envelope.type
        : undefined;
    return { host: envelope, unitType: explicitType ?? inferUnitDataType(envelope), isSlide: false };
}

function inferOlePrepareContext(
    envelope: IOleSnapshotEnvelope,
    host: IOleSnapshotHost,
    model: IOleSnapshotHost,
    inferredUnitType: UniverInstanceType | undefined,
    context?: IOlePrepareContext
): IOlePrepareContext | undefined {
    const inferredSourceUnitId = pickNonEmptyString(
        host.unitID,
        host.id,
        envelope.unitID,
        model.unitID,
        model.id,
        envelope.id
    );
    if (!context && inferredUnitType === undefined && inferredSourceUnitId === undefined) {
        return undefined;
    }
    return {
        sourceUnitId: context?.sourceUnitId ?? inferredSourceUnitId,
        sourceUnitType: context?.sourceUnitType ?? inferredUnitType,
        targetUnitType: context?.targetUnitType ?? inferredUnitType,
    };
}

/** Prepare a UnitData model or a native exchange JSON envelope without changing the caller's model. */
export async function prepareOleSnapshot<T extends object>(
    snapshot: T,
    mode: 'json' | 'unit',
    targetUnitId?: string,
    io?: IOleAttachmentIo,
    context?: IOlePrepareContext
): Promise<T> {
    const clone = (value: unknown): unknown => {
        if (value instanceof Uint8Array) return Uint8Array.from(value);
        if (Array.isArray(value)) return value.map(clone);
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clone(item)]));
        return value;
    };
    const candidate = clone(snapshot) as T & IOleSnapshotEnvelope;
    const envelope = candidate.snapshot ?? candidate;
    const { host, unitType: inferredUnitType, isSlide } = selectOleSnapshotHost(envelope);
    let model = host;
    let encoded = false;
    if (isSlide && host.originalMeta != null) {
        const bytes = typeof host.originalMeta === 'string'
            ? Uint8Array.from(atob(host.originalMeta), (character) => character.charCodeAt(0))
            : host.originalMeta;
        model = JSON.parse(new TextDecoder().decode(bytes)) as IOleSnapshotHost;
        encoded = true;
    }
    const baseContext = inferOlePrepareContext(envelope, host, model, inferredUnitType, context);
    for (const entry of model.resources ?? []) {
        if (entry.name === OLE_RESOURCE_NAME) {
            const text = typeof entry.data === 'string' ? entry.data : new TextDecoder().decode(entry.data);
            const parsedResource = parseOleResource(text);
            const resourceUnitType = inferredUnitType ?? inferUnitTypeFromOleResource(parsedResource);
            const effectiveContext = resourceUnitType !== inferredUnitType
                ? inferOlePrepareContext(envelope, host, model, resourceUnitType, context)
                : baseContext;
            const prepared = JSON.stringify(await prepareOleResource(parsedResource, mode, targetUnitId, io, effectiveContext));
            entry.data = typeof entry.data === 'string' ? prepared : new TextEncoder().encode(prepared);
        }
    }
    if (encoded) {
        const bytes = new TextEncoder().encode(JSON.stringify(model));
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 8192) {
            binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        }
        host.originalMeta = typeof host.originalMeta === 'string' ? btoa(binary) : bytes;
    }
    return candidate;
}
