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

import type { IRange } from '@univerjs/core';

export function getMinTableRowCount(showHeader: boolean, showFooter: boolean): number {
    return (showHeader ? 1 : 0) + 1 + (showFooter ? 1 : 0);
}

export function getTableBodyRange(range: IRange, showHeader: boolean, showFooter: boolean): IRange {
    return {
        startRow: range.startRow + (showHeader ? 1 : 0),
        endRow: range.endRow - (showFooter ? 1 : 0),
        startColumn: range.startColumn,
        endColumn: range.endColumn,
    };
}

export function hasTableDataRows(range: IRange, showHeader: boolean, showFooter: boolean): boolean {
    const body = getTableBodyRange(range, showHeader, showFooter);
    return body.startRow <= body.endRow && range.startColumn <= range.endColumn;
}
