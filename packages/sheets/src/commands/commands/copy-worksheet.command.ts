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
    IAccessor,
    ICellData,
    ICommand,
    IMutationInfo,
    IObjectMatrixPrimitiveType,
    IStyleData,
    IWorksheetData,
    Nullable,
    Workbook,
} from '@univerjs/core';
import {
    cloneWorksheetData,
    CommandType,
    generateRandomId,
    ICommandService,
    IConfigService,
    IUndoRedoService,
    IUniverInstanceService,
    LocaleService,
    RedoCommandId,
    sequenceExecute,
} from '@univerjs/core';
import type {
    IInsertSheetMutationParams,
    IRemoveSheetMutationParams,
} from '../../basics/interfaces/mutation-interface';
import type { IUniverSheetsConfig } from '../../config/config';
import type { LocaleKey } from '../../locale/types';
import type { ISetRangeValuesMutationParams } from '../mutations/set-range-values.mutation';
import { defaultLargeSheetOperationConfig, SHEETS_PLUGIN_CONFIG_KEY } from '../../config/config';
import { SheetLazyExecuteScheduleService } from '../../services/lazy-execute-schedule.service';
import { SheetInterceptorService } from '../../services/sheet-interceptor/sheet-interceptor.service';
import { CopyWorksheetEndMutation } from '../mutations/copy-worksheet-end.mutation';
import { InsertSheetMutation, InsertSheetUndoMutationFactory } from '../mutations/insert-sheet.mutation';
import { RemoveSheetMutation } from '../mutations/remove-sheet.mutation';
import { SetRangeValuesMutation } from '../mutations/set-range-values.mutation';
import { getSheetCommandTarget } from './utils/target-util';

// A replica can have different IDs for the same computed styles. Carry only the
// definitions referenced by the copy, including rows sent in later chunks.
function inspectCopiedSheet(sheet: IWorksheetData) {
    const referenced = new Set<string>();
    const collect = (id: Nullable<string | IStyleData>) => {
        if (typeof id === 'string') referenced.add(id);
    };
    collect(sheet.defaultStyle);
    for (const row of Object.values(sheet.rowData)) collect(row?.s);
    for (const column of Object.values(sheet.columnData)) collect(column?.s);

    let count = 0;
    const { cellData } = sheet;
    for (const rowKey of Object.keys(cellData)) {
        const rowData = cellData[Number(rowKey)];
        if (rowData) {
            const columns = Object.keys(rowData);
            count += columns.length;
            for (const column of columns) collect(rowData[Number(column)]?.s);
        }
    }
    return { count, referenced };
}

function resolveCopyStyles(workbook: Workbook, ids: Iterable<string>) {
    const definitions = workbook.getStyles().toJSON();
    const styles: Record<string, IStyleData> = Object.create(null);
    for (const id of ids) {
        if (!Object.prototype.hasOwnProperty.call(definitions, id)) continue;
        const style = definitions[id];
        if (style) styles[id] = style;
    }
    return styles;
}

const copyRedoOwners = new WeakSet<SheetInterceptorService>();

// Refresh only the local redo entry. Collaboration can rebase it into new
// objects, and received mutations must always use their transmitted definitions.
function registerCopyRedo(
    owner: SheetInterceptorService,
    commands: ICommandService,
    history: IUndoRedoService,
    instances: IUniverInstanceService
) {
    if (copyRedoOwners.has(owner)) return;
    copyRedoOwners.add(owner);
    owner.disposeWithMe(commands.beforeCommandExecuted(({ id }) => {
        if (id !== RedoCommandId) return;
        const entry = history.pitchTopRedoElement();
        if (!entry) return;
        for (const mutation of entry.redoMutations) {
            if (mutation.id !== InsertSheetMutation.id) continue;
            const params = mutation.params as IInsertSheetMutationParams;
            if (!params.isCopy || !params.styles) continue;
            const workbook = instances.getUnit<Workbook>(params.unitId);
            if (workbook) {
                mutation.params = { ...params, styles: resolveCopyStyles(workbook, Object.keys(params.styles)) };
            }
        }
    }));
}

/**
 * Split cellData into batches for SetRangeValuesMutation
 * Returns the first chunk separately (to be included in InsertSheetMutation)
 * and remaining chunks (to be scheduled for idle execution)
 * @param unitId - The unit ID
 * @param subUnitId - The sub unit ID (sheet ID)
 * @param cellData - The cell data to split
 * @param batchSize - The maximum number of cells per batch
 * @returns Object containing firstChunkCellData and remainingMutations
 */
