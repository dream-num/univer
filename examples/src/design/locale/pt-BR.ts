import design from '@univerjs/design/locale/pt-BR';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Componentes',
        search: 'Buscar componente',
        empty: 'Sem resultados',
        clear: 'Limpar pesquisa',
        actions: 'Ações',
        inputs: 'Formulários',
        pickers: 'Seletores',
        display: 'Exibição de dados',
        overlays: 'Sobreposições',
        layout: 'Layout e contexto',
        preview: 'Prévia',
        controls: 'Controles',
        reset: 'Redefinir',
        grid: 'Grade de pontos',
        source: 'Código-fonte',
        copy: 'Copiar código',
        link: 'Copiar link',
        copied: 'Copiado',
        failed: 'Falha ao copiar. Selecione e copie manualmente.',
        compare: 'Comparar',
    },
};

export default locale;
