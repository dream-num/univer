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

import { prefixToken, suffixToken } from './token';

// export const UNIT_NAME_REGEX = '\'?\\[((?![\\/?:"<>|*\\\\]).)*\\]';
// export const UNIT_NAME_REGEX = '\'?\\[((?![\\/?:"<>|*\\\\]).)*?\\]';
// export const UNIT_NAME_REGEX = '\\[((?![\\/?:"<>|*\\\\]).)*?\\]';

export const UNIT_NAME_REGEX = '\\[([^\\[\\]\\/?:"<>|*\\\\]+)\\]'; // '[Book-1.xlsx]Sheet1'!$A$4 gets [Book-1.xlsx] as unitId

export const UNIT_NAME_REGEX_PRECOMPILING = new RegExp(UNIT_NAME_REGEX);

const QUOTED_SHEET_NAME = String.raw`(?:[^'\[\]/?*\\\r\n]|'')*`;
const UNQUOTED_SHEET_NAME = String.raw`[^'!,\[\]/?*\\\r\n]*`;
export const SHEET_NAME_REGEX = `(?:'${QUOTED_SHEET_NAME}'|${UNQUOTED_SHEET_NAME})!`;

export const ABSOLUTE_SYMBOL = '$';

export const RANGE_SYMBOL = '\\s*?:\\s*?';

// Column numbers range from A to Z, and row numbers start at 1
const COLUMN_REGEX = '[A-Za-z]+';
const ROW_REGEX = '[1-9][0-9]*';

// Excel quotes the path, workbook and sheet together. Also accept [workbook]'sheet'! from stored Univer references.
const WORKBOOK_PATH = String.raw`(?:[^'\[]|'')*[\\/]`;
const EXTERNAL_SHEET = `'(?:${WORKBOOK_PATH})?${UNIT_NAME_REGEX}${QUOTED_SHEET_NAME}'!`;
export const UNIT_NAME_SHEET_NAME_REGEX = `(?:${EXTERNAL_SHEET}|(?:${UNIT_NAME_REGEX})?${SHEET_NAME_REGEX}|${UNIT_NAME_REGEX})?`;

export const SIMPLE_SINGLE_RANGE_REGEX = `\\${ABSOLUTE_SYMBOL}?${COLUMN_REGEX}\\${ABSOLUTE_SYMBOL}?${ROW_REGEX}`;

export const REFERENCE_MULTIPLE_RANGE_REGEX = `^(${prefixToken.AT})?${UNIT_NAME_SHEET_NAME_REGEX}${SIMPLE_SINGLE_RANGE_REGEX}${RANGE_SYMBOL}${SIMPLE_SINGLE_RANGE_REGEX}$`;

export const REFERENCE_MULTIPLE_RANGE_REGEX_PRECOMPILING = new RegExp(REFERENCE_MULTIPLE_RANGE_REGEX);

export const REFERENCE_SINGLE_RANGE_REGEX = `^${UNIT_NAME_SHEET_NAME_REGEX}\\s*?${SIMPLE_SINGLE_RANGE_REGEX}(${suffixToken.POUND})?$`;

export const REFERENCE_SINGLE_RANGE_REGEX_PRECOMPILING = new RegExp(REFERENCE_SINGLE_RANGE_REGEX);

export const REFERENCE_REGEX_ROW = `^${UNIT_NAME_SHEET_NAME_REGEX}\\${ABSOLUTE_SYMBOL}?${ROW_REGEX}${RANGE_SYMBOL}\\${ABSOLUTE_SYMBOL}?${ROW_REGEX}$`;

export const REFERENCE_REGEX_ROW_PRECOMPILING = new RegExp(REFERENCE_REGEX_ROW);

export const REFERENCE_REGEX_COLUMN = `^${UNIT_NAME_SHEET_NAME_REGEX}\\${ABSOLUTE_SYMBOL}?${COLUMN_REGEX}${RANGE_SYMBOL}\\${ABSOLUTE_SYMBOL}?${COLUMN_REGEX}$`;

export const REFERENCE_REGEX_COLUMN_PRECOMPILING = new RegExp(REFERENCE_REGEX_COLUMN);

export const REFERENCE_REGEX_SINGLE_ROW = `^${UNIT_NAME_SHEET_NAME_REGEX}\\s*?\\${ABSOLUTE_SYMBOL}?${ROW_REGEX}$`;

