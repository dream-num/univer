import design from '@univerjs/design/locale/ko-KR';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: '구성 요소',
        search: '구성 요소 검색',
        empty: '검색 결과 없음',
        clear: '검색 지우기',
        actions: '동작 및 탐색',
        inputs: '양식 컨트롤',
        pickers: '선택기',
        display: '데이터 표시',
        overlays: '오버레이',
        layout: '레이아웃 및 설정',
        preview: '미리 보기',
        controls: '속성',
        reset: '초기화',
        grid: '점 격자',
        source: '소스 코드',
        copy: '코드 복사',
        link: '링크 복사',
        copied: '복사됨',
        failed: '복사하지 못했습니다. 직접 선택하여 복사하세요.',
        compare: '비교',
    },
};

export default locale;
