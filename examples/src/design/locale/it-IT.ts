import design from '@univerjs/design/locale/it-IT';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Componenti',
        search: 'Cerca componente',
        empty: 'Nessun risultato',
        clear: 'Cancella ricerca',
        actions: 'Azioni',
        inputs: 'Moduli',
        pickers: 'Selettori',
        display: 'Dati',
        overlays: 'Sovrapposizioni',
        layout: 'Layout e contesto',
        preview: 'Anteprima',
        controls: 'Controlli',
        reset: 'Ripristina',
        grid: 'Griglia di punti',
        source: 'Sorgente',
        copy: 'Copia codice',
        link: 'Copia link',
        copied: 'Copiato',
        failed: 'Copia non riuscita. Seleziona e copia manualmente.',
        compare: 'Confronta',
    },
};

export default locale;