function splitCellDataIntoBatches(
    unitId: string,
    subUnitId: string,
    cellData: IObjectMatrixPrimitiveType<Nullable<ICellData>>,
    batchSize: number
): {
    firstChunkCellData: IObjectMatrixPrimitiveType<Nullable<ICellData>>;
    remainingMutations: IMutationInfo<ISetRangeValuesMutationParams>[];
} {
    const batches: IObjectMatrixPrimitiveType<Nullable<ICellData>>[] = [];
    let currentBatch: IObjectMatrixPrimitiveType<Nullable<ICellData>> = {};
    let cellCount = 0;

    for (const rowKey in cellData) {
        const row = Number(rowKey);
        const rowData = cellData[row];
        if (!rowData) continue;

        const rowCellCount = Object.keys(rowData).length;

        // If adding this row would exceed the batch size, push current batch first
        if (cellCount > 0 && cellCount + rowCellCount > batchSize) {
            batches.push(currentBatch);
            currentBatch = {};
            cellCount = 0;
        }

        // Add entire row at once
        currentBatch[row] = rowData;
        cellCount += rowCellCount;

        // If batch is full, push it
        if (cellCount >= batchSize) {
            batches.push(currentBatch);
            currentBatch = {};
            cellCount = 0;
        }
    }

    // Push remaining cells
    if (cellCount > 0) {
        batches.push(currentBatch);
    }

    // First chunk goes into InsertSheetMutation
    const firstChunkCellData = batches.length > 0 ? batches[0] : {};

    // Remaining chunks become SetRangeValuesMutation (for idle scheduling)
    const remainingMutations: IMutationInfo<ISetRangeValuesMutationParams>[] = batches.slice(1).map((batch) => ({
        id: SetRangeValuesMutation.id,
        params: {
            unitId,
            subUnitId,
            cellValue: batch,
            __splitChunk__: true,
        },
    }));

    return { firstChunkCellData, remainingMutations };
}

export interface ICopySheetCommandParams {
    unitId?: string;
    subUnitId?: string;
}

export interface ICopySheetCommandInterceptorParams extends ICopySheetCommandParams {
    targetSubUnitId: string;
    targetSubUnitName: string;
    copyContext: Map<string, unknown>;
}

const COPY_SHEET_COMMAND_ID = 'sheet.command.copy-sheet';

interface IBuildCopySheetResult {
    /** Remaining mutations to be scheduled for idle execution (local only, not serialized) */
    scheduledMutations: IMutationInfo<ISetRangeValuesMutationParams>[];
    redos: IMutationInfo[];
    undos: IMutationInfo[];
    unitId: string;
    /** New sheet ID for scheduling remaining mutations */
    newSheetId: string;
    /** Whether the sheet was split into chunks */
    isSplit: boolean;
}

// eslint-disable-next-line max-lines-per-function
function buildCopySheetMutations(
    accessor: IAccessor,
    workbook: Workbook,
    worksheet: ReturnType<Workbook['getActiveSheet']>,
    unitId: string,
    subUnitId: string,
    localeService: LocaleService,
    sheetInterceptorService: SheetInterceptorService
): IBuildCopySheetResult {
    const configService = accessor.get(IConfigService);
    const pluginConfig = configService.getConfig<IUniverSheetsConfig>(SHEETS_PLUGIN_CONFIG_KEY);
    const largeSheetConfig = {
        ...defaultLargeSheetOperationConfig,
        ...pluginConfig?.largeSheetOperation,
    };

    const config = cloneWorksheetData(worksheet!.getConfig());
    config.name = getCopyUniqueSheetName(workbook, localeService, config.name);
    const newSheetId = generateRandomId();
    config.id = newSheetId;
    const sheetIndex = workbook.getSheetIndex(worksheet!);

    const { cellData } = config;
    const { count: cellCount, referenced } = inspectCopiedSheet(config);

    // Only split if the cell count exceeds the threshold
    const shouldSplit = cellCount >= largeSheetConfig.largeSheetCellCountThreshold;
    let insertSheetMutationParams: IInsertSheetMutationParams;
    let scheduledMutations: IMutationInfo<ISetRangeValuesMutationParams>[] = [];

    if (shouldSplit) {
        // Split mode: include first chunk in InsertSheetMutation, schedule the rest
        const { firstChunkCellData, remainingMutations } = splitCellDataIntoBatches(
            unitId,
            newSheetId,
            cellData,
            largeSheetConfig.batchSize
        );

        // Insert sheet with first chunk of cell data
        const sheetConfigWithFirstChunk = { ...config, cellData: firstChunkCellData as IObjectMatrixPrimitiveType<ICellData> };
        insertSheetMutationParams = {
            index: sheetIndex + 1,
            sheet: sheetConfigWithFirstChunk,
            unitId,
            isCopy: true,
        };

        // Remaining mutations will be scheduled for idle execution
        scheduledMutations = remainingMutations;
    } else {
        // No split: insert sheet with all cell data at once
        insertSheetMutationParams = {
            index: sheetIndex + 1,
            sheet: config,
            unitId,
            isCopy: true,
        };
    }

    if (referenced.size) insertSheetMutationParams.styles = resolveCopyStyles(workbook, referenced);

    const removeSheetMutationParams: IRemoveSheetMutationParams = InsertSheetUndoMutationFactory(
        accessor,
        insertSheetMutationParams
    );

    const copyContext = new Map<string, unknown>();
    const intercepted = sheetInterceptorService.onCommandExecute({
        id: COPY_SHEET_COMMAND_ID,
        params: {
            unitId,
            subUnitId,
            targetSubUnitId: config.id,
            targetSubUnitName: config.name,
            copyContext,
        } satisfies ICopySheetCommandInterceptorParams,
    });

    // Redos only include InsertSheetMutation (with first chunk), remaining mutations are scheduled
    const redos: IMutationInfo[] = [
        ...(intercepted.preRedos ?? []),
        { id: InsertSheetMutation.id, params: insertSheetMutationParams },
        ...intercepted.redos,
    ];

    // Undo just removes the sheet - all scheduled mutations become irrelevant
    const undos: IMutationInfo[] = [
        ...(intercepted.preUndos ?? []),
        { id: RemoveSheetMutation.id, params: removeSheetMutationParams },
        ...intercepted.undos,
    ];

    return {
        redos,
        undos,
        unitId,
        newSheetId,
        isSplit: shouldSplit,
        scheduledMutations,
    };
}

