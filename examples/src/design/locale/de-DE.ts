import design from '@univerjs/design/locale/de-DE';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Komponenten',
        search: 'Komponente suchen',
        empty: 'Keine Treffer',
        clear: 'Suche löschen',
        actions: 'Aktionen',
        inputs: 'Formulare',
        pickers: 'Auswahl',
        display: 'Datenanzeige',
        overlays: 'Überlagerungen',
        layout: 'Layout und Kontext',
        preview: 'Vorschau',
        controls: 'Eigenschaften',
        reset: 'Zurücksetzen',
        grid: 'Punktraster',
        source: 'Quellcode',
        copy: 'Code kopieren',
        link: 'Link kopieren',
        copied: 'Kopiert',
        failed: 'Kopieren fehlgeschlagen. Bitte manuell auswählen und kopieren.',
        compare: 'Vergleichen',
    },
};

export default locale;
