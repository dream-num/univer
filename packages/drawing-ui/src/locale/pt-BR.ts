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
    'drawing-ui': {
        ole: {
            progressReading: 'Lendo anexo…',
            progressUploading: 'Enviando anexo…',
            progressCreating: 'Criando arquivo online…',
            progressSaving: 'Salvando link…',
            externalAttachment: 'Anexo vinculado',
            externalHint: 'O arquivo original deste anexo não está incorporado ao documento. A visualização e o download estão indisponíveis.',
            missingHint: 'Os dados deste anexo estão ausentes no documento. A visualização e o download estão indisponíveis.',
            unavailableSummary: 'Este documento contém {0} anexos indisponíveis. Seus espaços foram preservados. Passe o cursor sobre o ícone de aviso para ver o motivo.',
            rename: 'Renomear',
            saveName: 'Salvar nome',
            cancel: 'Cancelar',
            invalidName: 'Insira um nome de arquivo válido com até 255 caracteres.',
            renameFailed: 'Não foi possível renomear o anexo. Tente novamente.',
            actions: 'Ações do anexo',
            linkSaveFailed: 'O arquivo online foi criado, mas o link não pôde ser salvo. Tente salvar o link novamente.',
            conversionFailed: 'Não foi possível converter este anexo. Tente novamente.',
            converted: 'Conversão concluída',
            open: 'Abrir',
            converting: 'Convertendo…',
            openSlide: 'Abrir apresentação online em nova aba',
            openDoc: 'Abrir documento online em nova aba',
            openSheet: 'Abrir planilha online em nova aba',
            convertSlide: 'Converter em apresentação online',
            convertDoc: 'Converter em documento online',
            convertSheet: 'Converter em planilha online',
            nativePreviewHint: 'Se o navegador não conseguir exibir o arquivo, baixe o original.',
            attachment: 'Anexo OLE',
            external: 'Arquivo externo indisponível',
            missing: 'Dados do anexo indisponíveis',
            opaque: 'Binário OLE original (download disponível)',
            download: 'Baixar',
            preview: 'Visualizar',
            remove: 'Excluir',
            failed: 'Não foi possível ler o anexo original. Tente novamente.',
            unsupported: 'A prévia deste arquivo está indisponível. Você pode baixar o original.',
        },
        mobile: { close: 'Fechar', more: 'Mais' },
        'image-cropper': {
            error: 'Não é possível cortar objetos que não são imagens.',
        },
        objectListPanel: {
            title: 'Camadas',
            empty: 'Nenhum objeto',
            showAll: 'Mostrar tudo',
            hideAll: 'Ocultar tudo',
            lockAll: 'Bloquear tudo',
            unlockAll: 'Desbloquear tudo',
            moveForward: 'Trazer para frente',
            moveBackward: 'Enviar para tras',
            close: 'Fechar',
            show: 'Mostrar',
            hide: 'Ocultar',
            lock: 'Bloquear',
            unlock: 'Desbloquear',
            lockHint: 'Bloquear para evitar seleção acidental',
            unlockHint: 'Bloqueado. Clique para desbloquear',
            name: 'Nome',
            nameInput: 'Nome do objeto',
            description: 'Descricao',
            descriptionPlaceholder: 'Adicionar descricao',
            details: 'Detalhes',
            locate: 'Localizar',
            expand: 'Expandir',
            collapse: 'Recolher',
            dragToReorder: 'Arraste para reordenar',
            search: 'Pesquisar objetos',
            filterAll: 'Todos',
            filterHidden: 'Ocultos',
            filterLocked: 'Bloqueados',
            sectionCanvas: 'Camada da tela',
            sectionFloating: 'Camada flutuante',
            typeNames: {
                object: 'Objeto',
                shape: 'Forma',
                connector: 'Conector',
                image: 'Imagem',
                chart: 'Gráfico',
                table: 'Tabela',
                smartArt: 'SmartArt',
                video: 'Vídeo',
                group: 'Grupo',
                unit: 'Unidade',
                dom: 'DOM',
                text: 'Texto',
                placeholder: 'Espaço reservado',
                container: 'Contêiner',
            },
            noSelection: 'Selecione um objeto para editar seus detalhes',
        },
        'image-panel': {
            arrange: {
                title: 'Organizar',
                forward: 'Trazer para frente',
                backward: 'Enviar para trás',
                front: 'Trazer para a frente',
                back: 'Enviar para trás',
            },
            transform: {
                title: 'Transformar',
                rotate: 'Girar (°)',
                x: 'X (px)',
                y: 'Y (px)',
                width: 'Largura (px)',
                height: 'Altura (px)',
                lock: 'Bloquear proporção (%)',
            },
            crop: {
                cancel: 'Cancelar',
                apply: 'Concluído',
                title: 'Cortar',
                start: 'Iniciar corte',
                mode: 'Livre',
            },
            group: {
                title: 'Agrupar',
                group: 'Agrupar',
                unGroup: 'Desagrupar',
            },
            align: {
                title: 'Alinhar',
                default: 'Selecionar tipo de alinhamento',
                left: 'Alinhar à esquerda',
                center: 'Alinhar ao centro',
                right: 'Alinhar à direita',
                top: 'Alinhar ao topo',
                middle: 'Alinhar ao meio',
                bottom: 'Alinhar à base',
                horizon: 'Distribuir horizontalmente',
                vertical: 'Distribuir verticalmente',
            },
            null: 'Nenhum objeto selecionado',
        },
        'image-text-wrap': {
            title: 'Quebra de texto',
            square: 'Quadrado',
            topAndBottom: 'Superior e inferior',
            inline: 'Em linha com o texto',
            behindText: 'Atrás do texto',
            inFrontText: 'À frente do texto',
            tight: 'Justa',
            through: 'Através',
            polygon: 'Polígono',
        },
    },
};

export default locale;
