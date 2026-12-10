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
            between: '次の値の間',
            greaterThan: '次の値より大きい',
            greaterThanOrEqual: '次の値以上',
            lessThan: '次の値より小さい',
            lessThanOrEqual: '次の値以下',
            equal: '次の値に等しい',
            notEqual: '次の値に等しくない',
            notBetween: '次の値の間以外',
        },
        ruleName: {
            between: '{2}は{0} と {1} の間',
            greaterThan: '{2}は{0} より大きい',
            greaterThanOrEqual: '{2}は{0} 以上',
            lessThan: '{2}は{0} より小さい',
            lessThanOrEqual: '{2}は{0} 以下',
            equal: '{2}は{0} に等しい',
            notEqual: '{2}は{0} に等しくない',
            notBetween: '{2}は{0} と {1} の間以外',
            legal: '有効な {0} 形式',
        },
        errorMsg: {
            between: '値は {0} と {1} の間である必要があります',
            greaterThan: '値は {0} より大きい必要があります',
            greaterThanOrEqual: '値は {0} 以上である必要があります',
            lessThan: '値は {0} より小さい必要があります',
            lessThanOrEqual: '値は {0} 以下である必要があります',
            equal: '値は {0} に等しい必要があります',
            notEqual: '値は {0} に等しくない必要があります',
            notBetween: '値は {0} と {1} の間以外である必要があります',
            legal: '値は有効な {0} 形式である必要があります',
        },
    },
};

export default locale;
