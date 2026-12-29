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
            between: 'ระหว่าง',
            greaterThan: 'มากกว่า',
            greaterThanOrEqual: 'มากกว่าหรือเท่ากับ',
            lessThan: 'น้อยกว่า',
            lessThanOrEqual: 'น้อยกว่าหรือเท่ากับ',
            equal: 'เท่ากับ',
            notEqual: 'ไม่เท่ากับ',
            notBetween: 'ไม่อยู่ระหว่าง',
        },
        ruleName: {
            between: '{2} อยู่ระหว่าง {0} และ {1}',
            greaterThan: '{2} มากกว่า {0}',
            greaterThanOrEqual: '{2} มากกว่าหรือเท่ากับ {0}',
            lessThan: '{2} น้อยกว่า {0}',
            lessThanOrEqual: '{2} น้อยกว่าหรือเท่ากับ {0}',
            equal: '{2} เท่ากับ {0}',
            notEqual: '{2} ไม่เท่ากับ {0}',
            notBetween: '{2} ไม่อยู่ระหว่าง {0} และ {1}',
            legal: 'เป็น{0}ที่ถูกต้อง',
        },
        errorMsg: {
            between: 'ค่าต้องอยู่ระหว่าง {0} และ {1}',
            greaterThan: 'ค่าต้องมากกว่า {0}',
            greaterThanOrEqual: 'ค่าต้องมากกว่าหรือเท่ากับ {0}',
            lessThan: 'ค่าต้องน้อยกว่า {0}',
            lessThanOrEqual: 'ค่าต้องน้อยกว่าหรือเท่ากับ {0}',
            equal: 'ค่าต้องเท่ากับ {0}',
            notEqual: 'ค่าต้องไม่เท่ากับ {0}',
            notBetween: 'ค่าต้องไม่อยู่ระหว่าง {0} และ {1}',
            legal: 'ค่าต้องเป็น{0}ที่ถูกต้อง',
        },
    },
};

export default locale;