export const REFERENCE_REGEX_SINGLE_ROW_PRECOMPILING = new RegExp(REFERENCE_REGEX_SINGLE_ROW);

export const REFERENCE_REGEX_SINGLE_COLUMN = `^${UNIT_NAME_SHEET_NAME_REGEX}\\s*?\\${ABSOLUTE_SYMBOL}?${COLUMN_REGEX}$`;

export const REFERENCE_REGEX_SINGLE_COLUMN_PRECOMPILING = new RegExp(REFERENCE_REGEX_SINGLE_COLUMN);

const TABLE_NAME_REGEX = '((?![~!@#$%^&*()+<>?:,./;’，。、‘：“《》？~！@#￥%……（）【】\\[\\]\\/\\\\]).)+';

const TABLE_TITLE_REGEX = '\\[#.+\\]\\s*?,\\s*?';

const TABLE_CONTENT_REGEX = '\\[[^#]*#?\\]';

const TABLE_MULTIPLE_COLUMN_REGEX = `${TABLE_CONTENT_REGEX}${RANGE_SYMBOL}${TABLE_CONTENT_REGEX}`;

// Display formulas use Book!Table[Column], OOXML formulas use [n]!Table[Column],
// and the legacy runtime-id form [unitId]Table[Column] remains accepted.
// Univer display names are not Excel file names: characters such as `|` are valid,
// and `]` is escaped as `]]` by the Formula reference builder.
const TABLE_BRACKETED_UNIT_QUALIFIER_REGEX = '\\[(?:[^\\]]|\\]\\])+\\]';
const TABLE_BOOK_REGEX = '[^\\s!\\[\\]]+';
const TABLE_QUOTED_BOOK_REGEX = "'(?:[^']|'')+'";
const TABLE_OPTIONAL_UNIT_ID_REGEX = `(?:${TABLE_BRACKETED_UNIT_QUALIFIER_REGEX})?`;
const TABLE_UNIT_QUALIFIER_REGEX = `(?:(?:${TABLE_BRACKETED_UNIT_QUALIFIER_REGEX}|${TABLE_QUOTED_BOOK_REGEX}|${TABLE_BOOK_REGEX})!)?${TABLE_OPTIONAL_UNIT_ID_REGEX}`;

export const REFERENCE_TABLE_ALL_COLUMN_REGEX = `^${TABLE_UNIT_QUALIFIER_REGEX}${TABLE_NAME_REGEX}$`;

// Keep ASCII identifiers fast even for Unicode column labels. Both alternatives stop at the first '['.
const TABLE_COLUMN_PREFIX = `(?:\\w+|${TABLE_NAME_REGEX})\\[`;
const BRACKETED_TABLE_UNIT = `${TABLE_BRACKETED_UNIT_QUALIFIER_REGEX}(?:!${TABLE_OPTIONAL_UNIT_ID_REGEX})?`;
const LOCAL_TABLE_PREFIX_REGEX = new RegExp(`^(?:${BRACKETED_TABLE_UNIT})?${TABLE_COLUMN_PREFIX}`, 'y');
const QUALIFIED_TABLE_PREFIX_REGEX = new RegExp(`^${TABLE_BOOK_REGEX}!${TABLE_OPTIONAL_UNIT_ID_REGEX}${TABLE_COLUMN_PREFIX}`, 'y');
const QUOTED_TABLE_PREFIX_REGEX = new RegExp(`^${TABLE_QUOTED_BOOK_REGEX}!${TABLE_OPTIONAL_UNIT_ID_REGEX}${TABLE_COLUMN_PREFIX}`, 'y');

// Section labels cannot span lines. The separator before the column can.
const TABLE_SECTION_REGEX = '\\[#[^\\]\\r\\n\\u2028\\u2029]+\\]';
const TITLED_COLUMN_REGEX = new RegExp(
    `\\[(?:${TABLE_SECTION_REGEX}[ \\t]*,[ \\t]*)?${TABLE_SECTION_REGEX}\\s*,\\s*${TABLE_CONTENT_REGEX}\\]$`,
    'y'
);
const TABLE_TITLE_SEPARATOR_REGEX = /\s*,\s*/y;
const LINE_BREAK_REGEX = /[\n\r\u2028\u2029]/;

