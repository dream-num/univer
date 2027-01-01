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
            'smart-toggle-filter-tooltip': 'Alternar filtro',
            'clear-filter-criteria': 'Limpar condições de filtro',
            're-calc-filter-conditions': 'Recalcular condições de filtro',
        },
        shortcut: {
            'smart-toggle-filter': 'Alternar filtro',
        },
        permission: {
            filterErr: 'O intervalo está protegido e você não tem permissão para filtrar. Para filtrar, entre em contato com o criador.',
        },
        panel: {
            'clear-filter': 'Limpar filtro',
            cancel: 'Cancelar',
            confirm: 'Confirmar',
            mobile: {
                resize: 'Redimensionar o painel de filtro',
                back: 'Voltar',
                column: 'Coluna {0}',
                'previous-column': 'Coluna anterior',
                'next-column': 'Próxima coluna',
            },
            'by-values': 'Por valores',
            'by-colors': 'Por cores',
            'filter-by-cell-fill-color': 'Filtrar por cor de preenchimento da célula',
            'filter-by-cell-text-color': 'Filtrar por cor do texto da célula',
            'filter-by-color-none': 'A coluna contém apenas uma cor',
            'by-conditions': 'Por condições',
            'filter-only': 'Apenas Filtrar',
            'search-placeholder': 'Use espaço para separar palavras-chave',
            'select-all': 'Selecionar Todos',
            'clear-selection': 'Limpar seleção',
            'selection-count': 'Seleção: {0} de {1}',
            'date-hour': 'Hora {0}',
            'date-minute': 'Minuto {0}',
            'date-second': 'Segundo {0}',
            'unsupported-calendar': 'Este calendário é preservado, mas não pode ser editado. Limpe o filtro para selecionar novamente.',
            'search-replace-description': 'Substituir altera todas as seleções desta coluna. Adicionar mantém as outras seleções.',
            'replace-search-selection': 'Substituir pelos resultados selecionados',
            'append-search-selection': 'Adicionar resultados selecionados',
            'input-values-placeholder': 'Inserir Valores',
            and: 'E',
            or: 'OU',
            empty: '(vazio)',
            '?': 'Use "?" para representar um único caractere.',
            '*': 'Use "*" para representar vários caracteres.',
        },
        conditions: {
            none: 'Nenhum',
            empty: 'Está vazio',
            'not-empty': 'Não está vazio',
            'text-contains': 'O texto contém',
            'does-not-contain': 'O texto não contém',
            'starts-with': 'O texto começa com',
            'ends-with': 'O texto termina com',
            equals: 'O texto É igual A',
            'greater-than': 'Maior que',
            'greater-than-or-equal': 'Maior ou igual A',
            'less-than': 'Menor que',
            'less-than-or-equal': 'Menor ou igual A',
            equal: 'Igual',
            'not-equal': 'Diferente',
            between: 'Entre',
            'not-between': 'Não está entre',
            custom: 'Personalizado',
        },
        date: {
            1: 'Janeiro',
            2: 'Fevereiro',
            3: 'Março',
            4: 'Abril',
            5: 'Maio',
            6: 'Junho',
            7: 'Julho',
            8: 'Agosto',
            9: 'Setembro',
            10: 'Outubro',
            11: 'Novembro',
            12: 'Dezembro',
        },
        sync: {
            title: 'O filtro é visível para todos',
            statusTips: {
                on: 'Uma vez ativado, todos os colaboradores verão os resultados do filtro',
                off: 'Uma vez desativado, apenas você verá os resultados do filtro',
            },
            switchTips: {
                on: '"O filtro é visível para todos" está ativado, todos os colaboradores verão os resultados do filtro',
                off: '"O filtro é visível para todos" está desativado, apenas você verá os resultados do filtro',
            },
        },
    },
};

export default locale;
