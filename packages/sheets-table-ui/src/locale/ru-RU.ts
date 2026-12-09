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
    'sheets-table-ui': {
        defaultStyleNumber: 'Стандартный стиль {0}',
        customStyleNumber: 'Пользовательский стиль {0}',
        removeCustomStyle: 'Удалить пользовательский стиль {0}',
        calculatedColumn: 'Вычисляемый столбец',
        columnFormula: 'Формула',
        columnFormulaHint: 'Сразу заменяет {0} ячеек данных без заголовка и итогов. Остановка сохраняет текущие ячейки. Действие можно отменить.',
        applyColumnFormula: 'Применить ко всему столбцу',
        stopColumnFormula: 'Остановить автозаполнение',
        columnFormulaApplied: 'Настройка применена',
        settings: 'Настройки таблицы',
        showFilterButtons: 'Показывать кнопки фильтра',
        columnFilterButtons: 'Кнопки фильтра столбцов',
        filterButtonsHint: 'При скрытии кнопок сохраняются текущие условия фильтрации.',
        settingsError: 'Не удалось сохранить. Возможно, таблица изменилась. Откройте настройки заново.',
        title: 'Таблица',
        selectRange: 'Выбрать диапазон таблицы',
        rename: 'Переименовать таблицу',
        renamePlaceholder: 'Введите имя таблицы',
        updateRange: 'Обновить диапазон таблицы',
        tableRangeWithMergeError: 'Диапазон таблицы не может перекрываться с объединенными ячейками',
        tableRangeWithOtherTableError: 'Диапазон таблицы не может перекрываться с другими таблицами',
        tableRangeSingleRowError: 'Диапазон таблицы не может быть одной строкой',
        updateError: 'Невозможно установить диапазон таблицы в область, которая не перекрывается с исходной и не находится в той же строке',
        tableStyle: 'Стиль таблицы',
        defaultStyle: 'Стиль по умолчанию',
        customStyle: 'Пользовательский стиль',
        customTooMore: 'Количество пользовательских тем превышает максимальный лимит, пожалуйста, удалите некоторые ненужные темы и добавьте снова',
        setTheme: 'Установить тему таблицы',
        removeTable: 'Удалить таблицу',
        cancel: 'Отмена',
        confirm: 'Подтвердить',
        header: 'Заголовок',
        footer: 'Нижний колонтитул',
        firstLine: 'Первая строка',
        secondLine: 'Вторая строка',
        tableNameError: 'Имя таблицы не может содержать пробелы, не может начинаться с цифры и не может совпадать с именем существующей таблицы',
        columnMenu: {
            'insert-left': 'Вставить 1 столбец слева',
            'insert-right': 'Вставить 1 столбец справа',
            delete: 'Удалить столбец таблицы',
        },

        sort: {
            'sort-asc': 'По возрастанию',
            'sort-desc': 'По убыванию',
        },

        insert: {
            main: 'Вставить таблицу',
            row: 'Вставить строку таблицы',
            col: 'Вставить столбец таблицы',
        },

        remove: {
            main: 'Удалить таблицу',
            row: 'Удалить строку таблицы',
            col: 'Удалить столбец таблицы',
        },

        condition: {
            string: 'Текст',
            number: 'Число',
            date: 'Дата',

            empty: '(Пусто)',

        },
        string: {
            compare: {
                equal: 'Равно',
                notEqual: 'Не равно',
                contains: 'Содержит',
                notContains: 'Не содержит',
                startsWith: 'Начинается с',
                endsWith: 'Заканчивается на',
            },
        },
        number: {
            compare: {
                equal: 'Равно',
                notEqual: 'Не равно',
                greaterThan: 'Больше',
                greaterThanOrEqual: 'Больше или равно',
                lessThan: 'Меньше',
                lessThanOrEqual: 'Меньше или равно',
                between: 'Между',
                notBetween: 'Не между',
                above: 'Больше',
                below: 'Меньше',
                topN: 'Топ {0}',
            },
        },
        date: {
            compare: {
                equal: 'Равно',
                notEqual: 'Не равно',
                after: 'После',
                afterOrEqual: 'После или равно',
                before: 'До',
                beforeOrEqual: 'До или равно',
                between: 'Между',
                notBetween: 'Не между',
                today: 'Сегодня',
                yesterday: 'Вчера',
                tomorrow: 'Завтра',
                thisWeek: 'На этой неделе',
                lastWeek: 'На прошлой неделе',
                nextWeek: 'На следующей неделе',
                thisMonth: 'В этом месяце',
                lastMonth: 'В прошлом месяце',
                nextMonth: 'В следующем месяце',
                thisQuarter: 'В этом квартале',
                lastQuarter: 'В прошлом квартале',
                nextQuarter: 'В следующем квартале',
                thisYear: 'В этом году',
                nextYear: 'В следующем году',
                lastYear: 'В прошлом году',
                quarter: 'По кварталам',
                month: 'По месяцам',
                q1: 'Первый квартал',
                q2: 'Второй квартал',
                q3: 'Третий квартал',
                q4: 'Четвертый квартал',
                m1: 'Январь',
                m2: 'Февраль',
                m3: 'Март',
                m4: 'Апрель',
                m5: 'Май',
                m6: 'Июнь',
                m7: 'Июль',
                m8: 'Август',
                m9: 'Сентябрь',
                m10: 'Октябрь',
                m11: 'Ноябрь',
                m12: 'Декабрь',
            },
        },
        filter: {
            'date-hour': 'Час {0}',
            'date-minute': 'Минута {0}',
            'date-second': 'Секунда {0}',
            'unsupported-calendar': 'Условия этого календаря сохранены, но недоступны для изменения. Очистите фильтр и выберите заново.',
            'search-replace-description': 'Замена изменяет все выбранные значения столбца. Добавление сохраняет остальные.',
            'replace-search-selection': 'Заменить выбранными результатами',
            'append-search-selection': 'Добавить выбранные результаты',
            'clear-selection': 'Снять выделение',
            'reselect-date-groups': 'Выбрать заново по группам дат',
            'reselect-date-groups-description': 'Подтверждение заменит всё правило исключения. Отмена сохранит исходное правило.',
            title: 'Фильтр',
            'by-values': 'По значениям',
            'by-colors': 'По цветам',
            'by-conditions': 'По условиям',
            back: 'Назад',
            resize: 'Изменить размер',
            'filter-by-cell-fill-color': 'Цвет заливки ячейки',
            'filter-by-cell-text-color': 'Цвет текста ячейки',
            'filter-by-color-none': 'Этот столбец содержит только один цвет',
            'clear-filter': 'Очистить фильтр',
            cancel: 'Отмена',
            confirm: 'Подтвердить',
            'search-values': 'Поиск значений фильтра',
            'search-placeholder': 'Используйте пробел для разделения ключевых слов',
            'input-values-placeholder': 'Введите значения',
            'select-all': 'Выбрать все',
        },
    },
};

export default locale;
