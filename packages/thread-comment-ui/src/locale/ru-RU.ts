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
    'thread-comment-ui': {
        mobile: { back: 'Назад' },
        panel: {
            title: 'Управление комментариями',
            empty: 'Комментариев пока нет',
            reset: 'Сбросить фильтр',
            addComment: 'Добавить комментарий',
            solved: 'Решено',
        },
        editor: {
            placeholder: 'Отметьте пользователей через @',
            reply: 'Добавить комментарий',
            cancelReply: 'Отменить ответ на комментарий',
            cancel: 'Отмена',
            save: 'Сохранить',
            saveUnconfirmed: 'Не удалось подтвердить сохранение. Черновик остался здесь. Автоматического повтора не будет. Проверьте обсуждение перед повторной попыткой.',
        },
        item: {
            reply: 'Ответить',
            showOriginal: 'Показать исходный комментарий',
            backToReply: 'Вернуться к ответу',
            deletedComment: 'Удалённый комментарий',
            markResolved: 'Отметить как решённое',
            markUnresolved: 'Отметить как нерешённое',
            edit: 'Редактировать',
            delete: 'Удалить',
            more: 'Больше',
        },
        filter: {
            sheet: {
                all: 'Все листы',
                current: 'Текущий лист',
            },
            status: {
                all: 'Все комментарии',
                resolved: 'Решено',
                unsolved: 'Не решено',
                concernMe: 'Относящиеся ко мне',
            },
        },
    },
};

export default locale;
