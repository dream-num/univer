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
            notifications: '通知',
            clearInput: '入力をクリア',
            closeBadge: 'バッジを閉じる',
            close: '閉じる',
            menu: 'メニュー',
            previous: '前へ',
            next: '次へ',
            imageGallery: '画像ギャラリー',
            image: '画像 {0}/{1}',
            zoomIn: '拡大',
            zoomOut: '縮小',
            resetZoom: 'ズームをリセット',
            increment: '増加',
            decrement: '減少',
        },
        Confirm: {
            cancel: 'キャンセル',
            confirm: '確認',
        },
        CascaderList: {
            empty: '該当なし',
        },
        Calendar: {
            year: '年',
            weekDays: ['日', '月', '火', '水', '木', '金', '土'],
            months: [
                '1月',
                '2月',
                '3月',
                '4月',
                '5月',
                '6月',
                '7月',
                '8月',
                '9月',
                '10月',
                '11月',
                '12月',
            ],
            ariaLabels: {
                previousMonth: '前の月',
                nextMonth: '次の月',
                selectYear: '年を選択',
                selectMonth: '月を選択',
            },
        },
        ColorPicker: {
            hue: '色相',
            opacity: '不透明度',
            spectrum: 'カラースペクトル',
            more: 'その他の色',
            cancel: 'キャンセル',
            confirm: '確認',
        },
        GradientColorPicker: {
            add: 'グラデーションの分岐点を追加',
            linear: '線形',
            radial: '円形',
            angular: '角度',
            diamond: '菱形',
            offset: 'オフセット',
            angle: '角度',
            delete: '削除',
            transparency: '透明度',
        },
    },
};

export default locale;
