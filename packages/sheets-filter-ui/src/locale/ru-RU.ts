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
    'sheets-filter-ui': {
        toolbar: {
            'smart-toggle-filter-tooltip': 'Переключить фильтр',
            'clear-filter-criteria': 'Очистить условия фильтра',
            're-calc-filter-conditions': 'Пересчитать условия фильтра',
        },
        shortcut: {
            'smart-toggle-filter': 'Переключить фильтр',
        },
        permission: {
            filterErr: 'Диапазон защищён, и у вас нет прав на фильтрацию. Чтобы отфильтровать, обратитесь к создателю.',
        },
        panel: {
            'clear-filter': 'Очистить фильтр',
            cancel: 'Отмена',
            confirm: 'Подтвердить',
            mobile: {
                resize: 'Изменить размер панели фильтра',
                back: 'Назад',
                column: 'Столбец {0}',
                'previous-column': 'Предыдущий столбец',
                'next-column': 'Следующий столбец',
            },
            'by-values': 'По значениям',
            'by-colors': 'По цветам',
            'filter-by-cell-fill-color': 'Фильтр по цвету заливки ячейки',
            'filter-by-cell-text-color': 'Фильтр по цвету текста ячейки',
            'filter-by-color-none': 'Этот столбец содержит только один цвет',
            'by-conditions': 'По условиям',
            'filter-only': 'Только фильтр',
            'search-placeholder': 'Используйте пробел для разделения ключевых слов',
            'select-all': 'Выбрать все',
            'clear-selection': 'Снять выделение',
            'selection-count': 'Выбрано {0} из {1}',
            'date-hour': 'Час {0}',
            'date-minute': 'Минута {0}',
            'date-second': 'Секунда {0}',
            'unsupported-calendar': 'Условия этого календаря сохранены, но недоступны для изменения. Очистите фильтр и выберите заново.',
            'search-replace-description': 'Замена изменяет все выбранные значения столбца. Добавление сохраняет остальные.',
            'replace-search-selection': 'Заменить выбранными результатами',
            'append-search-selection': 'Добавить выбранные результаты',
            'input-values-placeholder': 'Введите значения',
            and: 'И',
            or: 'ИЛИ',
            empty: '(пусто)',
            '?': 'Используйте “?” для обозначения одного символа.',
            '*': 'Используйте “*” для обозначения нескольких символов.',
        },
        conditions: {
            none: 'Нет',
            empty: 'Пусто',
            'not-empty': 'Не пусто',
            'text-contains': 'Содержит текст',
            'does-not-contain': 'Не содержит текст',
            'starts-with': 'Начинается с',
            'ends-with': 'Заканчивается на',
            equals: 'Равно',
            'greater-than': 'Больше чем',
            'greater-than-or-equal': 'Больше или равно',
            'less-than': 'Меньше чем',
            'less-than-or-equal': 'Меньше или равно',
            equal: 'Равно',
            'not-equal': 'Не равно',
            between: 'Между',
            'not-between': 'Не между',
            custom: 'Пользовательский',
        },
        date: {
            1: 'Январь',
            2: 'Февраль',
            3: 'Март',
            4: 'Апрель',
            5: 'Май',
            6: 'Июнь',
            7: 'Июль',
            8: 'Август',
            9: 'Сентябрь',
            10: 'Октябрь',
            11: 'Ноябрь',
            12: 'Декабрь',
        },
        sync: {
            title: 'Фильтр виден всем',
            statusTips: {
                on: 'После включения все сотрудники увидят результаты фильтрации',
                off: 'После отключения только вы увидите результаты фильтрации',
            },
            switchTips: {
                on: 'Функция "Фильтр виден всем" включена, все сотрудники увидят результаты фильтрации',
                off: 'Функция "Фильтр виден всем" отключена, только вы увидите результаты фильтрации',
            },
        },
    },
};

export default locale;
