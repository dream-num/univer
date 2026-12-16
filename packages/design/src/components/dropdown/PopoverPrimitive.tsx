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

import type { ComponentProps } from 'react';
import { Anchor, Content, Portal, Root, Trigger } from '@radix-ui/react-popover';
import { useContext } from 'react';
import { borderClassName, scrollbarClassName } from '../../helper/class-utilities';
import { clsx } from '../../helper/clsx';
import { ConfigContext } from '../config-provider/ConfigProvider';

function PopoverPrimitive({
    ...props
}: ComponentProps<typeof Root>) {
    return <Root data-slot="popover" {...props} />;
}

function PopoverTrigger({
    ...props
}: ComponentProps<typeof Trigger>) {
    return <Trigger data-slot="popover-trigger" {...props} />;
}

function PopoverContent({
    className,
    align = 'center',
    sideOffset = 4,
    ...props
}: ComponentProps<typeof Content>) {
    const { mountContainer, direction } = useContext(ConfigContext);

    return (
        <Portal container={mountContainer}>
            <Content
                data-slot="popover-content"
                dir={direction}
                align={align}
                sideOffset={sideOffset}
                className={clsx(
                    `
                      data-[state=open]:univer-animate-in data-[state=open]:univer-fade-in-0
                      data-[state=open]:univer-zoom-in-95
                      data-[state=closed]:univer-animate-out data-[state=closed]:univer-fade-out-0
                      data-[state=closed]:univer-zoom-out-95
                      data-[side=bottom]:univer-slide-in-from-top-2
                      data-[side=left]:univer-slide-in-from-right-2
                      data-[side=right]:univer-slide-in-from-left-2
                      data-[side=top]:univer-slide-in-from-bottom-2
                      univer-z-[1080] univer-box-border univer-max-h-[--radix-popper-available-height]
                      univer-max-w-[--radix-popper-available-width] univer-overflow-y-auto univer-rounded-md
                      univer-bg-gray-0 univer-text-gray-900 univer-shadow-md univer-outline-none
                      data-[state=closed]:univer-pointer-events-none
                      motion-reduce:univer-animate-none
                      dark:!univer-bg-gray-700 dark:!univer-text-gray-0
                      dark:focus-visible:!univer-border-gray-600
                    `,
                    borderClassName,
                    scrollbarClassName,
                    className
                )}
                {...props}
            />
        </Portal>
    );
}

function PopoverAnchor({
    ...props
}: ComponentProps<typeof Anchor>) {
    return <Anchor data-slot="popover-anchor" {...props} />;
}

export { PopoverAnchor, PopoverContent, PopoverPrimitive, PopoverTrigger };
