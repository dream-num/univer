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

import { BehaviorSubject } from 'rxjs';
import type { Nullable } from '../../shared';
import type { ITextRangeParam } from '../../sheets/typedef';
import type {
    IDocumentBody,
    IDocumentData,
    IDocumentRenderConfig,
    IDocumentStyle,
    IDrawings,
    IListData,
} from '../../types/interfaces/i-document-data';
import type { IPaddingData } from '../../types/interfaces/i-style-data';
import type { JSONXActions } from './json-x/json-x';
import { isInternalEditorID } from '../../common/const';
import { mergeWith } from '../../common/lodash';
import { UnitModel, UniverInstanceType } from '../../common/unit';
import { generateRandomId } from '../../shared/random-id';
import { Tools } from '../../shared/tools';
import { createSectionId } from '../section-break-id';
import { calculateDocumentStatistics } from './document-statistics';
import { getDrawingTextId, hydrateDocumentDrawingText } from './drawing-text';
import { getEmptySnapshot } from './empty-snapshot';
import { JSON1, JSONX } from './json-x/json-x';
import { PRESET_LIST_TYPE } from './preset-list-type';
import { getPlainText } from './text-x/build-utils/parse';
import { getBodySlice, SliceBodyType } from './text-x/utils';

export const DEFAULT_DOC = {
    id: 'default_doc',
    documentStyle: {},
};

export interface IDocumentStatistics {
    words: number;
    charactersWithoutSpaces: number;
    charactersWithSpaces: number;
    paragraphs: number;
    nonAsianWords: number;
    asianCharactersAndKoreanWords: number;
}

export interface IDocumentStatisticsOptions {
    locale?: string;
    ranges?: Readonly<ITextRangeParam[]>;
    signal?: AbortSignal;
}

function normalizeLegacyPageBreakSectionMetadata(body: IDocumentBody | undefined): IDocumentBody | undefined {
    if (body?.dataStream == null || body.sectionBreaks == null) {
        return body;
    }

    const compatibleSectionBreaks = body.sectionBreaks.filter(({ startIndex }) =>
        body.dataStream[startIndex] === '\n' || startIndex <= 0 || body.dataStream[startIndex - 1] !== '\f'
    );
    const existingSectionIds = new Set<string>();
    let didChange = compatibleSectionBreaks.length !== body.sectionBreaks.length;
    const sectionBreaks = compatibleSectionBreaks.map((sectionBreak) => {
        if (sectionBreak.sectionId && !existingSectionIds.has(sectionBreak.sectionId)) {
            existingSectionIds.add(sectionBreak.sectionId);
            return sectionBreak;
        }

        didChange = true;
        return { ...sectionBreak, sectionId: createSectionId(existingSectionIds) };
    });

    return didChange ? { ...body, sectionBreaks } : body;
}

function createDocumentSnapshot(snapshot: Partial<IDocumentData>): IDocumentData {
    if (snapshot.id != null && isInternalEditorID(snapshot.id)) {
        return { ...DEFAULT_DOC, ...snapshot } as IDocumentData;
    }

    const defaultSnapshot = getEmptySnapshot(snapshot.id, snapshot.locale, snapshot.title, snapshot.documentStyle?.documentFlavor);

    if (Tools.isEmptyObject(snapshot)) {
        return defaultSnapshot;
    }

    const mergedSnapshot = mergeWith({}, defaultSnapshot, snapshot, (_objValue, srcValue, key) => {
        if (Array.isArray(srcValue)) {
            return srcValue;
        }

        if (key === 'body' && srcValue != null && typeof srcValue === 'object') {
            return srcValue;
        }
    });

    // Existing snapshots with a body must preserve the absence of document
    // defaults. The renderer provides the legacy flavor fallback for them.
    if (snapshot.body != null && snapshot.documentStyle?.defaultParagraphStyle === undefined) {
        delete mergedSnapshot.documentStyle.defaultParagraphStyle;
    }

    mergedSnapshot.body = normalizeLegacyPageBreakSectionMetadata(mergedSnapshot.body);
    hydrateDocumentDrawingText(mergedSnapshot);

    const decisions = mergedSnapshot.review?.decisions;
    if (decisions && typeof decisions === 'object') {
        for (const [id, decision] of Object.entries(decisions)) {
            if (!decision || typeof decision !== 'object' || Array.isArray(decision)) delete decisions[id];
        }
    }

    return mergedSnapshot;
}

