import design from '@univerjs/design/locale/zh-TW';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: '元件',
        search: '搜尋元件',
        empty: '找不到符合的元件',
        clear: '清除搜尋',
        actions: '操作與導覽',
        inputs: '表單控制項',
        pickers: '選擇器',
        display: '資料顯示',
        overlays: '浮層與回饋',
        layout: '版面配置與環境',
        preview: '預覽',
        controls: '參數',
        reset: '重設',
        grid: '點陣背景',
        source: '範例原始碼',
        copy: '複製程式碼',
        link: '複製連結',
        copied: '已複製',
        failed: '複製失敗，請手動選取並複製。',
        compare: '比較',
    },
};

export default locale;
