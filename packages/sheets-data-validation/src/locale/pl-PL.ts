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
            between: 'Między',
            greaterThan: 'Większe niż',
            greaterThanOrEqual: 'Większe lub równe',
            lessThan: 'Mniejsze niż',
            lessThanOrEqual: 'Mniejsze lub równe',
            equal: 'Równe',
            notEqual: 'Różne od',
            notBetween: 'Nie między',
        },
        ruleName: {
            between: '{2} jest między {0} a {1}',
            greaterThan: '{2} jest większe niż {0}',
            greaterThanOrEqual: '{2} jest większe lub równe {0}',
            lessThan: '{2} jest mniejsze niż {0}',
            lessThanOrEqual: '{2} jest mniejsze lub równe {0}',
            equal: '{2} jest równe {0}',
            notEqual: '{2} jest różne od {0}',
            notBetween: '{2} nie jest między {0} a {1}',
            legal: 'Jest prawidłowym {0}',
        },
        errorMsg: {
            between: 'Wartość musi być między {0} a {1}',
            greaterThan: 'Wartość musi być większa niż {0}',
            greaterThanOrEqual: 'Wartość musi być większa lub równa {0}',
            lessThan: 'Wartość musi być mniejsza niż {0}',
            lessThanOrEqual: 'Wartość musi być mniejsza lub równa {0}',
            equal: 'Wartość musi być równa {0}',
            notEqual: 'Wartość musi być różna od {0}',
            notBetween: 'Wartość nie może być między {0} a {1}',
            legal: 'Wartość musi być prawidłowym {0}',
        },
        date: {
            operators: {
                between: 'Między',
                greaterThan: 'Po',
                greaterThanOrEqual: 'W dniu lub po',
                lessThan: 'Przed',
                lessThanOrEqual: 'W dniu lub przed',
                equal: 'Równe',
                notEqual: 'Różne od',
                notBetween: 'Nie między',
            },
            ruleName: {
                between: '{2} jest między {0} a {1}',
                greaterThan: '{2} jest po {0}',
                greaterThanOrEqual: '{2} jest w dniu {0} lub po',
                lessThan: '{2} jest przed {0}',
                lessThanOrEqual: '{2} jest w dniu {0} lub przed',
                equal: '{2} jest {0}',
                notEqual: '{2} nie jest {0}',
                notBetween: '{2} nie jest między {0} a {1}',
                legal: 'jest prawidłową datą',
            },
            errorMsg: {
                between: 'Wartość musi być prawidłową datą i między {0} a {1}',
                greaterThan: 'Wartość musi być prawidłową datą i po {0}',
                greaterThanOrEqual: 'Wartość musi być prawidłową datą i w dniu {0} lub po',
                lessThan: 'Wartość musi być prawidłową datą i przed {0}',
                lessThanOrEqual: 'Wartość musi być prawidłową datą i w dniu {0} lub przed',
                equal: 'Wartość musi być prawidłową datą i {0}',
                notEqual: 'Wartość musi być prawidłową datą i nie być {0}',
                notBetween: 'Wartość musi być prawidłową datą i nie być między {0} a {1}',
                legal: 'Wartość musi być prawidłową datą',
            },
            title: 'Data',
        },
        time: {
            title: 'Czas',
        },
        textLength: {
            errorMsg: {
                between: 'Długość tekstu musi być między {0} a {1}',
                greaterThan: 'Długość tekstu musi być większa niż {0}',
                greaterThanOrEqual: 'Długość tekstu musi być większa lub równa {0}',
                lessThan: 'Długość tekstu musi być mniejsza niż {0}',
                lessThanOrEqual: 'Długość tekstu musi być mniejsza lub równa {0}',
                equal: 'Długość tekstu musi być równa {0}',
                notEqual: 'Długość tekstu musi być różna od {0}',
                notBetween: 'Długość tekstu nie może być między {0} a {1}',
            },
            title: 'Długość tekstu',
        },
        custom: {
            ruleName: 'Formuła niestandardowa to {0}',
            title: 'Formuła niestandardowa',
            error: 'Zawartość tej komórki narusza regułę sprawdzania poprawności',
        },
        validFail: {
            value: 'Wprowadź wartość',
            number: 'Wprowadź liczbę lub formułę',
            formula: 'Wprowadź formułę',
            date: 'Wprowadź datę lub formułę',
            time: 'Wprowadź godzinę lub formułę',
            list: 'Wprowadź opcje',
            listInvalid: 'Źródło listy musi być rozdzieloną listą lub odwołaniem do pojedynczego wiersza lub kolumny',
            checkboxEqual: 'Wprowadź różne wartości dla zaznaczonej i niezaznaczonej zawartości komórki.',
            listIntersects: 'Wybrany zakres nie może przecinać się z zakresem reguł',
            primitive: 'Formuły nie są dozwolone dla niestandardowych wartości zaznaczonych i niezaznaczonych.',
        },
        any: {
            title: 'Dowolna wartość',
            error: 'Zawartość tej komórki narusza regułę sprawdzania poprawności',
        },
        list: {
            title: 'Lista rozwijana',
            name: 'Wartość zawiera element z zakresu',
            error: 'Wartość musi należeć do określonego zakresu',
        },
        listMultiple: {
            title: 'Lista rozwijana — wielokrotny wybór',
        },
        decimal: {
            title: 'Liczba',
        },
        whole: {
            title: 'Liczba całkowita',
        },
        checkbox: {
            title: 'Pole wyboru',
            error: 'Zawartość tej komórki narusza regułę sprawdzania poprawności',
        },
        permission: {
            dialog: {
                setStyleErr: 'Zakres jest chroniony i nie masz uprawnień do ustawiania stylów. Aby ustawić style, skontaktuj się z twórcą.',
            },
        },
    },
};

export default locale;
