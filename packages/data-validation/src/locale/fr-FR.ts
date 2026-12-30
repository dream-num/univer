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
            greaterThan: 'Supérieur à',
            greaterThanOrEqual: 'Supérieur ou égal à',
            lessThan: 'Inférieur à',
            lessThanOrEqual: 'Inférieur ou égal à',
            equal: 'Égal à',
            notEqual: 'Différent de',
            notBetween: 'Pas entre',
        },
        ruleName: {
            between: '{2} est entre {0} et {1}',
            greaterThan: '{2} est supérieur à {0}',
            greaterThanOrEqual: '{2} est supérieur ou égal à {0}',
            lessThan: '{2} est inférieur à {0}',
            lessThanOrEqual: '{2} est inférieur ou égal à {0}',
            equal: '{2} est égal à {0}',
            notEqual: '{2} est différent de {0}',
            notBetween: '{2} n\'est pas entre {0} et {1}',
            legal: 'est un {0} valide',
        },
        errorMsg: {
            between: 'La valeur doit être entre {0} et {1}',
            greaterThan: 'La valeur doit être supérieure à {0}',
            greaterThanOrEqual: 'La valeur doit être supérieure ou égale à {0}',
            lessThan: 'La valeur doit être inférieure à {0}',
            lessThanOrEqual: 'La valeur doit être inférieure ou égale à {0}',
            equal: 'La valeur doit être égale à {0}',
            notEqual: 'La valeur doit être différente de {0}',
            notBetween: 'La valeur ne doit pas être entre {0} et {1}',
            legal: 'La valeur doit être un {0} valide',
        },
    },
};

export default locale;
