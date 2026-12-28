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
            between: 'بين',
            greaterThan: 'أكبر من',
            greaterThanOrEqual: 'أكبر من أو يساوي',
            lessThan: 'أقل من',
            lessThanOrEqual: 'أقل من أو يساوي',
            equal: 'يساوي',
            notEqual: 'لا يساوي',
            notBetween: 'ليس بين',
        },
        ruleName: {
            between: '{2} بين {0} و{1}',
            greaterThan: '{2} أكبر من {0}',
            greaterThanOrEqual: '{2} أكبر من أو يساوي {0}',
            lessThan: '{2} أقل من {0}',
            lessThanOrEqual: '{2} أقل من أو يساوي {0}',
            equal: '{2} يساوي {0}',
            notEqual: '{2} لا يساوي {0}',
            notBetween: '{2} ليس بين {0} و{1}',
            legal: 'نوع قانوني {0}',
        },
        errorMsg: {
            between: 'يجب أن تكون القيمة بين {0} و{1}',
            greaterThan: 'يجب أن تكون القيمة أكبر من {0}',
            greaterThanOrEqual: 'يجب أن تكون القيمة أكبر من أو تساوي {0}',
            lessThan: 'يجب أن تكون القيمة أقل من {0}',
            lessThanOrEqual: 'يجب أن تكون القيمة أقل من أو تساوي {0}',
            equal: 'يجب أن تكون القيمة تساوي {0}',
            notEqual: 'يجب ألا تكون القيمة تساوي {0}',
            notBetween: 'يجب ألا تكون القيمة بين {0} و{1}',
            legal: 'يجب أن تكون القيمة من نوع قانوني {0}',
        },
    },
};

export default locale;
