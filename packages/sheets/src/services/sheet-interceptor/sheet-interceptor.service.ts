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

/* eslint-disable ts/no-explicit-any */

import type {
    ICellData,
    ICellDataForSheetInterceptor,
    ICellInterceptor,
    ICommandInfo,
    IComposeInterceptors,
    IDisposable,
    IInterceptor,
    IRange,
    IUndoRedoCommandInfosByInterceptor,
    Nullable,
    ObjectMatrix,
    Workbook,
    Worksheet,
} from '@univerjs/core';
import {
    composeInterceptors,
    createInterceptorKey,
    diagnose,
    Disposable,
    DisposableCollection,
    InterceptorEffectEnum,
    InterceptorManager,
    IUniverInstanceService,
    remove,
    toDisposable,
    Tools,
    UniverError,
    UniverInstanceType,
} from '@univerjs/core';
import { Subject } from 'rxjs';
import type { ICellContentLocation } from './interceptor-const';
import type { ISheetLocation, ISheetRowLocation } from './utils/interceptor';
import { InterceptCellContentPriority, INTERCEPTOR_POINT } from './interceptor-const';

export interface IBeforeCommandInterceptor {
    priority?: number;
    performCheck(info: ICommandInfo): Promise<boolean>;
}

/** Local preparation data for extending a range without moving existing cells. */
export interface IRangeInheritanceContext {
    unitId: string;
    subUnitId: string;
    sourceRange: IRange;
    targetRange: IRange;
}

interface ISheetCommandInfo extends ICommandInfo {
    /** Supplied by the owning command only, outside caller-provided params. */
    rangeInheritance?: IRangeInheritanceContext;
}

export interface ICommandInterceptor {
    priority?: number;
    getMutations(command: ISheetCommandInfo): IUndoRedoCommandInfosByInterceptor;
}

export interface IRangesInfo {
    unitId: string;
    subUnitId: string;
    ranges: IRange[];
}

export interface IRangeInterceptors {
    priority?: number;
    getMutations(rangesInfo: IRangesInfo): IUndoRedoCommandInfosByInterceptor;
}

export interface IAutoHeightContext {
    unitId: string;
    subUnitId: string;
    ranges: IRange[];
    autoHeightRanges?: IRange[];
    lazyAutoHeightRanges?: IRange[];
    cellHeights?: ObjectMatrix<number>;
}

export interface IAutoHeightInterceptors {
    priority?: number;
    getMutations(ctx: IAutoHeightContext): IUndoRedoCommandInfosByInterceptor;
}

interface ISheetLocationForEditor extends ISheetLocation {
    origin: Nullable<ICellData>;
}

type ICellContentComposedInterceptor = ReturnType<IComposeInterceptors<ICellDataForSheetInterceptor, ICellContentLocation>>;
type IRowFilteredComposedInterceptor = ReturnType<IComposeInterceptors<boolean, ISheetRowLocation>>;

interface ISheetRowFilteredInterceptor extends IInterceptor<boolean, ISheetRowLocation> {
    /**
     * Return `false` only when this handler would not hide any row on the given worksheet.
     * Handlers that cannot guarantee that must omit the hint; layout keeps the per-row chain.
     * @internal
     */
    mayFilterRows?(unitId: string, subUnitId: string): boolean;
    /**
     * Set to `true` only when each row's filtered state depends solely on that row (or on
     * filter state that explicitly invalidates the worksheet visibility cache), never on
     * another row's visibility or height.
     * @internal
     */
    rowIndependent?: boolean;
}

export const BEFORE_CELL_EDIT = createInterceptorKey<ICellDataForSheetInterceptor, ISheetLocationForEditor>('BEFORE_CELL_EDIT');
export const AFTER_CELL_EDIT = createInterceptorKey<ICellDataForSheetInterceptor, ISheetLocationForEditor>('AFTER_CELL_EDIT');
export const VALIDATE_CELL = createInterceptorKey<Promise<boolean>, ISheetLocation>('VALIDATE_CELL');

/**
 * This class expose methods for sheet features to inject code to sheet underlying logic.
 */
