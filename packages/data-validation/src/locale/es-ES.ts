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
            greaterThan: 'Mayor que',
            greaterThanOrEqual: 'Mayor o igual que',
            lessThan: 'Menor que',
            lessThanOrEqual: 'Menor o igual que',
            equal: 'Igual',
            notEqual: 'No igual',
            notBetween: 'No entre',
        },
        ruleName: {
            between: '{2} está entre {0} y {1}',
            greaterThan: '{2} es mayor que {0}',
            greaterThanOrEqual: '{2} es mayor o igual que {0}',
            lessThan: '{2} es menor que {0}',
            lessThanOrEqual: '{2} es menor o igual que {0}',
            equal: '{2} es igual a {0}',
            notEqual: '{2} no es igual a {0}',
            notBetween: '{2} no está entre {0} y {1}',
            legal: 'Es un {0} válido',
        },
        errorMsg: {
            between: 'El valor debe estar entre {0} y {1}',
            greaterThan: 'El valor debe ser mayor que {0}',
            greaterThanOrEqual: 'El valor debe ser mayor o igual que {0}',
            lessThan: 'El valor debe ser menor que {0}',
            lessThanOrEqual: 'El valor debe ser menor o igual que {0}',
            equal: 'El valor debe ser igual a {0}',
            notEqual: 'El valor no debe ser igual a {0}',
            notBetween: 'El valor no debe estar entre {0} y {1}',
            legal: 'El valor debe ser un {0} válido',
        },
    },
};

export default locale;
