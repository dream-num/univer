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

import type { IDrawingParam } from '@univerjs/core';
import { IUniverInstanceService, UniverInstanceType } from '@univerjs/core';
import { getDrawingShapeKeyByDrawingSearch, IDrawingManagerService } from '@univerjs/drawing';
import { IRenderManagerService } from '@univerjs/engine-render';
import { useDependency } from '@univerjs/ui';
import { useCallback, useEffect, useState } from 'react';
import { getDrawingKeepRatio } from '../../common/drawing-keep-ratio';

export function useDrawingLockRatio(drawingParam: IDrawingParam) {
    const instanceService = useDependency(IUniverInstanceService);
    const drawingManagerService = useDependency(IDrawingManagerService);
    const renderManagerService = useDependency(IRenderManagerService);
    const { unitId, subUnitId, drawingId, drawingType } = drawingParam;
    const propLock = drawingParam.locks?.noChangeAspect;
    const propKey = `${unitId}\u0000${subUnitId}\u0000${drawingId}\u0000${String(propLock)}`;

    const resolveLockRatio = useCallback((drawing: IDrawingParam) => {
        const scene = renderManagerService.getRenderUnitById(drawing.unitId)?.scene;
        const sceneObject = scene?.getObject(getDrawingShapeKeyByDrawingSearch(drawing));
        return getDrawingKeepRatio(drawing, sceneObject, scene?.getTransformerByCreate().keepRatio);
    }, [renderManagerService]);

    const [state, setState] = useState<{ key: string; lockRatio: boolean }>(() => {
        const current = drawingManagerService.getDrawingByParam(drawingParam) ?? drawingParam;
        return { key: propKey, lockRatio: resolveLockRatio(current) };
    });

    let lockRatio = state.lockRatio;
    if (state.key !== propKey) {
        const current = drawingManagerService.getDrawingByParam({ unitId, subUnitId, drawingId }) ?? drawingParam;
        lockRatio = resolveLockRatio(current);
        setState({ key: propKey, lockRatio });
    }

    useEffect(() => {
        const focusSub = drawingManagerService.focus$.subscribe((drawings) => {
            if (drawings.length !== 1) {
                return;
            }
            const focused = drawingManagerService.getDrawingByParam(drawings[0]);
            if (focused) {
                setState((prev) => ({ key: prev.key, lockRatio: resolveLockRatio(focused) }));
            }
        });

        const updateSub = drawingManagerService.update$.subscribe((drawings) => {
            const matched = drawings.some(
                (drawing) => drawing.unitId === unitId && drawing.subUnitId === subUnitId && drawing.drawingId === drawingId
            );
            if (!matched) {
                return;
            }
            const updated = drawingManagerService.getDrawingByParam({ unitId, subUnitId, drawingId });
            if (updated) {
                setState((prev) => ({ key: prev.key, lockRatio: resolveLockRatio(updated) }));
            }
        });

        return () => {
            focusSub.unsubscribe();
            updateSub.unsubscribe();
        };
    }, [drawingId, drawingManagerService, resolveLockRatio, subUnitId, unitId]);

    const handleLockRatioChange = useCallback((value: string | number | boolean) => {
        if (typeof value !== 'boolean' || !drawingManagerService.getDrawingEditable()) {
            return;
        }
        const current = drawingManagerService.getDrawingByParam({ unitId, subUnitId, drawingId }) ?? drawingParam;
        // Sheets publishes the committed lock through update$. Other hosts can keep it local.
        if (instanceService.getUnitType(unitId) !== UniverInstanceType.UNIVER_SHEET) {
            setState((prev) => ({ key: prev.key, lockRatio: value }));
        }
        drawingManagerService.featurePluginUpdateNotification([{
            unitId,
            subUnitId,
            drawingId,
            drawingType,
            locks: {
                ...current.locks,
                noChangeAspect: value,
            },
        }]);
    }, [drawingId, drawingManagerService, drawingParam, drawingType, instanceService, subUnitId, unitId]);

    return { lockRatio, handleLockRatioChange };
}
