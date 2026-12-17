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
            greaterThan: 'Mayor que',
            greaterThanOrEqual: 'Mayor o igual que',
            lessThan: 'Menor que',
            lessThanOrEqual: 'Menor o igual que',
            equal: 'Igual',
            notEqual: 'No igual',
            notBetween: 'No entre',
        },
        ruleName: {
            between: '{2} está entre {0} y {1}',
            greaterThan: '{2} es mayor que {0}',
            greaterThanOrEqual: '{2} es mayor o igual que {0}',
            lessThan: '{2} es menor que {0}',
            lessThanOrEqual: '{2} es menor o igual que {0}',
            equal: '{2} es igual a {0}',
            notEqual: '{2} no es igual a {0}',
            notBetween: '{2} no está entre {0} y {1}',
            legal: 'Es un {0} válido',
        },
        errorMsg: {
            between: 'El valor debe estar entre {0} y {1}',
            greaterThan: 'El valor debe ser mayor que {0}',
            greaterThanOrEqual: 'El valor debe ser mayor o igual que {0}',
            lessThan: 'El valor debe ser menor que {0}',
            lessThanOrEqual: 'El valor debe ser menor o igual que {0}',
            equal: 'El valor debe ser igual a {0}',
            notEqual: 'El valor no debe ser igual a {0}',
            notBetween: 'El valor no debe estar entre {0} y {1}',
            legal: 'El valor debe ser un {0} válido',
        },
        date: {
            operators: {
                between: 'Entre',
                greaterThan: 'Después de',
                greaterThanOrEqual: 'En o después de',
                lessThan: 'Antes de',
                lessThanOrEqual: 'En o antes de',
                equal: 'Igual',
                notEqual: 'No igual',
                notBetween: 'No entre',
            },
            ruleName: {
                between: '{2} está entre {0} y {1}',
                greaterThan: '{2} es después de {0}',
                greaterThanOrEqual: '{2} es en o después de {0}',
                lessThan: '{2} es antes de {0}',
                lessThanOrEqual: '{2} es en o antes de {0}',
                equal: '{2} es {0}',
                notEqual: '{2} no es {0}',
                notBetween: '{2} no está entre {0} y {1}',
                legal: 'es una fecha válida',
            },
            errorMsg: {
                between: 'El valor debe ser una fecha válida y estar entre {0} y {1}',
                greaterThan: 'El valor debe ser una fecha válida y después de {0}',
                greaterThanOrEqual: 'El valor debe ser una fecha válida y en o después de {0}',
                lessThan: 'El valor debe ser una fecha válida y antes de {0}',
                lessThanOrEqual: 'El valor debe ser una fecha válida y en o antes de {0}',
                equal: 'El valor debe ser una fecha válida y {0}',
                notEqual: 'El valor debe ser una fecha válida y no {0}',
                notBetween: 'El valor debe ser una fecha válida y no estar entre {0} y {1}',
                legal: 'El valor debe ser una fecha válida',
            },
            title: 'Fecha',
        },
        time: {
            title: 'Hora',
        },
        textLength: {
            errorMsg: {
                between: 'La longitud del texto debe estar entre {0} y {1}',
                greaterThan: 'La longitud del texto debe ser mayor que {0}',
                greaterThanOrEqual: 'La longitud del texto debe ser mayor o igual que {0}',
                lessThan: 'La longitud del texto debe ser menor que {0}',
                lessThanOrEqual: 'La longitud del texto debe ser menor o igual que {0}',
                equal: 'La longitud del texto debe ser {0}',
                notEqual: 'La longitud del texto no debe ser {0}',
                notBetween: 'La longitud del texto no debe estar entre {0} y {1}',
            },
            title: 'Longitud del texto',
        },
        custom: {
            ruleName: 'La fórmula personalizada es {0}',
            title: 'Fórmula personalizada',
            error: 'El contenido de esta celda viola su regla de validación',
        },
        validFail: {
            value: 'Por favor, introduce un valor',
            number: 'Por favor, introduce un número o fórmula',
            formula: 'Por favor, introduce una fórmula',
            date: 'Por favor, introduce una fecha o fórmula',
            time: 'Por favor, introduce una hora o una fórmula',
            list: 'Por favor, introduce opciones',
            listInvalid: 'La fuente de la lista debe ser una lista delimitada o una referencia a una sola fila o columna',
            checkboxEqual: 'Introduce valores diferentes para los contenidos de celda marcados y desmarcados.',
            listIntersects: 'El rango seleccionado no puede cruzarse con el ámbito de las reglas',
            primitive: 'No se permiten fórmulas para valores personalizados marcados y desmarcados.',
        },
        any: {
            title: 'Cualquier valor',
            error: 'El contenido de esta celda viola la regla de validación',
        },
        list: {
            title: 'Desplegable',
            name: 'El valor contiene uno del rango',
            error: 'La entrada debe estar dentro del rango especificado',
        },
        listMultiple: {
            title: 'Desplegable-múltiple',
        },
        decimal: {
            title: 'Número',
        },
        whole: {
            title: 'Entero',
        },
        checkbox: {
            title: 'Casilla de verificación',
            error: 'El contenido de esta celda viola su regla de validación',
        },
        permission: {
            dialog: {
                setStyleErr: 'El rango está protegido y no tienes permiso para establecer estilos. Para establecer estilos, contacta al creador.',
            },
        },
    },
};

export default locale;
