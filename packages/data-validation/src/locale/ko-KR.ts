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
            between: '사이',
            greaterThan: '초과',
            greaterThanOrEqual: '이상',
            lessThan: '미만',
            lessThanOrEqual: '이하',
            equal: '같음',
            notEqual: '같지 않음',
            notBetween: '사이가 아님',
        },
        ruleName: {
            between: '{2}: {0}와 {1} 사이',
            greaterThan: '{2}: {0} 초과',
            greaterThanOrEqual: '{2}: {0} 이상',
            lessThan: '{2}: {0} 미만',
            lessThanOrEqual: '{2}: {0} 이하',
            equal: '{2}: {0}와 같음',
            notEqual: '{2}: {0}와 다름',
            notBetween: '{2}: {0}와 {1} 사이 아님',
            legal: '유효한 {0} 형식',
        },
        errorMsg: {
            between: '값은 {0}와 {1} 사이여야 합니다',
            greaterThan: '값은 {0} 초과여야 합니다',
            greaterThanOrEqual: '값은 {0} 이상이어야 합니다',
            lessThan: '값은 {0} 미만이어야 합니다',
            lessThanOrEqual: '값은 {0} 이하이어야 합니다',
            equal: '값은 {0}와 같아야 합니다',
            notEqual: '값은 {0}와 달라야 합니다',
            notBetween: '값은 {0}와 {1} 사이가 아니어야 합니다',
            legal: '값은 유효한 {0} 형식이어야 합니다',
        },
    },
};

export default locale;
