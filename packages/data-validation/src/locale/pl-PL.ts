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

import type enUS from './en-US';

const locale: typeof enUS = {
    'data-validation': {
        operators: {
            between: 'Między',
            greaterThan: 'Większe niż',
            greaterThanOrEqual: 'Większe lub równe',
            lessThan: 'Mniejsze niż',
            lessThanOrEqual: 'Mniejsze lub równe',
            equal: 'Równe',
            notEqual: 'Różne od',
            notBetween: 'Nie między',
        },
        ruleName: {
            between: '{2} jest między {0} a {1}',
            greaterThan: '{2} jest większe niż {0}',
            greaterThanOrEqual: '{2} jest większe lub równe {0}',
            lessThan: '{2} jest mniejsze niż {0}',
            lessThanOrEqual: '{2} jest mniejsze lub równe {0}',
            equal: '{2} jest równe {0}',
            notEqual: '{2} jest różne od {0}',
            notBetween: '{2} nie jest między {0} a {1}',
            legal: 'Jest prawidłowym {0}',
        },
        errorMsg: {
            between: 'Wartość musi być między {0} a {1}',
            greaterThan: 'Wartość musi być większa niż {0}',
            greaterThanOrEqual: 'Wartość musi być większa lub równa {0}',
            lessThan: 'Wartość musi być mniejsza niż {0}',
            lessThanOrEqual: 'Wartość musi być mniejsza lub równa {0}',
            equal: 'Wartość musi być równa {0}',
            notEqual: 'Wartość musi być różna od {0}',
            notBetween: 'Wartość nie może być między {0} a {1}',
            legal: 'Wartość musi być prawidłowym {0}',
        },
    },
};

export default locale;
