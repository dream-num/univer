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

import type { Workbook, Worksheet } from '@univerjs/core';
import type { Scene } from '@univerjs/engine-render';
import {
    Disposable,
    ICommandService,
    Inject,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    UniverInstanceType,
    UserManagerService,
} from '@univerjs/core';
import { IRenderManagerService, ObjectType } from '@univerjs/engine-render';
import {
    SheetPermissionCheckController,
    WorkbookViewPermission,
    WorksheetViewPermission,
} from '@univerjs/sheets';
import { canEditDrawing, ISheetDrawingService } from '@univerjs/sheets-drawing';
import {
    asapScheduler,
    auditTime,
    combineLatest,
    distinctUntilChanged,
    EMPTY,
    filter,
    map,
    merge,
    skip,
    startWith,
    switchMap,
    tap,
} from 'rxjs';
import type { IFlipSheetDrawingCommandParams } from '../commands/commands/flip-drawings.command';
import type { LocaleKey } from '../locale/types';
import { FlipSheetDrawingCommand } from '../commands/commands/flip-drawings.command';

const drawingObjectTypes = [
    ObjectType.IMAGE, // floating image
    ObjectType.SHAPE, // shape
    ObjectType.CHART, // chart rect
    ObjectType.DRAWING_DOM, // floating dom rect
];

export class SheetDrawingPermissionController extends Disposable {
    constructor(
        @Inject(ICommandService) private _commandService: ICommandService,
        @Inject(LocaleService) private _localeService: LocaleService,
        @IRenderManagerService private readonly _renderManagerService: IRenderManagerService,
        @IPermissionService private readonly _permissionService: IPermissionService,
        @IUniverInstanceService private readonly _univerInstanceService: IUniverInstanceService,
        @Inject(UserManagerService) private _userManagerService: UserManagerService,
        @Inject(SheetPermissionCheckController) private _sheetPermissionCheckController: SheetPermissionCheckController,
        @Inject(ISheetDrawingService) private readonly _sheetDrawingService: ISheetDrawingService
    ) {
        super();
        this._initDrawingVisible();
        this._initViewPermissionChange();
        this._initEditPermissionChange();
        this._initFlipPermissionCheck();
    }

    private _initDrawingVisible() {
        const workbook$ = this._univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET);
        const currentUser$ = this._userManagerService.currentUser$;
        const combined$ = combineLatest([workbook$, currentUser$]);