// With the drawing plugin absent, its saved geometry must follow explicit additions and removals.
// Leave resource-only legacy drawings intact until they are materialized by their owner.
function syncStoredDrawingMembership(snapshot: IDocumentData, ids: string[]): void {
    const resources = snapshot.resources;
    if (!resources) return;
    const stored = resources.find((entry) => entry.name === 'DOC_DRAWING_PLUGIN');
    if (!stored?.data) return;
    let resource: { data: IDrawings; order: string[] };
    try {
        resource = JSON.parse(stored.data);
    } catch {
        return;
    }
    if (!resource?.data || typeof resource.data !== 'object' || !Array.isArray(resource.order)) return;
    const geometries = new Map(Object.entries(resource.data));
    for (const id of ids) {
        const drawing = snapshot.drawings?.[id];
        if (drawing) {
            const { textBox, ...geometry } = drawing;
            geometries.set(id, geometry);
        } else {
            geometries.delete(id);
        }
    }
    const order = new Set(snapshot.drawingsOrder);
    for (const id of resource.order) {
        if (geometries.has(id)) order.add(id);
    }
    resource.data = Object.fromEntries(geometries);
    resource.order = [...order];
    snapshot.resources = resources.map((entry) => entry === stored ? { ...entry, data: JSON.stringify(resource) } : entry);
}

interface IDrawingUpdateConfig {
    left: number;
    top: number;
    height: number;
    width: number;
}

class DocumentDataModelSimple extends UnitModel<IDocumentData, UniverInstanceType.UNIVER_DOC> {
    override type: UniverInstanceType.UNIVER_DOC = UniverInstanceType.UNIVER_DOC;

    override getUnitId(): string {
        throw new Error('Method not implemented.');
    }

    protected readonly _name$ = new BehaviorSubject<string>('');
    override name$ = this._name$.asObservable();

    protected snapshot: IDocumentData;
    private _mutationRevision = 0;
    private _layoutMutationRevision = 0;

    constructor(snapshot: Partial<IDocumentData>) {
        super();

        this.snapshot = createDocumentSnapshot(snapshot);
        this._name$.next(this.snapshot.title ?? 'No Title');
    }

    override getRev(): number {
        return this.snapshot.rev ?? 1;
    }

    override incrementRev(): void {
        this.snapshot.rev = this.getRev() + 1;
    }

    override setRev(rev: number): void {
        this.snapshot.rev = rev;
    }

    setName(name: string) {
        this.snapshot.title = name;
        this._markMutation();
        this._name$.next(name);
    }

    get drawings() {
        return this.snapshot.drawings;
    }

    get documentStyle() {
        return this.snapshot.documentStyle;
    }

    get lists() {
        return this.snapshot.lists;
    }

    get zoomRatio() {
        return this.snapshot.settings?.zoomRatio || 1;
    }

    resetDrawing(drawings: IDrawings, drawingsOrder: string[]) {
        const previous = this.snapshot.drawings;
        const restored = { ...drawings };
        for (const [id, drawing] of Object.entries(restored)) {
            // Geometry is also persisted in the drawing plugin. Its copy can predate an inner text edit.
            const textBox = previous?.[id]?.textBox;
            if (textBox) restored[id] = { ...drawing, textBox };
        }
        this.snapshot.drawings = restored;
        hydrateDocumentDrawingText(this.snapshot);
        this.snapshot.drawingsOrder = drawingsOrder;
        this._markMutation();
    }

