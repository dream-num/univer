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
            'smart-toggle-filter-tooltip': 'Alterna el filtre',
            'clear-filter-criteria': 'Neteja les condicions del filtre',
            're-calc-filter-conditions': 'Recalcula les condicions del filtre',
        },
        shortcut: {
            'smart-toggle-filter': 'Alterna el filtre',
        },
        permission: {
            filterErr: 'El rang està protegit i no tens permís per filtrar. Per filtrar, contacta amb el creador.',
        },
        panel: {
            'clear-filter': 'Neteja el filtre',
            cancel: 'Cancel·la',
            confirm: 'Confirma',
            mobile: {
                resize: 'Redimensiona el tauler de filtre',
                back: 'Enrere',
                column: 'Columna {0}',
                'previous-column': 'Columna anterior',
                'next-column': 'Columna següent',
            },
            'by-values': 'Per valors',
            'by-colors': 'Per colors',
            'filter-by-cell-fill-color': 'Filtra per color de fons de la cel·la',
            'filter-by-cell-text-color': 'Filtra per color de text de la cel·la',
            'filter-by-color-none': 'La columna només conté un color',
            'by-conditions': 'Per condicions',
            'filter-only': 'Només filtra',
            'search-placeholder': 'Utilitza espai per separar paraules clau',
            'select-all': 'Selecciona-ho tot',
            'clear-selection': 'Esborra la selecció',
            'selection-count': 'Selecció: {0} de {1}',
            'date-hour': 'Hora {0}',
            'date-minute': 'Minut {0}',
            'date-second': 'Segon {0}',
            'unsupported-calendar': 'Aquest calendari es conserva, però no es pot editar. Esborra el filtre per tornar a seleccionar.',
            'search-replace-description': 'Substituir canvia totes les seleccions de la columna. Afegir conserva les altres.',
            'replace-search-selection': 'Substitueix pels resultats seleccionats',
            'append-search-selection': 'Afegeix els resultats seleccionats',
            'input-values-placeholder': 'Introdueix valors',
            and: 'I',
            or: 'O',
            empty: '(buit)',
            '?': 'Utilitza “?” per representar un sol caràcter.',
            '*': 'Utilitza “*” per representar diversos caràcters.',
        },
        conditions: {
            none: 'Cap',
            empty: 'Està buit',
            'not-empty': 'No està buit',
            'text-contains': 'El text conté',
            'does-not-contain': 'El text no conté',
            'starts-with': 'El text comença amb',
            'ends-with': 'El text acaba amb',
            equals: 'El text és igual a',
            'greater-than': 'Més gran que',
            'greater-than-or-equal': 'Més gran o igual que',
            'less-than': 'Menys que',
            'less-than-or-equal': 'Menys o igual que',
            equal: 'Igual',
            'not-equal': 'No igual',
            between: 'Entre',
            'not-between': 'No entre',
            custom: 'Personalitzat',
        },
        date: {
            1: 'Gener',
            2: 'Febrer',
            3: 'Març',
            4: 'Abril',
            5: 'Maig',
            6: 'Juny',
            7: 'Juliol',
            8: 'Agost',
            9: 'Setembre',
            10: 'Octubre',
            11: 'Novembre',
            12: 'Desembre',
        },
        sync: {
            title: 'El filtre és visible per a tothom',
            statusTips: {
                on: 'Un cop activat, tots els col·laboradors veuran els resultats del filtre',
                off: 'Un cop desactivat, només tu veuràs els resultats del filtre',
            },
            switchTips: {
                on: 'S’ha activat "El filtre és visible per a tothom", tots els col·laboradors veuran els resultats del filtre',
                off: 'S’ha desactivat "El filtre és visible per a tothom", només tu veuràs els resultats del filtre',
            },
        },
    },
};

export default locale;
