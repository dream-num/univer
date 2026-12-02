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

import type { ComponentPropsWithoutRef, ComponentRef, HTMLAttributes } from 'react';
import { Close, Content, Description, Overlay, Portal, Root, Title, Trigger } from '@radix-ui/react-dialog';
import { CloseIcon } from '@univerjs/icons';
import { forwardRef, useContext, useRef } from 'react';
import { borderClassName, focusClassName } from '../../helper/class-utilities';
import { clsx } from '../../helper/clsx';
import { ConfigContext } from '../config-provider/ConfigProvider';

const Dialog = Root;

const DialogTrigger = Trigger;

const DialogPortal = Portal;

const DialogClose = Close;

const DialogOverlay = forwardRef<
    ComponentRef<typeof Overlay>,
    ComponentPropsWithoutRef<typeof Overlay>
>(({ className, ...props }, ref) => (
    <Overlay
        ref={ref}
        data-slot="dialog-overlay"
        className={clsx(
            `
              data-[state=open]:univer-animate-in data-[state=open]:univer-fade-in-0
              data-[state=closed]:univer-animate-out data-[state=closed]:univer-fade-out-0
              univer-fixed univer-inset-0 univer-z-[1080] univer-bg-gray-1000 univer-opacity-50
              motion-reduce:univer-animate-none
            `,
            className
        )}
        {...props}
    />
));
DialogOverlay.displayName = Overlay.displayName;

export interface IDialogContentProps {
    closable?: boolean;
    restoreOpenerFocus?: boolean;
    onClickClose?: () => void;
    mountContainer?: HTMLElement | null;
    overlayClassName?: string;
}
const DialogContent = forwardRef<
    ComponentRef<typeof Content>,
    ComponentPropsWithoutRef<typeof Content> & IDialogContentProps
>(({ className, children, closable = true, restoreOpenerFocus, onClickClose, mountContainer, overlayClassName, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
    const { locale } = useContext(ConfigContext);
    const openerRef = useRef<HTMLElement | null>(null);

    return (
        <DialogPortal container={mountContainer ?? undefined}>
            <DialogOverlay className={overlayClassName} />
            <Content
                ref={ref}
                className={clsx(
                    `
                      data-[state=open]:univer-animate-in data-[state=open]:univer-fade-in-0
                      data-[state=open]:univer-zoom-in-95 data-[state=open]:univer-slide-in-from-left-1/2
                      data-[state=open]:univer-slide-in-from-top-1/2
                      data-[state=closed]:univer-animate-out data-[state=closed]:univer-fade-out-0
                      data-[state=closed]:univer-zoom-out-95 data-[state=closed]:univer-slide-out-to-left-1/2
                      data-[state=closed]:univer-slide-out-to-top-1/2
                      univer-fixed univer-left-1/2 univer-top-1/2 univer-z-[1080] univer-box-border univer-grid
                      univer-max-h-full univer-w-full univer-max-w-lg -univer-translate-x-1/2 -univer-translate-y-1/2
                      univer-grid-cols-1 univer-gap-4 univer-overflow-auto univer-bg-gray-0 univer-p-3
                      univer-text-gray-900 univer-shadow-md univer-duration-200
                      motion-reduce:univer-animate-none motion-reduce:univer-transition-none
                      sm:univer-rounded-lg
                      dark:!univer-bg-gray-700 dark:!univer-text-gray-0
                    `,
                    borderClassName,
                    className
                )}
                onOpenAutoFocus={(event) => {
                    if (restoreOpenerFocus && event.target instanceof HTMLElement) {
                        const opener = event.target.ownerDocument.activeElement;
                        openerRef.current = opener instanceof HTMLElement ? opener : null;
                    }
                    onOpenAutoFocus?.(event);
                }}
                onCloseAutoFocus={(event) => {
                    onCloseAutoFocus?.(event);
                    const opener = openerRef.current;
                    openerRef.current = null;
                    if (!event.defaultPrevented && opener?.isConnected && event.target instanceof HTMLElement) {
                        const owner = opener.ownerDocument;
                        if (opener !== owner.body && (owner.activeElement === owner.body || event.target.contains(owner.activeElement))) {
                            event.preventDefault();
                            opener.focus({ preventScroll: true });
                        }
                    }
                }}
                {...props}
            >
                {children}
                {closable && (
                    <Close
                        data-slot="close"
                        className={clsx(
                            focusClassName,
                            `
                              univer-absolute univer-right-3 univer-top-3 univer-inline-flex univer-size-6
                              univer-cursor-pointer univer-items-center univer-justify-center univer-rounded
                              univer-border-none univer-bg-transparent univer-p-0 univer-text-gray-500
                              univer-transition-colors univer-duration-200
                              hover:univer-bg-gray-100 hover:univer-text-gray-900
                              disabled:univer-pointer-events-none disabled:univer-opacity-50
                              motion-reduce:univer-transition-none
                              rtl:univer-left-3 rtl:univer-right-auto
                              dark:!univer-text-gray-300
                              dark:hover:!univer-bg-gray-600 dark:hover:!univer-text-gray-0
                            `
                        )}
                        onClick={(event) => {
                            if (onClickClose) {
                                // The custom callback owns dismissal; skip Radix's second close.
                                event.preventDefault();
                                onClickClose();
                            }
                        }}
                    >
                        <CloseIcon aria-hidden="true" className="univer-size-4" />
                        <span className="univer-sr-only">{locale?.Accessibility.close}</span>
                    </Close>
                )}
            </Content>
        </DialogPortal>
    );
});
DialogContent.displayName = Content.displayName;

const DialogHeader = ({
    className,
    ...props
}: HTMLAttributes<HTMLDivElement>) => (
    <div
        data-slot="dialog-header"
        className={clsx(
            `
              univer-flex univer-flex-col univer-gap-1.5 univer-text-center
              sm:!univer-text-left
              sm:rtl:!univer-text-right
            `,
            className
        )}
        {...props}
    />
);
DialogHeader.displayName = 'DialogHeader';

const DialogFooter = ({
    className,
    ...props
}: HTMLAttributes<HTMLDivElement>) => (
    <div
        data-slot="dialog-footer"
        className={clsx(
            `
              univer-flex univer-flex-col-reverse univer-gap-2
              sm:!univer-flex-row sm:!univer-justify-end
            `,
            className
        )}
        {...props}
    />
);
DialogFooter.displayName = 'DialogFooter';

const DialogTitle = forwardRef<
    ComponentRef<typeof Title>,
    ComponentPropsWithoutRef<typeof Title>
>(({ className, ...props }, ref) => (
    <Title
        ref={ref}
        className={clsx(
            `
              univer-my-0 univer-text-lg univer-font-semibold univer-leading-none univer-tracking-tight
              univer-text-gray-900
              dark:!univer-text-gray-0
            `,
            className
        )}
        {...props}
    />
));
DialogTitle.displayName = Title.displayName;

const DialogDescription = forwardRef<
    ComponentRef<typeof Description>,
    ComponentPropsWithoutRef<typeof Description>
>(({ className, ...props }, ref) => (
    <Description
        ref={ref}
        className={clsx(`
          univer-text-sm univer-text-gray-500
          dark:!univer-text-gray-300
        `, className)}
        {...props}
    />
));
DialogDescription.displayName = Description.displayName;

export {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogOverlay,
    DialogPortal,
    DialogTitle,
    DialogTrigger,
};
