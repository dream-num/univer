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
    'sheets-table-ui': {
        defaultStyleNumber: 'Estilo padrão {0}',
        customStyleNumber: 'Estilo personalizado {0}',
        removeCustomStyle: 'Excluir estilo personalizado {0}',
        calculatedColumn: 'Coluna calculada',
        columnFormula: 'Fórmula',
        columnFormulaHint: 'Substitui imediatamente {0} células de dados, exceto cabeçalho e totais. Parar mantém as células existentes. É possível desfazer.',
        applyColumnFormula: 'Aplicar à coluna inteira',
        stopColumnFormula: 'Parar preenchimento automático',
        columnFormulaApplied: 'Configuração aplicada',
        settings: 'Configurações da tabela',
        showFilterButtons: 'Mostrar botões de filtro',
        columnFilterButtons: 'Botões de filtro das colunas',
        filterButtonsHint: 'Ocultar os botões mantém os critérios de filtro existentes.',
        settingsError: 'Não foi possível salvar. A tabela pode ter mudado. Reabra as configurações.',
        title: 'Tabela',
        selectRange: 'Selecionar intervalo da tabela',
        rename: 'Renomear tabela',
        renamePlaceholder: 'Digite o nome da tabela',
        updateRange: 'Atualizar Intervalo da Tabela',
        tableRangeWithMergeError: 'O intervalo da tabela não pode sobrepor células mescladas',
        tableRangeWithOtherTableError: 'O intervalo da tabela não pode sobrepor outras tabelas',
        tableRangeSingleRowError: 'O intervalo da tabela não pode ser uma única linha',
        updateError: 'Não é possível definir o intervalo da tabela para uma área que não se sobreponha à original e não esteja na mesma linha',
        tableStyle: 'Estilo da tabela',
        defaultStyle: 'Estilo Padrão',
        customStyle: 'Estilo Personalizado',
        customTooMore: 'O número de temas personalizados excede o limite máximo. Exclua alguns temas desnecessários e adicione-os novamente',
        setTheme: 'Definir Tema da Tabela',
        removeTable: 'Remover Tabela',
        cancel: 'Cancelar',
        confirm: 'Confirmar',
        header: 'Cabeçalho',
        footer: 'Rodapé',
        firstLine: 'Primeira linha',
        secondLine: 'Segunda linha',
        tableNameError: 'O nome da tabela não pode conter espaços, não pode começar com um número e não pode ser idêntico ao nome de uma tabela existente',
        columnMenu: {
            'insert-left': 'Inserir 1 coluna à esquerda',
            'insert-right': 'Inserir 1 coluna à direita',
            delete: 'Excluir coluna da tabela',
        },

        sort: {
            'sort-asc': 'Crescente',
            'sort-desc': 'Decrescente',
        },

        insert: {
            main: 'Inserir tabela',
            row: 'Inserir linha na tabela',
            col: 'Inserir coluna na tabela',
        },

        remove: {
            main: 'Remover tabela',
            row: 'Remover linha da tabela',
            col: 'Remover coluna da tabela',
        },
        condition: {
            string: 'Texto',
            number: 'Número',
            date: 'Data',

            empty: '(Vazio)',
        },
        string: {
            compare: {
                equal: 'Igual a',
                notEqual: 'Diferente de',
                contains: 'Contém',
                notContains: 'Não contém',
                startsWith: 'Começa com',
                endsWith: 'Termina com',
            },
        },
        number: {
            compare: {
                equal: 'Igual a',
                notEqual: 'Diferente de',
                greaterThan: 'Maior que',
                greaterThanOrEqual: 'Maior ou igual a',
                lessThan: 'Menor que',
                lessThanOrEqual: 'Menor ou igual a',
                between: 'Entre',
                notBetween: 'Não está entre',
                above: 'Acima',
                below: 'Abaixo',
                topN: 'Superior {0}',
            },
        },
        date: {
            compare: {
                equal: 'Igual a',
                notEqual: 'Diferente de',
                after: 'Depois',
                afterOrEqual: 'Depois ou igual a',
                before: 'Antes',
                beforeOrEqual: 'Antes ou igual a',
                between: 'Entre',
                notBetween: 'Não está entre',
                today: 'Hoje',
                yesterday: 'Ontem',
                tomorrow: 'Amanhã',
                thisWeek: 'Esta semana',
                lastWeek: 'Semana passada',
                nextWeek: 'Próxima semana',
                thisMonth: 'Este mês',
                lastMonth: 'Mês passado',
                nextMonth: 'Próximo mês',
                thisQuarter: 'Este trimestre',
                lastQuarter: 'Trimestre passado',
                nextQuarter: 'Próximo trimestre',
                thisYear: 'Este ano',
                nextYear: 'Próximo ano',
                lastYear: 'Ano passado',
                quarter: 'Por trimestre',
                month: 'Por mês',
                q1: 'Primeiro trimestre',
                q2: 'Segundo trimestre',
                q3: 'Terceiro trimestre',
                q4: 'Quarto trimestre',
                m1: 'Janeiro',
                m2: 'Fevereiro',
                m3: 'Março',
                m4: 'Abril',
                m5: 'Maio',
                m6: 'Junho',
                m7: 'Julho',
                m8: 'Agosto',
                m9: 'Setembro',
                m10: 'Outubro',
                m11: 'Novembro',
                m12: 'Dezembro',
            },
        },
        filter: {
            'date-hour': 'Hora {0}',
            'date-minute': 'Minuto {0}',
            'date-second': 'Segundo {0}',
            'unsupported-calendar': 'Este calendário é preservado, mas não pode ser editado. Limpe o filtro para selecionar novamente.',
            'search-replace-description': 'Substituir altera todas as seleções desta coluna. Adicionar mantém as outras seleções.',
            'replace-search-selection': 'Substituir pelos resultados selecionados',
            'append-search-selection': 'Adicionar resultados selecionados',
            'clear-selection': 'Limpar seleção',
            'reselect-date-groups': 'Selecionar novamente por grupos de datas',
            'reselect-date-groups-description': 'A confirmação substitui toda a regra de exclusão. Cancelar mantém a regra original.',
            title: 'Filtro',
            'by-values': 'Por valores',
            'by-colors': 'Por cores',
            'by-conditions': 'Por condições',
            back: 'Voltar',
            resize: 'Redimensionar',
            'filter-by-cell-fill-color': 'Cor de preenchimento da célula',
            'filter-by-cell-text-color': 'Cor do texto da célula',
            'filter-by-color-none': 'Esta coluna contém apenas uma cor',
            'clear-filter': 'Limpar filtro',
            cancel: 'Cancelar',
            confirm: 'Confirmar',
            'search-values': 'Pesquisar valores do filtro',
            'search-placeholder': 'Use espaço para separar palavras-chave',
            'input-values-placeholder': 'Inserir valores',
            'select-all': 'Selecionar Tudo',
        },
    },
};

export default locale;
