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

import type { IAccessor, IObjectPermissionPolicy, IObjectPermissionTarget } from '@univerjs/core';
import {
    ICommandService,
    IContextService,
    IUniverInstanceService,
    LocaleService,
    ObjectPermissionService,
    UserManagerService,
} from '@univerjs/core';
import {
    Button,
    Checkbox,
    Dialog,
    FormLayout,
    MobileActionRowGroup,
    MobileDialog,
    Radio,
    RadioGroup,
    StateIconButton,
} from '@univerjs/design';
import { ProtectIcon } from '@univerjs/icons';
import { UnitAction, UnitObject, UnitRole } from '@univerjs/protocol';
import { useEffect, useState } from 'react';
import type { LocaleKey } from '../../locale/types';
import { MOBILE_UI_MODE } from '../../const';
import { IDialogService } from '../../services/dialog/dialog.service';
import { useDependency, useObservable } from '../../utils/di';
import { ObjectPermissionMembers } from './ObjectPermissionMembers';

export interface IObjectPermissionButtonProps {
    target: IObjectPermissionTarget;
    name: string;
    commandId: string;
    actions?: readonly UnitAction[];
    /** Confirm the original object still exists before saving. */
    exists?: () => boolean;
}

export const OBJECT_PERMISSION_DIALOG = 'ui.object-permission-dialog';

/** Mount outside transient toolbars and context menus, retaining the original target until close. */
export function openObjectPermissionDialog(accessor: IAccessor, props: IObjectPermissionButtonProps): boolean {
    if (!accessor.get(ObjectPermissionService).canView(props.target) || (props.exists && !props.exists())) {
        return false;
    }
    const dialogs = accessor.get(IDialogService);
    dialogs.open({
        id: OBJECT_PERMISSION_DIALOG,
        width: 400,
        title: { label: accessor.get(LocaleService).t<LocaleKey>('ui.objectPermission.title') },
        closable: false,
        maskClosable: false,
        keyboard: false,
        children: { label: { name: OBJECT_PERMISSION_DIALOG, props: { ...props, hosted: true, onClose: () => dialogs.close(OBJECT_PERMISSION_DIALOG) } } },
    });
    return true;
}

/** Available only for explicitly capable Authz providers. The target remains fixed while the dialog is open. */
export function ObjectPermissionButton(props: IObjectPermissionButtonProps) {
    const permissions = useDependency(ObjectPermissionService);
    const localeService = useDependency(LocaleService);
    useObservable(permissions.changed$, 0);
    const [open, setOpen] = useState(false);
    if (!permissions.supports(props.target)) {
        return null;
    }
    return (
        <>
            <StateIconButton
                disabled={!permissions.canView(props.target)}
                active={permissions.hasPolicy(props.target)}
                emphasizeActive
                title={localeService.t<LocaleKey>('ui.objectPermission.title')}
                aria-label={localeService.t<LocaleKey>('ui.objectPermission.title')}
                onClick={(event) => {
                    event.stopPropagation();
                    setOpen(true);
                }}
            >
                <ProtectIcon />
            </StateIconButton>
            {open && <ObjectPermissionDialog {...props} onClose={() => setOpen(false)} />}
        </>
    );
}

const DEFAULT_ACTIONS = [UnitAction.Edit] as const;

