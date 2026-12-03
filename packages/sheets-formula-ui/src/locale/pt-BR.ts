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
    'sheets-formula-ui': {
        calculation: {
            circularTitle: 'Referência circular',
            title: 'Opções de cálculo',
            enable: 'Habilitar cálculo iterativo',
            iterations: 'Iterações máximas (1–{0})',
            change: 'Alteração máxima',
            workbook: 'As configurações se aplicam à pasta de trabalho atual.',
            invalidIterations: 'O número máximo de iterações deve ser um inteiro de 1 a {0}.',
            invalidChange: 'A alteração máxima deve ser um número positivo e finito.',
            cancel: 'Cancelar',
            confirm: 'OK',
            circular: 'Esta fórmula contém uma referência circular. Abra as opções de cálculo para habilitar o cálculo iterativo.',
            action: 'Cálculo iterativo',
        },

        shortcut: {
            'quick-sum': 'Soma Rápida',
            'toggle-show-formulas': 'Mostrar fórmulas',
        },
        showFormulas: {
            tooltip: 'Mostrar fórmulas',
        },

        insert: {
            tooltip: 'Funções',
            common: 'Funções Comuns',
        },
        prompt: {
            helpExample: 'EXEMPLO',
            helpAbstract: 'SOBRE',
            required: 'Obrigatório.',
            optional: 'Opcional.',
        },
        error: {
            title: 'Erro',
            divByZero: 'Erro de divisão por zero',
            name: 'Erro de nome inválido',
            value: 'Erro no valor',
            num: 'Erro numérico',
            na: 'Erro de valor não disponível',
            cycle: 'Erro de referência circular',
            ref: 'Erro de referência de célula inválida',
            spill: 'O intervalo de derramamento não está em branco',
            calc: 'Erro de cálculo',
            error: 'Erro',
            connect: 'Obtendo dados',
            null: 'Erro Nulo',
        },

        functionType: {
            financial: 'Financeira',
            date: 'Data e Hora',
            math: 'Matemática e Trigonométrica',
            statistical: 'Estatística',
            lookup: 'Procura e Referência',
            database: 'Banco de Dados',
            text: 'Texto',
            logical: 'Lógica',
            information: 'Informação',
            engineering: 'Engenharia',
            cube: 'Cubo',
            compatibility: 'Compatibilidade',
            web: 'Web',
            array: 'Matriz',
            univer: 'Univer',
            user: 'Definida pelo Usuário',
            definedname: 'Nome Definido',
        },
        moreFunctions: {
            confirm: 'Confirmar',
            prev: 'Anterior',
            next: 'Próxima',
            searchFunctionPlaceholder: 'Pesquisar função',
            allFunctions: 'Todas as Funções',
            syntax: 'SINTAXE',
        },
        mobileFunction: {
            title: 'Inserir função',
            recommended: 'Recomendadas',
            recent: 'Recentes',
            details: 'Detalhes',
            insert: 'Inserir função',
            empty: 'Nenhuma função',
            close: 'Fechar',
        },
        operation: {
            copyFormulaOnly: 'Copiar Apenas Fórmula',
            pasteFormula: 'Colar Fórmula',
        },

        rangeSelector: {
            title: 'Selecionar um intervalo de dados',
            removeRange: 'Remover intervalo {0}',
            addAnotherRange: 'Adicionar intervalo',
            buttonTooltip: 'Selecionar intervalo de dados',
            placeHolder: 'Selecione o intervalo ou digite.',
            confirm: 'Confirmar',
            cancel: 'Cancelar',
        },
    },
};

export default locale;
