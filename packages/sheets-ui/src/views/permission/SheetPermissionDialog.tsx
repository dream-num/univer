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
import type { ICollaborator, UnitAction } from '@univerjs/protocol';
import {
    IAuthzIoService,
    ICommandService,
    ILogService,
    IPermissionService,
    IUniverInstanceService,
    LocaleService,
    UniverInstanceType,
} from '@univerjs/core';
import { ActionRow, borderTopClassName, Button, clsx, Switch } from '@univerjs/design';
import { ObjectScope, UnitObject, UnitRole } from '@univerjs/protocol';
import {
    defaultWorksheetPermissionPoint,
    getAllWorksheetPermissionPointByPointPanel,
    SetWorksheetPermissionPointsCommand,
    WorksheetProtectionPointModel,
} from '@univerjs/sheets';
import { IDialogService, useDependency } from '@univerjs/ui';
import { useEffect, useRef, useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import {
    defaultWorksheetUnitActionList,
    subUnitPermissionTypeMap,
    UNIVER_SHEET_PERMISSION_DIALOG_ID,
} from '../../consts/permission';
import Spin from './Spin';

interface IPermissionMap {
    [key: string]: {
        text: string;
        allowed: boolean;
    };
}

interface IPermissionRefreshTarget {
    workbook: Workbook;
    worksheet: Worksheet;
    unitId: string;
    subUnitId: string;
    permissionId: string;
}

export interface ISheetPermissionDialogProps {
    ActionRowComponent?: typeof ActionRow;
}

const latestRefreshTokenByModel = new WeakMap<WorksheetProtectionPointModel, Map<string, number>>();

function getRefreshKey(unitId: string, subUnitId: string): string {
    return `${unitId}\0${subUnitId}`;
}

function nextRefreshToken(model: WorksheetProtectionPointModel, unitId: string, subUnitId: string): number {
    let tokens = latestRefreshTokenByModel.get(model);
    if (!tokens) {
        tokens = new Map();
        latestRefreshTokenByModel.set(model, tokens);
    }
    const key = getRefreshKey(unitId, subUnitId);
    const next = (tokens.get(key) ?? 0) + 1;
    tokens.set(key, next);
    return next;
}

function isLatestRefreshToken(
    model: WorksheetProtectionPointModel,
    unitId: string,
    subUnitId: string,
    token: number
): boolean {
    return latestRefreshTokenByModel.get(model)?.get(getRefreshKey(unitId, subUnitId)) === token;
}

export const SheetPermissionDialog = ({ ActionRowComponent = ActionRow }: ISheetPermissionDialogProps = {}) => {
    const localeService = useDependency(LocaleService);
    const logService = useDependency(ILogService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const authzIoService = useDependency(IAuthzIoService);
    const worksheetProtectionPointRuleModel = useDependency(WorksheetProtectionPointModel);
    const dialogService = useDependency(IDialogService);
    const permissionService = useDependency(IPermissionService);
    const workbook = univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
    const worksheet = workbook.getActiveSheet();
    const unitId = workbook.getUnitId();
    const subUnitId = worksheet.getSheetId();

    const [collaborators, setCollaborators] = useState<ICollaborator[]>([]);
    const commandService = useDependency(ICommandService);
    const worksheetPointRuleId = worksheetProtectionPointRuleModel.getRule(unitId, subUnitId)?.permissionId ?? null;
    const [loadedRuleId, setLoadedRuleId] = useState<string | null>(null);
    const loading = Boolean(worksheetPointRuleId && loadedRuleId !== worksheetPointRuleId);
    const [submitting, setSubmitting] = useState(false);
    const [errorKind, setErrorKind] = useState<'save' | 'refresh' | null>(null);
    const [pendingRefresh, setPendingRefresh] = useState<IPermissionRefreshTarget | null>(null);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const [permissionMap, setPermissionMap] = useState(() => {
        return Object.keys(subUnitPermissionTypeMap).reduce((acc, action) => {
            acc[action] = {
                text: localeService.t(`sheets-ui.permission.panel.${subUnitPermissionTypeMap[Number(action) as UnitAction]}`),
                allowed: true,
            };
            return acc;
        }, {} as IPermissionMap);
    });

    useEffect(() => {
        let cancelled = false;

        authzIoService.listCollaborators({
            objectID: unitId,
            unitID: unitId,
        }).then((collaborators) => {
            if (!cancelled) {
                setCollaborators(collaborators);
            }
        }).catch((error) => logService.error(error));

        return () => {
            cancelled = true;
        };
    }, [authzIoService, logService, unitId]);

    useEffect(() => {
        if (!worksheetPointRuleId) {
            return;
        }

        let cancelled = false;
        let loadingTimer: ReturnType<typeof setTimeout> | undefined;

        authzIoService.list({
            unitID: unitId,
            objectIDs: [worksheetPointRuleId],
            actions: defaultWorksheetUnitActionList,
        }).then((result) => {
            if (cancelled) {
                return;
            }

            const actions = result[0].strategies.reduce((p, c) => {
                if (subUnitPermissionTypeMap[c.action]) {
                    p[c.action] = {
                        text: localeService.t(`sheets-ui.permission.panel.${subUnitPermissionTypeMap[c.action]}`),
                        allowed: c.role !== UnitRole.Owner,
                    };
                }
                return p;
            }, {} as IPermissionMap);
            setPermissionMap(actions);
            loadingTimer = setTimeout(() => {
                setLoadedRuleId(worksheetPointRuleId);
            }, 100);
        }).catch((error) => {
            // Keep the form locked: the switches still hold defaults, so confirming would overwrite the saved strategy.
            logService.error(error);
        });

        return () => {
            cancelled = true;
            if (loadingTimer !== undefined) {
                clearTimeout(loadingTimer);
            }
        };
    }, [authzIoService, localeService, logService, unitId, worksheetPointRuleId]);

    const isTargetActive = (target: IPermissionRefreshTarget): boolean => {
        const currentWorkbook = univerInstanceService.getUnit<Workbook>(target.unitId, UniverInstanceType.UNIVER_SHEET);
        if (currentWorkbook !== target.workbook) {
            return false;
        }
        if (currentWorkbook.getSheetBySheetId(target.subUnitId) !== target.worksheet) {
            return false;
        }
        const currentRule = worksheetProtectionPointRuleModel.getRule(target.unitId, target.subUnitId);
        return currentRule?.permissionId === target.permissionId;
    };

    const isCurrentRefreshTarget = (target: IPermissionRefreshTarget, token: number): boolean => {
        if (!isLatestRefreshToken(worksheetProtectionPointRuleModel, target.unitId, target.subUnitId, token)) {
            return false;
        }
        return isTargetActive(target);
    };

    const refreshPermissionPoints = async (target: IPermissionRefreshTarget, token: number): Promise<void> => {
        if (!isCurrentRefreshTarget(target, token)) {
            return;
        }
        const allowedList = await authzIoService.allowed({
            objectID: target.permissionId,
            unitID: target.unitId,
            objectType: UnitObject.Worksheet,
            actions: defaultWorksheetPermissionPoint,
        });
        if (!isCurrentRefreshTarget(target, token)) {
            return;
        }
        getAllWorksheetPermissionPointByPointPanel().forEach((F) => {
            const instance = new F(target.unitId, target.subUnitId);
            const unitActionName = instance.subType;
            const action = allowedList.find((item) => item.action === unitActionName);
            if (action) {
                permissionService.updatePermissionPoint(instance.id, action.allowed);
            }
        });
    };

    const handleRetryRefresh = async (target: IPermissionRefreshTarget): Promise<void> => {
        if (!isTargetActive(target)) {
            if (mountedRef.current) {
                setPendingRefresh(null);
                setErrorKind(null);
                dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
            }
            return;
        }
        const token = nextRefreshToken(worksheetProtectionPointRuleModel, target.unitId, target.subUnitId);
        setSubmitting(true);
        setErrorKind(null);
        try {
            await refreshPermissionPoints(target, token);
            if (mountedRef.current) {
                setPendingRefresh(null);
                setSubmitting(false);
                dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
            }
        } catch (error) {
            logService.error(error);
            if (mountedRef.current) {
                if (isCurrentRefreshTarget(target, token)) {
                    setErrorKind('refresh');
                    setSubmitting(false);
                } else {
                    setPendingRefresh(null);
                    setSubmitting(false);
                    dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
                }
            }
        }
    };

    const createPermissionPoints = async (
        activeUnitId: string,
        activeSubUnitId: string,
        actions: Array<{ action: UnitAction; role: UnitRole }>
    ): Promise<void> => {
        try {
            const permissionId = await authzIoService.create({
                objectType: UnitObject.Worksheet,
                worksheetObject: {
                    unitID: activeUnitId,
                    collaborators,
                    name: '',
                    strategies: actions,
                    scope: {
                        read: ObjectScope.AllCollaborator,
                        edit: ObjectScope.AllCollaborator,
                    },
                },
            });
            const executed = await commandService.executeCommand(SetWorksheetPermissionPointsCommand.id, {
                rule: {
                    permissionId,
                    unitId: activeUnitId,
                    subUnitId: activeSubUnitId,
                },
            });
            if (!executed) {
                throw new Error('Failed to apply worksheet permission points');
            }
            if (mountedRef.current) {
                setSubmitting(false);
                dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
            }
        } catch (error) {
            logService.error(error);
            if (mountedRef.current) {
                setErrorKind('save');
                setSubmitting(false);
            }
        }
    };

    const handleChangeActionPermission = async (): Promise<void> => {
        if (submitting) {
            return;
        }
        if (pendingRefresh) {
            await handleRetryRefresh(pendingRefresh);
            return;
        }

        const activeWorkbook = univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET);
        const activeWorksheet = activeWorkbook?.getActiveSheet();
        if (!activeWorkbook || !activeWorksheet) {
            logService.error(new Error('No active sheet found'));
            setErrorKind('save');
            return;
        }

        const activeUnitId = activeWorkbook.getUnitId();
        const activeSubUnitId = activeWorksheet.getSheetId();
        const pointRule = worksheetProtectionPointRuleModel.getRule(activeUnitId, activeSubUnitId);

        const actions = Object.keys(permissionMap).map((action) => ({
            action: Number(action) as UnitAction,
            role: permissionMap[action].allowed ? UnitRole.Editor : UnitRole.Owner,
        }));

        setSubmitting(true);
        setErrorKind(null);

        const existingPermissionId = pointRule?.permissionId;
        if (!existingPermissionId) {
            await createPermissionPoints(activeUnitId, activeSubUnitId, actions);
            return;
        }

        const target: IPermissionRefreshTarget = {
            workbook: activeWorkbook,
            worksheet: activeWorksheet,
            unitId: activeUnitId,
            subUnitId: activeSubUnitId,
            permissionId: existingPermissionId,
        };

        try {
            await authzIoService.update({
                objectType: UnitObject.Worksheet,
                objectID: existingPermissionId,
                unitID: activeUnitId,
                strategies: actions,
                share: undefined,
                name: '',
                scope: {
                    read: ObjectScope.AllCollaborator,
                    edit: ObjectScope.AllCollaborator,
                },
                collaborators: undefined,
            });
        } catch (error) {
            logService.error(error);
            if (mountedRef.current) {
                setErrorKind('save');
                setSubmitting(false);
            }
            return;
        }

        // Take the token only after the save commits, so a failed save cannot invalidate an earlier committed refresh.
        const token = nextRefreshToken(worksheetProtectionPointRuleModel, target.unitId, target.subUnitId);

        try {
            await refreshPermissionPoints(target, token);
            if (mountedRef.current) {
                setPendingRefresh(null);
                setSubmitting(false);
                dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
            }
        } catch (error) {
            logService.error(error);
            if (mountedRef.current) {
                if (isCurrentRefreshTarget(target, token)) {
                    setPendingRefresh(target);
                    setErrorKind('refresh');
                    setSubmitting(false);
                } else {
                    setPendingRefresh(null);
                    setSubmitting(false);
                    dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
                }
            }
        }
    };

    let errorMessage: string | null = null;
    if (errorKind === 'refresh') {
        errorMessage = localeService.t<LocaleKey>('sheets-ui.permission.dialog.refreshErr');
    } else if (errorKind === 'save') {
        errorMessage = localeService.t<LocaleKey>('sheets-ui.permission.dialog.saveErr');
    }

    return (
        <Spin loading={loading}>
            <div className={clsx('univer-flex univer-flex-col univer-gap-2 univer-pt-2', borderTopClassName)}>
                {Object.keys(permissionMap).map((action) => {
                    const actionItem = permissionMap[action];
                    const { text, allowed } = actionItem;
                    return (
                        <div
                            key={text}
                            className="univer-flex univer-h-5 univer-items-center univer-justify-between"
                        >
                            <span className="univer-text-sm">{text}</span>
                            <Switch
                                aria-label={text}
                                defaultChecked={allowed}
                                disabled={loading || submitting || Boolean(pendingRefresh)}
                                onChange={(checked) => {
                                    setPermissionMap((prev) => ({
                                        ...prev,
                                        [action]: {
                                            ...prev[action],
                                            allowed: checked,
                                        },
                                    }));
                                }}
                            />
                        </div>
                    );
                })}

                {errorMessage && (
                    <div
                        role="alert"
                        className="
                          univer-text-xs univer-text-red-600
                          dark:!univer-text-red-400
                        "
                    >
                        {errorMessage}
                    </div>
                )}

                <ActionRowComponent
                    className={clsx(`
                      univer-flex univer-h-9 univer-items-center univer-justify-end univer-gap-2 univer-pt-2
                    `, borderTopClassName)}
                >
                    <Button
                        onClick={() => {
                            dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
                        }}
                    >
                        {localeService.t<LocaleKey>('sheets-ui.permission.button.cancel')}
                    </Button>
                    <Button
                        variant="primary"
                        disabled={loading || submitting}
                        onClick={() => {
                            handleChangeActionPermission().catch((error) => {
                                logService.error(error);
                            });
                        }}
                    >
                        {localeService.t<LocaleKey>(
                            pendingRefresh
                                ? 'sheets-ui.permission.button.retry'
                                : 'sheets-ui.permission.button.confirm'
                        )}
                    </Button>
                </ActionRowComponent>
            </div>
        </Spin>
    );
};
