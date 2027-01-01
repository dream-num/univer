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
    'find-replace': {
        toolbar: 'Localizar e substituir',
        mobile: {
            settings: 'Configurações de localizar e substituir',
            'settings-title': 'Configurações de Localizar e Substituir',
            'previous-match': 'Correspondência anterior',
            'next-match': 'Próxima correspondência',
            close: 'Fechar localizar e substituir',
        },
        shortcut: {
            'open-find-dialog': 'Abrir caixa de localização',
            'open-replace-dialog': 'Abrir caixa de substituição',
            'go-to-next-match': 'Ir para próxima correspondência',
            'go-to-previous-match': 'Ir para correspondência anterior',
            'focus-selection': 'Focar seleção',
            panel: 'Localizar e Substituir',
        },
        dialog: {
            title: 'Localizar',
            find: 'Localizar',
            replace: 'Substituir',
            'replace-all': 'Substituir tudo',
            'case-sensitive': 'Diferenciar maiúsculas/Minúsculas',
            'find-placeholder': 'Localizar',
            'advanced-finding': 'Pesquisa e substituição avançadas',
            'replace-placeholder': 'Digite o Texto de Substituição',
            'match-the-whole-cell': 'Corresponder à célula inteira',
            'match-the-whole-word': 'Corresponder palavra inteira',
            'find-direction': {
                title: 'Direção da Pesquisa',
                row: 'Pesquisar por linha',
                column: 'Pesquisar por coluna',
            },
            'find-scope': {
                title: 'Intervalo da Pesquisa',
                'current-sheet': 'Planilha atual',
                selection: 'Seleção atual',
                workbook: 'Pasta de trabalho',
            },
            'find-by': {
                title: 'Pesquisar por',
                value: 'Pesquisar por valor',
                formula: 'Localizar fórmula',
            },
            'no-match': 'Pesquisa concluída, mas nenhuma correspondência foi encontrada.',
            'no-result': 'Nenhum Resultado',
        },
        replace: {
            'all-success': 'Substituídas todas as {0} correspondências',
            'partial-success': '{0} correspondências substituídas, falha ao substituir {1}',
            'all-failure': 'Falha na substituição',
            confirm: {
                title: 'Tem certeza de que deseja substituir todas as correspondências?',
            },
        },
        button: {
            confirm: 'OK',
            cancel: 'Cancelar',
        },
    },
};

export default locale;
