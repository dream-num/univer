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
            between: 'Zwischen',
            greaterThan: 'Größer als',
            greaterThanOrEqual: 'Größer als oder gleich',
            lessThan: 'Kleiner als',
            lessThanOrEqual: 'Kleiner als oder gleich',
            equal: 'Gleich',
            notEqual: 'Ungleich',
            notBetween: 'Nicht zwischen',
        },
        ruleName: {
            between: '{2} ist zwischen {0} und {1}',
            greaterThan: '{2} ist größer als {0}',
            greaterThanOrEqual: '{2} ist größer als oder gleich {0}',
            lessThan: '{2} ist kleiner als {0}',
            lessThanOrEqual: '{2} ist kleiner als oder gleich {0}',
            equal: '{2} ist gleich {0}',
            notEqual: '{2} ist ungleich {0}',
            notBetween: '{2} ist nicht zwischen {0} und {1}',
            legal: 'Ist ein gültiger {0}',
        },
        errorMsg: {
            between: 'Wert muss zwischen {0} und {1} liegen',
            greaterThan: 'Wert muss größer als {0} sein',
            greaterThanOrEqual: 'Wert muss größer als oder gleich {0} sein',
            lessThan: 'Wert muss kleiner als {0} sein',
            lessThanOrEqual: 'Wert muss kleiner als oder gleich {0} sein',
            equal: 'Wert muss gleich {0} sein',
            notEqual: 'Wert muss ungleich {0} sein',
            notBetween: 'Wert muss nicht zwischen {0} und {1} liegen',
            legal: 'Wert muss ein gültiger {0} sein',
        },
    },
};

export default locale;