export class SheetInterceptorService extends Disposable {
    private _interceptorsByName: Map<string, Array<IInterceptor<unknown, unknown>>> = new Map();
    private _commandInterceptors: ICommandInterceptor[] = [];
    private _rangeInterceptors: IRangeInterceptors[] = [];
    private _autoHeightInterceptors: IAutoHeightInterceptors[] = [];

    private _beforeCommandInterceptor: IBeforeCommandInterceptor[] = [];
    private _afterCommandInterceptors: ICommandInterceptor[] = [];

    private readonly _workbookDisposables = new Map<string, IDisposable>();
    private readonly _worksheetDisposables = new Map<string, IDisposable>();

    private _composedInterceptorByKey: Map<string, ReturnType<IComposeInterceptors<any, any>>> = new Map();
    private _composedInterceptorVersion = 0;
    private _rowFilteredVersion = 0;

    private readonly _cellEditValidation$ = new Subject<ISheetLocation & { redoUndoId: string; validation: Promise<boolean> }>();
    /**
     * Single-cell editor submissions only. Observe the same result the editor awaits.
     * @internal
     */
    readonly cellEditValidation$ = this._cellEditValidation$.asObservable();

    readonly writeCellInterceptor = new InterceptorManager({
        BEFORE_CELL_EDIT,
        AFTER_CELL_EDIT,
        VALIDATE_CELL,
    });

