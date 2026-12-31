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

import type { ICustomRange, IDocumentBody, TextXAction } from '@univerjs/core';
import {
    BooleanNumber,
    CustomRangeType,
    DataStreamTreeTokenType,
    getDocumentTrackedChangeIds,
    getIntlLocaleTag,
    getStoredLocaleTag,
    TextX,
} from '@univerjs/core';

export function formatShortDateField(locale: string, date: Date, timeZone?: string): string {
    return new Intl.DateTimeFormat(getIntlLocaleTag(locale), {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        calendar: 'gregory',
        numberingSystem: 'latn',
        timeZone,
    }).format(date);
}

/** Word evaluates a complete, unlocked DATE field when the insertion is accepted. */
export function getInsertedDateField(body: IDocumentBody | undefined, revisionId: string): ICustomRange | undefined {
    const change = body?.revisions?.[revisionId];
    if (!body || change?.kind !== 'insert' || change.spans.length !== 1 || change.moveId) return;
    const { start, end } = change.spans[0];
    if (body.dataStream[start] !== DataStreamTreeTokenType.CUSTOM_RANGE_START ||
        body.dataStream[end - 1] !== DataStreamTreeTokenType.CUSTOM_RANGE_END) {
        return;
    }
    return body.customRanges?.find((range) => range.startIndex === start && range.endIndex + 1 === end &&
        range.rangeType === CustomRangeType.FIELD && range.properties?.fieldType === 'DATE' &&
        range.properties.locked !== BooleanNumber.TRUE && range.properties.instruction?.trim().toUpperCase() === 'DATE');
}

export function refreshAcceptedDateField(body: IDocumentBody, id: string, date: string, offset: number, locale?: string): TextXAction[] | undefined {
    const field = getInsertedDateField(body, id);
    if (!field) return;
    if (!Number.isInteger(offset) || Math.abs(offset) > 14 * 60 || !Number.isFinite(Date.parse(date))) {
        throw new Error('Invalid date field decision time.');
    }
    const { startIndex: start, endIndex: end } = field;
    const intersects = (r: { startIndex: number; endIndex: number }) => r.startIndex <= end && r.endIndex >= start;
    const value = body.dataStream.slice(start + 1, end);
    // Independently reviewed or annotated result text retains its own anchors.
    if (value !== field.properties?.cachedResult || /[\u0000-\u001F]/.test(value) ||
        body.customRanges?.some((r) => r !== field && intersects(r)) || body.customDecorations?.some(intersects) ||
        getDocumentTrackedChangeIds(body, start, end + 1).some((other) => other !== id)) {
        return;
    }
    const runs = (body.textRuns ?? []).filter((run) => run.st <= end && run.ed > start);
    if (runs.some((run) => (run.st > start + 1 && run.st < end) || (run.ed > start + 1 && run.ed < end))) return;
    const resultRun = runs.find((r) => r.st <= start + 1 && r.ed > start + 1);
    const language = getStoredLocaleTag(resultRun?.ts?.lang) ?? getStoredLocaleTag(field.properties?.instructionTextRuns?.[0]?.ts?.lang) ??
        getStoredLocaleTag(locale) ?? 'en-US';
    // Capturing the reviewer's offset keeps canonical replay independent of the server's clock and timezone.
    const updated = formatShortDateField(language, new Date(Date.parse(date) - offset * 60000), 'UTC');
    if (value === updated) return;
    const dataStream = DataStreamTreeTokenType.CUSTOM_RANGE_START + updated + DataStreamTreeTokenType.CUSTOM_RANGE_END;
    const delta = updated.length - value.length;
    const textRuns = runs.map((r) => {
        const st = Math.max(r.st, start) - start;
        const ed = Math.min(r.ed, end + 1) - start;
        return { ...r, st: st + (r.st >= end ? delta : 0), ed: ed + (r.ed >= end ? delta : 0) };
    });
    return new TextX().retain(start).delete(end - start + 1).insert(dataStream.length, {
        dataStream,
        textRuns,
        customRanges: [{ ...field, startIndex: 0, endIndex: dataStream.length - 1, properties: { ...field.properties, cachedResult: updated } }],
    }).serialize();
}