    getBody() {
        return this.snapshot.body;
    }

    getSnapshot() {
        return this.snapshot;
    }

    getBulletPresetList() {
        const customLists = this.snapshot.lists ?? {};
        const lists: Record<string, IListData> = {
            ...PRESET_LIST_TYPE,
            ...customLists,
        };

        return lists;
    }

    updateDocumentId(unitId: string) {
        this.snapshot.id = unitId;
    }

    updateDocumentRenderConfig(config: IDocumentRenderConfig) {
        const { documentStyle } = this.snapshot;

        if (documentStyle.renderConfig == null) {
            documentStyle.renderConfig = config;
        } else {
            documentStyle.renderConfig = {
                ...documentStyle.renderConfig,
                ...config,
            };
        }
        this._markMutation();
    }

    getDocumentStyle() {
        return this.snapshot.documentStyle;
    }

    updateDocumentStyle(config: IDocumentStyle) {
        if (this.snapshot.documentStyle == null) {
            this.snapshot.documentStyle = config;
        } else {
            this.snapshot.documentStyle = {
                ...this.snapshot.documentStyle,
                ...config,
            };
        }
        this._markMutation();
    }

    updateDocumentDataMargin(data: IPaddingData) {
        const { t, l, b, r } = data;
        const { documentStyle } = this.snapshot;

        if (t != null) {
            documentStyle.marginTop = t;
        }

        if (l != null) {
            documentStyle.marginLeft = l;
        }

        if (b != null) {
            documentStyle.marginBottom = b;
        }

        if (r != null) {
            documentStyle.marginRight = r;
        }
        this._markMutation();
    }

    updateDocumentDataPageSize(width?: number, height?: number) {
        const { documentStyle } = this.snapshot;

        if (!documentStyle.pageSize) {
            documentStyle.pageSize = {
                width: width ?? Number.POSITIVE_INFINITY,
                height: height ?? Number.POSITIVE_INFINITY,
            };
            this._markMutation();
            return;
        }

        if ((width === undefined || width === documentStyle.pageSize.width) &&
            (height === undefined || height === documentStyle.pageSize.height)) {
            return;
        }
        if (width !== undefined) {
            documentStyle.pageSize.width = width;
        }

        if (height !== undefined) {
            documentStyle.pageSize.height = height;
        }
        this._markMutation();
    }

    updateDrawing(id: string, config: IDrawingUpdateConfig) {
        const { drawings } = this;
        const { width, height, left, top } = config;
        const drawing = drawings?.[id];

        if (!drawing) {
            return;
        }

        const objectTransform = drawing.docTransform;

        objectTransform.size.width = width;
        objectTransform.size.height = height;

        objectTransform.positionH.posOffset = left;
        objectTransform.positionV.posOffset = top;
        this._markMutation();
    }

    setZoomRatio(zoomRatio: number = 1) {
        if (!this.snapshot.settings) {
            this.snapshot.settings = {
                zoomRatio,
            };
        } else {
            this.snapshot.settings.zoomRatio = zoomRatio;
        }
        // Zoom is saved with the document, but does not change its layout inputs.
        this._mutationRevision++;
    }

    setDisabled(disabled: boolean) {
        this.snapshot.disabled = disabled;
        this._markMutation();
    }

    getDisabled() {
        return this.snapshot.disabled;
    }

    getTitle() {
        return this.snapshot.title;
    }

    getMutationRevision(): number {
        return this._mutationRevision;
    }

    getLayoutMutationRevision(): number {
        return this._layoutMutationRevision;
    }

    protected _markMutation(): void {
        this._mutationRevision++;
        this._layoutMutationRevision++;
    }
}

export class DocumentDataModel extends DocumentDataModelSimple {
    private _unitId: string;

    headerModelMap: Map<string, DocumentDataModel> = new Map();

