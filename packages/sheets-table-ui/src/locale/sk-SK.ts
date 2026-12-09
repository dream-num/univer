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
        defaultStyleNumber: 'Predvolený štýl {0}',
        customStyleNumber: 'Vlastný štýl {0}',
        removeCustomStyle: 'Odstrániť vlastný štýl {0}',
        calculatedColumn: 'Vypočítaný stĺpec',
        columnFormula: 'Vzorec',
        columnFormulaHint: 'Okamžite nahradí {0} dátových buniek bez hlavičky a súhrnu. Zastavenie zachová existujúce bunky. Zmenu možno vrátiť späť.',
        applyColumnFormula: 'Použiť na celý stĺpec',
        stopColumnFormula: 'Zastaviť automatické vypĺňanie',
        columnFormulaApplied: 'Nastavenie použité',
        settings: 'Nastavenia tabuľky',
        showFilterButtons: 'Zobraziť tlačidlá filtra',
        columnFilterButtons: 'Tlačidlá filtra stĺpcov',
        filterButtonsHint: 'Skrytie tlačidiel zachová existujúce kritériá filtra.',
        settingsError: 'Uloženie zlyhalo. Tabuľka sa mohla zmeniť. Znova otvorte nastavenia.',
        title: 'Tabuľka',
        selectRange: 'Vyberte rozsah tabuľky',
        rename: 'Premenovať tabuľku',
        renamePlaceholder: 'Zadajte názov tabuľky',
        updateRange: 'Aktualizovať rozsah tabuľky',
        tableRangeWithMergeError: 'Rozsah tabuľky sa nemôže prekrývať so zlúčenými bunkami',
        tableRangeWithOtherTableError: 'Rozsah tabuľky sa nemôže prekrývať s inými tabuľkami',
        tableRangeSingleRowError: 'Rozsah tabuľky nemôže byť jeden riadok',
        updateError: 'Rozsah tabuľky nemožno nastaviť na oblasť, ktorá sa neprekrýva s pôvodnou a nie je v tom istom riadku',
        tableStyle: 'Štýl tabuľky',
        defaultStyle: 'Predvolený štýl',
        customStyle: 'Vlastný štýl',
        customTooMore: 'Počet vlastných tém presahuje maximálny limit, odstráňte niektoré nepotrebné témy a pridajte ich znova',
        setTheme: 'Nastaviť tému tabuľky',
        removeTable: 'Odstrániť tabuľku',
        cancel: 'Zrušiť',
        confirm: 'Potvrdiť',
        header: 'Hlavička',
        footer: 'Päta',
        firstLine: 'Prvý riadok',
        secondLine: 'Druhý riadok',
        tableNameError: 'Názov tabuľky nesmie obsahovať medzery, nesmie začínať číslom a nesmie byť zhodný s existujúcim názvom tabuľky',
        columnMenu: {
            'insert-left': 'Vložiť 1 stĺpec tabuľky vľavo',
            'insert-right': 'Vložiť 1 stĺpec tabuľky vpravo',
            delete: 'Odstrániť stĺpec tabuľky',
        },

        sort: {
            'sort-asc': 'Vzostupne',
            'sort-desc': 'Zostupne',
        },

        insert: {
            main: 'Vložiť tabuľku',
            row: 'Vložiť riadok tabuľky',
            col: 'Vložiť stĺpec tabuľky',
        },

        remove: {
            main: 'Odstrániť tabuľku',
            row: 'Odstrániť riadok tabuľky',
            col: 'Odstrániť stĺpec tabuľky',
        },
        condition: {
            string: 'Text',
            number: 'Číslo',
            date: 'Dátum',

            empty: '(Prázdne)',
        },
        string: {
            compare: {
                equal: 'Rovné',
                notEqual: 'Nerovné',
                contains: 'Obsahuje',
                notContains: 'Neobsahuje',
                startsWith: 'Začína na',
                endsWith: 'Končí na',
            },
        },
        number: {
            compare: {
                equal: 'Rovné',
                notEqual: 'Nerovné',
                greaterThan: 'Väčšie ako',
                greaterThanOrEqual: 'Väčšie alebo rovné',
                lessThan: 'Menšie ako',
                lessThanOrEqual: 'Menšie alebo rovné',
                between: 'Medzi',
                notBetween: 'Nie medzi',
                above: 'Nad',
                below: 'Pod',
                topN: 'Horných {0}',
            },
        },
        date: {
            compare: {
                equal: 'Rovné',
                notEqual: 'Nerovné',
                after: 'Po',
                afterOrEqual: 'Po alebo v',
                before: 'Pred',
                beforeOrEqual: 'Pred alebo v',
                between: 'Medzi',
                notBetween: 'Nie medzi',
                today: 'Dnes',
                yesterday: 'Včera',
                tomorrow: 'Zajtra',
                thisWeek: 'Tento týždeň',
                lastWeek: 'Minulý týždeň',
                nextWeek: 'Budúci týždeň',
                thisMonth: 'Tento mesiac',
                lastMonth: 'Minulý mesiac',
                nextMonth: 'Budúci mesiac',
                thisQuarter: 'Tento štvrťrok',
                lastQuarter: 'Minulý štvrťrok',
                nextQuarter: 'Budúci štvrťrok',
                thisYear: 'Tento rok',
                nextYear: 'Budúci rok',
                lastYear: 'Minulý rok',
                quarter: 'Podľa štvrťroka',
                month: 'Podľa mesiaca',
                q1: 'Prvý štvrťrok',
                q2: 'Druhý štvrťrok',
                q3: 'Tretí štvrťrok',
                q4: 'Štvrtý štvrťrok',
                m1: 'Január',
                m2: 'Február',
                m3: 'Marec',
                m4: 'Apríl',
                m5: 'Máj',
                m6: 'Jún',
                m7: 'Júl',
                m8: 'August',
                m9: 'September',
                m10: 'Október',
                m11: 'November',
                m12: 'December',
            },
        },
        filter: {
            'date-hour': 'Hodina {0}',
            'date-minute': 'Minúta {0}',
            'date-second': 'Sekunda {0}',
            'unsupported-calendar': 'Tento kalendár sa zachová, ale nedá sa upravovať. Vymažte filter a vyberte znova.',
            'search-replace-description': 'Nahradenie zmení celý výber v stĺpci. Pridanie zachová ostatný výber.',
            'replace-search-selection': 'Nahradiť vybranými výsledkami',
            'append-search-selection': 'Pridať vybrané výsledky',
            'clear-selection': 'Zrušiť výber',
            'reselect-date-groups': 'Znova vybrať podľa skupín dátumov',
            'reselect-date-groups-description': 'Potvrdenie nahradí celé pravidlo vylúčenia. Zrušenie zachová pôvodné pravidlo.',
            title: 'Filter',
            'by-values': 'Podľa hodnôt',
            'by-colors': 'Podľa farieb',
            'by-conditions': 'Podľa podmienok',
            back: 'Späť',
            resize: 'Zmeniť veľkosť',
            'filter-by-cell-fill-color': 'Farba výplne bunky',
            'filter-by-cell-text-color': 'Farba textu bunky',
            'filter-by-color-none': 'Tento stĺpec obsahuje iba jednu farbu',
            'clear-filter': 'Vymazať filter',
            cancel: 'Zrušiť',
            confirm: 'Potvrdiť',
            'search-values': 'Hľadať hodnoty filtra',
            'search-placeholder': 'Použite medzeru na oddelenie kľúčových slov',
            'input-values-placeholder': 'Zadajte hodnoty',
            'select-all': 'Vybrať všetko',
        },
    },
};

export default locale;
