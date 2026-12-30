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
    design: {
        Accessibility: {
            notifications: 'Notificaciones',
            clearInput: 'Borrar entrada',
            closeBadge: 'Cerrar insignia',
            close: 'Cerrar',
            menu: 'Menú',
            previous: 'Anterior',
            next: 'Siguiente',
            imageGallery: 'Galería de imágenes',
            image: 'Imagen {0} de {1}',
            zoomIn: 'Acercar',
            zoomOut: 'Alejar',
            resetZoom: 'Restablecer zoom',
            increment: 'Incrementar',
            decrement: 'Disminuir',
        },
        Confirm: {
            cancel: 'Cancelar',
            confirm: 'Aceptar',
        },
        CascaderList: {
            empty: 'Ninguno',
        },
        Calendar: {
            year: 'Año',
            weekDays: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
            months: [
                'Enero',
                'Febrero',
                'Marzo',
                'Abril',
                'Mayo',
                'Junio',
                'Julio',
                'Agosto',
                'Septiembre',
                'Octubre',
                'Noviembre',
                'Diciembre',
            ],
            ariaLabels: {
                previousMonth: 'Mes anterior',
                nextMonth: 'Mes siguiente',
                selectYear: 'Seleccionar año',
                selectMonth: 'Seleccionar mes',
            },
        },
        ColorPicker: {
            hue: 'Tono',
            opacity: 'Opacidad',
            spectrum: 'Espectro de colores',
            more: 'Más colores',
            cancel: 'Cancelar',
            confirm: 'Aceptar',
        },
        GradientColorPicker: {
            add: 'Añadir parada de degradado',
            linear: 'Lineal',
            radial: 'Radial',
            angular: 'Angular',
            diamond: 'Diamante',
            offset: 'Desplazamiento',
            angle: 'Ángulo',
            delete: 'Eliminar',
            transparency: 'Transparencia',
        },
    },
};

export default locale;