    /** @ignore */
    constructor(
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService
    ) {
        super();

        // When a workbook is created or a worksheet is added after when workbook is created,
        // `SheetInterceptorService` inject interceptors to worksheet instances to it.
        this.disposeWithMe(this._univerInstanceService.getTypeOfUnitAdded$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe((event) => {
            this._interceptWorkbook(event.unit);
        }));

        this.disposeWithMe(this._univerInstanceService.getTypeOfUnitDisposed$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe((workbook) =>
            this._disposeWorkbookInterceptor(workbook)
        ));

        // register default viewModel interceptor
        this.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            priority: -1,
            effect: InterceptorEffectEnum.Style | InterceptorEffectEnum.Value,
            handler: (_value) => _value,
        });
        this.disposeWithMe(this.intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
            // Apply the display result after the public spill value and before number formatting.
            priority: InterceptCellContentPriority.DISPLAY_VALUE,
            effect: InterceptorEffectEnum.Value,
            handler: (cell, { displayValue }, next) => {
                if (displayValue === undefined) {
                    return next(cell);
                }
                return next({ ...cell, v: displayValue?.v, t: displayValue?.t });
            },
        }));

        this.disposeWithMe(this.writeCellInterceptor.intercept(AFTER_CELL_EDIT, {
            priority: -1,
            handler: (_value) => _value,
        }));

        this.disposeWithMe(this.writeCellInterceptor.intercept(BEFORE_CELL_EDIT, {
            priority: -1,
            handler: (_value) => _value,
        }));

        this.disposeWithMe(this.writeCellInterceptor.intercept(VALIDATE_CELL, {
            priority: -1,
            handler: (_value) => _value,
        }));
    }

    override dispose(): void {
        this._cellEditValidation$.complete();
        super.dispose();

        this._workbookDisposables.forEach((disposable) => disposable.dispose());
        this._workbookDisposables.clear();
        this._worksheetDisposables.forEach((disposable) => disposable.dispose());
        this._worksheetDisposables.clear();

        this._interceptorsByName.clear();
        this._composedInterceptorByKey.clear();
    }

    // #region intercept command execution

    /**
     * Add a listener function to a specific command to add affiliated mutations. It should be called in controllers.
     *
     * Pairs with {@link onCommandExecute}.
     *
     * @param interceptor
     * @returns
     */
    interceptCommand(interceptor: ICommandInterceptor): IDisposable {
        if (this._commandInterceptors.includes(interceptor)) {
            diagnose(UniverError.Fail.Interceptor.DuplicateRegistration, 'SheetInterceptorService');
        }

        this._commandInterceptors.push(interceptor);
        this._commandInterceptors.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

        return this.disposeWithMe(toDisposable(() => remove(this._commandInterceptors, interceptor)));
    }

    /**
     * When command is executing, call this method to gether undo redo mutations from upper features.
     * @param command
     * @returns
     */
    onCommandExecute(info: ISheetCommandInfo): IUndoRedoCommandInfosByInterceptor {
        const infos = this._commandInterceptors.map((i) => i.getMutations(info));

        return {
            preUndos: infos.map((i) => i.preUndos ?? []).flat(),
            undos: infos.map((i) => i.undos).flat(),
            preRedos: infos.map((i) => i.preRedos ?? []).flat(),
            redos: infos.map((i) => i.redos).flat(),
        };
    }

    interceptAfterCommand(interceptor: ICommandInterceptor): IDisposable {
        if (this._afterCommandInterceptors.includes(interceptor)) {
            diagnose(UniverError.Fail.Interceptor.DuplicateRegistration, 'SheetInterceptorService');
        }

        this._afterCommandInterceptors.push(interceptor);
        this._afterCommandInterceptors.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

        return this.disposeWithMe(toDisposable(() => remove(this._afterCommandInterceptors, interceptor)));
    }

    afterCommandExecute(info: ICommandInfo): IUndoRedoCommandInfosByInterceptor {
        const infos = this._afterCommandInterceptors.map((i) => i.getMutations(info));

        return {
            undos: infos.map((i) => i.undos).flat(),
            redos: infos.map((i) => i.redos).flat(),
        };
    }

    interceptAutoHeight(interceptor: IAutoHeightInterceptors): IDisposable {
        if (this._autoHeightInterceptors.includes(interceptor)) {
            diagnose(UniverError.Fail.Interceptor.DuplicateRegistration, 'SheetInterceptorService');
        }

        this._autoHeightInterceptors.push(interceptor);
        this._autoHeightInterceptors.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

        return this.disposeWithMe(toDisposable(() => remove(this._autoHeightInterceptors, interceptor)));
    }

    generateMutationsOfAutoHeight(ctx: IAutoHeightContext): IUndoRedoCommandInfosByInterceptor {
        const infos = this._autoHeightInterceptors.map((i) => i.getMutations(ctx));

        return {
            preUndos: infos.map((i) => i.preUndos ?? []).flat(),
            undos: infos.map((i) => i.undos).flat(),
            preRedos: infos.map((i) => i.preRedos ?? []).flat(),
            redos: infos.map((i) => i.redos).flat(),
        };
    }

    /**
     * Add a listener function to a specific command to determine if the command can execute mutations. It should be
     * called in controllers.
     *
     * Pairs with {@link beforeCommandExecute}.
     *
     * @param interceptor
     * @returns
     */
    interceptBeforeCommand(interceptor: IBeforeCommandInterceptor): IDisposable {
        if (this._beforeCommandInterceptor.includes(interceptor)) {
            diagnose(UniverError.Fail.Interceptor.DuplicateRegistration, 'SheetInterceptorService');
        }

        this._beforeCommandInterceptor.push(interceptor);
        this._beforeCommandInterceptor.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

        return this.disposeWithMe(toDisposable(() => remove(this._beforeCommandInterceptor, interceptor)));
    }

    /**
     * before command execute, call this method to get the flag of whether it can be executed the command，
     * @param info ICommandInfo
     * @returns Promise<boolean>
     */
    async beforeCommandExecute(info: ICommandInfo): Promise<boolean> {
        const allPerformCheckRes = await Promise.all(this._beforeCommandInterceptor.map((i) => i.performCheck(info)));
        return allPerformCheckRes.every((perform) => perform);
    }

    // #endregion

    // #region intercept ranges - mainly for pivot table currently (2024/10/28).

    /**
     * By adding callbacks to some Ranges can get some additional mutations, such as clearing all plugin data in a certain area.
     * @param interceptor IRangeInterceptors
     * @returns IDisposable
     */
    interceptRanges(interceptor: IRangeInterceptors): IDisposable {
        if (this._rangeInterceptors.includes(interceptor)) {
            diagnose(UniverError.Fail.Interceptor.DuplicateRegistration, 'SheetInterceptorService');
        }

        this._rangeInterceptors.push(interceptor);
        this._rangeInterceptors.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

        return this.disposeWithMe(toDisposable(() => remove(this._rangeInterceptors, interceptor)));
    }

    generateMutationsByRanges(info: IRangesInfo): IUndoRedoCommandInfosByInterceptor {
        const infos = this._rangeInterceptors.map((i) => i.getMutations(info));

        return {
            preUndos: infos.map((i) => i.preUndos ?? []).flat(),
            undos: infos.map((i) => i.undos).flat(),
            preRedos: infos.map((i) => i.preRedos ?? []).flat(),
            redos: infos.map((i) => i.redos).flat(),
        };
    }

    // #endregion

    // #region intercept on writing cell

    onWriteCell(workbook: Workbook, worksheet: Worksheet, row: number, col: number, cellData: ICellData) {
        const context = {
            subUnitId: worksheet.getSheetId(),
            unitId: workbook.getUnitId(),
            workbook: workbook!,
            worksheet,
            row,
            col,
            origin: Tools.deepClone(cellData),
        };

        return this.writeCellInterceptor.fetchThroughInterceptors(AFTER_CELL_EDIT)(cellData, context);
    }

    // #endregion

    onValidateCell(workbook: Workbook, worksheet: Worksheet, row: number, col: number, redoUndoId?: string) {
        const context: ISheetLocation = {
            subUnitId: worksheet.getSheetId(),
            unitId: workbook.getUnitId(),
            workbook: workbook!,
            worksheet,
            row,
            col,
        };

        const validation = this.writeCellInterceptor.fetchThroughInterceptors(VALIDATE_CELL)(Promise.resolve(true), context);
        if (redoUndoId && validation && this._cellEditValidation$.observed) {
            this._cellEditValidation$.next({ ...context, redoUndoId, validation });
        }
        return validation;
    }

    /**
     * Register a row-filter handler that can report whether it may hide rows on a worksheet.
     * See `ISheetRowFilteredInterceptor.mayFilterRows`.
     * @internal
     */
    interceptRowFiltered(interceptor: ISheetRowFilteredInterceptor): IDisposable {
        return this.intercept(INTERCEPTOR_POINT.ROW_FILTERED, interceptor);
    }

    intercept<T extends IInterceptor<any, any>>(name: T, interceptor: T): IDisposable {
        const key = name as unknown as string;
        if (!this._interceptorsByName.has(key)) {
            this._interceptorsByName.set(key, []);
        }

        const interceptors = this._interceptorsByName.get(key)!;
        interceptors.push(interceptor);
        const sortedInterceptors = interceptors.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

        this._invalidateComposedInterceptors();

        if (key === INTERCEPTOR_POINT.CELL_CONTENT as unknown as string) {
            const JOINED_EFFECT = InterceptorEffectEnum.Style | InterceptorEffectEnum.Value;
            this._interceptorsByName.set(`${key}-${JOINED_EFFECT}`, sortedInterceptors);

            const BOTH_EFFECT = InterceptorEffectEnum.Style | InterceptorEffectEnum.Value;
            this._interceptorsByName.set(
                `${key}-${(InterceptorEffectEnum.Style)}`,
                (sortedInterceptors as ICellInterceptor<unknown, unknown>[]).filter((i) => ((i.effect || BOTH_EFFECT) & InterceptorEffectEnum.Style) > 0)
            );
            this._interceptorsByName.set(
                `${key}-${(InterceptorEffectEnum.Value)}`,
                (sortedInterceptors as ICellInterceptor<unknown, unknown>[]).filter((i) => ((i.effect || BOTH_EFFECT) & InterceptorEffectEnum.Value) > 0)
            );

            return this.disposeWithMe(toDisposable(() => {
                remove(this._interceptorsByName.get(key)!, interceptor);
                remove(this._interceptorsByName.get(`${key}-${JOINED_EFFECT}`)!, interceptor);
                remove(this._interceptorsByName.get(`${key}-${(InterceptorEffectEnum.Style)}`)!, interceptor);
                remove(this._interceptorsByName.get(`${key}-${(InterceptorEffectEnum.Value)}`)!, interceptor);
                this._invalidateComposedInterceptors();
            }));
        } else {
            const isRowFiltered = key === INTERCEPTOR_POINT.ROW_FILTERED as unknown as string;
            if (isRowFiltered) {
                this._rowFilteredVersion += 1;
            }
            this._interceptorsByName.set(key, sortedInterceptors);
            return this.disposeWithMe(toDisposable(() => {
                remove(this._interceptorsByName.get(key)!, interceptor);
                if (isRowFiltered) {
                    this._rowFilteredVersion += 1;
                }
                this._invalidateComposedInterceptors();
            }));
        }
    }

    fetchThroughInterceptors<T, C>(
        name: IInterceptor<T, C>,
        effect?: InterceptorEffectEnum,
        _key?: string,
        filter?: (interceptor: IInterceptor<any, any>) => boolean
    ): ReturnType<IComposeInterceptors<T, C>> {
        const byNamesKey = effect === undefined ? name as unknown as string : `${name as unknown as string}-${effect}`;
        const key = _key ?? byNamesKey;
        let composed = this._composedInterceptorByKey.get(key);

        if (!composed) {
            let interceptors = this._interceptorsByName.get(byNamesKey) as unknown as Array<IInterceptor<any, any>> | undefined;
            if (interceptors && filter) {
                interceptors = interceptors.filter(filter);
            }

            composed = composeInterceptors<T, C>(interceptors || []);
            this._composedInterceptorByKey.set(key, composed);
        }

        return composed;
    }

    private _invalidateComposedInterceptors(): void {
        this._composedInterceptorVersion += 1;
        this._composedInterceptorByKey.clear();
    }

    private _getCommonCellContentInterceptor(
        effect: InterceptorEffectEnum,
        cache: Map<InterceptorEffectEnum, ICellContentComposedInterceptor>
    ): ICellContentComposedInterceptor {
        let composed = cache.get(effect);
        if (!composed) {
            composed = this.fetchThroughInterceptors(INTERCEPTOR_POINT.CELL_CONTENT, effect);
            cache.set(effect, composed);
        }

        return composed;
    }

    private _getCommonRowFilteredInterceptor(cache: { interceptor: Nullable<IRowFilteredComposedInterceptor> }): IRowFilteredComposedInterceptor {
        if (!cache.interceptor) {
            cache.interceptor = this.fetchThroughInterceptors(INTERCEPTOR_POINT.ROW_FILTERED);
        }

        return cache.interceptor;
    }

    /**
     * Monotonic counter incremented whenever a `ROW_FILTERED` handler is registered or disposed.
     * @internal
     */
    getRowFilteredVersion(): number {
        return this._rowFilteredVersion;
    }

    /**
     * Whether every registered `ROW_FILTERED` handler guarantees that mutating a row's
     * visibility or height cannot change the filtered status of any other row.
     * Returns `undefined` when no `ROW_FILTERED` handlers are registered here so callers
     * can still check `sheet.mayFilterRows()` for a direct view-model interceptor.
     * @internal
     */
    areRowFiltersIndependent(): boolean | undefined {
        const key = INTERCEPTOR_POINT.ROW_FILTERED as unknown as string;
        const interceptors = this._interceptorsByName.get(key) as ISheetRowFilteredInterceptor[] | undefined;
        if (!interceptors?.length) {
            return undefined;
        }
        return interceptors.every((interceptor) => interceptor.rowIndependent === true);
    }

    /**
     * Whether the row-filter chain may hide rows on the worksheet. The chain can be skipped only
     * when every registered handler confirms it hides nothing here; a handler without the hint is
     * treated as potentially filtering so third-party handlers keep the per-row path.
     */
    private _mayFilterRows(unitId: string, subUnitId: string): boolean {
        const key = INTERCEPTOR_POINT.ROW_FILTERED as unknown as string;
        const interceptors = this._interceptorsByName.get(key) as ISheetRowFilteredInterceptor[] | undefined;
        return interceptors?.some((interceptor) => interceptor.mayFilterRows?.(unitId, subUnitId) !== false) ?? false;
    }

    private _interceptWorkbook(workbook: Workbook): void {
        const disposables = new DisposableCollection();
        const unitId = workbook.getUnitId();

        // eslint-disable-next-line ts/no-this-alias
        const sheetInterceptorService = this;
        const interceptViewModel = (worksheet: Worksheet): void => {
            const subUnitId = worksheet.getSheetId();
            worksheet.__interceptViewModel((viewModel) => {
                const sheetDisposables = new DisposableCollection();
                const commonCellContentInterceptors = new Map<InterceptorEffectEnum, ICellContentComposedInterceptor>();
                const commonRowFilteredInterceptor: { interceptor: Nullable<IRowFilteredComposedInterceptor> } = { interceptor: null };
                let commonCellContentInterceptorsVersion = -1;
                let commonRowFilteredInterceptorVersion = -1;

                sheetInterceptorService._worksheetDisposables.set(getWorksheetDisposableID(unitId, worksheet), sheetDisposables);

                sheetDisposables.add(viewModel.registerCellContentInterceptor({
                    getCell(
                        row: number,
                        col: number,
                        effect: InterceptorEffectEnum,
                        key?: string,
                        filter?: (interceptor: IInterceptor<any, any>) => boolean,
                        displayValue?: Pick<ICellData, 'v' | 't'> | null
                    ): Nullable<ICellData> {
                        const rawData = worksheet.getCellRaw(row, col);
                        const context = {
                            unitId,
                            subUnitId,
                            row,
                            col,
                            worksheet,
                            workbook,
                            rawData,
                            displayValue,
                        };

                        if (key === undefined && filter === undefined) {
                            if (commonCellContentInterceptorsVersion !== sheetInterceptorService._composedInterceptorVersion) {
                                commonCellContentInterceptors.clear();
                                commonCellContentInterceptorsVersion = sheetInterceptorService._composedInterceptorVersion;
                            }

                            return sheetInterceptorService._getCommonCellContentInterceptor(effect, commonCellContentInterceptors)(rawData, context);
                        }

                        return sheetInterceptorService.fetchThroughInterceptors(INTERCEPTOR_POINT.CELL_CONTENT, effect, key, filter)(rawData, context);
                    },
                }));

                sheetDisposables.add(viewModel.registerRowFilteredInterceptor({
                    mayFilterRows: () => sheetInterceptorService._mayFilterRows(unitId, subUnitId),
                    getRowFiltered(row: number): boolean {
                        if (commonRowFilteredInterceptorVersion !== sheetInterceptorService._composedInterceptorVersion) {
                            commonRowFilteredInterceptor.interceptor = null;
                            commonRowFilteredInterceptorVersion = sheetInterceptorService._composedInterceptorVersion;
                        }

                        return !!sheetInterceptorService._getCommonRowFilteredInterceptor(commonRowFilteredInterceptor)(
                            false,
                            { unitId, subUnitId, row, workbook, worksheet }
                        );
                    },
                }));
            });
        };

        // We should intercept all instantiated worksheet and should subscribe to
        // worksheet creation event to intercept newly created worksheet.
        workbook.getSheets().forEach((worksheet) => interceptViewModel(worksheet));
        disposables.add(workbook.sheetCreated$.subscribe((worksheet) => interceptViewModel(worksheet)));

        // Dispose all underlying interceptors when workbook is disposed.
        disposables.add(toDisposable(() => workbook.getSheets().forEach((worksheet) => this._disposeSheetInterceptor(unitId, worksheet))));
        // Dispose interceptor when a worksheet is destroyed.
        disposables.add(workbook.sheetDisposed$.subscribe((worksheet) => this._disposeSheetInterceptor(unitId, worksheet)));

        this._workbookDisposables.set(unitId, disposables);
    }

    private _disposeWorkbookInterceptor(workbook: Workbook): void {
        const unitId = workbook.getUnitId();
        const disposable = this._workbookDisposables.get(unitId);

        if (disposable) {
            disposable.dispose();
            this._workbookDisposables.delete(unitId);
        }
    }

    private _disposeSheetInterceptor(unitId: string, worksheet: Worksheet): void {
        const disposableId = getWorksheetDisposableID(unitId, worksheet);
        const disposable = this._worksheetDisposables.get(disposableId);

        if (disposable) {
            disposable.dispose();
            this._worksheetDisposables.delete(disposableId);
        }
    }
}

function getWorksheetDisposableID(unitId: string, worksheet: Worksheet): string {
    return `${unitId}|${worksheet.getSheetId()}`;
}
