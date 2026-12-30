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

import type { TErrorModules } from '@univerjs/core';
import { UniverError } from '@univerjs/core';

export class DocsLayoutWorkerCapabilityError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'DocsLayoutWorkerCapabilityError';
    }
}

const groups = {
    DocsLayout: {
        DuplicateExecutor: {
            code: 'U11201',
            action: 'fail',
            summary: 'A document layout executor is already registered.',
            format: () => 'A document layout executor is already registered.',
        },
        ExecutorNotRegistered: {
            code: 'U11202',
            action: 'fail',
            summary: 'Missing document layout executor.',
            format: () => 'No document layout executor is registered.',
        },
        InvalidFontSource: {
            code: 'U11203',
            action: 'fail',
            summary: 'Missing font family or source.',
            format: () => 'Document layout font family and source must not be empty.',
            createError: (message: string) => new TypeError(message),
        },
        InvalidRequestTimeout: {
            code: 'U11204',
            action: 'fail',
            summary: 'Invalid layout request timeout.',
            format: () => '[UniverDocsLayoutWorkerPlugin]: requestTimeoutMs must be a positive finite number.',
            createError: (message: string) => new RangeError(message),
        },
        ProtocolVersionMismatch: {
            code: 'U11205',
            action: 'fail',
            summary: 'Layout worker protocol mismatch.',
            format: () => 'Document layout Worker protocol version mismatch.',
            createError: (message: string) => new DocsLayoutWorkerCapabilityError(message),
        },
        WorkerFactoryMissing: {
            code: 'U11206',
            action: 'fail',
            summary: 'Missing layout worker factory.',
            format: () => '[UniverDocsLayoutWorkerPlugin]: workerFactory is required.',
            createError: (message: string) => new TypeError(message),
        },
        WorkerProviderMismatch: {
            code: 'U11207',
            action: 'fail',
            summary: 'Layout provider mismatch.',
            format: () => 'Document layout Worker reference provider does not match the configured provider.',
        },
    },
    Document: {
        EmptySearchText: {
            code: 'U11208',
            action: 'fail',
            summary: 'Empty text search.',
            format: () => 'Text to find must not be empty.',
            createError: (message: string) => new TypeError(message),
        },
        InvalidTextOccurrence: {
            code: 'U11209',
            action: 'fail',
            summary: 'Invalid text occurrence.',
            format: () => 'Text occurrence must be a non-negative integer.',
            createError: (message: string) => new RangeError(message),
        },
        TextRangeOutOfBounds: {
            code: 'U11210',
            action: 'fail',
            summary: 'Text range is out of bounds.',
            format: (startOffset: number, endOffset: number, bodyLength: number) =>
                `Invalid document text range [${startOffset}, ${endOffset}) for body length ${bodyLength}.`,
            createError: (message: string) => new RangeError(message),
        },
    },
    DocumentSection: {
        ColumnsTooWide: {
            code: 'U11211',
            action: 'fail',
            summary: 'Section columns exceed the content width.',
            format: () => 'Section columns exceed the available page content width.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidColumnDimensions: {
            code: 'U11212',
            action: 'fail',
            summary: 'Invalid column dimensions.',
            format: () => 'Section column widths and padding must be finite and non-negative.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidColumnGap: {
            code: 'U11213',
            action: 'fail',
            summary: 'Invalid section column gap.',
            format: () => 'Section column gap must be finite and non-negative.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidMargins: {
            code: 'U11214',
            action: 'fail',
            summary: 'Invalid page margins.',
            format: () => 'Section page margins must be finite and non-negative.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidOrientation: {
            code: 'U11215',
            action: 'fail',
            summary: 'Invalid page orientation.',
            format: () => 'Invalid section page orientation.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidPageNumber: {
            code: 'U11216',
            action: 'fail',
            summary: 'Invalid starting page number.',
            format: () => 'Section page number start must be a positive integer.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidPageSize: {
            code: 'U11217',
            action: 'fail',
            summary: 'Invalid page size.',
            format: () => 'Section page size must be finite and positive.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidSectionType: {
            code: 'U11218',
            action: 'fail',
            summary: 'Invalid section type.',
            format: () => 'Invalid section type.',
            createError: (message: string) => new RangeError(message),
        },
        InvalidSeparator: {
            code: 'U11219',
            action: 'fail',
            summary: 'Invalid column separator.',
            format: () => 'Invalid section column separator type.',
            createError: (message: string) => new RangeError(message),
        },
        NoContentArea: {
            code: 'U11220',
            action: 'fail',
            summary: 'Page margins leave no content area.',
            format: () =>
                'Effective section page setup must leave a positive content area and use finite positive page dimensions.',
            createError: (message: string) => new RangeError(message),
        },
        WidthCountMismatch: {
            code: 'U11221',
            action: 'fail',
            summary: 'Column width count mismatch.',
            format: () => 'Section column widths must match the column count.',
            createError: (message: string) => new RangeError(message),
        },
    },
} as const;

declare module '@univerjs/core' {
    interface IUniverErrorModules extends TErrorModules<typeof groups> {}
}

UniverError.extend(groups);
