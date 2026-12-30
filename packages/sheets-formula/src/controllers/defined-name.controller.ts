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

import type { ICommandInfo, IExecutionOptions, Workbook } from '@univerjs/core';
import type { IDefinedNamesServiceParam, IFunctionInfo } from '@univerjs/engine-formula';
import type { ISetWorksheetActiveOperationParams } from '@univerjs/sheets';
import {
    Disposable,
    ICommandService,
    IUniverInstanceService,
    toDisposable,
    UniverInstanceType,
} from '@univerjs/core';
import { FunctionType, IDefinedNamesService, IDescriptionService } from '@univerjs/engine-formula';
import { isDefinedNameVisible, SCOPE_WORKBOOK_VALUE_DEFINED_NAME, SetWorksheetActiveOperation } from '@univerjs/sheets';

export class DefinedNameController extends Disposable {
    private readonly _registered = new Map<string, IDefinedNamesServiceParam>();

    constructor(
        @IDescriptionService private readonly _descriptionService: IDescriptionService,
        @IDefinedNamesService private readonly _definedNamesService: IDefinedNamesService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @ICommandService private readonly _commandService: ICommandService
    ) {
        super();

        this.disposeWithMe(toDisposable(
            this._univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET).subscribe(() => {
                this._syncDescriptions();
            })
        ));
        this.disposeWithMe(toDisposable(
            this._definedNamesService.update$.subscribe(({ unitId }) => {
                this._syncDescriptions(unitId);
            })
        ));
        this.disposeWithMe(
            this._commandService.onCommandExecuted((command: ICommandInfo, options?: IExecutionOptions) => {
                if (options?.fromCollab || command.id !== SetWorksheetActiveOperation.id) {
                    return;
                }
                const { unitId } = command.params as ISetWorksheetActiveOperationParams;
                this._syncDescriptions(unitId);
            })
        );
    }

    private _syncDescriptions(changedUnitId?: string) {
        const workbook = this._univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
        const unitId = workbook?.getUnitId();
        if (changedUnitId !== undefined && changedUnitId !== unitId) {
            return;
        }

        const subUnitId = workbook?.getActiveSheet(true)?.getSheetId();
        // A hidden local name still shadows the workbook name during calculation.
        const resolved = new Map<string, IDefinedNamesServiceParam>();
        if (unitId && subUnitId) {
            const names = this._definedNamesService.getDefinedNameMap(unitId);
            for (const item of Object.values(names ?? {})) {
                const { localSheetId, name } = item;
                const key = name.toUpperCase();
                const workbookScope = localSheetId == null || localSheetId === SCOPE_WORKBOOK_VALUE_DEFINED_NAME;
                if (localSheetId === subUnitId || (workbookScope && !resolved.has(key))) {
                    resolved.set(key, item);
                }
            }
        }

        const removed: string[] = [];
        for (const [key, item] of this._registered) {
            if (resolved.get(key) !== item || !isDefinedNameVisible(item)) {
                this._registered.delete(key);
                if (this._descriptionService.hasDefinedNameDescription(item.name)) {
                    removed.push(item.name);
                }
            }
        }
        if (removed.length) {
            this._descriptionService.unregisterDescriptions(removed);
        }
        this._registerDescriptions(resolved.values());
    }

    private _registerDescriptions(items: Iterable<IDefinedNamesServiceParam>) {
        const descriptions: IFunctionInfo[] = [];
        for (const item of items) {
            const { name, comment, formulaOrRefString } = item;
            if (!isDefinedNameVisible(item) || this._descriptionService.hasDescription(name)) {
                continue;
            }
            this._registered.set(name.toUpperCase(), item);
            descriptions.push({
                functionName: name,
                description: formulaOrRefString + (comment || ''),
                abstract: formulaOrRefString,
                functionType: FunctionType.DefinedName,
                functionParameter: [],
            });
        }
        if (descriptions.length) {
            this._descriptionService.registerDescriptions(descriptions);
        }
    }
}
