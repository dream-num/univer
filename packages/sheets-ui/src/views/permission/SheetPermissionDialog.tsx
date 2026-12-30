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

import type { Workbook } from '@univerjs/core';
import type { UnitAction } from '@univerjs/protocol';
import {
    IAuthzIoService,
    ICommandService,
    ILogService,
    IUniverInstanceService,
    LocaleService,
    trackRecovery,
    UniverInstanceType,
} from '@univerjs/core';
import { ActionRow, borderTopClassName, Button, clsx, Switch } from '@univerjs/design';
import { UnitRole } from '@univerjs/protocol';
import {
    defaultWorksheetPermissionPoint,
    SetWorksheetPermissionPointsCommand,
    SheetPermissionInitController,
    WorksheetProtectionPointModel,
} from '@univerjs/sheets';
import { IDialogService, useDependency } from '@univerjs/ui';
import { useEffect, useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import { subUnitPermissionTypeMap, UNIVER_SHEET_PERMISSION_DIALOG_ID } from '../../consts/permission';
import Spin from './Spin';

interface IPermissionMap {
    [key: string]: {
        text: string;
        allowed: boolean;
        original?: boolean;
    };
}

export interface ISheetPermissionDialogProps {
    ActionRowComponent?: typeof ActionRow;
}

export const SheetPermissionDialog = ({ ActionRowComponent = ActionRow }: ISheetPermissionDialogProps = {}) => {
    const localeService = useDependency(LocaleService);
    const logService = useDependency(ILogService);
    const univerInstanceService = useDependency(IUniverInstanceService);
    const authzIoService = useDependency(IAuthzIoService);
    const worksheetProtectionPointRuleModel = useDependency(WorksheetProtectionPointModel);
    const dialogService = useDependency(IDialogService);
    const sheetPermissionInitController = useDependency(SheetPermissionInitController);
    const commandService = useDependency(ICommandService);
    const workbook = univerInstanceService.getCurrentUnitOfType<Workbook>(UniverInstanceType.UNIVER_SHEET)!;
    const worksheet = workbook.getActiveSheet();
    const unitId = workbook.getUnitId();
    const subUnitId = worksheet.getSheetId();

    const worksheetPointRule = worksheetProtectionPointRuleModel.getRule(unitId, subUnitId);
    const [loading, setLoading] = useState(!!worksheetPointRule);

    const [permissionMap, setPermissionMap] = useState(() => {
        return Object.keys(subUnitPermissionTypeMap).reduce((acc, action) => {
            acc[action] = {
                text: localeService.t(`sheets-ui.permission.panel.${subUnitPermissionTypeMap[Number(action) as UnitAction]}`),
                allowed: true,
                original: worksheetPointRule ? true : undefined,
            };
            return acc;
        }, {} as IPermissionMap);
    });

    useEffect(() => {
        let cancelled = false;
        let loadingTimer: ReturnType<typeof setTimeout> | undefined;

        if (worksheetPointRule) {
            setLoading(true);

            authzIoService.list({
                unitID: unitId,
                objectIDs: [worksheetPointRule.permissionId],
                actions: defaultWorksheetPermissionPoint,
            }).then((result) => {
                if (cancelled) {
                    return;
                }

                const { strategies } = result[0];
                setPermissionMap((current) => {
                    const actions = { ...current };
                    for (const { action, role } of strategies) {
                        if (actions[action]) {
                            const allowed = role !== UnitRole.Owner;
                            actions[action] = { ...actions[action], allowed, original: allowed };
                        }
                    }
                    return actions;
                });
                loadingTimer = setTimeout(() => {
                    setLoading(false);
                }, 100);
            }).catch(() => trackRecovery({ operation: 'Sheet.loadPermission', outcome: 'failed' }, logService.diagnostics));
        }

        return () => {
            cancelled = true;
            if (loadingTimer !== undefined) {
                clearTimeout(loadingTimer);
            }
        };
    }, [authzIoService, logService, unitId, worksheetPointRule]);

    const handleChangeActionPermission = async () => {
        const changes = Object.keys(permissionMap)
            .filter((action) => permissionMap[action].allowed !== permissionMap[action].original)
            .map((action) => ({ action: Number(action) as UnitAction, allowed: permissionMap[action].allowed }));
        if (!changes.length) return;

        const saved = await commandService.executeCommand(SetWorksheetPermissionPointsCommand.id, {
            unitId,
            subUnitId,
            changes,
            policy: { permissionId: worksheetPointRule?.permissionId ?? null },
        });
        // Creating a rule already triggers a read. On update, refresh the current user's grants from the saved policy.
        if (saved && worksheetPointRule) {
            sheetPermissionInitController.refreshPermission(unitId, worksheetPointRule.permissionId);
        }
    };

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
                                checked={allowed}
                                onChange={() => {
                                    setPermissionMap({
                                        ...permissionMap,
                                        [action]: {
                                            ...actionItem,
                                            allowed: !allowed,
                                        },
                                    });
                                }}
                            />
                        </div>
                    );
                })}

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
                        disabled={loading}
                        onClick={() => {
                            handleChangeActionPermission().catch(() => trackRecovery({ operation: 'Sheet.updatePermission', outcome: 'failed' }, logService.diagnostics));
                            dialogService.close(UNIVER_SHEET_PERMISSION_DIALOG_ID);
                        }}
                    >
                        {localeService.t<LocaleKey>('sheets-ui.permission.button.confirm')}
                    </Button>
                </ActionRowComponent>
            </div>
        </Spin>
    );
};
