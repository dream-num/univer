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
            notifications: '알림',
            clearInput: '입력 지우기',
            closeBadge: '배지 닫기',
            close: '닫기',
            menu: '메뉴',
            previous: '이전',
            next: '다음',
            imageGallery: '이미지 갤러리',
            image: '이미지 {0}/{1}',
            zoomIn: '확대',
            zoomOut: '축소',
            resetZoom: '확대/축소 초기화',
            increment: '증가',
            decrement: '감소',
        },
        Confirm: {
            cancel: '취소',
            confirm: '확인',
        },
        CascaderList: {
            empty: '없음',
        },
        Calendar: {
            year: '년',
            weekDays: ['일', '월', '화', '수', '목', '금', '토'],
            months: [
                '1월',
                '2월',
                '3월',
                '4월',
                '5월',
                '6월',
                '7월',
                '8월',
                '9월',
                '10월',
                '11월',
                '12월',
            ],
            ariaLabels: {
                previousMonth: '이전 달',
                nextMonth: '다음 달',
                selectYear: '연도 선택',
                selectMonth: '월 선택',
            },
        },
        ColorPicker: {
            hue: '색상',
            opacity: '불투명도',
            spectrum: '색상 스펙트럼',
            more: '추가 색상',
            cancel: '취소',
            confirm: '확인',
        },
        GradientColorPicker: {
            add: '그라데이션 중지점 추가',
            linear: '선형',
            radial: '방사형',
            angular: '각도형',
            diamond: '다이아몬드형',
            offset: '오프셋',
            angle: '각도',
            delete: '삭제',
            transparency: '투명도',
        },
    },
};

export default locale;
