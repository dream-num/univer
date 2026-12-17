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

const locale = {
    'sheets-data-validation': {
        operators: {
            between: 'Between',
            greaterThan: 'Greater than',
            greaterThanOrEqual: 'Greater than or equal',
            lessThan: 'Less than',
            lessThanOrEqual: 'Less than or equal',
            equal: 'Equal',
            notEqual: 'Not equal',
            notBetween: 'Not between',
        },
        ruleName: {
            between: '{2} is between {0} and {1}',
            greaterThan: '{2} is greater than {0}',
            greaterThanOrEqual: '{2} is greater than or equal to {0}',
            lessThan: '{2} is less than {0}',
            lessThanOrEqual: '{2} is less than or equal to {0}',
            equal: '{2} is equal to {0}',
            notEqual: '{2} is not equal to {0}',
            notBetween: '{2} is not between {0} and {1}',
            legal: 'Is a legal {0}',
        },
        errorMsg: {
            between: 'Value must be between {0} and {1}',
            greaterThan: 'Value must be greater than {0}',
            greaterThanOrEqual: 'Value must be greater than or equal to {0}',
            lessThan: 'Value must be less than {0}',
            lessThanOrEqual: 'Value must be less than or equal to {0}',
            equal: 'Value must be equal to {0}',
            notEqual: 'Value must be not equal to {0}',
            notBetween: 'Value must be not between {0} and {1}',
            legal: 'Value must be a legal {0}',
        },
        date: {
            operators: {
                between: 'Between',
                greaterThan: 'After',
                greaterThanOrEqual: 'On or after',
                lessThan: 'Before',
                lessThanOrEqual: 'On or before',
                equal: 'Equal',
                notEqual: 'Not equal',
                notBetween: 'Not between',
            },
            ruleName: {
                between: '{2} is between {0} and {1}',
                greaterThan: '{2} is after {0}',
                greaterThanOrEqual: '{2} is on or after {0}',
                lessThan: '{2} is before {0}',
                lessThanOrEqual: '{2} is on or before {0}',
                equal: '{2} is {0}',
                notEqual: '{2} is not {0}',
                notBetween: '{2} is not between {0} and {1}',
                legal: 'is a legal date',
            },
            errorMsg: {
                between: 'Value must be a legal date and between {0} and {1}',
                greaterThan: 'Value must be a legal date and after {0}',
                greaterThanOrEqual: 'Value must be a legal date and on or after {0}',
                lessThan: 'Value must be a legal date and before {0}',
                lessThanOrEqual: 'Value must be a legal date and on or before {0}',
                equal: 'Value must be a legal date and {0}',
                notEqual: 'Value must be a legal date and not {0}',
                notBetween: 'Value must be a legal date and not between {0} and {1}',
                legal: 'Value must be a legal date',
            },
            title: 'Date',
        },
        time: {
            title: 'Time',
        },
        textLength: {
            errorMsg: {
                between: 'Text length must be between {0} and {1}',
                greaterThan: 'Text length must be greater than {0}',
                greaterThanOrEqual: 'Text length must be greater than or equal to {0}',
                lessThan: 'Text length must be less than {0}',
                lessThanOrEqual: 'Text length must be less than or equal to {0}',
                equal: 'Text length must be {0}',
                notEqual: 'Text length must be not {0}',
                notBetween: 'Text length must be not between {0} and {1}',
            },
            title: 'Text length',
        },
        custom: {
            ruleName: 'Custom formula is {0}',
            title: 'Custom formula',
            error: 'This cell\'s contents violate its validation rule',
        },
        validFail: {
            value: 'Please input a value',
            number: 'Please input number or formula',
            formula: 'Please input formula',
            date: 'Please input date or formula',
            time: 'Enter a time or a formula',
            list: 'Please input options',
            listInvalid: 'The list source must be a delimited list or a reference to a single row or column',
            checkboxEqual: 'Enter different values for ticked and unticked cell contents.',
            listIntersects: 'The selected range cannot intersect with the scope of the rules',
            primitive: 'Formulas are not permitted for custom ticked and unticked values.',
        },
        any: {
            title: 'Any value',
            error: 'The content of this cell violates the validation rule',
        },
        list: {
            title: 'Dropdown',
            name: 'Value contains one from range',
            error: 'Input must fall within specified range',
        },
        listMultiple: {
            title: 'Dropdown-Multiple',
        },
        decimal: {
            title: 'Number',
        },
        whole: {
            title: 'Integer',
        },
        checkbox: {
            title: 'Checkbox',
            error: 'This cell\'s contents violate its validation rule',
        },
        permission: {
            dialog: {
                setStyleErr: 'The range is protected, and you do not have permission to set styles. To set styles, please contact the creator.',
            },
        },
    },
};

export default locale;