        this.disposeWithMe(
            combined$
                .pipe(
                    switchMap(([workbook, _]) => {
                        if (!workbook) {
                            this._sheetDrawingService.setDrawingVisible(false);
                            return EMPTY;
                        }

                        return workbook.activeSheet$.pipe(
                            tap((sheet) => {
                                if (!sheet) {
                                    this._sheetDrawingService.setDrawingVisible(false);
                                    return;
                                }

                                const unitId = workbook.getUnitId();
                                const subUnitId = sheet.getSheetId();

                                const worksheetViewPermission = this._permissionService
                                    .composePermission([
                                        new WorkbookViewPermission(unitId).id,
                                        new WorksheetViewPermission(unitId, subUnitId).id,
                                    ])
                                    .every((permission) => permission.value);

                                if (worksheetViewPermission) {
                                    this._sheetDrawingService.setDrawingVisible(true);
                                } else {
                                    this._handleDrawingVisibilityFalse(workbook, sheet);
                                }
                            })
                        );
                    })
                )
                .subscribe()
        );
    }

    private _handleDrawingVisibilityFalse(workbook: Workbook, sheet: Worksheet) {
        this._sheetDrawingService.setDrawingVisible(false);

        const unitId = workbook.getUnitId();
        const subUnitId = sheet.getSheetId();
        const drawingData = this._sheetDrawingService.getDrawingData(unitId, subUnitId);
        const drawingDataValues = Object.values(drawingData);

        const renderObject = this._renderManagerService.getRenderUnitById(unitId);
        const scene = renderObject?.scene;

        if (!scene) {
            return;
        }

        const objects = scene.getAllObjectsByOrder();

        objects.forEach((object) => {
            if (
                drawingObjectTypes.includes(object.objectType) &&
                drawingDataValues.some((item) => object.oKey.includes(item.drawingId))
            ) {
                scene.removeObject(object);
            }
        });
    }

    // eslint-disable-next-line max-lines-per-function
    private _initViewPermissionChange() {
        const workbook$ = this._univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET);
        const currentUser$ = this._userManagerService.currentUser$;
        this.disposeWithMe(
            combineLatest([workbook$, currentUser$])
                .pipe(
                    switchMap(([workbook, _]) => {
                        if (!workbook) return EMPTY;

                        return workbook.activeSheet$.pipe(
                            switchMap((sheet) => {
                                if (!sheet) {
                                    return EMPTY;
                                }

                                const unitId = workbook.getUnitId();
                                const subUnitId = sheet.getSheetId();
                                const renderObject = this._renderManagerService.getRenderUnitById(unitId);
                                const scene = renderObject?.scene;

                                if (!scene) {
                                    return EMPTY;
                                }

                                const transformer = scene.getTransformerByCreate();

                                const worksheetViewPermission$ = this._permissionService
                                    .composePermission$([
                                        new WorkbookViewPermission(unitId).id,
                                        new WorksheetViewPermission(unitId, subUnitId).id,
                                    ])
                                    .pipe(
                                        map((permissions) => permissions.every((item) => item.value)),
                                        distinctUntilChanged()
                                    );

                                return worksheetViewPermission$.pipe(
                                    map((permission) => ({
                                        permission,
                                        scene,
                                        transformer,
                                        unitId,
                                        subUnitId,
                                    }))
                                );
                            })
                        );
                    })
                )
                .subscribe({
                    next: ({ permission, scene, transformer, unitId, subUnitId }) => {
                        this._sheetDrawingService.setDrawingVisible(permission);

                        const objects = scene.getAllObjectsByOrder();
                        const drawingData = this._sheetDrawingService.getDrawingData(unitId, subUnitId);
                        const drawingDataValues = Object.values(drawingData);

                        if (permission) {
                            this._sheetDrawingService.addNotification(drawingDataValues);
                        } else {
                            objects.forEach((object) => {
                                if (
                                    drawingObjectTypes.includes(object.objectType) &&
                                    drawingDataValues.some((item) => object.oKey.includes(item.drawingId))
                                ) {
                                    scene.removeObject(object);
                                }
                            });
                            transformer.clearSelectedObjects();
                        }
                    },
                    complete: () => {
                        this._sheetDrawingService.setDrawingVisible(true);
                        const workbook = this._univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
                        const sheet = workbook?.getActiveSheet();
                        const unitId = workbook?.getUnitId();
                        const subUnitId = sheet?.getSheetId();
                        if (!unitId || !subUnitId) {
                            return;
                        }
                        const drawingData = this._sheetDrawingService.getDrawingData(unitId, subUnitId);
                        const drawingDataValues = Object.values(drawingData);
                        this._sheetDrawingService.addNotification(drawingDataValues);
                    },
                })
        );
    }

    private _initEditPermissionChange(): void {
        const workbook$ = this._univerInstanceService.getCurrentTypeOfUnit$<Workbook>(UniverInstanceType.UNIVER_SHEET);
        this.disposeWithMe(combineLatest([workbook$, this._userManagerService.currentUser$]).pipe(
            switchMap(([workbook]) => {
                if (!workbook) {
                    this._sheetDrawingService.setDrawingEditable(false);
                    return EMPTY;
                }
                return workbook.activeSheet$.pipe(switchMap((sheet) => {
                    if (!sheet) {
                        this._sheetDrawingService.setDrawingEditable(false);
                        return EMPTY;
                    }
                    return this._watchDrawingEditPermission(workbook.getUnitId(), sheet.getSheetId());
                }));
            })
        ).subscribe());
    }

    private _watchDrawingEditPermission(unitId: string, subUnitId: string) {
        return merge(
            this._permissionService.permissionPointUpdate$,
            this._renderManagerService.created$.pipe(filter((render) => render.unitId === unitId)),
            this._renderManagerService.disposed$.pipe(filter((id) => id === unitId))
        ).pipe(
            startWith(null),
            map(() => ({
                editable: canEditDrawing(this._sheetPermissionCheckController, unitId, subUnitId),
                scene: this._renderManagerService.getRenderUnitById(unitId)?.scene,
            })),
            distinctUntilChanged((a, b) => a.editable === b.editable && a.scene === b.scene),
            switchMap(({ editable, scene }) => {
                this._sheetDrawingService.setDrawingEditable(editable);
                if (!scene) return EMPTY;

                this._updateDrawingTransformers(scene, unitId, subUnitId, editable);
                if (editable) {
                    this._sheetDrawingService.addNotification(Object.values(this._sheetDrawingService.getDrawingData(unitId, subUnitId)));
                    return EMPTY;
                }

                const transformer = scene.getTransformer();
                transformer?.finishTransform();
                transformer?.clearSelectedObjects();
                // Renderers attach transformers just after adding objects, including on sheet reactivation.
                return scene.addObject$.pipe(
                    skip(1),
                    auditTime(0, asapScheduler),
                    tap(() => this._updateDrawingTransformers(scene, unitId, subUnitId, false))
                );
            })
        );
    }

    private _updateDrawingTransformers(scene: Scene, unitId: string, subUnitId: string, editable: boolean): void {
        for (const object of scene.getAllObjectsByOrder()) {
            if (!drawingObjectTypes.includes(object.objectType)) continue;
            const drawing = this._sheetDrawingService.getDrawingOKey(object.oKey);
            if (drawing?.unitId !== unitId || drawing.subUnitId !== subUnitId) continue;

            if (editable && drawing.allowTransform !== false) {
                scene.attachTransformerTo(object);
            } else {
                scene.detachTransformerFrom(object);
            }
        }
    }

    private _initFlipPermissionCheck(): void {
        this.disposeWithMe(this._commandService.beforeCommandExecuted((command) => {
            if (command.id !== FlipSheetDrawingCommand.id) return;

            const params = command.params as IFlipSheetDrawingCommandParams | undefined;
            for (const drawing of params?.drawings ?? []) {
                if (!canEditDrawing(this._sheetPermissionCheckController, drawing.unitId, drawing.subUnitId)) {
                    this._sheetPermissionCheckController.blockExecuteWithoutPermission(
                        this._localeService.t<LocaleKey>('sheets-drawing-ui.permission.dialog.editErr')
                    );
                }
            }
        }));
    }
}
