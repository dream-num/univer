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

import type { IDateGroupContext, IDateGroupItem } from '@univerjs/core';
import { getDateGroupFilterParts, Tools } from '@univerjs/core';

export interface IDateGroupCandidateValue<T> {
    readonly key: string;
    readonly literal: T;
    readonly serial?: number | null;
    readonly count: number;
}

export interface IDateGroupCandidate<T> {
    readonly key: string;
    readonly group?: IDateGroupItem;
    readonly literal?: T;
    /** Original literal identities represented by a date node, including sub-second duplicates. */
    readonly literalValues?: readonly T[];
    readonly children?: readonly IDateGroupCandidate<T>[];
    readonly hasData: boolean;
    readonly count: number;
    /** False when another column or a partial source restricts the candidates. */
    readonly complete?: boolean;
}

export interface IDateGroupDraftValue<T> {
    readonly values: readonly T[];
    readonly dateGroupItems?: readonly IDateGroupItem[];
    readonly calendarType?: string;
    /** UI-only intent; adapters turn this into removal of the column condition. */
    readonly all?: true;
}

export type DateGroupSelectionState = 'checked' | 'partial' | 'unchecked';

export interface IDateGroupSelectionDraft<T> {
    readonly original: IDateGroupDraftValue<T>;
    readonly value: IDateGroupDraftValue<T>;
    readonly candidates: readonly IDateGroupCandidate<T>[];
    readonly dirty: boolean;
    readonly index: ReadonlyMap<string, IDateGroupCandidate<T>>;
    readonly parents: ReadonlyMap<string, string>;
    readonly states: ReadonlyMap<string, DateGroupSelectionState>;
    readonly literalKey: (value: T) => string;
}

export type IDateGroupSelectionAction =
    | { kind: 'toggle'; key: string; allowPromotion?: boolean }
    | { kind: 'set'; keys: readonly string[]; checked: boolean }
    | { kind: 'clear' | 'all' }
    | { kind: 'replaceSearch' | 'appendSearch'; keys: readonly string[] };

const FIELDS = ['year', 'month', 'day', 'hour', 'minute', 'second'] as const;
const GRANULARITIES = ['year', 'month', 'day', 'hour', 'minute', 'second'] as const;

interface IMutableDateGroupCandidate<T> {
    key: string;
    group?: IDateGroupItem;
    literal?: T;
    literalValues?: T[];
    children?: IMutableDateGroupCandidate<T>[];
    hasData: boolean;
    count: number;
    complete: boolean;
}

