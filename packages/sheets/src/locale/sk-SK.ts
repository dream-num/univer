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
    sheets: {
        tabs: {
            sheetCopy: '(Kópia{0})',
            sheet: 'Hárok',
        },
        info: {
            overlappingSelections: 'Na prekrývajúcich sa výberoch nie je možné použiť tento príkaz',
            acrossMergedCell: 'Cez zlúčenú bunku',
            partOfCell: 'Je vybraná iba časť zlúčenej bunky',
            hideSheet: 'Po skrytí tohto hárka nebude viditeľný žiadny hárok',
            sheetNameAlreadyExists: 'Názov hárka už existuje. Zadajte iný názov.',
        },
        definedName: {
            nameEmpty: 'Názov nemôže byť prázdny',
            nameDuplicate: 'Názov už existuje',
            nameInvalid: 'Názov je neplatný',
            nameSheetConflict: 'Názov je v konflikte s názvom hárka',
            formulaOrRefStringEmpty: 'Vzorec alebo referenčný reťazec nemôže byť prázdny',
            nameConflict: 'Názov je v konflikte s názvom funkcie',
            defaultName: 'DefinovanýNázov',
        },
        permission: {
            dialog: {
                autoFillErr: 'Rozsah je chránený a nemáte oprávnenie na automatické dopĺňanie. Ak chcete použiť automatické dopĺňanie, kontaktujte autora.',
                editErr: 'Rozsah je chránený a nemáte oprávnenie na úpravy. Ak chcete upravovať, kontaktujte autora.',
                formulaErr: 'Rozsah alebo referenčný rozsah je chránený a nemáte oprávnenie na úpravu. Ak chcete upravovať, kontaktujte autora.',
                insertOrDeleteMoveRangeErr: 'Vložený alebo odstránený rozsah sa prekrýva s chráneným rozsahom a táto operácia zatiaľ nie je podporovaná.',
                insertRowColErr: 'Rozsah je chránený a nemáte oprávnenie vkladať riadky a stĺpce. Ak chcete vložiť riadky a stĺpce, kontaktujte autora.',
                manageProtectionErr: 'Nemáte oprávnenie spravovať ochranu hárkov alebo rozsahov. Ak chcete spravovať ochranu, kontaktujte autora.',
                moveRangeErr: 'Rozsah je chránený a nemáte oprávnenie presúvať výber. Ak chcete presúvať výber, kontaktujte autora.',
                moveRowColErr: 'Rozsah je chránený a nemáte oprávnenie presúvať riadky a stĺpce. Ak chcete presúvať riadky a stĺpce, kontaktujte autora.',
                operatorSheetErr: 'Nemáte oprávnenie pracovať s hárkom. Ak chcete pracovať s hárkom, kontaktujte autora.',
                removeRowColErr: 'Rozsah je chránený a nemáte oprávnenie odstraňovať riadky a stĺpce. Ak chcete odstrániť riadky a stĺpce, kontaktujte autora.',
                setRowColStyleErr: 'Rozsah je chránený a nemáte oprávnenie nastavovať štýly riadkov a stĺpcov. Ak chcete nastavovať štýly riadkov a stĺpcov, kontaktujte autora.',
                setStyleErr: 'Rozsah je chránený a nemáte oprávnenie nastavovať štýly. Ak chcete nastavovať štýly, kontaktujte autora.',
                workbookEditErr: 'Nemáte oprávnenie upravovať zošit. Ak chcete upravovať zošit, kontaktujte autora.',
            },
        },
        autoFill: {
            copy: 'Kopírovať bunku',
            series: 'Vyplniť sériu',
            formatOnly: 'Iba formát',
            noFormat: 'Žiadny formát',
        },
        merge: {
            confirm: {
                title: 'Pokračovanie v zlúčení zachová iba hodnotu hornej ľavej bunky, ostatné hodnoty sa zahodia. Ste si istí, že chcete pokračovať?',
                cancel: 'Zrušiť zlúčenie',
                confirm: 'Pokračovať v zlúčení',
                warning: 'Varovanie',
            },
        },
    },
};

export default locale;
