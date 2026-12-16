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
    'sheets-data-validation': {
        operators: {
            between: 'Zwischen',
            greaterThan: 'Größer als',
            greaterThanOrEqual: 'Größer als oder gleich',
            lessThan: 'Kleiner als',
            lessThanOrEqual: 'Kleiner als oder gleich',
            equal: 'Gleich',
            notEqual: 'Ungleich',
            notBetween: 'Nicht zwischen',
        },
        ruleName: {
            between: '{2} ist zwischen {0} und {1}',
            greaterThan: '{2} ist größer als {0}',
            greaterThanOrEqual: '{2} ist größer als oder gleich {0}',
            lessThan: '{2} ist kleiner als {0}',
            lessThanOrEqual: '{2} ist kleiner als oder gleich {0}',
            equal: '{2} ist gleich {0}',
            notEqual: '{2} ist ungleich {0}',
            notBetween: '{2} ist nicht zwischen {0} und {1}',
            legal: 'Ist ein gültiger {0}',
        },
        errorMsg: {
            between: 'Wert muss zwischen {0} und {1} liegen',
            greaterThan: 'Wert muss größer als {0} sein',
            greaterThanOrEqual: 'Wert muss größer als oder gleich {0} sein',
            lessThan: 'Wert muss kleiner als {0} sein',
            lessThanOrEqual: 'Wert muss kleiner als oder gleich {0} sein',
            equal: 'Wert muss gleich {0} sein',
            notEqual: 'Wert muss ungleich {0} sein',
            notBetween: 'Wert muss nicht zwischen {0} und {1} liegen',
            legal: 'Wert muss ein gültiger {0} sein',
        },
        date: {
            operators: {
                between: 'Zwischen',
                greaterThan: 'Nach',
                greaterThanOrEqual: 'Am oder nach',
                lessThan: 'Vor',
                lessThanOrEqual: 'Am oder vor',
                equal: 'Gleich',
                notEqual: 'Ungleich',
                notBetween: 'Nicht zwischen',
            },
            ruleName: {
                between: '{2} ist zwischen {0} und {1}',
                greaterThan: '{2} ist nach {0}',
                greaterThanOrEqual: '{2} ist am oder nach {0}',
                lessThan: '{2} ist vor {0}',
                lessThanOrEqual: '{2} ist am oder vor {0}',
                equal: '{2} ist {0}',
                notEqual: '{2} ist nicht {0}',
                notBetween: '{2} ist nicht zwischen {0} und {1}',
                legal: 'ist ein gültiges Datum',
            },
            errorMsg: {
                between: 'Wert muss ein gültiges Datum sein und zwischen {0} und {1} liegen',
                greaterThan: 'Wert muss ein gültiges Datum sein und nach {0} liegen',
                greaterThanOrEqual: 'Wert muss ein gültiges Datum sein und am oder nach {0} liegen',
                lessThan: 'Wert muss ein gültiges Datum sein und vor {0} liegen',
                lessThanOrEqual: 'Wert muss ein gültiges Datum sein und am oder vor {0} liegen',
                equal: 'Wert muss ein gültiges Datum sein und {0} entsprechen',
                notEqual: 'Wert muss ein gültiges Datum sein und nicht {0} entsprechen',
                notBetween: 'Wert muss ein gültiges Datum sein und nicht zwischen {0} und {1} liegen',
                legal: 'Wert muss ein gültiges Datum sein',
            },
            title: 'Datum',
        },
        time: {
            title: 'Zeit',
        },
        textLength: {
            errorMsg: {
                between: 'Textlänge muss zwischen {0} und {1} liegen',
                greaterThan: 'Textlänge muss größer als {0} sein',
                greaterThanOrEqual: 'Textlänge muss größer als oder gleich {0} sein',
                lessThan: 'Textlänge muss kleiner als {0} sein',
                lessThanOrEqual: 'Textlänge muss kleiner als oder gleich {0} sein',
                equal: 'Textlänge muss {0} sein',
                notEqual: 'Textlänge muss ungleich {0} sein',
                notBetween: 'Textlänge muss nicht zwischen {0} und {1} liegen',
            },
            title: 'Textlänge',
        },
        custom: {
            ruleName: 'Benutzerdefinierte Formel ist {0}',
            title: 'Benutzerdefinierte Formel',
            error: 'Der Inhalt dieser Zelle verstößt gegen die Überprüfungsregel',
        },
        validFail: {
            value: 'Bitte geben Sie einen Wert ein',
            number: 'Bitte geben Sie eine Zahl oder eine Formel ein',
            formula: 'Bitte geben Sie eine Formel ein',
            date: 'Bitte geben Sie ein Datum oder eine Formel ein',
            time: 'Bitte geben Sie eine Uhrzeit oder eine Formel ein',
            list: 'Bitte geben Sie Optionen ein',
            listInvalid: 'Die Listenquelle muss eine durch Trennzeichen getrennte Liste oder ein Bezug auf eine einzelne Zeile oder Spalte sein',
            checkboxEqual: 'Geben Sie unterschiedliche Werte für angekreuzte und nicht angekreuzte Zelleninhalte ein.',
            listIntersects: 'Der ausgewählte Bereich darf sich nicht mit dem Geltungsbereich der Regeln überschneiden',
            primitive: 'Formeln sind für benutzerdefinierte angekreuzte und nicht angekreuzte Werte nicht zulässig.',
        },
        any: {
            title: 'Beliebiger Wert',
            error: 'Der Inhalt dieser Zelle verstößt gegen die Überprüfungsregel',
        },
        list: {
            title: 'Dropdown',
            name: 'Wert enthält einen aus dem Bereich',
            error: 'Eingabe muss im angegebenen Bereich liegen',
        },
        listMultiple: {
            title: 'Dropdown-Mehrfachauswahl',
        },
        decimal: {
            title: 'Zahl',
        },
        whole: {
            title: 'Ganze Zahl',
        },
        checkbox: {
            title: 'Kontrollkästchen',
            error: 'Der Inhalt dieser Zelle verstößt gegen die Überprüfungsregel',
        },
        permission: {
            dialog: {
                setStyleErr: 'Der Bereich ist geschützt und Sie haben keine Berechtigung, Stile festzulegen. Um Stile festzulegen, wenden Sie sich bitte an den Ersteller.',
            },
        },
    },
};

export default locale;
