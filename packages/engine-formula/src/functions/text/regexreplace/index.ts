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

import type { FunctionVariantType } from '../../../engine/reference-object/base-reference-object';
import type { BaseValueObject } from '../../../engine/value-object/base-value-object';
import type { compileRegex } from '../excel-regex.internal';
import { ErrorType } from '../../../basics/error-type';
import { ErrorValueObject } from '../../../engine/value-object/base-value-object';
import { NumberValueObject, StringValueObject } from '../../../engine/value-object/primitive-object';
import { BaseFunction } from '../../base-function';
import { calculateRegex, numericRegexOption, regexText } from '../excel-regex.internal';

const MAX_REPLACEMENT_LENGTH = 65_535;

const REPLACEMENT_TOKEN = /\\(?:\d+|x[\da-f]{2}|.)?|\$(?:[$&]|\d+|<[^>]+>|\{[^}]+\})?/gis;

const REPLACEMENT_ESCAPES: Readonly<Record<string, string>> = {
    '\\': '\\',
    $: '$',
    a: '\x07',
    e: '\x1B',
    f: '\f',
    n: '\n',
    r: '\r',
    t: '\t',
    v: '\v',
};

function expandReplacement(template: string, match: RegExpMatchArray): string | null {
    let valid = true;
    const expanded = template.replace(REPLACEMENT_TOKEN, (token: string) => {
        if (token === '$$') {
            return '$';
        }
        if (token === '$&') {
            return match[0];
        }
        const value = token.slice(1);
        if (token[0] === '\\') {
            if (Object.prototype.hasOwnProperty.call(REPLACEMENT_ESCAPES, value)) {
                return REPLACEMENT_ESCAPES[value];
            }
            if (/^x[\da-fA-F]{2}$/.test(value)) {
                return String.fromCharCode(Number.parseInt(value.slice(1), 16));
            }
        }
        const group = value.startsWith('<') || value.startsWith('{') ? value.slice(1, -1) : value;
        if (/^\d+$/.test(group) && Number(group) < match.length) {
            return match[Number(group)] ?? '';
        }
        if (group !== value && match.groups && Object.prototype.hasOwnProperty.call(match.groups, group)) {
            return match.groups[group] ?? '';
        }
        valid = false;
        return '';
    });
    return valid ? expanded : null;
}

function replaceText([text, pattern, replacement, occurrence, caseSensitivity]: BaseValueObject[], getRegex: typeof compileRegex): BaseValueObject {
    const requested = numericRegexOption(occurrence);
    if (!Number.isFinite(requested) || requested < -2_147_483_648 || requested > 2_147_483_647) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }
    const regex = getRegex(regexText(pattern), numericRegexOption(caseSensitivity), true);
    if (!regex) {
        return ErrorValueObject.create(ErrorType.VALUE);
    }

    const source = regexText(text);
    const template = regexText(replacement);
    const hasTemplateTokens = /[\\$]/.test(template);
    let target = requested;
    if (requested < 0) {
        for (const _ of source.matchAll(regex)) {
            target++;
        }
        target++;
        if (target < 1) {
            return StringValueObject.create(source);
        }
    }

    let result = '';
    let offset = 0;
    let seen = 0;
    for (const match of source.matchAll(regex)) {
        if (target !== 0 && ++seen !== target) {
            continue;
        }
        const expanded = hasTemplateTokens ? expandReplacement(template, match) : template;
        if (expanded === null) {
            return ErrorValueObject.create(ErrorType.VALUE);
        }
        result += source.slice(offset, match.index) + expanded;
        if (result.length > MAX_REPLACEMENT_LENGTH) {
            return ErrorValueObject.create(ErrorType.CALC);
        }
        offset = match.index + match[0].length;
        if (target !== 0) {
            break;
        }
    }
    result += source.slice(offset);
    return result.length > MAX_REPLACEMENT_LENGTH
        ? ErrorValueObject.create(ErrorType.CALC)
        : StringValueObject.create(result);
}

export class ExcelRegexreplace extends BaseFunction {
    override minParams = 3;
    override maxParams = 5;
    override needsReferenceObject = true;

    override calculate(
        text: FunctionVariantType,
        pattern: FunctionVariantType,
        replacement: FunctionVariantType,
        occurrence: FunctionVariantType = NumberValueObject.create(0),
        caseSensitivity: FunctionVariantType = NumberValueObject.create(0)
    ): BaseValueObject {
        return calculateRegex([text, pattern, replacement, occurrence, caseSensitivity], replaceText);
    }
}

export { ExcelRegexreplace as Regexreplace };
