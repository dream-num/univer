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

import type {
    DocumentDataModel,
    DocumentReviewView,
    IDocumentBody,
    IDocumentData,
    IDocumentReviewFilter,
    IDocumentReviewTextRun,
    IDocumentRevisionAuthor,
    ITables,
    ITextRun,
    ITextStyle,
    JSONXActions,
    TextXAction,
    ThemeService,
} from '@univerjs/core';
import {
    BooleanNumber,
    ColorKit,
    DocumentFlavor,
    getBodySliceForTextXAction,
    getDeletedCellControlEffect,
    getDocumentMoveRejectionBody,
    getDocumentReviewTextRuns,
    getTableFormatPositions,
    getTableFormatRestorations,
    getTableResizeGroups,
    hashAlgorithm,
    JSONX,
    matchesDocumentReviewFilter,
    projectRemovedTableCell,
    projectRemovedTableRows,
    restoreFormatActions,
    TextDecoration,
    TextX,
    TextXActionType,
    Tools,
} from '@univerjs/core';
import type {
    IDocumentSkeletonCached,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonPage,
} from '../../../basics/i-document-skeleton-cached';
import type { ICanvasColorService } from '../../../services/canvas-color.service';
import type { IDocumentLayoutInvalidation } from './document-layout-types';

export interface IDocumentRevisionAppearance {
    /** Author slots in allocation order. Each has a distinct RGB fallback for print. */
    authorColors?: readonly { color: string; themeToken?: string }[];
    insertion?: TextDecoration;
    deletion?: TextDecoration;
    formatting?: TextDecoration;
    expandedMargin?: string;
    simpleMargin?: string;
}

const localAppearance = new WeakMap<DocumentDataModel, IDocumentRevisionAppearance>();

export function setDocumentRevisionAppearance(model: DocumentDataModel, appearance?: IDocumentRevisionAppearance): void {
    if (appearance) localAppearance.set(model, appearance);
    else localAppearance.delete(model);
    documentAuthorColors.delete(model);
}

export function getDocumentRevisionAppearance(model: DocumentDataModel): IDocumentRevisionAppearance | undefined {
    return localAppearance.get(model);
}

const localViews = new WeakMap<DocumentDataModel, DocumentReviewView>();
const localFilters = new WeakMap<DocumentDataModel, Readonly<IDocumentReviewFilter>>();
const storyMarkup = new WeakMap<DocumentDataModel, { version: number; present: boolean }>();
const documentAuthorColors = new WeakMap<DocumentDataModel, { version: number; colors: Map<string, string> }>();

export function getDocumentReviewFilter(model: DocumentDataModel): Readonly<IDocumentReviewFilter> {
    return localFilters.get(model) ?? {};
}

export function setDocumentReviewFilter(model: DocumentDataModel, filter: IDocumentReviewFilter): void {
    localFilters.set(model, Object.freeze({ ...filter }));
}

export function filterDocumentMarkup(body: IDocumentBody, filter: IDocumentReviewFilter): IDocumentBody {
    if (!body.revisions || (!filter.author && !filter.kind)) return body;
    const visible = Object.entries(body.revisions).filter(([, revision]) => matchesDocumentReviewFilter(revision, filter));
    return { ...body, revisions: visible.length ? Object.fromEntries(visible) : undefined };
}

export function getDocumentReviewView(model: DocumentDataModel): DocumentReviewView {
    return localViews.get(model) ?? (hasDocumentReviewMarkup(model) ? 'allMarkup' : 'current');
}

export function hasDocumentReviewMarkup(model: DocumentDataModel): boolean {
    const snapshot = model.getSnapshot();
    if (snapshot.body?.revisions) return true;
    if (!snapshot.headers && !snapshot.footers && !snapshot.notes && !snapshot.drawings) return false;
    const version = model.getMutationRevision();
    const cached = storyMarkup.get(model);
    if (cached?.version === version) return cached.present;
    const present = [snapshot.headers, snapshot.footers, snapshot.notes].some((stories) =>
        stories && Object.values(stories).some((story) => story.body.revisions)) ||
        Object.values(snapshot.drawings ?? {}).some((drawing) => !!drawing.textBox?.body.revisions) ||
        Object.values(snapshot.notes ?? {}).some((note) =>
            Object.values(note.drawings ?? {}).some((drawing) => !!drawing.textBox?.body.revisions));
    storyMarkup.set(model, { version, present });
    return present;
}

