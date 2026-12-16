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

import type { IError } from '../../univer/constants/errors';
import type { ISnapshot } from '../../univer/snapshot';

export interface IReadPdfReviewCheckpointRequest {
    unitID: string;
}

export interface IReadPdfReviewCheckpointResponse {
    error: IError | undefined;
    snapshot: ISnapshot | undefined;
    checkpointDigest: string;
    latestRevision: number;
}

export interface ICompareAndSwapPdfReviewCheckpointRequest {
    unitID: string;
    expectedRevision: number;
    expectedCheckpointDigest: string;
    snapshot: ISnapshot | undefined;
}

export interface ICompareAndSwapPdfReviewCheckpointResponse {
    error: IError | undefined;
    applied: boolean;
    checkpointDigest: string;
}
