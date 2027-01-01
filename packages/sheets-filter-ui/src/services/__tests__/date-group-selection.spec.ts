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

import { DateSystem } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import type { IDateGroupCandidate, IDateGroupDraftValue } from '../date-group-selection';
import {
    applyDateGroupSelectionAction,
    buildDateGroupCandidates,
    createDateGroupSelectionDraft,
    getDateGroupSelectionState,
    serializeDateGroupSelectionDraft,
} from '../date-group-selection';

const january = { dateTimeGrouping: 'month', year: 2024, month: 1 } as const;
const day1 = { dateTimeGrouping: 'day', year: 2024, month: 1, day: 1 } as const;
const day2 = { ...day1, day: 2 } as const;
const candidates: IDateGroupCandidate<string>[] = [{
    key: 'jan',
    group: january,
    hasData: true,
    count: 2,
    children: [
        { key: 'd1', group: day1, literalValues: ['one'], hasData: true, count: 1 },
        { key: 'd2', group: day2, literalValues: ['two'], hasData: true, count: 1 },
    ],
}, { key: 'text', literal: '2024', hasData: true, count: 1 }];

describe('date group selection drafts', () => {
    it('keeps other timestamps selected when removing a shared legacy display literal', () => {
        const nodes = buildDateGroupCandidates([
            { key: 'morning', literal: '2024-01-01', serial: 45292 + 8 / 24, count: 1 },
            { key: 'hidden-evening', literal: '2024-01-01', serial: 45292 + 9 / 24, count: 0 },
        ], { dateSystem: DateSystem.Date1900 });
        const leaves: IDateGroupCandidate<string>[] = [];
        const visit = (node: IDateGroupCandidate<string>) => {
            if (!node.children?.length) {
                leaves.push(node);
            } else {
                node.children.forEach(visit);
            }
        };
        nodes.forEach(visit);
        const draft = createDateGroupSelectionDraft({ values: ['2024-01-01'] }, nodes);
        const changed = applyDateGroupSelectionAction(draft, { kind: 'toggle', key: leaves[0].key });
        expect(getDateGroupSelectionState(changed, leaves[0].key)).toBe('unchecked');
        expect(getDateGroupSelectionState(changed, leaves[1].key)).toBe('checked');
        expect(serializeDateGroupSelectionDraft(changed)).toEqual({ values: [], dateGroupItems: [leaves[1].group] });
    });

    it('preserves the original selection when a shared unqualified literal prevents exact subtraction', () => {
        const nodes: IDateGroupCandidate<string>[] = [
            { key: 'date', group: day1, literalValues: ['same'], count: 1, hasData: true },
            { key: 'text', literal: 'same', count: 1, hasData: true },
        ];
        const original = { values: ['same'] };
        const draft = createDateGroupSelectionDraft(original, nodes);
        const changed = applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'date' });
        expect(serializeDateGroupSelectionDraft(changed)).toEqual(original);
        expect(getDateGroupSelectionState(changed, 'text')).toBe('checked');
    });

    it('preserves an inert legacy calendar on no-op but omits it when first selecting a native group', () => {
        const original = { values: [], dateGroupItems: [], calendarType: 'japan' };
        const draft = createDateGroupSelectionDraft<string>(original, candidates);
        expect(serializeDateGroupSelectionDraft(draft)).toEqual(original);
        expect(serializeDateGroupSelectionDraft(applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'jan' })))
            .toEqual({ values: [], dateGroupItems: [january] });
    });

    it('keeps 1900 serial zero as a literal inside its valid month and splits the selected month accurately', () => {
        const nodes = buildDateGroupCandidates([
            { key: 'zero', literal: 'zero', serial: 0, count: 1 },
            { key: 'one', literal: 'one', serial: 1, count: 1 },
        ], { dateSystem: DateSystem.Date1900 });
        const month = nodes[0].children![0];
        const zero = month.children!.find((node) => node.literal === 'zero')!;
        const day = month.children!.find((node) => node.group)!;
        expect(zero).toBeDefined();
        expect(month.children!.filter((node) => node.group).map((node) => node.group!.day)).toEqual([1]);
        const draft = createDateGroupSelectionDraft({ values: [], dateGroupItems: [month.group!] }, nodes);
        expect(getDateGroupSelectionState(draft, zero.key)).toBe('checked');
        expect(serializeDateGroupSelectionDraft(applyDateGroupSelectionAction(draft, { kind: 'toggle', key: zero.key })))
            .toEqual({ values: [], dateGroupItems: [day.group!] });
        expect(serializeDateGroupSelectionDraft(applyDateGroupSelectionAction(draft, { kind: 'toggle', key: day.key })))
            .toEqual({ values: ['zero'] });
    });

    it('indexes only existing timestamps through six levels and retains selected empty groups', () => {
        const candidates = buildDateGroupCandidates([
            { key: 'zero', literal: 'epoch', serial: 0, count: 2 },
            { key: 'text', literal: '1904', serial: null, count: 1 },
        ], { dateSystem: DateSystem.Date1904 }, [
            { dateTimeGrouping: 'month', year: 2030, month: 3 },
        ]);
        let node = candidates[0];
        const levels = [node.group!.dateTimeGrouping];
        while (node.children?.length) {
            node = node.children[0];
            levels.push(node.group!.dateTimeGrouping);
        }
        expect(levels).toEqual(['year', 'month', 'day', 'hour', 'minute', 'second']);
        expect(node.literalValues).toEqual(['epoch']);
        expect(node.count).toBe(2);
        expect(candidates[1].children![0]).toMatchObject({ hasData: false, count: 0, group: { year: 2030, month: 3 } });
        expect(candidates[2]).toMatchObject({ literal: '1904', key: 'value:text' });
    });
    it('preserves unedited hidden and zero-member groups without inferring all', () => {
        const values = ['hidden'];
        const original: IDateGroupDraftValue<string> = {
            values,
            dateGroupItems: [january, { dateTimeGrouping: 'month', year: 2030, month: 3 }],
            calendarType: 'gregorian',
        };
        const draft = createDateGroupSelectionDraft(original, candidates);
        expect(serializeDateGroupSelectionDraft(draft)).toEqual(original);
        expect(getDateGroupSelectionState(draft, 'jan')).toBe('checked');
        expect(serializeDateGroupSelectionDraft(createDateGroupSelectionDraft(original, []))).toEqual(original);
        values.push('later');
        expect(serializeDateGroupSelectionDraft(draft).values).toEqual(['hidden']);
    });

    it('splits parents using existing candidates instead of a calendar complement', () => {
        const draft = createDateGroupSelectionDraft({ values: [], dateGroupItems: [january] }, candidates);
        const changed = applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'd2' });
        expect(serializeDateGroupSelectionDraft(changed)).toEqual({ values: [], dateGroupItems: [day1] });
        expect(getDateGroupSelectionState(changed, 'jan')).toBe('partial');
        const restored = applyDateGroupSelectionAction(changed, { kind: 'toggle', key: 'd2' });
        expect(serializeDateGroupSelectionDraft(restored)).toEqual({ values: [], dateGroupItems: [january] });
    });

    it('does not promote constrained or search selections and distinguishes parent clicks from all', () => {
        let draft = createDateGroupSelectionDraft<string>({ values: [] }, candidates);
        draft = applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'd1', allowPromotion: false });
        draft = applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'd2', allowPromotion: false });
        expect(serializeDateGroupSelectionDraft(draft).dateGroupItems).toEqual([day1, day2]);
        draft = applyDateGroupSelectionAction(draft, { kind: 'clear' });
        draft = applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'jan' });
        expect(serializeDateGroupSelectionDraft(draft)).toEqual({ values: [], dateGroupItems: [january] });
        expect(serializeDateGroupSelectionDraft(applyDateGroupSelectionAction(draft, { kind: 'all' }))).toEqual({ values: [], all: true });
    });

    it('replaces or appends search explicitly while preserving hidden choices on append', () => {
        const original = { values: ['hidden'], dateGroupItems: [january] };
        const draft = createDateGroupSelectionDraft(original, candidates);
        const appended = applyDateGroupSelectionAction(draft, { kind: 'appendSearch', keys: ['text'] });
        expect(serializeDateGroupSelectionDraft(appended)).toEqual({ values: ['hidden', '2024'], dateGroupItems: [january] });
        const replaced = applyDateGroupSelectionAction(draft, { kind: 'replaceSearch', keys: ['d1'] });
        expect(serializeDateGroupSelectionDraft(replaced)).toEqual({ values: [], dateGroupItems: [day1] });
        expect(serializeDateGroupSelectionDraft(applyDateGroupSelectionAction(draft, { kind: 'replaceSearch', keys: [] })))
            .toEqual({ values: [] });
    });

    it('does not narrow a selected ancestor when appending a searched child', () => {
        const draft = createDateGroupSelectionDraft({ values: [], dateGroupItems: [january] }, candidates);
        const appended = applyDateGroupSelectionAction(draft, { kind: 'appendSearch', keys: ['d1'] });
        expect(serializeDateGroupSelectionDraft(appended)).toEqual({ values: [], dateGroupItems: [january] });
    });

    it('applies multiple search checkboxes as one edit while preserving a hidden sibling', () => {
        const draft = createDateGroupSelectionDraft({ values: ['hidden'], dateGroupItems: [january] }, candidates);
        const changed = applyDateGroupSelectionAction(draft, { kind: 'set', keys: ['d1'], checked: false });
        expect(serializeDateGroupSelectionDraft(changed)).toEqual({ values: ['hidden'], dateGroupItems: [day2] });
        const checked = applyDateGroupSelectionAction(changed, { kind: 'set', keys: ['d1', 'text'], checked: true });
        expect(serializeDateGroupSelectionDraft(checked)).toEqual({ values: ['hidden', '2024'], dateGroupItems: [day2, day1] });
    });

    it('clears a partial searched parent as a single selection domain', () => {
        const draft = createDateGroupSelectionDraft({ values: ['one', 'hidden'] }, candidates);
        expect(getDateGroupSelectionState(draft, 'jan')).toBe('partial');
        const changed = applyDateGroupSelectionAction(draft, { kind: 'set', keys: ['jan'], checked: false });
        expect(serializeDateGroupSelectionDraft(changed)).toEqual({ values: ['hidden'] });
    });

    it('keeps legacy literals until a group is edited and removes covered literals on deselection', () => {
        const original = { values: ['one', 'two', 'hidden'] };
        const draft = createDateGroupSelectionDraft(original, candidates);
        expect(serializeDateGroupSelectionDraft(draft)).toEqual(original);
        expect(getDateGroupSelectionState(draft, 'jan')).toBe('checked');
        const changed = applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'd1' });
        expect(serializeDateGroupSelectionDraft(changed)).toEqual({ values: ['two', 'hidden'] });
        expect(getDateGroupSelectionState(changed, 'jan')).toBe('partial');
    });

    it('compares typed literals by semantic identity independent of object property order', () => {
        const candidate = { type: 'number', value: 1 };
        const draft = createDateGroupSelectionDraft(
            { values: [{ value: 1, type: 'number' }] },
            [{ key: 'n', literal: candidate, hasData: true, count: 1 }],
            (value) => `${value.type}:${value.value}`
        );
        expect(getDateGroupSelectionState(draft, 'n')).toBe('checked');
        expect(serializeDateGroupSelectionDraft(applyDateGroupSelectionAction(draft, { kind: 'toggle', key: 'n' })).values).toEqual([]);
    });

    it('removes only covered group prefixes and keeps typed literal identities distinct', () => {
        const typed = [{ key: 'n', literal: { type: 'number', value: 1 }, hasData: true, count: 1 }, { key: 's', literal: { type: 'string', value: '1' }, hasData: true, count: 1 }];
        let draft = createDateGroupSelectionDraft({ values: [typed[0].literal], dateGroupItems: [january, day1] }, typed);
        draft = applyDateGroupSelectionAction(draft, { kind: 'appendSearch', keys: ['s'] });
        expect(serializeDateGroupSelectionDraft(draft)).toEqual({ values: [typed[0].literal, typed[1].literal], dateGroupItems: [january] });
    });
});
