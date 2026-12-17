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
    'sheets-data-validation': {
        operators: {
            between: 'Entre',
            greaterThan: 'Supérieur à',
            greaterThanOrEqual: 'Supérieur ou égal à',
            lessThan: 'Inférieur à',
            lessThanOrEqual: 'Inférieur ou égal à',
            equal: 'Égal à',
            notEqual: 'Différent de',
            notBetween: 'Pas entre',
        },
        ruleName: {
            between: '{2} est entre {0} et {1}',
            greaterThan: '{2} est supérieur à {0}',
            greaterThanOrEqual: '{2} est supérieur ou égal à {0}',
            lessThan: '{2} est inférieur à {0}',
            lessThanOrEqual: '{2} est inférieur ou égal à {0}',
            equal: '{2} est égal à {0}',
            notEqual: '{2} est différent de {0}',
            notBetween: '{2} n\'est pas entre {0} et {1}',
            legal: 'est un {0} valide',
        },
        errorMsg: {
            between: 'La valeur doit être entre {0} et {1}',
            greaterThan: 'La valeur doit être supérieure à {0}',
            greaterThanOrEqual: 'La valeur doit être supérieure ou égale à {0}',
            lessThan: 'La valeur doit être inférieure à {0}',
            lessThanOrEqual: 'La valeur doit être inférieure ou égale à {0}',
            equal: 'La valeur doit être égale à {0}',
            notEqual: 'La valeur doit être différente de {0}',
            notBetween: 'La valeur ne doit pas être entre {0} et {1}',
            legal: 'La valeur doit être un {0} valide',
        },
        date: {
            operators: {
                between: 'Entre',
                greaterThan: 'Après',
                greaterThanOrEqual: 'Le ou après',
                lessThan: 'Avant',
                lessThanOrEqual: 'Le ou avant',
                equal: 'Égal à',
                notEqual: 'Différent de',
                notBetween: 'Pas entre',
            },
            ruleName: {
                between: '{2} est entre {0} et {1}',
                greaterThan: '{2} est après {0}',
                greaterThanOrEqual: '{2} est le ou après {0}',
                lessThan: '{2} est avant {0}',
                lessThanOrEqual: '{2} est le ou avant {0}',
                equal: '{2} est {0}',
                notEqual: '{2} n\'est pas {0}',
                notBetween: '{2} n\'est pas entre {0} et {1}',
                legal: 'est une date valide',
            },
            errorMsg: {
                between: 'La valeur doit être une date valide et entre {0} et {1}',
                greaterThan: 'La valeur doit être une date valide et après {0}',
                greaterThanOrEqual: 'La valeur doit être une date valide et le ou après {0}',
                lessThan: 'La valeur doit être une date valide et avant {0}',
                lessThanOrEqual: 'La valeur doit être une date valide et le ou avant {0}',
                equal: 'La valeur doit être une date valide et {0}',
                notEqual: 'La valeur doit être une date valide et non {0}',
                notBetween: 'La valeur doit être une date valide et non entre {0} et {1}',
                legal: 'La valeur doit être une date valide',
            },
            title: 'Date',
        },
        time: {
            title: 'Heure',
        },
        textLength: {
            errorMsg: {
                between: 'La longueur du texte doit être entre {0} et {1}',
                greaterThan: 'La longueur du texte doit être supérieure à {0}',
                greaterThanOrEqual: 'La longueur du texte doit être supérieure ou égale à {0}',
                lessThan: 'La longueur du texte doit être inférieure à {0}',
                lessThanOrEqual: 'La longueur du texte doit être inférieure ou égale à {0}',
                equal: 'La longueur du texte doit être {0}',
                notEqual: 'La longueur du texte doit être différente de {0}',
                notBetween: 'La longueur du texte ne doit pas être entre {0} et {1}',
            },
            title: 'Longueur du texte',
        },
        custom: {
            ruleName: 'La formule personnalisée est {0}',
            title: 'Formule personnalisée',
            error: 'Le contenu de cette cellule viole sa règle de validation',
        },
        validFail: {
            value: 'Veuillez entrer une valeur',
            number: 'Veuillez entrer un nombre ou une formule',
            formula: 'Veuillez entrer une formule',
            date: 'Veuillez entrer une date ou une formule',
            time: 'Veuillez entrer une heure ou une formule',
            list: 'Veuillez entrer des options',
            listInvalid: 'La source de la liste doit être une liste délimitée ou une référence à une seule ligne ou colonne',
            checkboxEqual: 'Entrez des valeurs différentes pour les contenus des cellules cochées et décochées.',
            listIntersects: 'La plage sélectionnée ne peut pas croiser le champ des règles',
            primitive: 'Les formules ne sont pas autorisées pour les valeurs personnalisées cochées et décochées.',
        },
        any: {
            title: 'N\'importe quelle valeur',
            error: 'Le contenu de cette cellule viole la règle de validation',
        },
        list: {
            title: 'Liste déroulante',
            name: 'La valeur contient une de la plage',
            error: 'L\'entrée doit être dans la plage spécifiée',
        },
        listMultiple: {
            title: 'Liste déroulante-Multiple',
        },
        decimal: {
            title: 'Nombre',
        },
        whole: {
            title: 'Entier',
        },
        checkbox: {
            title: 'Case à cocher',
            error: 'Le contenu de cette cellule viole sa règle de validation',
        },
        permission: {
            dialog: {
                setStyleErr: 'La plage est protégée, et vous n\'avez pas la permission de définir les styles. Pour définir les styles, veuillez contacter le créateur.',
            },
        },
    },
};

export default locale;
