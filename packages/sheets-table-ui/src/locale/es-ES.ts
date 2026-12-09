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
        defaultStyleNumber: 'Estilo predeterminado {0}',
        customStyleNumber: 'Estilo personalizado {0}',
        removeCustomStyle: 'Eliminar el estilo personalizado {0}',
        calculatedColumn: 'Columna calculada',
        columnFormula: 'Fórmula',
        columnFormulaHint: 'Reemplaza inmediatamente las {0} celdas de datos, sin encabezado ni totales. Detener conserva las celdas existentes. Se puede deshacer.',
        applyColumnFormula: 'Aplicar a toda la columna',
        stopColumnFormula: 'Detener relleno automático',
        columnFormulaApplied: 'Configuración aplicada',
        settings: 'Configuración de tabla',
        showFilterButtons: 'Mostrar botones de filtro',
        columnFilterButtons: 'Botones de filtro por columna',
        filterButtonsHint: 'Ocultar los botones conserva los criterios de filtro existentes.',
        settingsError: 'No se pudo guardar. La tabla puede haber cambiado. Vuelva a abrir la configuración.',
        title: 'Tabla',
        selectRange: 'Seleccionar rango de tabla',
        rename: 'Renombrar tabla',
        renamePlaceholder: 'Introduce el nombre de la tabla',
        updateRange: 'Actualizar rango de tabla',
        tableRangeWithMergeError: 'El rango de la tabla no puede superponerse con celdas combinadas',
        tableRangeWithOtherTableError: 'El rango de la tabla no puede superponerse con otras tablas',
        tableRangeSingleRowError: 'El rango de la tabla no puede ser una sola fila',
        updateError: 'No se puede establecer el rango de la tabla en un área que no se superponga con la original y no esté en la misma fila',
        tableStyle: 'Estilo de tabla',
        defaultStyle: 'Estilo predeterminado',
        customStyle: 'Estilo personalizado',
        customTooMore: 'El número de temas personalizados excede el límite máximo, por favor, elimine algunos temas innecesarios y vuelva a añadirlos',
        setTheme: 'Establecer tema de tabla',
        removeTable: 'Eliminar tabla',
        cancel: 'Cancelar',
        confirm: 'Confirmar',
        header: 'Encabezado',
        footer: 'Pie de página',
        firstLine: 'Primera línea',
        secondLine: 'Segunda línea',
        tableNameError: 'El nombre de la tabla no puede contener espacios, no puede comenzar con un número y no puede ser idéntico a un nombre de tabla existente',
        columnMenu: {
            'insert-left': 'Insertar 1 columna a la izquierda',
            'insert-right': 'Insertar 1 columna a la derecha',
            delete: 'Eliminar columna de la tabla',
        },

        sort: {
            'sort-asc': 'Ascendente',
            'sort-desc': 'Descendente',
        },

        insert: {
            main: 'Insertar tabla',
            row: 'Insertar fila de tabla',
            col: 'Insertar columna de tabla',
        },

        remove: {
            main: 'Eliminar tabla',
            row: 'Eliminar fila de tabla',
            col: 'Eliminar columna de tabla',
        },
        condition: {
            string: 'Texto',
            number: 'Número',
            date: 'Fecha',

            empty: '(Vacío)',
        },
        string: {
            compare: {
                equal: 'Igual a',
                notEqual: 'No es igual a',
                contains: 'Contiene',
                notContains: 'No contiene',
                startsWith: 'Empieza por',
                endsWith: 'Termina en',
            },
        },
        number: {
            compare: {
                equal: 'Igual a',
                notEqual: 'No es igual a',
                greaterThan: 'Mayor que',
                greaterThanOrEqual: 'Mayor o igual que',
                lessThan: 'Menor que',
                lessThanOrEqual: 'Menor o igual que',
                between: 'Entre',
                notBetween: 'No está entre',
                above: 'Por encima',
                below: 'Por debajo',
                topN: '{0} superiores',
            },
        },
        date: {
            compare: {
                equal: 'Igual a',
                notEqual: 'No es igual a',
                after: 'Después de',
                afterOrEqual: 'Después o igual a',
                before: 'Antes de',
                beforeOrEqual: 'Antes o igual a',
                between: 'Entre',
                notBetween: 'No está entre',
                today: 'Hoy',
                yesterday: 'Ayer',
                tomorrow: 'Mañana',
                thisWeek: 'Esta semana',
                lastWeek: 'La semana pasada',
                nextWeek: 'La próxima semana',
                thisMonth: 'Este mes',
                lastMonth: 'El mes pasado',
                nextMonth: 'El próximo mes',
                thisQuarter: 'Este trimestre',
                lastQuarter: 'El trimestre pasado',
                nextQuarter: 'El próximo trimestre',
                thisYear: 'Este año',
                nextYear: 'El próximo año',
                lastYear: 'El año pasado',
                quarter: 'Por trimestre',
                month: 'Por mes',
                q1: 'Primer trimestre',
                q2: 'Segundo trimestre',
                q3: 'Tercer trimestre',
                q4: 'Cuarto trimestre',
                m1: 'Enero',
                m2: 'Febrero',
                m3: 'Marzo',
                m4: 'Abril',
                m5: 'Mayo',
                m6: 'Junio',
                m7: 'Julio',
                m8: 'Agosto',
                m9: 'Septiembre',
                m10: 'Octubre',
                m11: 'Noviembre',
                m12: 'Diciembre',
            },
        },
        filter: {
            'date-hour': 'Hora {0}',
            'date-minute': 'Minuto {0}',
            'date-second': 'Segundo {0}',
            'unsupported-calendar': 'Este calendario se conserva, pero no se puede editar. Borra el filtro para volver a seleccionar.',
            'search-replace-description': 'Reemplazar cambia todas las selecciones de esta columna. Añadir conserva las demás.',
            'replace-search-selection': 'Reemplazar con los resultados seleccionados',
            'append-search-selection': 'Añadir los resultados seleccionados',
            'clear-selection': 'Borrar selección',
            'reselect-date-groups': 'Volver a seleccionar por grupos de fechas',
            'reselect-date-groups-description': 'Al confirmar se sustituye toda la regla de exclusión. Cancelar conserva la regla original.',
            title: 'Filtro',
            'by-values': 'Por valores',
            'by-colors': 'Por colores',
            'by-conditions': 'Por condiciones',
            back: 'Atrás',
            resize: 'Cambiar tamaño',
            'filter-by-cell-fill-color': 'Color de relleno de celda',
            'filter-by-cell-text-color': 'Color del texto de celda',
            'filter-by-color-none': 'Esta columna contiene un solo color',
            'clear-filter': 'Borrar filtro',
            cancel: 'Cancelar',
            confirm: 'Confirmar',
            'search-values': 'Buscar valores del filtro',
            'search-placeholder': 'Usa espacio para separar palabras clave',
            'input-values-placeholder': 'Introducir valores',
            'select-all': 'Seleccionar todo',
        },
    },
};

export default locale;
