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
    'data-validation': {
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
    },
};

export default locale;
