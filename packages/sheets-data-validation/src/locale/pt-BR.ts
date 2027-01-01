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
            greaterThan: 'Maior que',
            greaterThanOrEqual: 'Maior ou igual',
            lessThan: 'Menor que',
            lessThanOrEqual: 'Menor ou igual',
            equal: 'Igual',
            notEqual: 'Diferente',
            notBetween: 'Não está entre',
        },
        ruleName: {
            between: '{2} está entre {0} e {1}',
            greaterThan: '{2} é maior que {0}',
            greaterThanOrEqual: '{2} é maior ou igual a {0}',
            lessThan: '{2} é menor que {0}',
            lessThanOrEqual: '{2} é menor ou igual a {0}',
            equal: '{2} é igual a {0}',
            notEqual: '{2} é diferente de {0}',
            notBetween: '{2} não está entre {0} e {1}',
            legal: 'É um {0} válido',
        },
        errorMsg: {
            between: 'O valor deve estar entre {0} e {1}',
            greaterThan: 'O valor deve ser maior que {0}',
            greaterThanOrEqual: 'O valor deve ser maior ou igual a {0}',
            lessThan: 'O valor deve ser menor que {0}',
            lessThanOrEqual: 'O valor deve ser menor ou igual a {0}',
            equal: 'O valor deve ser igual a {0}',
            notEqual: 'O valor deve ser diferente de {0}',
            notBetween: 'O valor não deve estar entre {0} e {1}',
            legal: 'O valor deve ser um {0} válido',
        },
        date: {
            operators: {
                between: 'Entre',
                greaterThan: 'Depois de',
                greaterThanOrEqual: 'Em ou depois de',
                lessThan: 'Antes de',
                lessThanOrEqual: 'Em ou antes de',
                equal: 'Igual',
                notEqual: 'Diferente',
                notBetween: 'Não está entre',
            },
            ruleName: {
                between: '{2} está entre {0} e {1}',
                greaterThan: '{2} é depois de {0}',
                greaterThanOrEqual: '{2} é em ou depois de {0}',
                lessThan: '{2} é antes de {0}',
                lessThanOrEqual: '{2} é em ou antes de {0}',
                equal: '{2} é {0}',
                notEqual: '{2} não é {0}',
                notBetween: '{2} não está entre {0} e {1}',
                legal: 'é uma data válida',
            },
            errorMsg: {
                between: 'O valor deve ser uma data válida e estar entre {0} e {1}',
                greaterThan: 'O valor deve ser uma data válida e ser depois de {0}',
                greaterThanOrEqual: 'O valor deve ser uma data válida e ser em ou depois de {0}',
                lessThan: 'O valor deve ser uma data válida e ser antes de {0}',
                lessThanOrEqual: 'O valor deve ser uma data válida e ser em ou antes de {0}',
                equal: 'O valor deve ser uma data válida e {0}',
                notEqual: 'O valor deve ser uma data válida e não ser {0}',
                notBetween: 'O valor deve ser uma data válida e não estar entre {0} e {1}',
                legal: 'O valor deve ser uma data válida',
            },
            title: 'Data',
        },
        time: {
            title: 'Hora',
        },
        textLength: {
            errorMsg: {
                between: 'O comprimento do texto deve estar entre {0} e {1}',
                greaterThan: 'O comprimento do texto deve ser maior que {0}',
                greaterThanOrEqual: 'O comprimento do texto deve ser maior ou igual a {0}',
                lessThan: 'O comprimento do texto deve ser menor que {0}',
                lessThanOrEqual: 'O comprimento do texto deve ser menor ou igual a {0}',
                equal: 'O comprimento do texto deve ser {0}',
                notEqual: 'O comprimento do texto não deve ser {0}',
                notBetween: 'O comprimento do texto não deve estar entre {0} e {1}',
            },
            title: 'Comprimento do texto',
        },
        custom: {
            ruleName: 'A fórmula personalizada é {0}',
            title: 'Fórmula personalizada',
            error: 'O conteúdo desta célula viola sua regra de validação',
        },
        validFail: {
            value: 'Por favor, insira um valor',
            number: 'Por favor, insira um número ou fórmula',
            formula: 'Por favor, insira uma fórmula',
            date: 'Por favor, insira uma data ou fórmula',
            time: 'Por favor, insira uma hora ou fórmula',
            list: 'Por favor, insira opções',
            listInvalid: 'A fonte da lista deve ser uma lista delimitada ou uma referência a uma única linha ou coluna',
            checkboxEqual: 'Insira valores diferentes para o conteúdo das células marcadas e desmarcadas.',
            listIntersects: 'O intervalo selecionado não pode intersectar com o escopo das regras',
            primitive: 'Fórmulas não são permitidas para valores personalizados de marcado e desmarcado.',
        },
        any: {
            title: 'Qualquer valor',
            error: 'O conteúdo desta célula viola a regra de validação',
        },
        list: {
            title: 'Lista suspensa',
            name: 'O valor contém um do intervalo',
            error: 'A entrada deve estar dentro do intervalo especificado',
        },
        listMultiple: {
            title: 'Lista suspensa - Múltipla',
        },
        decimal: {
            title: 'Número',
        },
        whole: {
            title: 'Número inteiro',
        },
        checkbox: {
            title: 'Caixa de seleção',
            error: 'O conteúdo desta célula viola sua regra de validação',
        },
        permission: {
            dialog: {
                setStyleErr: 'O intervalo está protegido e você não tem permissão para definir estilos. Para definir estilos, entre em contato com o criador.',
            },
        },
    },
};

export default locale;
