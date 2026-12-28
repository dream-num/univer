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

import type { FocusEvent } from 'react';
import { FOCUSING_PANEL_EDITOR, IContextService } from '@univerjs/core';
import { useDependency } from '@univerjs/ui';
import { useCallback, useRef } from 'react';

export function useDrawingTransformFocus(visible: boolean) {
    const contextService = useDependency(IContextService);
    const ownsFocusRef = useRef(false);

    const setPanelFocus = useCallback((focused: boolean) => {
        if (ownsFocusRef.current !== focused) {
            ownsFocusRef.current = focused;
            contextService.setContextValue(FOCUSING_PANEL_EDITOR, focused);
        }
    }, [contextService]);

    // Detach before a replacement restores focus. Reattaching a focused node need not fire focus again.
    const ref = useCallback((panel: HTMLDivElement | null) => {
        setPanelFocus(!!panel && panel.contains(panel.ownerDocument.activeElement));
    }, [setPanelFocus]);

    const onBlurCapture = (event: FocusEvent<HTMLDivElement>) => {
        const nextTarget = event.relatedTarget;
        if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
            setPanelFocus(false);
        }
    };

    return visible ? { ref, onFocusCapture: () => setPanelFocus(true), onBlurCapture } : {};
}
