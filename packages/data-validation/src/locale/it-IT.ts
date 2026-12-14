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
            between: 'Tra',
            greaterThan: 'Maggiore di',
            greaterThanOrEqual: 'Maggiore o uguale a',
            lessThan: 'Minore di',
            lessThanOrEqual: 'Minore o uguale a',
            equal: 'Uguale a',
            notEqual: 'Diverso da',
            notBetween: 'Non tra',
        },
        ruleName: {
            between: '{2} è tra {0} e {1}',
            greaterThan: '{2} è maggiore di {0}',
            greaterThanOrEqual: '{2} è maggiore o uguale a {0}',
            lessThan: '{2} è minore di {0}',
            lessThanOrEqual: '{2} è minore o uguale a {0}',
            equal: '{2} è uguale a {0}',
            notEqual: '{2} è diverso da {0}',
            notBetween: '{2} non è tra {0} e {1}',
            legal: 'È un {0} valido',
        },
        errorMsg: {
            between: 'Il valore deve essere tra {0} e {1}',
            greaterThan: 'Il valore deve essere maggiore di {0}',
            greaterThanOrEqual: 'Il valore deve essere maggiore o uguale a {0}',
            lessThan: 'Il valore deve essere minore di {0}',
            lessThanOrEqual: 'Il valore deve essere minore o uguale a {0}',
            equal: 'Il valore deve essere uguale a {0}',
            notEqual: 'Il valore deve essere diverso da {0}',
            notBetween: 'Il valore non deve essere tra {0} e {1}',
            legal: 'Il valore deve essere un {0} valido',
        },
    },
};

export default locale;
