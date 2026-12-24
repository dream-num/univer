import design from '@univerjs/design/locale/fr-FR';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Composants',
        search: 'Rechercher un composant',
        empty: 'Aucun résultat',
        clear: 'Effacer la recherche',
        actions: 'Actions',
        inputs: 'Formulaires',
        pickers: 'Sélecteurs',
        display: 'Affichage des données',
        overlays: 'Superposition',
        layout: 'Disposition et contexte',
        preview: 'Aperçu',
        controls: 'Paramètres',
        reset: 'Réinitialiser',
        grid: 'Grille de points',
        source: 'Source',
        copy: 'Copier le code',
        link: 'Copier le lien',
        copied: 'Copié',
        failed: 'Échec de la copie. Sélectionnez le texte et copiez-le manuellement.',
        compare: 'Comparer',
    },
};

export default locale;