/** Index actual date prefixes only. Views materialize labels and expanded rows separately. */
export function buildDateGroupCandidates<T>(
    values: readonly IDateGroupCandidateValue<T>[],
    context: IDateGroupContext,
    selectedGroups: readonly IDateGroupItem[] = [],
    complete = true
): IDateGroupCandidate<T>[] {
    const roots: IMutableDateGroupCandidate<T>[] = [];
    const groups = new Map<string, IMutableDateGroupCandidate<T>>();
    const literals = new Map<string, IMutableDateGroupCandidate<T>>();
    const literalRoots: IMutableDateGroupCandidate<T>[] = [];
    function addGroup(group: IDateGroupItem, count: number, literal?: T): void {
        let children = roots;
        const depth = GRANULARITIES.indexOf(group.dateTimeGrouping);
        for (let level = 0; level <= depth; level++) {
            const prefix = { dateTimeGrouping: GRANULARITIES[level] } as IDateGroupItem;
            for (let field = 0; field <= level; field++) {
                Object.assign(prefix, { [FIELDS[field]]: group[FIELDS[field]] });
            }
            const key = getDateGroupCandidateKey(prefix);
            let node = groups.get(key);
            if (!node) {
                node = { key, group: prefix, hasData: false, count: 0, complete, children: [] };
                children.push(node);
                groups.set(key, node);
            }
            node.count += count;
            node.hasData = node.count > 0;
            if (level === depth && literal !== undefined) {
                node.literalValues ??= [];
                node.literalValues.push(literal);
            }
            children = node.children!;
        }
    }
    for (const value of values) {
        const parts = value.serial == null ? null : getDateGroupFilterParts(value.serial, context);
        if (parts && parts.day > 0) {
            addGroup({ dateTimeGrouping: 'second', year: parts.year, month: parts.month, day: parts.day, hour: parts.hours, minute: parts.minutes, second: parts.seconds }, value.count, value.literal);
        } else {
            const key = `value:${value.key}`;
            const node = literals.get(key);
            if (node) {
                node.count += value.count;
                node.hasData = node.count > 0;
            } else {
                const literal = { key, literal: value.literal, hasData: value.count > 0, count: value.count, complete };
                literals.set(key, literal);
                if (parts) {
                    // The 1900 epoch belongs to January, but OOXML cannot represent native day zero.
                    const month: IDateGroupItem = { dateTimeGrouping: 'month', year: parts.year, month: parts.month };
                    addGroup(month, value.count);
                    groups.get(getDateGroupCandidateKey(month))!.children!.push(literal);
                } else {
                    literalRoots.push(literal);
                }
            }
        }
    }
    for (const group of selectedGroups) {
        addGroup(group, 0);
    }
    const compare = (a: IMutableDateGroupCandidate<T>, b: IMutableDateGroupCandidate<T>) => {
        if (!a.group || !b.group) {
            return Number(!!b.group) - Number(!!a.group);
        }
        const depth = GRANULARITIES.indexOf(a.group!.dateTimeGrouping);
        return a.group![FIELDS[depth]]! - b.group![FIELDS[depth]]!;
    };
    function sort(nodes: IMutableDateGroupCandidate<T>[]): void {
        nodes.sort(compare);
        nodes.forEach((node) => sort(node.children ?? []));
    }
    sort(roots);
    return [...roots, ...literalRoots];
}

/** Stable identities are independent of locale, captions, and current worksheet membership. */
export function getDateGroupCandidateKey(group: IDateGroupItem): string {
    const depth = GRANULARITIES.indexOf(group.dateTimeGrouping);
    return `date:${group.dateTimeGrouping}:${FIELDS.slice(0, depth + 1).map((field) => group[field]).join('-')}`;
}

function defaultLiteralKey(value: unknown): string {
    return JSON.stringify(value);
}

function normalize<T>(value: IDateGroupDraftValue<T>, literalKey: (value: T) => string): IDateGroupDraftValue<T> {
    if (value.all) {
        return { values: [], all: true };
    }
    const groups = new Map<string, IDateGroupItem>();
    for (const group of value.dateGroupItems ?? []) {
        groups.set(getDateGroupCandidateKey(group), group);
    }
    const dateGroupItems = [...groups.values()].filter((group) => {
        const depth = GRANULARITIES.indexOf(group.dateTimeGrouping);
        for (let index = 0; index < depth; index++) {
            if (groups.has(getDateGroupCandidateKey({ ...group, dateTimeGrouping: GRANULARITIES[index] }))) {
                return false;
            }
        }
        return true;
    });
    return {
        values: [...new Map(value.values.map((literal) => [literalKey(literal), literal])).values()],
        ...(dateGroupItems.length ? { dateGroupItems } : {}),
        ...(value.calendarType === undefined ? {} : { calendarType: value.calendarType }),
    };
}

export function createDateGroupSelectionDraft<T>(
    original: IDateGroupDraftValue<T>,
    candidates: readonly IDateGroupCandidate<T>[],
    literalKey: (value: T) => string = defaultLiteralKey
): IDateGroupSelectionDraft<T> {
    const index = new Map<string, IDateGroupCandidate<T>>();
    const parents = new Map<string, string>();
    function visit(nodes: readonly IDateGroupCandidate<T>[], parent?: string): void {
        for (const node of nodes) {
            if (index.has(node.key)) {
                throw new TypeError('Duplicate date filter candidate identity.');
            }
            index.set(node.key, node);
            if (parent !== undefined) {
                parents.set(node.key, parent);
            }
            visit(node.children ?? [], node.key);
        }
    }
    visit(candidates);
    const snapshot = Tools.deepClone(original);
    const editable = { ...snapshot };
    if (!editable.dateGroupItems?.length) {
        delete editable.calendarType;
    }
    return updateDraft({ original: snapshot, value: editable, candidates, index, parents, literalKey, states: new Map(), dirty: false }, editable, false);
}