export function ObjectPermissionDialog({ target, name, commandId, actions = DEFAULT_ACTIONS, exists, onClose, hosted = false }: IObjectPermissionButtonProps & { onClose: () => void; hosted?: boolean }) {
    const localeService = useDependency(LocaleService);
    const permissions = useDependency(ObjectPermissionService);
    const commandService = useDependency(ICommandService);
    const mobile = useDependency(IContextService).getContextValue(MOBILE_UI_MODE) === true;
    const instances = useDependency(IUniverInstanceService);
    const users = useDependency(UserManagerService);
    const currentUser = useObservable(users.currentUser$, users.getCurrentUser());
    const [policy, setPolicy] = useState<IObjectPermissionPolicy | null>(null);
    useObservable(permissions.changed$, 0);
    const canView = permissions.canView(target);
    const [canManage, setCanManage] = useState(false);
    const [canDelete, setCanDelete] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [dirty, setDirty] = useState(false);
    const [conflict, setConflict] = useState(false);
    const [loading, setLoading] = useState(true);
    const { unitId, objectId, objectType } = target;
    const editOptions: IObjectPermissionPolicy['edit'][] = objectId === unitId ? ['all', 'owner'] : ['all', 'owner', 'members'];
    useEffect(() => {
        const subscription = instances.unitDisposed$.subscribe((unit) => {
            if (unit.getUnitId() === unitId) {
                onClose();
            }
        });
        return () => subscription.unsubscribe();
    }, [instances, unitId, onClose]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        Promise.all([
            permissions.read({ unitId, objectId, objectType }),
            permissions.canManage({ unitId, objectId, objectType }),
            permissions.canDelete({ unitId, objectId, objectType }),
        ]).then(([loaded, allowed, deletable]) => {
            if (!cancelled) {
                setPolicy(loaded);
                setCanManage(allowed);
                setCanDelete(deletable);
                setDirty(false);
                setConflict(false);
                setError(false);
                setLoading(false);
            }
        }).catch(() => {
            if (!cancelled) {
                setError(true);
                setLoading(false);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [permissions, unitId, objectId, objectType, attempt, currentUser.userID]);

    useEffect(() => {
        const subscription = permissions.unitChanges$.subscribe((changedUnitId) => {
            if (changedUnitId !== unitId) {
                return;
            }
            if (!saving) {
                if (dirty) {
                    setConflict(true);
                } else {
                    setAttempt((value) => value + 1);
                }
            }
        });
        return () => subscription.unsubscribe();
    }, [permissions, unitId, dirty, saving]);

    const save = async (remove = false) => {
        if (!policy || !canView || loading || saving || !(remove ? canDelete : canManage) || conflict) {
            return;
        }
        setSaving(true);
        setError(false);
        try {
            if (!instances.getUnit(unitId) || (exists && !exists())) {
                throw new Error('Object no longer exists.');
            }
            const result = await commandService.executeCommand(commandId, {
                unitId,
                objectId,
                action: UnitAction.Edit,
                value: policy.edit === 'all',
                policy: remove ? undefined : policy,
                remove,
            });
            if (!result) {
                throw new Error('Permission command rejected.');
            }
            onClose();
        } catch {
            setError(true);
        } finally {
            setSaving(false);
        }
    };
    const parentHints: Partial<Record<UnitObject, LocaleKey>> = {
        [UnitObject.DocumentSection]: 'ui.objectPermission.documentParent',
        [UnitObject.DocumentParagraph]: 'ui.objectPermission.paragraphParent',
        [UnitObject.DocumentEntity]: 'ui.objectPermission.documentObjectParent',
        [UnitObject.SlidePage]: 'ui.objectPermission.slideParent',
        [UnitObject.SlideMaster]: 'ui.objectPermission.slideParent',
        [UnitObject.SlideElement]: 'ui.objectPermission.slideObjectParent',
        [UnitObject.BaseTable]: 'ui.objectPermission.baseParent',
        [UnitObject.BaseDashboard]: 'ui.objectPermission.baseParent',
        [UnitObject.BaseField]: 'ui.objectPermission.baseObjectParent',
        [UnitObject.BaseView]: 'ui.objectPermission.baseObjectParent',
        [UnitObject.BaseRecord]: 'ui.objectPermission.recordParent',
        [UnitObject.BoardElement]: 'ui.objectPermission.boardParent',
    };
    const actionLabels: Partial<Record<UnitAction, LocaleKey>> = {
        [UnitAction.Copy]: 'ui.objectPermission.copy',
        [UnitAction.Print]: 'ui.objectPermission.print',
        [UnitAction.Export]: 'ui.objectPermission.export',
        [UnitAction.Comment]: 'ui.objectPermission.comment',
    };
    const ActionRow = mobile ? MobileActionRowGroup : 'div';
    const footer = (
        <ActionRow className={mobile ? undefined : 'univer-flex univer-justify-end univer-gap-2'}>
            {canDelete && (
                <Button disabled={!canView || loading || saving || conflict} onClick={() => save(true)}>
                    {localeService.t<LocaleKey>('ui.objectPermission.remove')}
                </Button>
            )}
            <Button disabled={saving} onClick={onClose}>{localeService.t<LocaleKey>('ui.objectPermission.cancel')}</Button>
            <Button variant="primary" disabled={!policy || !canManage || !canView || loading || saving || conflict || (policy.edit === 'members' && !policy.collaborators.length)} onClick={() => save()}>
                {localeService.t<LocaleKey>(saving ? 'ui.objectPermission.saving' : 'ui.objectPermission.save')}
            </Button>
        </ActionRow>
    );
    const content = (
        <div className="univer-flex univer-flex-col univer-gap-4" onClick={(event) => event.stopPropagation()}>
            <div className="univer-break-words univer-font-medium">{name}</div>
            {!policy && !error && <p role="status">{localeService.t<LocaleKey>('ui.objectPermission.loading')}</p>}
            {(error || conflict) && (
                <div role="alert">
                    {localeService.t<LocaleKey>(conflict ? 'ui.objectPermission.conflict' : 'ui.objectPermission.error')}
                    <Button disabled={saving} onClick={() => setAttempt((value) => value + 1)}>{localeService.t<LocaleKey>('ui.objectPermission.reload')}</Button>
                </div>
            )}
            {policy && (
                <>
                    {(!canManage || !canView) && <p>{localeService.t<LocaleKey>('ui.objectPermission.denied')}</p>}
                    <FormLayout label={localeService.t<LocaleKey>('ui.objectPermission.edit')}>
                        <RadioGroup
                            value={policy.edit}
                            disabled={!canManage || !canView || loading || saving || conflict}
                            onChange={(value) => {
                                setPolicy({ ...policy, edit: value as IObjectPermissionPolicy['edit'] });
                                setDirty(true);
                            }}
                            direction="vertical"
                            className="univer-gap-2"
                        >
                            {editOptions.map((value) => (
                                <Radio key={value} value={value}>
                                    {localeService.t<LocaleKey>(`ui.objectPermission.${value}`)}
                                </Radio>
                            ))}
                        </RadioGroup>
                    </FormLayout>
                    {objectId !== unitId && policy.edit === 'members' && (
                        <ObjectPermissionMembers
                            key={`${unitId}/${objectType}/${objectId}/${currentUser.userID}`}
                            unitId={unitId}
                            objectId={objectId}
                            value={policy.collaborators}
                            disabled={!canManage || !canView || loading || saving || conflict}
                            onChange={(collaborators) => {
                                setPolicy({ ...policy, collaborators });
                                setDirty(true);
                            }}
                        />
                    )}
                    {actions.filter((action) => action !== UnitAction.Edit && actionLabels[action]).map((action) => (
                        <Checkbox
                            key={action}
                            disabled={!canManage || !canView || loading || saving || conflict}
                            checked={!policy.strategies.some((strategy) => strategy.action === action && strategy.role === UnitRole.Owner)}
                            onChange={(checked) => {
                                setPolicy({ ...policy, strategies: [...policy.strategies.filter((strategy) => strategy.action !== action), { action, role: checked ? UnitRole.Editor : UnitRole.Owner }] });
                                setDirty(true);
                            }}
                        >
                            {localeService.t<LocaleKey>(actionLabels[action]!)}
                        </Checkbox>
                    ))}
                    <p className="univer-text-sm univer-text-gray-500">{localeService.t<LocaleKey>(objectId === unitId ? 'ui.objectPermission.fileHint' : parentHints[objectType] ?? 'ui.objectPermission.parentHint')}</p>
                </>
            )}
        </div>
    );
    if (hosted) {
        return (
            <>
                {content}
                <div className="univer-mt-4">{footer}</div>
            </>
        );
    }
    const PermissionDialog = mobile ? MobileDialog : Dialog;
    return (
        <PermissionDialog
            open
            width={400}
            title={localeService.t<LocaleKey>('ui.objectPermission.title')}
            closable={!saving}
            onClose={() => {
                if (!saving) {
                    onClose();
                }
            }}
            footer={footer}
        >
            {content}
        </PermissionDialog>
    );
}