    footerModelMap: Map<string, DocumentDataModel> = new Map();
    private readonly _drawingTextModels = new Map<string, { body: IDocumentBody; model: DocumentDataModel }>();
    noteModelMap: Map<string, DocumentDataModel> = new Map();
    change$ = new BehaviorSubject<number>(0);

    constructor(snapshot: Partial<IDocumentData>) {
        super(Tools.isEmptyObject(snapshot) ? getEmptySnapshot() : snapshot);

        const UNIT_ID_LENGTH = 6;

        this._unitId = this.snapshot.id ?? generateRandomId(UNIT_ID_LENGTH);

        this._initializeHeaderFooterModel();
        this._name$.next(this.snapshot.title ?? '');
    }

    override dispose() {
        super.dispose();
        this.headerModelMap.forEach((header) => {
            header.dispose();
        });

        this.footerModelMap.forEach((footer) => {
            footer.dispose();
        });
        this.noteModelMap.forEach((note) => note.dispose());
        this.noteModelMap.clear();
        this._clearDrawingTextModels();

        this._name$.complete();
    }

    getDrawings() {
        return this.snapshot.drawings;
    }

    getDrawingsOrder() {
        return this.snapshot.drawingsOrder;
    }

    getCustomRanges() {
        return this.snapshot.body?.customRanges;
    }

    getCustomDecorations() {
        return this.snapshot.body?.customDecorations;
    }

    getSettings() {
        return this.snapshot.settings;
    }

    // TODO: @JOCS do not use reset, please use apply to modify the snapshot.
    reset(snapshot: Partial<IDocumentData>) {
        if (snapshot.id && snapshot.id !== this._unitId) {
            throw new Error('Cannot reset a document model with a different unit id!');
        }

        this._clearDrawingTextModels();
        this.snapshot = createDocumentSnapshot(snapshot);
        this._initializeHeaderFooterModel();
        this._markMutation();
        this.change$.next(this.change$.value + 1);
    }

    getSelfOrHeaderFooterModel(segmentId?: string): DocumentDataModel | null {
        if (segmentId === null || segmentId === undefined || segmentId === '') {
            return this;
        }

        if (this.headerModelMap.has(segmentId)) {
            return this.headerModelMap.get(segmentId)!;
        }

        if (this.footerModelMap.has(segmentId)) {
            return this.footerModelMap.get(segmentId)!;
        }

        if (this.noteModelMap.has(segmentId)) {
            return this.noteModelMap.get(segmentId)!;
        }

        const drawingId = getDrawingTextId(this.snapshot, segmentId);
        const body = drawingId && this.snapshot.drawings?.[drawingId]?.textBox?.body;
        if (body) {
            const cached = this._drawingTextModels.get(segmentId);
            if (cached?.body === body) return cached.model;
            cached?.model.dispose();
            const model = new DocumentDataModel({ id: this.getUnitId(), body, styles: this.snapshot.styles, documentStyle: this.snapshot.documentStyle });
            this._drawingTextModels.set(segmentId, { body, model });
            return model;
        }
        return null;
    }

    private _clearDrawingTextModels(): void {
        this._drawingTextModels.forEach(({ model }) => model.dispose());
        this._drawingTextModels.clear();
    }

    override getUnitId() {
        return this._unitId;
    }

