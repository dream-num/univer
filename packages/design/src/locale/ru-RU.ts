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
    design: {
        Accessibility: {
            notifications: 'Уведомления',
            clearInput: 'Очистить поле',
            closeBadge: 'Закрыть метку',
            close: 'Закрыть',
            menu: 'Меню',
            previous: 'Предыдущее',
            next: 'Следующее',
            imageGallery: 'Галерея изображений',
            image: 'Изображение {0} из {1}',
            zoomIn: 'Увеличить',
            zoomOut: 'Уменьшить',
            resetZoom: 'Сбросить масштаб',
            increment: 'Увеличить значение',
            decrement: 'Уменьшить значение',
        },
        Confirm: {
            cancel: 'отмена',
            confirm: 'ок',
        },
        CascaderList: {
            empty: 'Нет',
        },
        Calendar: {
            year: 'Год',
            weekDays: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
            months: [
                'Январь',
                'Февраль',
                'Март',
                'Апрель',
                'Май',
                'Июнь',
                'Июль',
                'Август',
                'Сентябрь',
                'Октябрь',
                'Ноябрь',
                'Декабрь',
            ],
            ariaLabels: {
                previousMonth: 'Предыдущий месяц',
                nextMonth: 'Следующий месяц',
                selectYear: 'Выбрать год',
                selectMonth: 'Выбрать месяц',
            },
        },
        ColorPicker: {
            hue: 'Цветовой тон',
            opacity: 'Непрозрачность',
            spectrum: 'Цветовой спектр',
            more: 'Больше цветов',
            cancel: 'Отмена',
            confirm: 'ОК',
        },
        GradientColorPicker: {
            add: 'Добавить точку градиента',
            linear: 'Линейный',
            radial: 'Радиальный',
            angular: 'Угловой',
            diamond: 'Ромбовидный',
            offset: 'Смещение',
            angle: 'Угол',
            delete: 'Удалить',
            transparency: 'Прозрачность',
        },
    },
};

export default locale;
