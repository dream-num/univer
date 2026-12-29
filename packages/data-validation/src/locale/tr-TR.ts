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
            between: 'Arasında',
            greaterThan: 'Büyüktür',
            greaterThanOrEqual: 'Büyük veya eşit',
            lessThan: 'Küçüktür',
            lessThanOrEqual: 'Küçük veya eşit',
            equal: 'Eşittir',
            notEqual: 'Eşit değil',
            notBetween: 'Arasında değil',
        },
        ruleName: {
            between: '{2} değeri {0} ile {1} arasında',
            greaterThan: '{2} değeri {0} değerinden büyük',
            greaterThanOrEqual: '{2} değeri {0} değerinden büyük veya eşit',
            lessThan: '{2} değeri {0} değerinden küçük',
            lessThanOrEqual: '{2} değeri {0} değerinden küçük veya eşit',
            equal: '{2} değeri {0} değerine eşit',
            notEqual: '{2} değeri {0} değerine eşit değil',
            notBetween: '{2} değeri {0} ile {1} arasında değil',
            legal: 'Geçerli bir {0}',
        },
        errorMsg: {
            between: 'Değer {0} ile {1} arasında olmalıdır',
            greaterThan: 'Değer {0} değerinden büyük olmalıdır',
            greaterThanOrEqual: 'Değer {0} değerinden büyük veya eşit olmalıdır',
            lessThan: 'Değer {0} değerinden küçük olmalıdır',
            lessThanOrEqual: 'Değer {0} değerinden küçük veya eşit olmalıdır',
            equal: 'Değer {0} değerine eşit olmalıdır',
            notEqual: 'Değer {0} değerine eşit olmamalıdır',
            notBetween: 'Değer {0} ile {1} arasında olmamalıdır',
            legal: 'Değer geçerli bir {0} olmalıdır',
        },
    },
};

export default locale;
