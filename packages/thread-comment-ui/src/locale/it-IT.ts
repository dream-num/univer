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
        mobile: { back: 'Indietro' },
        panel: {
            title: 'Gestione Commenti',
            empty: 'Nessun commento',
            reset: 'Reimposta filtro',
            addComment: 'Aggiungi commento',
            solved: 'Risolto',
        },
        editor: {
            placeholder: 'Rispondi o aggiungi altri con @',
            reply: 'Commenta',
            cancelReply: 'Annulla risposta al commento',
            cancel: 'Annulla',
            save: 'Salva',
            saveUnconfirmed: 'Salvataggio non confermato. La bozza è ancora qui. Nessun nuovo tentativo automatico. Controlla la discussione prima di riprovare.',
        },
        item: {
            reply: 'Rispondi',
            showOriginal: 'Mostra commento originale',
            backToReply: 'Torna alla risposta',
            deletedComment: 'Commento eliminato',
            markResolved: 'Segna come risolto',
            markUnresolved: 'Segna come non risolto',
            edit: 'Modifica',
            delete: 'Elimina questo commento',
            more: 'Altro',
        },
        filter: {
            sheet: {
                all: 'Tutti i fogli',
                current: 'Foglio corrente',
            },
            status: {
                all: 'Tutti i commenti',
                resolved: 'Risolti',
                unsolved: 'Non risolti',
                concernMe: 'Mi riguardano',
            },
        },
    },
};

export default locale;
