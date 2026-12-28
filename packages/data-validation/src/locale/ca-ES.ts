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
            between: 'Entre',
            greaterThan: 'Més gran que',
            greaterThanOrEqual: 'Més gran o igual que',
            lessThan: 'Menys que',
            lessThanOrEqual: 'Menys o igual que',
            equal: 'Igual',
            notEqual: 'No igual',
            notBetween: 'No entre',
        },
        ruleName: {
            between: '{2} està entre {0} i {1}',
            greaterThan: '{2} és més gran que {0}',
            greaterThanOrEqual: '{2} és més gran o igual que {0}',
            lessThan: '{2} és menys que {0}',
            lessThanOrEqual: '{2} és menys o igual que {0}',
            equal: '{2} és igual a {0}',
            notEqual: '{2} no és igual a {0}',
            notBetween: '{2} no està entre {0} i {1}',
            legal: 'És un {0} legal',
        },
        errorMsg: {
            between: 'El valor ha d’estar entre {0} i {1}',
            greaterThan: 'El valor ha de ser més gran que {0}',
            greaterThanOrEqual: 'El valor ha de ser més gran o igual que {0}',
            lessThan: 'El valor ha de ser menys que {0}',
            lessThanOrEqual: 'El valor ha de ser menys o igual que {0}',
            equal: 'El valor ha de ser igual a {0}',
            notEqual: 'El valor no ha de ser igual a {0}',
            notBetween: 'El valor no ha d’estar entre {0} i {1}',
            legal: 'El valor ha de ser un {0} legal',
        },
    },
};

export default locale;
