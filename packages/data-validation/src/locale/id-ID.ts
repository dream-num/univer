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
            between: 'Antara',
            greaterThan: 'Lebih besar dari',
            greaterThanOrEqual: 'Lebih besar dari atau sama dengan',
            lessThan: 'Lebih kecil dari',
            lessThanOrEqual: 'Lebih kecil dari atau sama dengan',
            equal: 'Sama dengan',
            notEqual: 'Tidak sama dengan',
            notBetween: 'Tidak antara',
        },
        ruleName: {
            between: '{2} di antara {0} dan {1}',
            greaterThan: '{2} lebih besar dari {0}',
            greaterThanOrEqual: '{2} lebih besar dari atau sama dengan {0}',
            lessThan: '{2} lebih kecil dari {0}',
            lessThanOrEqual: '{2} lebih kecil dari atau sama dengan {0}',
            equal: '{2} sama dengan {0}',
            notEqual: '{2} tidak sama dengan {0}',
            notBetween: '{2} tidak di antara {0} dan {1}',
            legal: 'Adalah {0} yang valid',
        },
        errorMsg: {
            between: 'Nilai harus di antara {0} dan {1}',
            greaterThan: 'Nilai harus lebih besar dari {0}',
            greaterThanOrEqual: 'Nilai harus lebih besar dari atau sama dengan {0}',
            lessThan: 'Nilai harus lebih kecil dari {0}',
            lessThanOrEqual: 'Nilai harus lebih kecil dari atau sama dengan {0}',
            equal: 'Nilai harus sama dengan {0}',
            notEqual: 'Nilai harus tidak sama dengan {0}',
            notBetween: 'Nilai harus tidak di antara {0} dan {1}',
            legal: 'Nilai harus merupakan {0} yang valid',
        },
    },
};

export default locale;
