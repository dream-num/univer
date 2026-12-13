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
        mobile: { back: 'Späť' },
        panel: {
            title: 'Správa komentárov',
            empty: 'Zatiaľ žiadne komentáre',
            reset: 'Obnoviť filter',
            addComment: 'Pridať komentár',
            solved: 'Vyriešené',
        },
        editor: {
            placeholder: 'Odpovedzte alebo pridajte ostatných pomocou @',
            reply: 'Komentovať',
            cancelReply: 'Zrušiť odpoveď na komentár',
            cancel: 'Zrušiť',
            save: 'Uložiť',
            saveUnconfirmed: 'Uloženie sa nepodarilo potvrdiť. Koncept zostal tu. Pokus sa automaticky nezopakuje. Pred ďalším pokusom skontrolujte diskusiu.',
        },
        item: {
            reply: 'Odpovedať',
            showOriginal: 'Zobraziť pôvodný komentár',
            backToReply: 'Späť na odpoveď',
            deletedComment: 'Odstránený komentár',
            markResolved: 'Označiť ako vyriešené',
            markUnresolved: 'Označiť ako nevyriešené',
            edit: 'Upraviť',
            delete: 'Odstrániť tento komentár',
            more: 'Viac',
        },
        filter: {
            sheet: {
                all: 'Všetky hárky',
                current: 'Aktuálny hárok',
            },
            status: {
                all: 'Všetky komentáre',
                resolved: 'Vyriešené',
                unsolved: 'Nevyriešené',
                concernMe: 'Týka sa ma',
            },
        },
    },
};

export default locale;