export function setDocumentReviewView(model: DocumentDataModel, view: DocumentReviewView): void {
    localViews.set(model, view);
}

interface IProjectedRevisionRun {
    from: number;
    to: number;
    run: IDocumentReviewTextRun;
    style?: ITextStyle;
}

export interface IDocumentRevisionLayout {
    view: DocumentReviewView;
    body: IDocumentBody;
    offsets: number[];
    markedRuns: IProjectedRevisionRun[];
}

export function getReviewDisplayOffset(layout: IDocumentRevisionLayout, offset: number, glyph?: IDocumentSkeletonGlyph, isBack?: boolean) {
    const location = glyph?.reviewLocation;
    if (location?.source === 'fragment') {
        const part = layout.markedRuns.find(({ run }) => run.revisionId === location.revisionId && run.source === 'fragment' &&
            run.start <= location.offset && location.offset < run.end);
        if (!part) return;
        return part.from + location.offset - part.run.start + (isBack ? 0 : location.length);
    }
    // All characters of a deletion share one model offset. A real glyph's leading edge
    // follows deletions at that offset; an offset-only selection includes them at its start.
    const afterDeletions = !!glyph && isBack === true;
    const offsets = layout.offsets;
    let low = 0;
    let high = offsets.length;
    while (low < high) {
        const middle = (low + high) >>> 1;
        if (offsets[middle] < offset || (afterDeletions && offsets[middle] === offset)) low = middle + 1;
        else high = middle;
    }
    if (afterDeletions && low && offsets[low - 1] === offset) low--;
    return Math.min(low, offsets.length - 1);
}

/** The same displayed text and offset map used for layout, search and clipboard reads. */
export function getDocumentRevisionLayout(model: DocumentDataModel, decorate = true, body = model.getBody()): IDocumentRevisionLayout | undefined {
    if (!body?.revisions) return;
    const view = getDocumentReviewView(model);
    const colors = decorate && view === 'allMarkup' ? getDocumentAuthorColors(model, body) : undefined;
    return projectDocumentRevisionBody(view === 'allMarkup' ? filterDocumentMarkup(body, getDocumentReviewFilter(model)) : body, view, decorate, colors, localAppearance.get(model));
}

