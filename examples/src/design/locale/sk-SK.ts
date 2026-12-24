import design from '@univerjs/design/locale/sk-SK';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Komponenty',
        search: 'Hľadať komponent',
        empty: 'Žiadne výsledky',
        clear: 'Vymazať hľadanie',
        actions: 'Akcie',
        inputs: 'Formuláre',
        pickers: 'Výbery',
        display: 'Údaje',
        overlays: 'Prekrytia',
        layout: 'Rozloženie a kontext',
        preview: 'Náhľad',
        controls: 'Parametre',
        reset: 'Obnoviť',
        grid: 'Bodová mriežka',
        source: 'Zdrojový kód',
        copy: 'Kopírovať kód',
        link: 'Kopírovať odkaz',
        copied: 'Skopírované',
        failed: 'Kopírovanie zlyhalo. Vyberte a skopírujte ručne.',
        compare: 'Porovnať',
    },
};

export default locale;
