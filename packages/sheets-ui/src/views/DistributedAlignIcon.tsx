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

import type { IIconProps } from '@univerjs/ui';

export function DistributedAlignIcon({ className, style, onClick, preserveStrokeWidth }: IIconProps) {
    return (
        <svg
            className={className}
            style={style}
            onClick={onClick}
            width="1em"
            height="1em"
            viewBox="0 0 16 16"
            aria-hidden="true"
        >
            <path
                d="M2 3.2h12M2 6.4h12M2 11.5h12M4.3 9.2 2 11.5l2.3 2.3M11.7 9.2l2.3 2.3-2.3 2.3"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect={preserveStrokeWidth ? 'non-scaling-stroke' : undefined}
            />
        </svg>
    );
}
