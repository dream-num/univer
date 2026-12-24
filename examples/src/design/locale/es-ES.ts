import design from '@univerjs/design/locale/es-ES';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Componentes',
        search: 'Buscar componente',
        empty: 'Sin resultados',
        clear: 'Borrar búsqueda',
        actions: 'Acciones',
        inputs: 'Formularios',
        pickers: 'Selectores',
        display: 'Datos',
        overlays: 'Superposiciones',
        layout: 'Diseño y contexto',
        preview: 'Vista previa',
        controls: 'Controles',
        reset: 'Restablecer',
        grid: 'Cuadrícula de puntos',
        source: 'Código fuente',
        copy: 'Copiar código',
        link: 'Copiar enlace',
        copied: 'Copiado',
        failed: 'Error al copiar. Selecciona y copia el texto manualmente.',
        compare: 'Comparar',
    },
};

export default locale;