/** Project each edited story in its own UTF-16 coordinate space. */
export function projectDocumentRevisionSnapshot(model: DocumentDataModel): { document: IDocumentData; layouts: Map<string, IDocumentRevisionLayout> } | undefined {
    const view = getDocumentReviewView(model);
    const layouts = new Map<string, IDocumentRevisionLayout>();
    const original = model.getSnapshot();
    const document = { ...original };
    function projectTableFormats(body: IDocumentBody, tableSource: ITables | undefined): ITables | undefined {
        if (view === 'allMarkup' || !tableSource || !body.revisions) return tableSource;
        const json = JSONX.getInstance();
        let tables: ITables = tableSource;
        const pairs = new Map<string, string>();
        if (view === 'original') {
            for (const [id, children] of getTableResizeGroups(body)) {
                const grid = children.find((child) => {
                    const change = body.revisions?.[child];
                    return change?.kind === 'format' && change.target === 'tableGrid';
                });
                if (grid) pairs.set(id, grid);
            }
        }
        const groupedGrids = new Set(pairs.values());
        for (const [id, revision] of Object.entries(body.revisions).reverse()) {
            if (view !== 'original' || revision.kind !== 'format' || !revision.tableId || groupedGrids.has(id)) continue;
            const gridId = pairs.get(id);
            const grid = gridId && body.revisions[gridId];
            const resizeGrid = grid && grid.kind === 'format' ? grid : undefined;
            const changes = getTableFormatRestorations(tables, body, revision, resizeGrid);
            if (resizeGrid) changes.push(...getTableFormatRestorations(tables, body, resizeGrid));
            for (const { path, current, previous } of changes) {
                const target = ['tableSource', ...path];
                let op: JSONXActions;
                if (previous === undefined) op = json.removeOp(target, current);
                else if (current === undefined) op = json.insertOp(target, previous);
                else op = json.replaceOp(target, current, previous);
                tables = (JSONX.apply({ ...document, tableSource: tables }, op) as unknown as IDocumentData).tableSource!;
            }
        }
        // Apply cells in stream order from right to left so surviving physical ordinals stay valid.
        const cells = Object.values(body.revisions).filter((r) => view === 'original' ? r.kind === 'insert' && r.tableCell : r.kind === 'deleteTableCell');
        const positionsById = new Map<string, NonNullable<ReturnType<typeof getTableFormatPositions>>>();
        for (const revision of cells.sort((a, b) => ('spans' in b ? b.spans[0].start : 0) - ('spans' in a ? a.spans[0].start : 0))) {
            if (!('tableCell' in revision) || !revision.tableCell) continue;
            const id = revision.tableCell.tableId;
            const positions = positionsById.get(id) ?? getTableFormatPositions(body, id);
            if (!positions || !tables[id]) continue;
            const anchor = revision.spans[0].start;
            const effect = revision.kind === 'deleteTableCell' ? getDeletedCellControlEffect(body, revision) : undefined;
            if (effect?.removeCells === 0) continue;
            const row = positions.rows.find((r) => r.cells.includes(anchor));
            if (!row) continue;
            const index = row.cells.indexOf(anchor);
            let current = positions;
            for (const at of row.cells.slice(index, index + (effect?.removeCells ?? 1))) {
                const next = projectRemovedTableCell(tables[id], current, at);
                tables = { ...tables };
                if (next) tables[id] = next;
                else delete tables[id];
                current = { ...current, rows: current.rows.flatMap((r) => {
                    if (!r.cells.includes(at)) return [r];
                    const cells = r.cells.filter((start) => start !== at);
                    return cells.length ? [{ ...r, cells }] : [];
                }) };
            }
            positionsById.set(id, current);
        }
        const inserted = new Map<string, Set<number>>();
        for (const revision of Object.values(body.revisions)) {
            if ((view === 'original' ? revision.kind !== 'insert' : revision.kind !== 'deleteTableRow') || !('tableRow' in revision) || !revision.tableRow) continue;
            const id = revision.tableRow.tableId;
            const anchors = inserted.get(id) ?? new Set<number>();
            for (const span of revision.spans) anchors.add(span.start);
            inserted.set(id, anchors);
        }
        for (const [id, anchors] of inserted) {
            const positions = (positionsById.get(id) ?? getTableFormatPositions(body, id))?.rows;
            const table = tables[id];
            if (!positions || !table) continue;
            const removed = new Set(positions.flatMap((row, i) => anchors.has(row.start) ? [i] : []));
            const rows = projectRemovedTableRows(table, removed) ?? table.tableRows.filter((_, i) => !removed.has(i));
            tables = { ...tables };
            if (rows.length) tables[id] = { ...table, tableRows: rows };
            else delete tables[id];
        }
        return tables;
    }
    function projectStories<T extends { body: IDocumentBody; tableSource?: ITables }>(stories: Record<string, T>, notes = false): Record<string, T> {
        let result = stories;
        for (const [id, story] of Object.entries(stories)) {
            const projection = getDocumentRevisionLayout(model, true, story.body);
            if (!projection) continue;
            if (result === stories) result = { ...stories };
            layouts.set(id, projection);
            result[id] = { ...story, body: projection.body };
            if (notes && story.tableSource) result[id].tableSource = projectTableFormats(story.body, story.tableSource);
            else document.tableSource = projectTableFormats(story.body, document.tableSource);
        }
        return result;
    }
    const main = getDocumentRevisionLayout(model);
    if (main) {
        layouts.set('', main);
        document.body = main.body;
        if (original.body) document.tableSource = projectTableFormats(original.body, document.tableSource);
    }
    if (original.headers) document.headers = projectStories(original.headers);
    if (original.footers) document.footers = projectStories(original.footers);
    if (original.notes) document.notes = projectStories(original.notes, true);
    if (layouts.size) return { document, layouts };
}

export function getReviewPaginationInput(document: IDocumentData): IDocumentData | undefined {
    const { body, review: _review, rev: _rev, settings, ...resources } = document;
    // The publication copy owns the body flow only. Repeated stories and
    // anchored objects also have mutable maps outside that graph.
    if (!body || document.documentStyle.documentFlavor !== DocumentFlavor.TRADITIONAL ||
        body.blockRanges?.length || body.tables?.length || body.customBlocks?.length || body.customRanges?.length ||
        [document.headers, document.footers, document.notes, document.drawings].some((items) => items && Object.keys(items).length)) {
        return;
    }
    // The projected body is already a private copy. Audit decisions and the
    // collaboration revision do not affect line geometry.
    return { ...Tools.deepClone(resources), settings: { ...settings, zoomRatio: settings?.zoomRatio ?? 1 }, body };
}

