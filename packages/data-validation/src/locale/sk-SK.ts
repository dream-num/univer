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
            between: 'Medzi',
            greaterThan: 'Väčšie ako',
            greaterThanOrEqual: 'Väčšie alebo rovné',
            lessThan: 'Menšie ako',
            lessThanOrEqual: 'Menšie alebo rovné',
            equal: 'Rovné',
            notEqual: 'Nerovné',
            notBetween: 'Nie medzi',
        },
        ruleName: {
            between: '{2} je medzi {0} a {1}',
            greaterThan: '{2} je väčšie ako {0}',
            greaterThanOrEqual: '{2} je väčšie alebo rovné {0}',
            lessThan: '{2} je menšie ako {0}',
            lessThanOrEqual: '{2} je menšie alebo rovné {0}',
            equal: '{2} je rovné {0}',
            notEqual: '{2} nie je rovné {0}',
            notBetween: '{2} nie je medzi {0} a {1}',
            legal: 'Je platný {0}',
        },
        errorMsg: {
            between: 'Hodnota musí byť medzi {0} a {1}',
            greaterThan: 'Hodnota musí byť väčšia ako {0}',
            greaterThanOrEqual: 'Hodnota musí byť väčšia alebo rovná {0}',
            lessThan: 'Hodnota musí byť menšia ako {0}',
            lessThanOrEqual: 'Hodnota musí byť menšia alebo rovná {0}',
            equal: 'Hodnota musí byť rovná {0}',
            notEqual: 'Hodnota nesmie byť rovná {0}',
            notBetween: 'Hodnota nesmie byť medzi {0} a {1}',
            legal: 'Hodnota musí byť platný {0}',
        },
    },
};

export default locale;
