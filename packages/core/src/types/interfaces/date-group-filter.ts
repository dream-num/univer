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

import type { DateSystem } from '../enum/date-system';

/** OOXML dateTimeGrouping wire values. */
export type DateGroupGranularity = 'year' | 'month' | 'day' | 'hour' | 'minute' | 'second';

export interface IDateGroupItem {
    readonly dateTimeGrouping: DateGroupGranularity;
    readonly year: number;
    readonly month?: number;
    readonly day?: number;
    readonly hour?: number;
    readonly minute?: number;
    readonly second?: number;
}

export interface IDateGroupSelection {
    readonly dateGroupItems: readonly IDateGroupItem[];
    readonly calendarType?: string;
}

export interface IDateGroupContext {
    readonly dateSystem: DateSystem;
}

export type DateGroupValidation = { status: 'valid' } | { status: 'invalid'; reason: string };

export type DateGroupPreparation =
    | { status: 'ready'; matches: (serial: number) => boolean }
    | { status: 'unsupported'; calendarType: string }
    | { status: 'invalid'; reason: string };
