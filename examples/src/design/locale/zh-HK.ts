import design from '@univerjs/design/locale/zh-HK';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: '組件',
        search: '搜尋組件',
        empty: '找不到相符的組件',
        clear: '清除搜尋',
        actions: '操作與導覽',
        inputs: '表單控件',
        pickers: '選擇器',
        display: '資料顯示',
        overlays: '浮層與回應',
        layout: '佈局與環境',
        preview: '預覽',
        controls: '參數',
        reset: '重設',
        grid: '點陣背景',
        source: '範例原始碼',
        copy: '複製代碼',
        link: '複製連結',
        copied: '已複製',
        failed: '複製失敗，請手動選取並複製。',
        compare: '比較',
    },
};

export default locale;