    apply(actions: JSONXActions) {
        if (JSONX.isNoop(actions)) {
            return;
        }

        const previousNotes = this.snapshot.notes;
        const previousDrawings = this.snapshot.drawings;
        const changedNotes = new Set<string>();
        const drawingMembership: string[] = [];
        let changedInheritedNoteStyles = false;
        const cursor = JSON1.type.readCursor(actions);
        cursor.traverse(null, () => {
            const path = cursor.getPath();
            if (path[0] === 'drawings' && path.length === 2 && typeof path[1] === 'string') drawingMembership.push(path[1]);
            if (path[0] === 'notes' && typeof path[1] === 'string') {
                changedNotes.add(path[1]);
            }
            if (path[0] === 'styles' || path[0] === 'documentStyle') {
                changedInheritedNoteStyles = true;
            }
        });
        // Inserted bodies must not alias pending collaboration or history payloads.
        this.snapshot = JSONX.apply(this.snapshot, Tools.deepClone(actions)) as unknown as IDocumentData;
        this._markMutation();
        if (changedInheritedNoteStyles) this._clearDrawingTextModels();
        if (drawingMembership.length) syncStoredDrawingMembership(this.snapshot, drawingMembership);
        if (previousDrawings !== this.snapshot.drawings) {
            for (const [id, entry] of this._drawingTextModels) {
                if (!getDrawingTextId(this.snapshot, id)) {
                    entry.model.dispose();
                    this._drawingTextModels.delete(id);
                }
            }
        }
        if (changedInheritedNoteStyles || previousNotes !== this.snapshot.notes || changedNotes.size > 0) {
            this._initializeNoteModels(changedInheritedNoteStyles ? undefined : previousNotes, changedNotes);
        }

        // FIXME: @JOCS, ANY better solution to find action that create or delete header/footer?
        if (actions?.some((a) => Array.isArray(a) && (a?.[0] === 'headers' || a?.[0] === 'footers'))) {
            this.headerModelMap.clear();
            this.footerModelMap.clear();
            this._initializeHeaderFooterModel();
        }

        this.change$.next(this.change$.value + 1);
        return this.snapshot;
    }

    sliceBody(startOffset: number, endOffset: number, type = SliceBodyType.copy): Nullable<IDocumentBody> {
        const body = this.getBody();

        if (body == null) {
            return;
        }

        return getBodySlice(body, startOffset, endOffset, false, type);
    }

    private _initializeHeaderFooterModel() {
        this._initializeNoteModels();
        const { headers, footers } = this.getSnapshot();

        if (headers) {
            for (const headerId in headers) {
                const header = headers[headerId];
                this.headerModelMap.set(headerId, new DocumentDataModel({ ...header, documentStyle: this.snapshot.documentStyle, styles: this.snapshot.styles }));
                this.headerModelMap.get(headerId)!.updateDocumentId(this.getUnitId());
            }
        }

        if (footers) {
            for (const footerId in footers) {
                const footer = footers[footerId];
                this.footerModelMap.set(footerId, new DocumentDataModel({ ...footer, documentStyle: this.snapshot.documentStyle, styles: this.snapshot.styles }));
                this.footerModelMap.get(footerId)!.updateDocumentId(this.getUnitId());
            }
        }
    }

    private _initializeNoteModels(previousNotes?: IDocumentData['notes'], changedNotes?: ReadonlySet<string>): void {
        for (const [id, model] of this.noteModelMap) {
            if (changedNotes?.has(id) || previousNotes?.[id] !== this.snapshot.notes?.[id] || !previousNotes?.[id]) {
                model.dispose();
                this.noteModelMap.delete(id);
            }
        }
        for (const [id, note] of Object.entries(this.snapshot.notes ?? {})) {
            if (this.noteModelMap.has(id)) {
                continue;
            }
            const model = new DocumentDataModel({
                ...note,
                id: this.getUnitId(),
                documentStyle: this.snapshot.documentStyle,
                styles: this.snapshot.styles,
            });
            this.noteModelMap.set(id, model);
        }
    }

    override updateDocumentStyle(config: IDocumentStyle) {
        super.updateDocumentStyle(config);
        this._initializeNoteModels();
    }

    override updateDocumentId(unitId: string) {
        super.updateDocumentId(unitId);

        this._unitId = unitId;
    }

    getPlainText() {
        return getPlainText(this.getBody()?.dataStream ?? '');
    }

    getStatistics(options: IDocumentStatisticsOptions = {}): Promise<IDocumentStatistics> {
        return calculateDocumentStatistics(this.getBody()?.dataStream ?? '', options);
    }
}
