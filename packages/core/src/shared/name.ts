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

const INVALID_SHEET_NAME_CHARS_REGEX = /[:\\\/\?\*\[\]]/;
const INVALID_CUSTOM_NAME_CHARS_REGEX = /[ :\\\/\?\*\[\]]/;
const VALID_CUSTOM_NAME_START_REGEX = /^[\p{L}_]/u;
const A1_REFERENCE_REGEX = /^\$?[A-Za-z]{1,3}\$?[0-9]+$/;
const R1C1_REFERENCE_REGEX = /^[rR]\d+[cC]\d+$/;
const PURE_NUMERIC_REGEX = /^\d+$/;

/**
 * The name you entered for the worksheet or chart is invalid. Please ensure:

    The name is no more than 31 characters.
    The first and last characters cannot be '
    The name does not contain any of the following characters: : \ / ? * [ or ].
    The name is not empty.
 * @param name
 * @returns {boolean} Returns true if the name is valid, false otherwise.
 */
export function nameCharacterCheck(name: string) {
    return !(
        name.length === 0
        || name.length > 31
        || name.startsWith("'")
        || name.endsWith("'")
        || INVALID_SHEET_NAME_CHARS_REGEX.test(name)
    );
}

/**
 * Checks if the custom table name or custom name is valid based on the following criteria:
 * - The name cannot conflict with existing sheet names.
 * - The name cannot be empty.
 * - The name must start with a letter or underscore or a unicode letter (e.g., Chinese).
 * - The name cannot be a simple A1-style reference (e.g., A1, $A$1, AB123).
 * - The name cannot be an R1C1-style reference (e.g., R1C1).
 * - The name cannot be purely numeric.
 * - The name cannot exceed 255 characters in length.
 * The name cannot contain spaces or invalid characters (e.g., :, \, /, ?, *, [, ]).
 * @param name The name need to check
 * @param sheetNameSet The set of existing sheet names to check against
 * @returns {boolean} Returns true if the name is valid, false otherwise.
 */
export function customNameCharacterCheck(name: string, sheetNameSet: Set<string>): boolean {
    return !(
        !name
        || name.length > 255
        || sheetNameSet.has(name)
        || INVALID_CUSTOM_NAME_CHARS_REGEX.test(name)
        || !VALID_CUSTOM_NAME_START_REGEX.test(name)
        || A1_REFERENCE_REGEX.test(name)
        || R1C1_REFERENCE_REGEX.test(name)
        || PURE_NUMERIC_REGEX.test(name)
    );
}
