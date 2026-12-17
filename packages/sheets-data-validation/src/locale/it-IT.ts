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
            between: 'Tra',
            greaterThan: 'Maggiore di',
            greaterThanOrEqual: 'Maggiore o uguale a',
            lessThan: 'Minore di',
            lessThanOrEqual: 'Minore o uguale a',
            equal: 'Uguale a',
            notEqual: 'Diverso da',
            notBetween: 'Non tra',
        },
        ruleName: {
            between: '{2} è tra {0} e {1}',
            greaterThan: '{2} è maggiore di {0}',
            greaterThanOrEqual: '{2} è maggiore o uguale a {0}',
            lessThan: '{2} è minore di {0}',
            lessThanOrEqual: '{2} è minore o uguale a {0}',
            equal: '{2} è uguale a {0}',
            notEqual: '{2} è diverso da {0}',
            notBetween: '{2} non è tra {0} e {1}',
            legal: 'È un {0} valido',
        },
        errorMsg: {
            between: 'Il valore deve essere tra {0} e {1}',
            greaterThan: 'Il valore deve essere maggiore di {0}',
            greaterThanOrEqual: 'Il valore deve essere maggiore o uguale a {0}',
            lessThan: 'Il valore deve essere minore di {0}',
            lessThanOrEqual: 'Il valore deve essere minore o uguale a {0}',
            equal: 'Il valore deve essere uguale a {0}',
            notEqual: 'Il valore deve essere diverso da {0}',
            notBetween: 'Il valore non deve essere tra {0} e {1}',
            legal: 'Il valore deve essere un {0} valido',
        },
        date: {
            operators: {
                between: 'Tra',
                greaterThan: 'Dopo',
                greaterThanOrEqual: 'Il giorno o dopo',
                lessThan: 'Prima',
                lessThanOrEqual: 'Il giorno o prima',
                equal: 'Uguale',
                notEqual: 'Diverso',
                notBetween: 'Non tra',
            },
            ruleName: {
                between: '{2} è tra {0} e {1}',
                greaterThan: '{2} è dopo {0}',
                greaterThanOrEqual: '{2} è il giorno o dopo {0}',
                lessThan: '{2} è prima di {0}',
                lessThanOrEqual: '{2} è il giorno o prima di {0}',
                equal: '{2} è {0}',
                notEqual: '{2} non è {0}',
                notBetween: '{2} non è tra {0} e {1}',
                legal: 'è una data valida',
            },
            errorMsg: {
                between: 'Il valore deve essere una data valida e tra {0} e {1}',
                greaterThan: 'Il valore deve essere una data valida e dopo {0}',
                greaterThanOrEqual: 'Il valore deve essere una data valida e il giorno o dopo {0}',
                lessThan: 'Il valore deve essere una data valida e prima di {0}',
                lessThanOrEqual: 'Il valore deve essere una data valida e il giorno o prima di {0}',
                equal: 'Il valore deve essere una data valida e {0}',
                notEqual: 'Il valore deve essere una data valida e non {0}',
                notBetween: 'Il valore deve essere una data valida e non tra {0} e {1}',
                legal: 'Il valore deve essere una data valida',
            },
            title: 'Data',
        },
        time: {
            title: 'Ora',
        },
        textLength: {
            errorMsg: {
                between: 'La lunghezza del testo deve essere tra {0} e {1}',
                greaterThan: 'La lunghezza del testo deve essere maggiore di {0}',
                greaterThanOrEqual: 'La lunghezza del testo deve essere maggiore o uguale a {0}',
                lessThan: 'La lunghezza del testo deve essere minore di {0}',
                lessThanOrEqual: 'La lunghezza del testo deve essere minore o uguale a {0}',
                equal: 'La lunghezza del testo deve essere {0}',
                notEqual: 'La lunghezza del testo deve essere diversa da {0}',
                notBetween: 'La lunghezza del testo non deve essere tra {0} e {1}',
            },
            title: 'Lunghezza testo',
        },
        custom: {
            ruleName: 'La formula personalizzata è {0}',
            title: 'Formula personalizzata',
            error: 'Il contenuto di questa cella viola la regola di convalida',
        },
        validFail: {
            value: 'Inserire un valore',
            number: 'Inserire numero o formula',
            formula: 'Inserire formula',
            date: 'Inserire data o formula',
            time: 'Inserire un orario o una formula',
            list: 'Inserire opzioni',
            listInvalid: 'L\'origine dell\'elenco deve essere un elenco delimitato o un riferimento a una singola riga o colonna',
            checkboxEqual: 'Inserire valori diversi per i contenuti delle celle selezionate e non selezionate.',
            listIntersects: 'L\'intervallo selezionato non può intersecarsi con l\'ambito delle regole',
            primitive: 'Le formule non sono consentite per i valori personalizzati di selezionato e non selezionato.',
        },
        any: {
            title: 'Qualsiasi valore',
            error: 'Il contenuto di questa cella viola la regola di convalida',
        },
        list: {
            title: 'Menu a discesa',
            name: 'Il valore contiene uno dall\'intervallo',
            error: 'L\'input deve rientrare nell\'intervallo specificato',
        },
        listMultiple: {
            title: 'Menu a discesa - Multiplo',
        },
        decimal: {
            title: 'Numero',
        },
        whole: {
            title: 'Numero intero',
        },
        checkbox: {
            title: 'Casella di controllo',
            error: 'Il contenuto di questa cella viola la regola di convalida',
        },
        permission: {
            dialog: {
                setStyleErr: 'L\'intervallo è protetto e non hai l\'autorizzazione per impostare gli stili. Per impostare gli stili, contatta il creatore.',
            },
        },
    },
};

export default locale;
