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
            between: 'Между',
            greaterThan: 'Больше чем',
            greaterThanOrEqual: 'Больше или равно',
            lessThan: 'Меньше чем',
            lessThanOrEqual: 'Меньше или равно',
            equal: 'Равно',
            notEqual: 'Не равно',
            notBetween: 'Не между',
        },
        ruleName: {
            between: '{2} между {0} и {1}',
            greaterThan: '{2} больше чем {0}',
            greaterThanOrEqual: '{2} больше или равно {0}',
            lessThan: '{2} меньше чем {0}',
            lessThanOrEqual: '{2} меньше или равно {0}',
            equal: '{2} равно {0}',
            notEqual: '{2} не равно {0}',
            notBetween: '{2} не между {0} и {1}',
            legal: 'является допустимым {0}',
        },
        errorMsg: {
            between: 'Значение должно быть между {0} и {1}',
            greaterThan: 'Значение должно быть больше {0}',
            greaterThanOrEqual: 'Значение должно быть больше или равно {0}',
            lessThan: 'Значение должно быть меньше {0}',
            lessThanOrEqual: 'Значение должно быть меньше или равно {0}',
            equal: 'Значение должно быть равно {0}',
            notEqual: 'Значение должно быть не равно {0}',
            notBetween: 'Значение должно быть не между {0} и {1}',
            legal: 'Значение должно быть допустимым {0}',
        },
    },
};

export default locale;
