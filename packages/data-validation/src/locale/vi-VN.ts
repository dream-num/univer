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
            between: 'Giữa',
            greaterThan: 'Lớn hơn',
            greaterThanOrEqual: 'Lớn hơn hoặc bằng',
            lessThan: 'Nhỏ hơn',
            lessThanOrEqual: 'Nhỏ hơn hoặc bằng',
            equal: 'Bằng',
            notEqual: 'Không bằng',
            notBetween: 'Không nằm giữa',
        },
        ruleName: {
            between: '{2} giữa {0} và {1}',
            greaterThan: '{2} lớn hơn {0}',
            greaterThanOrEqual: '{2} lớn hơn hoặc bằng {0}',
            lessThan: '{2} nhỏ hơn {0}',
            lessThanOrEqual: '{2} nhỏ hơn hoặc bằng {0}',
            equal: '{2} bằng {0}',
            notEqual: '{2} không bằng {0}',
            notBetween: '{2} không nằm giữa {0} và {1}',
            legal: 'là một {0} hợp lệ',
        },
        errorMsg: {
            between: 'Giá trị phải nằm giữa {0} và {1}',
            greaterThan: 'Giá trị phải lớn hơn {0}',
            greaterThanOrEqual: 'Giá trị phải lớn hơn hoặc bằng {0}',
            lessThan: 'Giá trị phải nhỏ hơn {0}',
            lessThanOrEqual: 'Giá trị phải nhỏ hơn hoặc bằng {0}',
            equal: 'Giá trị phải bằng {0}',
            notEqual: 'Giá trị phải không bằng {0}',
            notBetween: 'Giá trị phải không nằm giữa {0} và {1}',
            legal: 'Giá trị phải là một {0} hợp lệ',
        },
    },
};

export default locale;