function updateDraft<T>(draft: IDateGroupSelectionDraft<T>, value: IDateGroupDraftValue<T>, dirty = true): IDateGroupSelectionDraft<T> {
    if (value === draft.value && dirty) {
        return draft;
    }
    const literalKey = draft.literalKey;
    const states = new Map<string, DateGroupSelectionState>();
    const selectedLiterals = new Set(value.values.map(literalKey));
    const groups = new Set((value.dateGroupItems ?? []).map(getDateGroupCandidateKey));
    function state(node: IDateGroupCandidate<T>, inherited = false, ancestorDepth = -1): DateGroupSelectionState {
        let checked = inherited || !!value.all;
        const depth = node.group ? GRANULARITIES.indexOf(node.group.dateTimeGrouping) : ancestorDepth;
        if (node.group && !checked) {
            // Ancestors were checked on the path here; only inspect intervening prefixes.
            for (let index = ancestorDepth + 1; index <= depth && !checked; index++) {
                checked = groups.has(getDateGroupCandidateKey({ ...node.group, dateTimeGrouping: GRANULARITIES[index] }));
            }
        }
        const children = (node.children ?? []).map((child) => state(child, checked, depth));
        const literals = node.literalValues ?? (node.literal === undefined ? [] : [node.literal]);
        const literalStates = literals.map((literal) => selectedLiterals.has(literalKey(literal)));
        const allChildren = children.length > 0 && children.every((child) => child === 'checked');
        const allLiterals = literalStates.length > 0 && literalStates.every(Boolean);
        const partial = children.some((child) => child !== 'unchecked') || literalStates.some(Boolean);
        const result = checked || allChildren || allLiterals ? 'checked' : partial ? 'partial' : 'unchecked';
        states.set(node.key, result);
        return result;
    }
    draft.candidates.forEach((node) => state(node));
    return { ...draft, value, dirty, states };
}

export function getDateGroupSelectionState<T>(draft: IDateGroupSelectionDraft<T>, key: string): DateGroupSelectionState {
    return draft.states.get(key) ?? 'unchecked';
}

function editNodes<T>(
    draft: IDateGroupSelectionDraft<T>,
    value: IDateGroupDraftValue<T>,
    keys: readonly string[],
    selected: boolean
): IDateGroupDraftValue<T> {
    const literalKey = draft.literalKey;
    const requested = new Set(keys.filter((key) => draft.index.has(key)));
    const affected = new Set<string>();
    for (const key of requested) {
        let current: string | undefined = key;
        while (current !== undefined) {
            affected.add(current);
            current = draft.parents.get(current);
        }
    }
    function withinRequest(key: string): boolean {
        let current: string | undefined = key;
        while (current !== undefined) {
            if (requested.has(current)) {
                return true;
            }
            current = draft.parents.get(current);
        }
        return false;
    }
    const valuesToRemove = new Set<string>();
    const groupNodes = new Map<string, IDateGroupCandidate<T>>();
    for (const node of draft.index.values()) {
        if (node.group) {
            groupNodes.set(getDateGroupCandidateKey(node.group), node);
        }
        if (withinRequest(node.key)) {
            for (const literal of node.literalValues ?? (node.literal === undefined ? [] : [node.literal])) {
                valuesToRemove.add(literalKey(literal));
            }
        }
    }
    const values = value.values.filter((literal) => !valuesToRemove.has(literalKey(literal)));
    const groups: IDateGroupItem[] = [];
    const removedSelections = new Set(value.values.map(literalKey).filter((key) => valuesToRemove.has(key)));
    for (const node of draft.index.values()) {
        if (withinRequest(node.key)) {
            continue;
        }
        const aliases = (node.literalValues ?? (node.literal === undefined ? [] : [node.literal]))
            .filter((literal) => removedSelections.has(literalKey(literal)));
        if (!aliases.length) {
            continue;
        }
        if (node.group) {
            groups.push(node.group);
        } else if (selected) {
            values.push(...aliases);
        } else {
            // A remaining raw literal would also reselect the requested date. Preserve the
            // original selection rather than silently dropping an unrepresentable sibling.
            return draft.value;
        }
    }
    function retain(node: IDateGroupCandidate<T>): void {
        if (requested.has(node.key)) {
            return;
        }
        if (!affected.has(node.key)) {
            if (node.group) {
                groups.push(node.group);
            } else if (node.literal !== undefined) {
                values.push(node.literal);
            }
            return;
        }
        // Descend only through actual candidates; never synthesize absent calendar dates.
        node.children?.forEach(retain);
    }
    for (const group of normalize(value, literalKey).dateGroupItems ?? []) {
        const node = groupNodes.get(getDateGroupCandidateKey(group));
        if (selected || !node) {
            groups.push(group);
        } else if (!withinRequest(node.key)) {
            retain(node);
        }
    }
    if (selected) {
        for (const key of requested) {
            const node = draft.index.get(key)!;
            if (node.group) {
                groups.push(node.group);
            } else if (node.literal !== undefined) {
                values.push(node.literal);
            }
        }
    }
    return normalize({ ...value, values, dateGroupItems: groups }, literalKey);
}