export const CopySheetCommand: ICommand = {
    type: CommandType.COMMAND,
    id: COPY_SHEET_COMMAND_ID,
    handler: (accessor: IAccessor, params?: ICopySheetCommandParams) => {
        const commandService = accessor.get(ICommandService);
        const undoRedoService = accessor.get(IUndoRedoService);
        const univerInstanceService = accessor.get(IUniverInstanceService);
        const sheetInterceptorService = accessor.get(SheetInterceptorService);
        const localeService = accessor.get(LocaleService);
        const sheetLazyExecuteScheduleService = accessor.get(SheetLazyExecuteScheduleService);

        const target = getSheetCommandTarget(univerInstanceService, params);
        if (!target) {
            return false;
        }

        const { workbook, worksheet, unitId, subUnitId } = target;
        const { redos, undos, newSheetId, isSplit, scheduledMutations } = buildCopySheetMutations(
            accessor,
            workbook,
            worksheet,
            unitId,
            subUnitId,
            localeService,
            sheetInterceptorService
        );

        const insertResult = sequenceExecute(redos, commandService).result;

        if (insertResult) {
            // For split case:
            // - Undo: just remove the sheet (scheduled mutations become irrelevant)
            // - Redo: empty (don't support redo for large sheets to avoid performance issues)
            if (isSplit) {
                undoRedoService.pushUndoRedo({
                    unitID: unitId,
                    undoMutations: undos,
                    redoMutations: [], // No redo for split case
                });

                // Schedule remaining mutations for idle execution
                if (scheduledMutations.length > 0) {
                    // Immediately sync all mutations to changeset (syncOnly: true means sync but don't execute)
                    // The actual execution will happen in SheetLazyExecuteScheduleService with onlyLocal
                    for (const mutation of scheduledMutations) {
                        commandService.syncExecuteCommand(mutation.id, mutation.params, { syncOnly: true });
                    }

                    // Sync the end mutation to mark the copy worksheet operation is complete
                    // This will trigger a snapshot save on the server
                    commandService.syncExecuteCommand(CopyWorksheetEndMutation.id, { unitId, subUnitId: newSheetId }, { syncOnly: true });

                    // Schedule local execution during idle time
                    sheetLazyExecuteScheduleService.scheduleMutations(unitId, newSheetId, scheduledMutations);
                }
            } else {
                registerCopyRedo(sheetInterceptorService, commandService, undoRedoService, univerInstanceService);
                undoRedoService.pushUndoRedo({
                    unitID: unitId,
                    undoMutations: undos,
                    redoMutations: redos,
                });
            }
            return true;
        }
        return false;
    },
};

// If Sheet1(Copy) already exists and you copy Sheet1, you should get Sheet1(Copy2)
export function getCopyUniqueSheetName(workbook: Workbook, localeService: LocaleService, name: string): string {
    let output = `${name} ${localeService.t<LocaleKey>('sheets.tabs.sheetCopy', '')}`;
    let count = 2;

    while (workbook.checkSheetName(output)) {
        output = `${name} ${localeService.t<LocaleKey>('sheets.tabs.sheetCopy', `${count}`)}`;
        count++;
    }
    return output;
}
