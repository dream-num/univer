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
    'sheets-data-validation': {
        operators: {
            between: 'Между',
            greaterThan: 'Больше чем',
            greaterThanOrEqual: 'Больше или равно',
            lessThan: 'Меньше чем',
            lessThanOrEqual: 'Меньше или равно',
            equal: 'Равно',
            notEqual: 'Не равно',
            notBetween: 'Не между',
        },
        ruleName: {
            between: '{2} между {0} и {1}',
            greaterThan: '{2} больше чем {0}',
            greaterThanOrEqual: '{2} больше или равно {0}',
            lessThan: '{2} меньше чем {0}',
            lessThanOrEqual: '{2} меньше или равно {0}',
            equal: '{2} равно {0}',
            notEqual: '{2} не равно {0}',
            notBetween: '{2} не между {0} и {1}',
            legal: 'является допустимым {0}',
        },
        errorMsg: {
            between: 'Значение должно быть между {0} и {1}',
            greaterThan: 'Значение должно быть больше {0}',
            greaterThanOrEqual: 'Значение должно быть больше или равно {0}',
            lessThan: 'Значение должно быть меньше {0}',
            lessThanOrEqual: 'Значение должно быть меньше или равно {0}',
            equal: 'Значение должно быть равно {0}',
            notEqual: 'Значение должно быть не равно {0}',
            notBetween: 'Значение должно быть не между {0} и {1}',
            legal: 'Значение должно быть допустимым {0}',
        },
        date: {
            operators: {
                between: 'Между',
                greaterThan: 'После',
                greaterThanOrEqual: 'В или после',
                lessThan: 'До',
                lessThanOrEqual: 'В или до',
                equal: 'Равно',
                notEqual: 'Не равно',
                notBetween: 'Не между',
            },
            ruleName: {
                between: '{2} между {0} и {1}',
                greaterThan: '{2} после {0}',
                greaterThanOrEqual: '{2} в или после {0}',
                lessThan: '{2} до {0}',
                lessThanOrEqual: '{2} в или до {0}',
                equal: '{2} равно {0}',
                notEqual: '{2} не равно {0}',
                notBetween: '{2} не между {0} и {1}',
                legal: 'является допустимой датой',
            },
            errorMsg: {
                between: 'Значение должно быть между {0} и {1}',
                greaterThan: 'Значение должно быть после {0}',
                greaterThanOrEqual: 'Значение должно быть в или после {0}',
                lessThan: 'Значение должно быть до {0}',
                lessThanOrEqual: 'Значение должно быть в или до {0}',
                equal: 'Значение должно быть {0}',
                notEqual: 'Значение должно быть не {0}',
                notBetween: 'Значение должно быть не между {0} и {1}',
                legal: 'Значение должно быть допустимой датой',
            },
            title: 'Дата',
        },
        time: {
            title: 'Время',
        },
        textLength: {
            errorMsg: {
                between: 'Длина текста должна быть между {0} и {1}',
                greaterThan: 'Длина текста должна быть больше {0}',
                greaterThanOrEqual: 'Длина текста должна быть больше или равна {0}',
                lessThan: 'Длина текста должна быть меньше {0}',
                lessThanOrEqual: 'Длина текста должна быть меньше или равна {0}',
                equal: 'Длина текста должна быть равна {0}',
                notEqual: 'Длина текста должна быть не равна {0}',
                notBetween: 'Длина текста должна быть не между {0} и {1}',
            },
            title: 'Длина текста',
        },
        custom: {
            ruleName: 'Пользовательская формула {0}',
            title: 'Пользовательская формула',
            error: 'Содержимое этой ячейки нарушает правило проверки',
        },
        validFail: {
            value: 'Пожалуйста, введите значение',
            number: 'Пожалуйста, введите число или формулу',
            formula: 'Пожалуйста, введите формулу',
            date: 'Пожалуйста, введите дату или формулу',
            time: 'Введите время или формулу',
            list: 'Пожалуйста, введите параметры',
            listInvalid: 'Источник списка должен быть разделенным списком или ссылкой на одну строку или столбец',
            checkboxEqual: 'Для выбранных и не выбранных ячеек введите разные значения',
            listIntersects: 'Выбранный диапазон не может пересекаться с диапазоном правила.',
            primitive: 'Формулы не разрешены для пользовательских отмеченных и неотмеченных значений.',
        },
        any: {
            title: 'Любое значение',
            error: 'Содержимое этой ячейки нарушает правило проверки',
        },
        list: {
            title: 'Выпадающий список',
            name: 'Значение содержит одно из диапазона',
            error: 'Ввод должен соответствовать указанному диапазону',
        },
        listMultiple: {
            title: 'Выпадающий список - Множественный',
        },
        decimal: {
            title: 'Число',
        },
        whole: {
            title: 'Целое число',
        },
        checkbox: {
            title: 'Флажок',
            error: 'Содержимое этой ячейки нарушает правило проверки',
        },
        permission: {
            dialog: {
                setStyleErr: 'Диапазон защищен, и у вас нет разрешения на установку стилей. Для установки стилей свяжитесь с создателем.',
            },
        },
    },
};

export default locale;
