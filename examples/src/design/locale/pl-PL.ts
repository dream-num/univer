import design from '@univerjs/design/locale/pl-PL';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Komponenty',
        search: 'Szukaj komponentu',
        empty: 'Brak wyników',
        clear: 'Wyczyść wyszukiwanie',
        actions: 'Akcje',
        inputs: 'Formularze',
        pickers: 'Selektory',
        display: 'Dane',
        overlays: 'Nakładki',
        layout: 'Układ i kontekst',
        preview: 'Podgląd',
        controls: 'Ustawienia',
        reset: 'Resetuj',
        grid: 'Siatka punktów',
        source: 'Kod źródłowy',
        copy: 'Kopiuj kod',
        link: 'Kopiuj link',
        copied: 'Skopiowano',
        failed: 'Błąd kopiowania. Zaznacz i skopiuj ręcznie.',
        compare: 'Porównaj',
    },
};

export default locale;
