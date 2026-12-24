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
            'smart-toggle-filter-tooltip': 'Filter ein-/ausschalten',
            'clear-filter-criteria': 'Filterbedingungen löschen',
            're-calc-filter-conditions': 'Filterbedingungen neu berechnen',
        },
        shortcut: {
            'smart-toggle-filter': 'Filter ein-/ausschalten',
        },
        permission: {
            filterErr: 'Der Bereich ist geschützt und Sie haben keine Berechtigung zum Filtern. Zum Filtern wenden Sie sich bitte an den Ersteller.',
        },
        panel: {
            'clear-filter': 'Filter löschen',
            cancel: 'Abbrechen',
            confirm: 'Bestätigen',
            mobile: {
                resize: 'Größe des Filterbereichs ändern',
                back: 'Zurück',
                column: 'Spalte {0}',
                'previous-column': 'Vorherige Spalte',
                'next-column': 'Nächste Spalte',
            },
            'by-values': 'Nach Werten',
            'by-colors': 'Nach Farben',
            'filter-by-cell-fill-color': 'Nach Zellenfüllfarbe filtern',
            'filter-by-cell-text-color': 'Nach Zellentextfarbe filtern',
            'filter-by-color-none': 'Die Spalte enthält nur eine Farbe',
            'by-conditions': 'Nach Bedingungen',
            'filter-only': 'Nur filtern',
            'search-placeholder': 'Verwenden Sie Leerzeichen, um Schlüsselwörter zu trennen',
            'select-all': 'Alle auswählen',
            'clear-selection': 'Auswahl aufheben',
            'selection-count': '{0} von {1} ausgewählt',
            'date-hour': 'Stunde {0}',
            'date-minute': 'Minute {0}',
            'date-second': 'Sekunde {0}',
            'unsupported-calendar': 'Dieser Kalender bleibt erhalten, kann aber nicht bearbeitet werden. Löschen Sie den Filter, um neu auszuwählen.',
            'search-replace-description': 'Ersetzen ändert alle Auswahlen dieser Spalte. Hinzufügen behält andere Auswahlen bei.',
            'replace-search-selection': 'Durch ausgewählte Ergebnisse ersetzen',
            'append-search-selection': 'Ausgewählte Ergebnisse hinzufügen',
            'input-values-placeholder': 'Werte eingeben',
            and: 'UND',
            or: 'ODER',
            empty: '(leer)',
            '?': 'Verwenden Sie "?" für ein einzelnes Zeichen.',
            '*': 'Verwenden Sie "*" für mehrere Zeichen.',
        },
        conditions: {
            none: 'Keine',
            empty: 'Ist leer',
            'not-empty': 'Ist nicht leer',
            'text-contains': 'Text enthält',
            'does-not-contain': 'Text enthält nicht',
            'starts-with': 'Text beginnt mit',
            'ends-with': 'Text endet mit',
            equals: 'Text ist gleich',
            'greater-than': 'Größer als',
            'greater-than-or-equal': 'Größer als oder gleich',
            'less-than': 'Kleiner als',
            'less-than-or-equal': 'Kleiner als oder gleich',
            equal: 'Gleich',
            'not-equal': 'Ungleich',
            between: 'Zwischen',
            'not-between': 'Nicht zwischen',
            custom: 'Benutzerdefiniert',
        },
        date: {
            1: 'Januar',
            2: 'Februar',
            3: 'März',
            4: 'April',
            5: 'Mai',
            6: 'Juni',
            7: 'Juli',
            8: 'August',
            9: 'September',
            10: 'Oktober',
            11: 'November',
            12: 'Dezember',
        },
        sync: {
            title: 'Filter ist für alle sichtbar',
            statusTips: {
                on: 'Wenn eingeschaltet, sehen alle Bearbeiter die Filterergebnisse',
                off: 'Wenn ausgeschaltet, sehen nur Sie die Filterergebnisse',
            },
            switchTips: {
                on: '"Filter ist für alle sichtbar" ist eingeschaltet, alle Bearbeiter sehen die Filterergebnisse',
                off: '"Filter ist für alle sichtbar" ist ausgeschaltet, nur Sie sehen die Filterergebnisse',
            },
        },
    },
};

export default locale;
