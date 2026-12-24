import design from '@univerjs/design/locale/ru-RU';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Компоненты',
        search: 'Найти компонент',
        empty: 'Нет совпадений',
        clear: 'Очистить поиск',
        actions: 'Действия',
        inputs: 'Формы',
        pickers: 'Выбор значений',
        display: 'Отображение данных',
        overlays: 'Всплывающие элементы',
        layout: 'Макет и контекст',
        preview: 'Просмотр',
        controls: 'Параметры',
        reset: 'Сбросить',
        grid: 'Точечная сетка',
        source: 'Исходный код',
        copy: 'Копировать код',
        link: 'Копировать ссылку',
        copied: 'Скопировано',
        failed: 'Не удалось скопировать. Выделите и скопируйте вручную.',
        compare: 'Сравнить',
    },
};

export default locale;
