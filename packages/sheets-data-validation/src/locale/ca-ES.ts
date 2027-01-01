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
            between: 'Entre',
            greaterThan: 'Més gran que',
            greaterThanOrEqual: 'Més gran o igual que',
            lessThan: 'Menys que',
            lessThanOrEqual: 'Menys o igual que',
            equal: 'Igual',
            notEqual: 'No igual',
            notBetween: 'No entre',
        },
        ruleName: {
            between: '{2} està entre {0} i {1}',
            greaterThan: '{2} és més gran que {0}',
            greaterThanOrEqual: '{2} és més gran o igual que {0}',
            lessThan: '{2} és menys que {0}',
            lessThanOrEqual: '{2} és menys o igual que {0}',
            equal: '{2} és igual a {0}',
            notEqual: '{2} no és igual a {0}',
            notBetween: '{2} no està entre {0} i {1}',
            legal: 'És un {0} vàlid',
        },
        errorMsg: {
            between: 'El valor ha d’estar entre {0} i {1}',
            greaterThan: 'El valor ha de ser més gran que {0}',
            greaterThanOrEqual: 'El valor ha de ser més gran o igual que {0}',
            lessThan: 'El valor ha de ser menys que {0}',
            lessThanOrEqual: 'El valor ha de ser menys o igual que {0}',
            equal: 'El valor ha de ser igual a {0}',
            notEqual: 'El valor no ha de ser igual a {0}',
            notBetween: 'El valor no ha d’estar entre {0} i {1}',
            legal: 'El valor ha de ser un {0} vàlid',
        },
        date: {
            operators: {
                between: 'Entre',
                greaterThan: 'Després de',
                greaterThanOrEqual: 'En o després de',
                lessThan: 'Abans de',
                lessThanOrEqual: 'En o abans de',
                equal: 'Igual',
                notEqual: 'No igual',
                notBetween: 'No entre',
            },
            ruleName: {
                between: '{2} està entre {0} i {1}',
                greaterThan: '{2} és després de {0}',
                greaterThanOrEqual: '{2} és en o després de {0}',
                lessThan: '{2} és abans de {0}',
                lessThanOrEqual: '{2} és en o abans de {0}',
                equal: '{2} és {0}',
                notEqual: '{2} no és {0}',
                notBetween: '{2} no està entre {0} i {1}',
                legal: 'és una data vàlida',
            },
            errorMsg: {
                between: 'El valor ha de ser una data vàlida i estar entre {0} i {1}',
                greaterThan: 'El valor ha de ser una data vàlida i després de {0}',
                greaterThanOrEqual: 'El valor ha de ser una data vàlida i en o després de {0}',
                lessThan: 'El valor ha de ser una data vàlida i abans de {0}',
                lessThanOrEqual: 'El valor ha de ser una data vàlida i en o abans de {0}',
                equal: 'El valor ha de ser una data vàlida i {0}',
                notEqual: 'El valor ha de ser una data vàlida i no {0}',
                notBetween: 'El valor ha de ser una data vàlida i no estar entre {0} i {1}',
                legal: 'El valor ha de ser una data vàlida',
            },
            title: 'Data',
        },
        time: {
            title: 'Hora',
        },
        textLength: {
            errorMsg: {
                between: 'La longitud del text ha d’estar entre {0} i {1}',
                greaterThan: 'La longitud del text ha de ser més gran que {0}',
                greaterThanOrEqual: 'La longitud del text ha de ser més gran o igual que {0}',
                lessThan: 'La longitud del text ha de ser menys que {0}',
                lessThanOrEqual: 'La longitud del text ha de ser menys o igual que {0}',
                equal: 'La longitud del text ha de ser {0}',
                notEqual: 'La longitud del text no ha de ser {0}',
                notBetween: 'La longitud del text no ha d’estar entre {0} i {1}',
            },
            title: 'Longitud del text',
        },
        custom: {
            ruleName: 'La fórmula personalitzada és {0}',
            title: 'Fórmula personalitzada',
            error: 'El contingut d’aquesta cel·la incompleix la seva regla de validació',
        },
        validFail: {
            value: 'Si us plau, introdueix un valor',
            number: 'Si us plau, introdueix un número o una fórmula',
            formula: 'Si us plau, introdueix una fórmula',
            date: 'Si us plau, introdueix una data o una fórmula',
            time: 'Si us plau, introdueix una hora o una fórmula',
            list: 'Si us plau, introdueix opcions',
            listInvalid: 'La font de la llista ha de ser una llista delimitada o una referència a una sola fila o columna',
            checkboxEqual: 'Introdueix valors diferents per als continguts de cel·la marcats i desmarcats.',
            listIntersects: 'L’interval seleccionat no pot creuar-se amb l’àmbit de les regles',
            primitive: 'No es permeten fórmules per a valors personalitzats marcats i desmarcats.',
        },
        any: {
            title: 'Qualsevol valor',
            error: 'El contingut d’aquesta cel·la incompleix la regla de validació',
        },
        list: {
            title: 'Desplegable',
            name: 'El valor conté un del rang',
            error: 'L’entrada ha d’estar dins del rang especificat',
        },
        listMultiple: {
            title: 'Desplegable-múltiple',
        },
        decimal: {
            title: 'Número',
        },
        whole: {
            title: 'Enter',
        },
        checkbox: {
            title: 'Casella de selecció',
            error: 'El contingut d’aquesta cel·la incompleix la seva regla de validació',
        },
        permission: {
            dialog: {
                setStyleErr: 'L\'interval està protegit i no teniu permís per establir estils. Per establir estils, contacteu amb el creador.',
            },
        },
    },
};

export default locale;