export const REFERENCE_TABLE_MULTIPLE_COLUMN_REGEX = `^${TABLE_UNIT_QUALIFIER_REGEX}${TABLE_NAME_REGEX}(\\[${TABLE_MULTIPLE_COLUMN_REGEX}\\])?$|^${TABLE_UNIT_QUALIFIER_REGEX}${TABLE_NAME_REGEX}(\\[${TABLE_TITLE_REGEX}${TABLE_MULTIPLE_COLUMN_REGEX}\\])?$`; // =Table1[[#Title],[Column1]:[Column2]] | =Table1[[Column1]:[Column2]]

export const REFERENCE_TABLE_TITLE_ONLY_ANY_HASH_REGEX = `^${TABLE_UNIT_QUALIFIER_REGEX}${TABLE_NAME_REGEX}\\[\\s*#([^\\]]+)\\s*\\]$`; // =Table1[#All] | =Table1[#Data] | =Table1[#Headers] | =Table1[#Totals] | =Table1[#This Row]

export const REFERENCE_TABLE_ALL_COLUMN_REGEX_PRECOMPILING = new RegExp(REFERENCE_TABLE_ALL_COLUMN_REGEX);

export const REFERENCE_TABLE_MULTIPLE_COLUMN_REGEX_PRECOMPILING = new RegExp(REFERENCE_TABLE_MULTIPLE_COLUMN_REGEX);

export const REFERENCE_TABLE_TITLE_ONLY_ANY_HASH_REGEX_PRECOMPILING = new RegExp(REFERENCE_TABLE_TITLE_ONLY_ANY_HASH_REGEX);

export const SUPER_TABLE_COLUMN_REGEX = '\\[[^\\]]*?]';

export const SUPER_TABLE_COLUMN_REGEX_PRECOMPILING = new RegExp(SUPER_TABLE_COLUMN_REGEX, 'g');

export const ARRAY_VALUE_REGEX = '{.*?}';

export const ARRAY_VALUE_REGEX_PRECOMPILING = new RegExp(ARRAY_VALUE_REGEX, 'g');

export function regexTestSingeRange(token: string): boolean {
    REFERENCE_SINGLE_RANGE_REGEX_PRECOMPILING.lastIndex = 0;
    return REFERENCE_SINGLE_RANGE_REGEX_PRECOMPILING.test(token);
}

export function regexTestMultipleRange(token: string): boolean {
    REFERENCE_MULTIPLE_RANGE_REGEX_PRECOMPILING.lastIndex = 0;
    return REFERENCE_MULTIPLE_RANGE_REGEX_PRECOMPILING.test(token);
}

export function regexTestRow(token: string): boolean {
    REFERENCE_REGEX_ROW_PRECOMPILING.lastIndex = 0;
    return REFERENCE_REGEX_ROW_PRECOMPILING.test(token);
}

export function regexTestColumn(token: string): boolean {
    REFERENCE_REGEX_COLUMN_PRECOMPILING.lastIndex = 0;
    return REFERENCE_REGEX_COLUMN_PRECOMPILING.test(token);
}

export function regexTestSingleRow(token: string): boolean {
    REFERENCE_REGEX_SINGLE_ROW_PRECOMPILING.lastIndex = 0;
    return REFERENCE_REGEX_SINGLE_ROW_PRECOMPILING.test(token);
}

export function regexTestSingleColumn(token: string): boolean {
    REFERENCE_REGEX_SINGLE_COLUMN_PRECOMPILING.lastIndex = 0;
    return REFERENCE_REGEX_SINGLE_COLUMN_PRECOMPILING.test(token);
}

export function regexTestReferenceTableAllColumn(token: string): boolean {
    // Table names cannot end with a bracket, including when qualified by a workbook.
    if (token.endsWith(']')) {
        return false;
    }

    REFERENCE_TABLE_ALL_COLUMN_REGEX_PRECOMPILING.lastIndex = 0;
    return REFERENCE_TABLE_ALL_COLUMN_REGEX_PRECOMPILING.test(token);
}

