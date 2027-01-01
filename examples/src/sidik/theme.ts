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

import type { Theme } from '@univerjs/themes';
import { blueTheme } from '@univerjs/themes';

/**
 * Tema Sidik: abu dan warna status tetap dari tema bawaan, hanya warna utama (`primary`)
 * diganti ke biru kobalt aplikasi Lab (cobalt #1D4292, cobaltDeep #14306E, cobaltSoft #DFE7F8,
 * cobaltLight #8FB0FF di `app_colors.dart`). Warna utama dipakai tombol, pilihan, dan sorotan.
 */
export const sidikTheme: Theme = {
    ...blueTheme,
    primary: {
        50: '#F0F4FC',
        100: '#DFE7F8',
        200: '#BCD0F7',
        300: '#8FB0FF',
        400: '#5A83D6',
        500: '#2F5DB5',
        600: '#1D4292',
        700: '#14306E',
        800: '#102758',
        900: '#0C1E44',
    },
};
