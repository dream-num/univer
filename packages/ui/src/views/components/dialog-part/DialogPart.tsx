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

import type { IDialogProps } from '@univerjs/design';
import { Dialog } from '@univerjs/design';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { IDialogPartMethodOptions } from './interface';
import { IDialogService } from '../../../services/dialog/dialog.service';
import { useDependency, useObservable } from '../../../utils/di';
import { getEmbedBoundaryOwner } from '../../../utils/embed-boundary';
import { CustomLabel } from '../../custom-label/CustomLabel';

function DialogItem(props: IDialogProps) {
    const returnFocusRef = useRef<{
        opener: HTMLElement;
        toolbar: Element | null;
        owner: string | undefined;
    } | null>(null);
    const openRef = useRef(false);

    useLayoutEffect(() => {
        const opener = document.activeElement;
        if (!props.open || props.mask === false || !(opener instanceof HTMLElement)) {
            return;
        }
        openRef.current = true;
        returnFocusRef.current = { opener, toolbar: opener.closest('[role="toolbar"]'), owner: getEmbedBoundaryOwner(opener) };
        return () => {
            openRef.current = false;
        };
    }, [props.open, props.mask]);

    function restoreFocus(event: Event) {
        props.onCloseAutoFocus?.(event);
        if (openRef.current) {
            event.preventDefault();
            return;
        }
        const snapshot = returnFocusRef.current;
        returnFocusRef.current = null;
        if (event.defaultPrevented || props.mask === false || !snapshot || !(event.target instanceof HTMLElement)) {
            return;
        }
        const { opener, toolbar, owner } = snapshot;
        const active = opener.ownerDocument.activeElement;
        if (active !== opener.ownerDocument.body && !event.target.contains(active)) {
            return;
        }
        if (opener.isConnected && getEmbedBoundaryOwner(opener) === owner) {
            event.preventDefault();
            opener.focus({ preventScroll: true });
        } else if (toolbar?.isConnected && getEmbedBoundaryOwner(toolbar) === owner) {
            // Resizing the ribbon can replace the button or move it into More.
            const command = opener.getAttribute('data-u-command');
            const replacement = command && Array.from(toolbar.querySelectorAll<HTMLElement>('[data-u-command]'))
                .find((item) => item.getAttribute('data-u-command') === command && !item.closest('[aria-hidden="true"]'));
            const target = replacement || toolbar.querySelector<HTMLButtonElement>('[data-u-comp="ribbon-overflow-trigger"]');
            if (target) {
                event.preventDefault();
                target.focus({ preventScroll: true });
            }
        }
    }

    return <Dialog {...props} onCloseAutoFocus={restoreFocus} />;
}

export function DialogPart() {
    const dialogService = useDependency(IDialogService);

    const dialogOptions = useObservable(dialogService.getDialogs$(), []);

    const attrs = useMemo(() => dialogOptions.map((options) => {
        const { children, title, footer, ...restProps } = options;

        const dialogProps = restProps as IDialogProps & { id: string };
        for (const key of ['children', 'title', 'footer']) {
            const k = key as keyof IDialogPartMethodOptions;
            const props = options[k] as any;

            if (props) {
                const { key: itemKey, ...customLabelProps } = props;

                (dialogProps as any)[k] = <CustomLabel key={itemKey} {...customLabelProps} />;
            }
        }

        return dialogProps;
    }), [dialogOptions]);

    return attrs?.map((options) => (
        <DialogItem key={options.id} {...options} />
    ));
}
