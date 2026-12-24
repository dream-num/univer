import design from '@univerjs/design/locale/ca-ES';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Components',
        search: 'Cerca un component',
        empty: 'Cap resultat',
        clear: 'Esborra la cerca',
        actions: 'Accions',
        inputs: 'Formularis',
        pickers: 'Selectors',
        display: 'Dades',
        overlays: 'Superposicions',
        layout: 'Disseny i context',
        preview: 'Vista prèvia',
        controls: 'Controls',
        reset: 'Restableix',
        grid: 'Quadrícula de punts',
        source: 'Codi font',
        copy: 'Copia el codi',
        link: 'Copia l’enllaç',
        copied: 'Copiat',
        failed: 'No s’ha pogut copiar. Selecciona i copia el text manualment.',
        compare: 'Compara',
    },
};

export default locale;
