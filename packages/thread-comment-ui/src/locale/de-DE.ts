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
        mobile: { back: 'Zurück' },
        panel: {
            title: 'Kommentarverwaltung',
            empty: 'Noch keine Kommentare',
            reset: 'Filter zurücksetzen',
            addComment: 'Kommentar hinzufügen',
            solved: 'Gelöst',
        },
        editor: {
            placeholder: 'Antworten oder andere mit @ erwähnen',
            reply: 'Kommentar',
            cancelReply: 'Gezielte Antwort abbrechen',
            cancel: 'Abbrechen',
            save: 'Speichern',
            saveUnconfirmed: 'Speichern nicht bestätigt. Dein Entwurf bleibt hier. Es gibt keinen automatischen Neuversuch. Prüfe vor einem erneuten Versuch die Kommentare.',
        },
        item: {
            reply: 'Antworten',
            showOriginal: 'Ursprünglichen Kommentar anzeigen',
            backToReply: 'Zurück zur Antwort',
            deletedComment: 'Gelöschter Kommentar',
            markResolved: 'Als gelöst markieren',
            markUnresolved: 'Als ungelöst markieren',
            edit: 'Bearbeiten',
            delete: 'Diesen Kommentar löschen',
            more: 'Mehr',
        },
        filter: {
            sheet: {
                all: 'Alle Blätter',
                current: 'Aktuelles Blatt',
            },
            status: {
                all: 'Alle Kommentare',
                resolved: 'Gelöst',
                unsolved: 'Ungelöst',
                concernMe: 'Betrifft mich',
            },
        },
    },
};

export default locale;