export interface IDecorationPresentation {
    id: string;
    segmentId: string;
    active?: boolean;
    show?: boolean;
}

export function getDecorationLayoutChange(
    body: IDocumentBody | undefined,
    before: IDecorationPresentation[] | undefined,
    after: IDecorationPresentation[] | undefined,
    edit: IDocumentLayoutInvalidation | undefined
): { anchor: number; invalidation?: IDocumentLayoutInvalidation } | undefined {
    if (!before?.length && !after?.length) return;
    const previous = new Map(before?.map((item) => [item.id, item]));
    const changed = new Set<string>();
    for (const item of after ?? []) {
        const old = previous.get(item.id);
        previous.delete(item.id);
        if (old && old.segmentId === item.segmentId && old.active === item.active && old.show === item.show) continue;
        if (old?.segmentId || item.segmentId) return { anchor: 0, invalidation: undefined };
        changed.add(item.id);
    }
    for (const item of previous.values()) {
        if (item.segmentId) return { anchor: 0, invalidation: undefined };
        changed.add(item.id);
    }
    if (!changed.size) return;
    if (!edit) return { anchor: 0 };
    // Presentation ranges are already projected. Expand both ends by the
    // same suffix so the incremental layout retains the actual edit delta.
    let { oldStart, newEnd } = edit;
    for (const decoration of body?.customDecorations ?? []) {
        if (!changed.has(decoration.id)) continue;
        oldStart = Math.min(oldStart, decoration.startIndex);
        newEnd = Math.max(newEnd, decoration.endIndex + 1);
    }
    const invalidation = { ...edit, oldStart, newEnd, oldEnd: edit.oldEnd + (newEnd - edit.newEnd) };
    return { anchor: oldStart, invalidation };
}

export function getReviewEditAnchor(before: IDocumentBody, after: IDocumentBody): number {
    if (before.dataStream !== after.dataStream) {
        let start = 0;
        while (before.dataStream[start] === after.dataStream[start]) start++;
        return start;
    }
    // Accepting inserted text or rejecting a deletion may only change its ink.
    const oldRuns = before.textRuns ?? [];
    const newRuns = after.textRuns ?? [];
    for (let i = 0; i < Math.max(oldRuns.length, newRuns.length); i++) {
        if (!Tools.diffValue(oldRuns[i], newRuns[i])) {
            return Math.min(oldRuns[i]?.st ?? Infinity, newRuns[i]?.st ?? Infinity);
        }
    }
    return 0;
}

export function markReviewStories(model: DocumentDataModel, skeleton: IDocumentSkeletonCached, expanded: boolean): void {
    const filter = getDocumentReviewFilter(model);
    const main = model.getBody();
    if (main?.revisions) markSimpleReviewLines(filterDocumentMarkup(main, filter), skeleton.pages, expanded);
    for (const stories of [skeleton.skeHeaders, skeleton.skeFooters]) {
        for (const [id, layouts] of stories) {
            const body = model.getSelfOrHeaderFooterModel(id)?.getBody();
            if (body?.revisions) markSimpleReviewLines(filterDocumentMarkup(body, filter), [...layouts.values()], expanded);
        }
    }
    const notes = model.getSnapshot().notes;
    if (notes) {
        const pages = new Map<string, IDocumentSkeletonPage[]>();
        for (const page of skeleton.pages) {
            for (const { noteId, page: notePage } of page.notes ?? []) {
                if (!notes[noteId]?.body.revisions) continue;
                const group = pages.get(noteId);
                if (group) group.push(notePage);
                else pages.set(noteId, [notePage]);
            }
        }
        for (const [id, group] of pages) markSimpleReviewLines(filterDocumentMarkup(notes[id].body, filter), group, expanded);
    }
}

