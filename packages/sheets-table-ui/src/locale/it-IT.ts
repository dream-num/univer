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
    'sheets-table-ui': {
        defaultStyleNumber: 'Stile predefinito {0}',
        customStyleNumber: 'Stile personalizzato {0}',
        removeCustomStyle: 'Elimina lo stile personalizzato {0}',
        calculatedColumn: 'Colonna calcolata',
        columnFormula: 'Formula',
        columnFormulaHint: 'Sostituisce subito {0} celle dati, escluse intestazione e totali. Arrestare mantiene le celle esistenti. È possibile annullare.',
        applyColumnFormula: 'Applica a tutta la colonna',
        stopColumnFormula: 'Arresta riempimento automatico',
        columnFormulaApplied: 'Impostazione applicata',
        settings: 'Impostazioni tabella',
        showFilterButtons: 'Mostra pulsanti filtro',
        columnFilterButtons: 'Pulsanti filtro delle colonne',
        filterButtonsHint: 'Nascondere i pulsanti mantiene i criteri di filtro esistenti.',
        settingsError: 'Salvataggio non riuscito. La tabella potrebbe essere cambiata. Riapri le impostazioni.',
        title: 'Tabella',
        selectRange: 'Seleziona intervallo tabella',
        rename: 'Rinomina tabella',
        renamePlaceholder: 'Inserisci nome tabella',
        updateRange: 'Aggiorna Intervallo Tabella',
        tableRangeWithMergeError: 'L\'intervallo tabella non può sovrapporsi a celle unite',
        tableRangeWithOtherTableError: 'L\'intervallo tabella non può sovrapporsi ad altre tabelle',
        tableRangeSingleRowError: 'L\'intervallo tabella non può essere una singola riga',
        updateError: 'Impossibile impostare l\'intervallo tabella su un\'area che non si sovrappone all\'originale e non si trova nella stessa riga',
        tableStyle: 'Stile tabella',
        defaultStyle: 'Stile Predefinito',
        customStyle: 'Stile Personalizzato',
        customTooMore: 'Il numero di temi personalizzati supera il limite massimo, elimina alcuni temi non necessari e aggiungili nuovamente',
        setTheme: 'Imposta Tema Tabella',
        removeTable: 'Rimuovi Tabella',
        cancel: 'Annulla',
        confirm: 'Conferma',
        header: 'Intestazione',
        footer: 'Piè di pagina',
        firstLine: 'Prima riga',
        secondLine: 'Seconda riga',
        tableNameError: 'Il nome tabella non può contenere spazi, non può iniziare con un numero e non può essere identico a un nome tabella esistente',
        columnMenu: {
            'insert-left': 'Inserisci 1 colonna tabella a sinistra',
            'insert-right': 'Inserisci 1 colonna tabella a destra',
            delete: 'Elimina colonna tabella',
        },

        sort: {
            'sort-asc': 'Crescente',
            'sort-desc': 'Decrescente',
        },

        insert: {
            main: 'Inserisci tabella',
            row: 'Inserisci riga tabella',
            col: 'Inserisci colonna tabella',
        },

        remove: {
            main: 'Rimuovi tabella',
            row: 'Rimuovi riga tabella',
            col: 'Rimuovi colonna tabella',
        },
        condition: {
            string: 'Testo',
            number: 'Numero',
            date: 'Data',

            empty: '(Vuoto)',
        },
        string: {
            compare: {
                equal: 'Uguale a',
                notEqual: 'Diverso da',
                contains: 'Contiene',
                notContains: 'Non contiene',
                startsWith: 'Inizia con',
                endsWith: 'Termina con',
            },
        },
        number: {
            compare: {
                equal: 'Uguale a',
                notEqual: 'Diverso da',
                greaterThan: 'Maggiore di',
                greaterThanOrEqual: 'Maggiore o uguale a',
                lessThan: 'Minore di',
                lessThanOrEqual: 'Minore o uguale a',
                between: 'Compreso tra',
                notBetween: 'Non compreso tra',
                above: 'Sopra',
                below: 'Sotto',
                topN: 'Superiore {0}',
            },
        },
        date: {
            compare: {
                equal: 'Uguale a',
                notEqual: 'Diverso da',
                after: 'Dopo',
                afterOrEqual: 'Dopo o uguale a',
                before: 'Prima',
                beforeOrEqual: 'Prima o uguale a',
                between: 'Compreso tra',
                notBetween: 'Non compreso tra',
                today: 'Oggi',
                yesterday: 'Ieri',
                tomorrow: 'Domani',
                thisWeek: 'Questa settimana',
                lastWeek: 'Settimana scorsa',
                nextWeek: 'Settimana prossima',
                thisMonth: 'Questo mese',
                lastMonth: 'Mese scorso',
                nextMonth: 'Mese prossimo',
                thisQuarter: 'Questo trimestre',
                lastQuarter: 'Trimestre scorso',
                nextQuarter: 'Trimestre prossimo',
                thisYear: 'Questo anno',
                nextYear: 'Anno prossimo',
                lastYear: 'Anno scorso',
                quarter: 'Per trimestre',
                month: 'Per mese',
                q1: 'Primo trimestre',
                q2: 'Secondo trimestre',
                q3: 'Terzo trimestre',
                q4: 'Quarto trimestre',
                m1: 'Gennaio',
                m2: 'Febbraio',
                m3: 'Marzo',
                m4: 'Aprile',
                m5: 'Maggio',
                m6: 'Giugno',
                m7: 'Luglio',
                m8: 'Agosto',
                m9: 'Settembre',
                m10: 'Ottobre',
                m11: 'Novembre',
                m12: 'Dicembre',
            },
        },
        filter: {
            'date-hour': 'Ora {0}',
            'date-minute': 'Minuto {0}',
            'date-second': 'Secondo {0}',
            'unsupported-calendar': 'Questo calendario viene conservato ma non può essere modificato. Cancella il filtro per selezionare di nuovo.',
            'search-replace-description': 'Sostituire modifica tutte le selezioni della colonna. Aggiungere mantiene le altre selezioni.',
            'replace-search-selection': 'Sostituisci con i risultati selezionati',
            'append-search-selection': 'Aggiungi i risultati selezionati',
            'clear-selection': 'Deseleziona tutto',
            'reselect-date-groups': 'Riseleziona per gruppi di date',
            'reselect-date-groups-description': 'La conferma sostituisce l’intera regola di esclusione. Annulla mantiene la regola originale.',
            title: 'Filtro',
            'by-values': 'Per valori',
            'by-colors': 'Per colori',
            'by-conditions': 'Per condizioni',
            back: 'Indietro',
            resize: 'Ridimensiona',
            'filter-by-cell-fill-color': 'Colore di riempimento cella',
            'filter-by-cell-text-color': 'Colore testo cella',
            'filter-by-color-none': 'Questa colonna contiene un solo colore',
            'clear-filter': 'Cancella filtro',
            cancel: 'Annulla',
            confirm: 'Conferma',
            'search-values': 'Cerca valori del filtro',
            'search-placeholder': 'Usa lo spazio per separare le parole chiave',
            'input-values-placeholder': 'Inserisci valori',
            'select-all': 'Seleziona Tutto',
        },
    },
};

export default locale;
