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

import type { IRangeProtectionRule } from '@univerjs/sheets';
import { Inject, Injector, Rectangle } from '@univerjs/core';
import { FBase } from '@univerjs/core/facade';
import { RangeProtectionRuleModel } from '@univerjs/sheets';
import type { FRange } from '../f-range';
import type { FWorksheet } from '../f-worksheet';
import type { FRangeProtectionRule } from './f-range-protection-rule';
import type { IRangeProtectionOptions } from './permission-types';
import { getListRangeProtectionRules } from './util';

/**
 * Implementation class for RangePermission
 * Manages range-level permissions
 *
 * @hideconstructor
 */
export class FRangePermission extends FBase {
    constructor(
        private readonly _unitId: string,
        private readonly _subUnitId: string,
        private readonly _range: FRange,
        private readonly _worksheet: FWorksheet,
        @Inject(Injector) private readonly _injector: Injector,
        @Inject(RangeProtectionRuleModel) private readonly _rangeProtectionRuleModel: RangeProtectionRuleModel
    ) {
        super();
    }

    /**
     * Check if the current range is protected.
     * @returns {boolean} True if the range is protected, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const fRange = fWorksheet.getRange('A1:B2');
     * // Check if the A1:B2 range is protected
     * const isProtected = fRange.getRangePermission().isProtected();
     * console.log(isProtected);
     * ```
     */
    isProtected(): boolean {
        return this._getIntersectingRules().length > 0;
    }

    private _getIntersectingRules(): IRangeProtectionRule[] {
        const rules = this._rangeProtectionRuleModel.getSubunitRuleList(this._unitId, this._subUnitId);
        return rules.filter((rule) =>
            rule.ranges.some((ruleRange) => Rectangle.intersects(ruleRange, this._range.getRange()))
        );
    }

    /**
     * Protect the current range.
     * @param {IRangeProtectionOptions} [options] Protection options.
     * @returns {Promise<FRangeProtectionRule>} The created protection rule.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const fRange = fWorksheet.getRange('A1:B2');
     * const rule = await fRange.getRangePermission().protect({
     *   name: 'My protected range',
     *   allowedUsers: ['user1', 'user2'],
     *   allowViewByOthers: false,
     * });
     * console.log(rule);
     * ```
     */
    async protect(options?: IRangeProtectionOptions): Promise<FRangeProtectionRule> {
        if (this.isProtected()) {
            throw new Error('Range is already protected');
        }

        const [rule] = await this._worksheet.getWorksheetPermission().protectRanges([{ ranges: [this._range], options }]);
        return rule;
    }

    /**
     * Cancel all protection rules that intersect with the current range.
     * @returns {Promise<boolean>} True if all rules were successfully removed, false otherwise.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const fRange = fWorksheet.getRange('A1:B2');
     * const result = await fRange.getRangePermission().unprotect();
     * console.log(result);
     * ```
     */
    async unprotect(): Promise<boolean> {
        const ids = this._getIntersectingRules().map((rule) => rule.id);
        return this._worksheet.getWorksheetPermission().unprotectRules(ids);
    }

    /**
     * List all protection rules that intersect with the current range.
     * @param {object} [options] Options for listing protection rules.
     * @param {boolean} [options.ignoreCollaborators] Whether to skip fetching collaborators for performance.
     * @returns {Promise<FRangeProtectionRule[]>} Array of protection rules.
     * @example
     * ```ts
     * const fWorkbook = univerAPI.getActiveWorkbook();
     * const fWorksheet = fWorkbook.getSheetByName('Sheet1');
     * if (!fWorksheet) return;
     * const fRange = fWorksheet.getRange('A1:B2');
     * const rules = await fRange.getRangePermission().listRules();
     * console.log(rules);
     * ```
     */
    async listRules(
        options?: {
            ignoreCollaborators?: boolean; // Option to ignore fetching collaborators for performance
        }
    ): Promise<FRangeProtectionRule[]> {
        return getListRangeProtectionRules(
            this._injector,
            this._unitId,
            this._subUnitId,
            {
                worksheet: this._worksheet,
                specificRange: this._range,
                ignoreCollaborators: options?.ignoreCollaborators,
            }
        );
    }
}