function materializeAll<T>(draft: IDateGroupSelectionDraft<T>): IDateGroupDraftValue<T> {
    return normalize({
        values: draft.candidates.flatMap((node) => node.literal === undefined ? [] : [node.literal]),
        dateGroupItems: draft.candidates.flatMap((node) => node.group ? [node.group] : []),
    }, draft.literalKey);
}

export function applyDateGroupSelectionAction<T>(
    draft: IDateGroupSelectionDraft<T>,
    action: IDateGroupSelectionAction
): IDateGroupSelectionDraft<T> {
    if (action.kind === 'all' || action.kind === 'clear') {
        return updateDraft(draft, action.kind === 'all' ? { values: [], all: true } : { values: [] });
    }
    let value = draft.value.all ? materializeAll(draft) : draft.value;
    if (action.kind === 'replaceSearch' || action.kind === 'appendSearch') {
        if (action.kind === 'replaceSearch') {
            value = { values: [] };
        }
        return updateDraft(draft, editNodes(draft, value, action.keys, true));
    }
    if (action.kind === 'set') {
        const keys = action.keys.filter((key) => {
            const state = getDateGroupSelectionState(draft, key);
            return action.checked ? state !== 'checked' : state !== 'unchecked';
        });
        return keys.length ? updateDraft(draft, editNodes(draft, value, keys, action.checked)) : draft;
    }
    if (action.kind !== 'toggle') {
        return draft;
    }
    const node = draft.index.get(action.key);
    if (!node) {
        return draft;
    }
    const selected = getDateGroupSelectionState(draft, node.key) !== 'checked';
    let result = updateDraft(draft, editNodes(draft, value, [node.key], selected));
    if (selected && action.allowPromotion !== false) {
        let parentKey = draft.parents.get(node.key);
        while (parentKey !== undefined) {
            const parent = draft.index.get(parentKey)!;
            const children = parent.children!;
            // One explicit child is not an instruction to widen its entire ancestor domain.
            if (!parent.group || parent.complete === false || children.length < 2 ||
                !children.every((child) => getDateGroupSelectionState(result, child.key) === 'checked')) {
                break;
            }
            result = updateDraft(result, editNodes(result, result.value, [parent.key], true));
            parentKey = draft.parents.get(parent.key);
        }
    }
    return result;
}

export function serializeDateGroupSelectionDraft<T>(draft: IDateGroupSelectionDraft<T>): IDateGroupDraftValue<T> {
    return Tools.deepClone(draft.dirty ? draft.value : draft.original);
}