function matchesTableColumnsWithHash(token: string, start: number): boolean {
    // Scan backwards so each closing bracket is considered once, even when column names contain brackets.
    // nextBlock is the nearest valid suffix, including the empty suffix after the last column.
    let nextBlock = token.length;
    let columnEnd = -1;
    let titledColumnEnd = -1;
    let titledColumnStart = -1;
    let titleEnd = -1;

    for (let i = token.length - 1; i >= start; i--) {
        const char = token[i];
        if (char === ']') {
            if (i + 1 === nextBlock) {
                columnEnd = i;
            }
            if (token[i + 1] === ']' && i + 2 === nextBlock) {
                titledColumnEnd = i;
            }

            // Keep the furthest title end on this line. A title needs at least one character after '#'.
            if (titleEnd === -1 && titledColumnStart !== -1) {
                TABLE_TITLE_SEPARATOR_REGEX.lastIndex = i + 1;
                if (TABLE_TITLE_SEPARATOR_REGEX.test(token) && TABLE_TITLE_SEPARATOR_REGEX.lastIndex === titledColumnStart) {
                    titleEnd = i;
                }
            }
        } else if (char === '#') {
            // A hash in a column name is only valid immediately before its closing bracket.
            if (columnEnd !== i + 1) {
                columnEnd = -1;
            }
            if (titledColumnEnd !== i + 1) {
                titledColumnEnd = -1;
            }
        } else if (char === '[') {
            if (titledColumnEnd !== -1) {
                titledColumnStart = i;
            }
            if (columnEnd !== -1 || (titleEnd > i + 3 && token.startsWith('[[#', i))) {
                nextBlock = i;
            }
        } else if (titleEnd !== -1 && LINE_BREAK_REGEX.test(char)) {
            titleEnd = -1;
        }
    }

    return nextBlock === start;
}

function matchesTableColumnReference(token: string, prefix: RegExp): boolean {
    prefix.lastIndex = 0;
    if (!prefix.test(token)) {
        return false;
    }

    // Brackets are valid column text. Only an interior hash can require more than one column part.
    const start = prefix.lastIndex - 1;
    const hash = token.indexOf('#', start + 1);
    if (hash === -1 || hash === token.length - 2) {
        return true;
    }

    // A section without a column (e.g. Table[#Data]) is handled by the title-only matcher.
    if (hash === start + 1 && token[hash + 1] !== ']') {
        return false;
    }

    if (hash === start + 2) {
        TITLED_COLUMN_REGEX.lastIndex = start;
        if (TITLED_COLUMN_REGEX.test(token)) {
            return true;
        }
    }

    return matchesTableColumnsWithHash(token, start);
}

export function regexTestReferenceTableSingleColumn(token: string): boolean {
    if (!token.endsWith(']')) {
        return false;
    }

    if (matchesTableColumnReference(token, LOCAL_TABLE_PREFIX_REGEX)) {
        return true;
    }

    if (!token.includes('!')) {
        return false;
    }

    // A leading apostrophe may belong to a table name or to a quoted workbook qualifier.
    return matchesTableColumnReference(token, QUALIFIED_TABLE_PREFIX_REGEX) ||
        (token.startsWith("'") && matchesTableColumnReference(token, QUOTED_TABLE_PREFIX_REGEX));
}

export function regexTestReferenceTableMultipleColumn(token: string): boolean {
    // A bare table may match here, but a bracketed multi-column range always has a colon.
    if (token.endsWith(']') && !token.includes(':')) {
        return false;
    }

    REFERENCE_TABLE_MULTIPLE_COLUMN_REGEX_PRECOMPILING.lastIndex = 0;
    return REFERENCE_TABLE_MULTIPLE_COLUMN_REGEX_PRECOMPILING.test(token);
}

export function regexTestReferenceTableTitleOnlyAnyHash(token: string): boolean {
    REFERENCE_TABLE_TITLE_ONLY_ANY_HASH_REGEX_PRECOMPILING.lastIndex = 0;
    return REFERENCE_TABLE_TITLE_ONLY_ANY_HASH_REGEX_PRECOMPILING.test(token);
}

export function regexTestArrayValue(token: string): boolean {
    ARRAY_VALUE_REGEX_PRECOMPILING.lastIndex = 0;
    return ARRAY_VALUE_REGEX_PRECOMPILING.test(token);
}

export function isReferenceString(refString: string) {
    return (
        regexTestSingeRange(refString) ||
        regexTestMultipleRange(refString) ||
        regexTestRow(refString) ||
        regexTestColumn(refString)
    );
}
