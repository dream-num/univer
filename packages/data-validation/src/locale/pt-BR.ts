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
            greaterThan: 'Maior que',
            greaterThanOrEqual: 'Maior ou igual',
            lessThan: 'Menor que',
            lessThanOrEqual: 'Menor ou igual',
            equal: 'Igual',
            notEqual: 'Diferente',
            notBetween: 'Não está entre',
        },
        ruleName: {
            between: '{2} está entre {0} e {1}',
            greaterThan: '{2} é maior que {0}',
            greaterThanOrEqual: '{2} é maior ou igual a {0}',
            lessThan: '{2} é menor que {0}',
            lessThanOrEqual: '{2} é menor ou igual a {0}',
            equal: '{2} é igual a {0}',
            notEqual: '{2} é diferente de {0}',
            notBetween: '{2} não está entre {0} e {1}',
            legal: 'É um {0} válido',
        },
        errorMsg: {
            between: 'O valor deve estar entre {0} e {1}',
            greaterThan: 'O valor deve ser maior que {0}',
            greaterThanOrEqual: 'O valor deve ser maior ou igual a {0}',
            lessThan: 'O valor deve ser menor que {0}',
            lessThanOrEqual: 'O valor deve ser menor ou igual a {0}',
            equal: 'O valor deve ser igual a {0}',
            notEqual: 'O valor deve ser diferente de {0}',
            notBetween: 'O valor não deve estar entre {0} e {1}',
            legal: 'O valor deve ser um {0} válido',
        },
    },
};

export default locale;