// Pair Word's print colors with the corresponding Univer theme shades used on screen.
const defaultAuthorColors = [
    ['#D13438', 'red.700'],
    ['#0078D4', 'blue.700'],
    ['#5C2E91', 'purple.900'],
    ['#498205', 'green.700'],
    ['#CC3595', 'pink.700'],
    ['#7160E8', 'purple.500'],
    ['#038387', 'jiqing.700'],
    ['#6D5700', 'yellow.800'],
    ['#CF0F1F', 'red.800'],
    ['#4E6AED', 'primary.600'],
    ['#B146C2', 'purple.700'],
    ['#394146', 'gray.800'],
    ['#0B6A0B', 'green.900'],
    ['#CA5010', 'orange.700'],
    ['#750B1C', 'red.900'],
    ['#5D5A58', 'gray.600'],
    ['#881798', 'pink.900'],
    ['#69797E', 'gray.500'],
    ['#005B70', 'jiqing.900'],
    ['#8E562E', 'orange.800'],
].map(([color, themeToken]) => ({ color, themeToken }));

export const expandedReviewMarkerColor = '#A4A4A4';
export const simpleReviewMarkerColor = '#FF0101';

export function getRevisionThemeColors(theme: ThemeService, canvas?: ICanvasColorService, appearance?: IDocumentRevisionAppearance): ReadonlyMap<string, string> {
    const paint = (color: string) => canvas?.getRenderColor(color) ?? color;
    const background = paint(theme.getColorFromTheme('gray.0'));
    const foreground = theme.getColorFromTheme('gray.1000');
    function themeColor(wordColor: string, token: string): string {
        const color = theme.getColorFromTheme(token);
        return typeof color === 'string' && color !== theme.getDefaultColorFromTheme(token) ? color : wordColor;
    }
    const used = new Set<string>();
    function availableInk(base: string): string | undefined {
        // Compare the painted ink, since dark mode can bring different theme shades together.
        for (let step = 0; step <= 8; step++) {
            const ink = step ? ColorKit.mix(base, foreground, step / 8).toHexString() : base;
            const rendered = new ColorKit(paint(ink));
            const key = rendered.toHexString();
            if (!used.has(key) && ColorKit.getContrastRatio(rendered, background) >= 4.5) {
                used.add(key);
                return ink;
            }
        }
    }
    const colors = new Map<string, string>();
    for (const { color: wordColor, themeToken } of appearance?.authorColors?.length ? appearance.authorColors : defaultAuthorColors) {
        let base = wordColor;
        if (themeToken) {
            const tokenColor = theme.getColorFromTheme(themeToken);
            if (appearance?.authorColors?.length && typeof tokenColor === 'string') base = tokenColor;
            else base = themeColor(wordColor, themeToken);
        }
        colors.set(wordColor, availableInk(base) ?? availableInk(wordColor) ?? base);
    }
    function marginColor(override: string | undefined, token: string): string {
        if (override) {
            const themed = theme.getColorFromTheme(override);
            if (typeof themed === 'string') return themed;
            if (/^#[a-f\d]{6}$/i.test(override)) return override;
        }
        // Screen markers are interactive. Keep the Word colors for unthemed print output.
        const base = theme.getColorFromTheme(token);
        for (let step = 0; step < 8; step++) {
            const ink = step ? ColorKit.mix(base, foreground, step / 8).toHexString() : base;
            if (ColorKit.getContrastRatio(paint(ink), background) >= 3) return ink;
        }
        return foreground;
    }
    colors.set('expandedMargin', marginColor(appearance?.expandedMargin, 'gray.500'));
    colors.set('simpleMargin', marginColor(appearance?.simpleMargin, 'red.600'));
    return colors;
}

function revisionAuthorKey(author: IDocumentRevisionAuthor): string {
    return author.id ? `id:${author.id}` : `name:${author.name}`;
}

function assignAuthorColors(document: Pick<IDocumentData, 'body' | 'headers' | 'footers' | 'notes' | 'drawings'>, extraBody?: IDocumentBody, authorColors: NonNullable<IDocumentRevisionAppearance['authorColors']> = defaultAuthorColors): Map<string, string> {
    const authors = new Map<string, { wordIndex: number; firstEdit: string }>();
    function collect(body?: IDocumentBody) {
        for (const revision of Object.values(body?.revisions ?? {})) {
            const key = revisionAuthorKey(revision.author);
            const author = authors.get(key) ?? { wordIndex: Infinity, firstEdit: '' };
            const index = revision.source?.authorIndex;
            if (index !== undefined && Number.isSafeInteger(index) && index >= 0) author.wordIndex = Math.min(author.wordIndex, index);
            if (revision.date && (!author.firstEdit || revision.date < author.firstEdit)) author.firstEdit = revision.date;
            authors.set(key, author);
        }
    }
    collect(document.body);
    for (const stories of [document.headers, document.footers, document.notes]) {
        for (const story of Object.values(stories ?? {})) collect(story.body);
    }
    for (const drawing of Object.values(document.drawings ?? {})) collect(drawing.textBox?.body);
    if (extraBody) collect(extraBody);

    // Never use arrival order or the filtered view to break ties between concurrent reviewers.
    const ordered = [...authors].sort(([leftKey, left], [rightKey, right]) => {
        if (left.wordIndex !== right.wordIndex) return left.wordIndex - right.wordIndex;
        if (left.firstEdit !== right.firstEdit) return left.firstEdit < right.firstEdit ? -1 : 1;
        if (leftKey === rightKey) return 0;
        return leftKey < rightKey ? -1 : 1;
    });
    const colors = new Map<string, string>();
    if (!authorColors.length) authorColors = defaultAuthorColors;
    const uses = authorColors.map(() => 0);
    for (const [key, { wordIndex }] of ordered) {
        let slot = (Number.isFinite(wordIndex) ? wordIndex : hashAlgorithm(key)) % authorColors.length;
        const leastUsed = Math.min(...uses);
        while (uses[slot] > leastUsed) slot = (slot + 1) % uses.length;
        uses[slot]++;
        colors.set(key, authorColors[slot].color);
    }
    return colors;
}

function getDocumentAuthorColors(model: DocumentDataModel, body: IDocumentBody): ReadonlyMap<string, string> {
    const version = model.getMutationRevision();
    const snapshot = model.getSnapshot();
    let cached = documentAuthorColors.get(model);
    if (cached?.version !== version) {
        cached = { version, colors: assignAuthorColors(snapshot, undefined, localAppearance.get(model)?.authorColors) };
        documentAuthorColors.set(model, cached);
    }
    const { colors } = cached;
    if (body !== snapshot.body && Object.values(body.revisions ?? {}).some(({ author }) => !colors.has(revisionAuthorKey(author)))) {
        return assignAuthorColors(snapshot, body, localAppearance.get(model)?.authorColors);
    }
    return colors;
}

export function getDocumentRevisionAuthorColor(model: DocumentDataModel, author: IDocumentRevisionAuthor, body = model.getBody()): string | undefined {
    return body && getDocumentAuthorColors(model, body).get(revisionAuthorKey(author));
}

/** Word's change bar sits half an inch before the text in a full-size margin. */
export function getReviewMarkerInset(marginLeft: number): number {
    return Math.min(48, Math.max(4, marginLeft / 2));
}

export function markSimpleReviewLines(body: IDocumentBody, pages: IDocumentSkeletonPage[], expanded = false): void {
    const tableMarkers = new Map<string, string>();
    const resizeParts = new Map<string, string>();
    for (const [owner, children] of getTableResizeGroups(body)) {
        for (const child of children) resizeParts.set(child, owner);
    }
    const spans = Object.entries(body.revisions ?? {}).flatMap(([id, revision]) => {
        if (revision.kind === 'format' && revision.tableId && (revision.target === 'table' || revision.target === 'tableGrid' || resizeParts.has(id))) {
            tableMarkers.set(revision.tableId, resizeParts.get(id) ?? id);
            return [];
        }
        if (expanded) return [];
        return 'spans' in revision
            ? revision.spans.map(({ start, end }) => ({ id, start, end }))
            : [{ id, start: revision.at.offset, end: revision.at.offset + 1 }];
    }).sort((a, b) => a.start - b.start);
    if (!spans.length && !tableMarkers.size) return;
    let maxEnd = 0;
    const prefixEnds = spans.map((span) => (maxEnd = Math.max(maxEnd, span.end)));
    function markPage(page: IDocumentSkeletonPage): void {
        for (const section of spans.length ? page.sections : []) {
            for (const column of section.columns) {
                for (const line of column.lines) {
                    let lo = 0;
                    let hi = spans.length;
                    while (lo < hi) {
                        const mid = (lo + hi) >>> 1;
                        if (prefixEnds[mid] <= line.st) lo = mid + 1;
                        else hi = mid;
                    }
                    const first = spans[lo];
                    if (first && first.start <= line.ed) line.reviewMarker = { revisionId: first.id, expanded: false };
                }
            }
        }
        for (const table of page.skeTables.values()) {
            const id = tableMarkers.get(table.tableSource.tableId);
            if (id) table.reviewMarker = { revisionId: id, expanded };
            for (const row of table.rows) row.cells.forEach(markPage);
        }
        for (const group of page.skeColumnGroups?.values() ?? []) {
            for (const column of group.columns) markPage(column.page);
        }
    }
    pages.forEach(markPage);
}

/** A text insertion or deletion keeps its own author when a formatting span overlaps it. */
function markFormattingRuns(runs: IDocumentReviewTextRun[], revisions: NonNullable<IDocumentBody['revisions']>): IDocumentReviewTextRun[] {
    const resizeParts = new Set([...getTableResizeGroups({ revisions }).values()].flat());
    const spans = Object.entries(revisions).flatMap(([id, revision]) =>
        revision.kind === 'format' && revision.target !== 'table' && revision.target !== 'tableGrid' && !resizeParts.has(id)
            ? revision.spans.map(({ start, end }) => ({ start, end, id }))
            : []
    ).sort((left, right) => left.start - right.start || left.end - right.end);
    if (!spans.length) return runs;
    const result: IDocumentReviewTextRun[] = [];
    let index = 0;
    for (const run of runs) {
        if (run.revisionId !== undefined || run.source !== 'body') {
            result.push(run);
            continue;
        }
        let from = run.start;
        function append(end: number, revisionId?: string): void {
            if (end <= from) return;
            result.push({ ...run, start: from, end, text: run.text.slice(from - run.start, end - run.start), revisionId });
            from = end;
        }
        while (index < spans.length && spans[index].end <= from) index++;
        while (index < spans.length && spans[index].start < run.end) {
            const span = spans[index];
            append(span.start);
            append(Math.min(span.end, run.end), span.id);
            if (span.end > run.end) break;
            index++;
        }
        append(run.end);
    }
    return result;
}

/**
 * Inline deletions in plain text only shift paragraph and section terminators.
 * Assemble their display text once instead of copying the full stream per mark.
 * Rich fragments and structural edits still need TextX's metadata transforms.
 */
function projectInlineDeletions(body: IDocumentBody, actions: TextXAction[], offsets: number[]): boolean {
    if (actions.length < 2 || Object.keys(body).some((key) => key !== 'dataStream' && key !== 'paragraphs' && key !== 'sectionBreaks')) return false;

    const parts: string[] = [];
    let cursor = 0;
    for (const action of actions) {
        if (action.t === TextXActionType.RETAIN && !action.body) {
            parts.push(body.dataStream.slice(cursor, cursor + action.len));
            cursor += action.len;
        } else if (action.t === TextXActionType.INSERT) {
            // Slices can contain optional keys explicitly set to undefined.
            if (/[\r\n]/.test(action.body.dataStream) ||
                Object.entries(action.body).some(([key, value]) => key !== 'dataStream' && value != null)) {
                return false;
            }
            parts.push(action.body.dataStream);
        } else {
            return false;
        }
    }
    parts.push(body.dataStream.slice(cursor));
    body.dataStream = parts.join('');
    // A removed fragment shares the following character's model offset.
    // Its paragraph or section mark is the last display position at that offset.
    for (const entries of [body.paragraphs, body.sectionBreaks]) {
        let shift = 0;
        for (const entry of entries ?? []) {
            while (offsets[entry.startIndex + shift + 1] <= entry.startIndex) shift++;
            entry.startIndex += shift;
        }
    }
    return true;
}

/** Insert removed fragments into an ephemeral rich body before normal shaping and pagination. */
export function projectDocumentRevisionBody(source: IDocumentBody, view: DocumentReviewView, decorate = true, documentColors?: ReadonlyMap<string, string>, appearance?: IDocumentRevisionAppearance): IDocumentRevisionLayout | undefined {
    if (!source.revisions) {
        return;
    }
    const body = view === 'original' ? getDocumentMoveRejectionBody(source) : source;
    if (!body.revisions || (view !== 'allMarkup' && view !== 'original' && !Object.values(body.revisions).some((r) => r.kind === 'deleteTableRow' || r.kind === 'deleteTableCell'))) {
        return;
    }
    const { revisions, ...current } = body;
    const colors = decorate && view === 'allMarkup' ? documentColors ?? assignAuthorColors({ body }, undefined, appearance?.authorColors) : undefined;
    const projected = Tools.deepClone(current);
    if (view === 'original') {
        const formatting = Object.values(revisions).filter((revision) => revision.kind === 'format').reverse();
        for (const revision of formatting.filter((revision) => revision.target !== 'fieldCode')) {
            TextX.apply(projected, restoreFormatActions(projected, revision));
        }
        // Restore hidden code from right to left so earlier UTF-16 offsets stay valid.
        for (const revision of formatting.filter((revision) => revision.target === 'fieldCode')
            .sort((left, right) => (right.source?.order ?? 0) - (left.source?.order ?? 0))) {
            TextX.apply(projected, restoreFormatActions(projected, revision));
        }
    }
    const sourceRuns = getDocumentReviewTextRuns(body, view);
    const runs = colors && appearance?.formatting !== undefined && appearance.formatting !== TextDecoration.NONE
        ? markFormattingRuns(sourceRuns, revisions)
        : sourceRuns;
    const edits = new TextX();
    const marks: ITextRun[] = [];
    const offsets: number[] = [];
    const markedRuns: IProjectedRevisionRun[] = [];
    const originalFragments = new Map<string, IDocumentBody>();
    let modelOffset = 0;
    let displayed = 0;
    for (const run of runs) {
        const revision = run.revisionId !== undefined ? revisions[run.revisionId] : undefined;
        const deletion = run.source === 'fragment' && revision && 'at' in revision ? revision : undefined;
        const placeholder = run.source === 'fragment' && revision?.kind === 'deleteTableCell' ? getDeletedCellControlEffect(body, revision) : undefined;
        const anchor = deletion ? deletion.at.offset : placeholder?.start ?? run.start;
        if (anchor > modelOffset) edits.delete(anchor - modelOffset);
        modelOffset = anchor;
        const length = run.end - run.start;
        if (deletion) {
            let fragment = run.fragment ?? deletion.fragment;
            if (view === 'original' && deletion.sourceFormats?.length) {
                const id = run.revisionId!;
                if (!originalFragments.has(id)) {
                    const original = Tools.deepClone(fragment);
                    for (const formatId of [...new Set(deletion.sourceFormats.map((part) => part.revisionId))].reverse()) {
                        const format = revisions[formatId];
                        if (format?.kind !== 'format') continue;
                        const spans = deletion.sourceFormats.filter((part) => part.revisionId === formatId);
                        TextX.apply(original, restoreFormatActions(original, { ...format, spans }));
                    }
                    originalFragments.set(id, original);
                }
                fragment = originalFragments.get(id)!;
            }
            edits.insert(length, getBodySliceForTextXAction(fragment, run.start, run.end, false));
        } else if (placeholder?.replacement) {
            edits.insert(length, placeholder.replacement);
        } else {
            edits.retain(length);
            modelOffset += length;
        }
        for (let i = 0; i < length; i++) offsets[displayed + i] = deletion || placeholder ? anchor : anchor + i;
        if (revision) {
            const marked: IProjectedRevisionRun = { from: displayed, to: displayed + length, run };
            markedRuns.push(marked);
            if (colors) {
                const rgb = colors.get(revisionAuthorKey(revision.author))!;
                const removed = deletion || revision.kind === 'deleteTableRow' || revision.kind === 'deleteTableCell';
                const textLine = removed ? appearance?.deletion : appearance?.insertion;
                const line = revision.kind === 'format' ? appearance?.formatting : textLine;
                const style: ITextStyle = { cl: { rgb } };
                if (line !== TextDecoration.NONE) {
                    style[removed ? 'st' : 'ul'] = line === undefined ? { s: BooleanNumber.TRUE } : { s: BooleanNumber.TRUE, t: line };
                }
                marked.style = style;
                marks.push({ st: displayed, ed: displayed + length, ts: style });
            }
        }
        displayed += length;
    }
    if (modelOffset < body.dataStream.length) edits.delete(body.dataStream.length - modelOffset);
    offsets[displayed] = body.dataStream.length;
    const actions = edits.serialize();
    if (!projectInlineDeletions(projected, actions, offsets)) TextX.apply(projected, actions);
    if (marks.length) {
        TextX.apply(projected, [{ t: TextXActionType.RETAIN, len: displayed, body: { dataStream: '', textRuns: marks } }]);
    }
    return { view, body: projected, offsets, markedRuns };
}
