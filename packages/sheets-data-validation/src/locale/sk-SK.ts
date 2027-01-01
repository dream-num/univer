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
            between: 'Medzi',
            greaterThan: 'Väčšie ako',
            greaterThanOrEqual: 'Väčšie alebo rovné',
            lessThan: 'Menšie ako',
            lessThanOrEqual: 'Menšie alebo rovné',
            equal: 'Rovné',
            notEqual: 'Nerovné',
            notBetween: 'Nie medzi',
        },
        ruleName: {
            between: '{2} je medzi {0} a {1}',
            greaterThan: '{2} je väčšie ako {0}',
            greaterThanOrEqual: '{2} je väčšie alebo rovné {0}',
            lessThan: '{2} je menšie ako {0}',
            lessThanOrEqual: '{2} je menšie alebo rovné {0}',
            equal: '{2} je rovné {0}',
            notEqual: '{2} nie je rovné {0}',
            notBetween: '{2} nie je medzi {0} a {1}',
            legal: 'Je platný {0}',
        },
        errorMsg: {
            between: 'Hodnota musí byť medzi {0} a {1}',
            greaterThan: 'Hodnota musí byť väčšia ako {0}',
            greaterThanOrEqual: 'Hodnota musí byť väčšia alebo rovná {0}',
            lessThan: 'Hodnota musí byť menšia ako {0}',
            lessThanOrEqual: 'Hodnota musí byť menšia alebo rovná {0}',
            equal: 'Hodnota musí byť rovná {0}',
            notEqual: 'Hodnota nesmie byť rovná {0}',
            notBetween: 'Hodnota nesmie byť medzi {0} a {1}',
            legal: 'Hodnota musí byť platný {0}',
        },
        date: {
            operators: {
                between: 'Medzi',
                greaterThan: 'Po',
                greaterThanOrEqual: 'V alebo po',
                lessThan: 'Pred',
                lessThanOrEqual: 'V alebo pred',
                equal: 'Rovné',
                notEqual: 'Nerovné',
                notBetween: 'Nie medzi',
            },
            ruleName: {
                between: '{2} je medzi {0} a {1}',
                greaterThan: '{2} je po {0}',
                greaterThanOrEqual: '{2} je v alebo po {0}',
                lessThan: '{2} je pred {0}',
                lessThanOrEqual: '{2} je v alebo pred {0}',
                equal: '{2} je {0}',
                notEqual: '{2} nie je {0}',
                notBetween: '{2} nie je medzi {0} a {1}',
                legal: 'je platný dátum',
            },
            errorMsg: {
                between: 'Hodnota musí byť platný dátum a medzi {0} a {1}',
                greaterThan: 'Hodnota musí byť platný dátum a po {0}',
                greaterThanOrEqual: 'Hodnota musí byť platný dátum a v alebo po {0}',
                lessThan: 'Hodnota musí byť platný dátum a pred {0}',
                lessThanOrEqual: 'Hodnota musí byť platný dátum a v alebo pred {0}',
                equal: 'Hodnota musí byť platný dátum a {0}',
                notEqual: 'Hodnota musí byť platný dátum a nie {0}',
                notBetween: 'Hodnota musí byť platný dátum a nie medzi {0} a {1}',
                legal: 'Hodnota musí byť platný dátum',
            },
            title: 'Dátum',
        },
        time: {
            title: 'Čas',
        },
        textLength: {
            errorMsg: {
                between: 'Dĺžka textu musí byť medzi {0} a {1}',
                greaterThan: 'Dĺžka textu musí byť väčšia ako {0}',
                greaterThanOrEqual: 'Dĺžka textu musí byť väčšia alebo rovná {0}',
                lessThan: 'Dĺžka textu musí byť menšia ako {0}',
                lessThanOrEqual: 'Dĺžka textu musí byť menšia alebo rovná {0}',
                equal: 'Dĺžka textu musí byť {0}',
                notEqual: 'Dĺžka textu nesmie byť {0}',
                notBetween: 'Dĺžka textu nesmie byť medzi {0} a {1}',
            },
            title: 'Dĺžka textu',
        },
        custom: {
            ruleName: 'Vlastný vzorec je {0}',
            title: 'Vlastný vzorec',
            error: 'Obsah tejto bunky porušuje pravidlo overenia',
        },
        validFail: {
            value: 'Zadajte hodnotu',
            number: 'Zadajte číslo alebo vzorec',
            formula: 'Zadajte vzorec',
            date: 'Zadajte dátum alebo vzorec',
            time: 'Zadajte čas alebo vzorec',
            list: 'Zadajte možnosti',
            listInvalid: 'Zdroj zoznamu musí byť zoznam oddelený oddeľovačmi alebo odkaz na jeden riadok alebo stĺpec',
            checkboxEqual: 'Zadajte odlišné hodnoty pre označený a neoznačený obsah bunky.',
            listIntersects: 'Vybraný rozsah sa nemôže prekrývať s rozsahom pravidiel',
            primitive: 'Vzorce nie sú povolené pre vlastné hodnoty označené/neoznačené.',
        },
        any: {
            title: 'Ľubovoľná hodnota',
            error: 'Obsah tejto bunky porušuje pravidlo overenia',
        },
        list: {
            title: 'Rozbaľovací zoznam',
            name: 'Hodnota obsahuje jednu z rozsahu',
            error: 'Vstup musí spadať do zadaného rozsahu',
        },
        listMultiple: {
            title: 'Rozbaľovací zoznam – viacnásobný',
        },
        decimal: {
            title: 'Číslo',
        },
        whole: {
            title: 'Celé číslo',
        },
        checkbox: {
            title: 'Začiarkavacie políčko',
            error: 'Obsah tejto bunky porušuje pravidlo overenia',
        },
        permission: {
            dialog: {
                setStyleErr: 'Rozsah je chránený a nemáte oprávnenie nastavovať štýly. Ak chcete nastavovať štýly, kontaktujte autora.',
            },
        },
    },
};

export default locale;
