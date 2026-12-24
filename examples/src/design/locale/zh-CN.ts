import design from '@univerjs/design/locale/zh-CN';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: '组件',
        search: '搜索组件',
        empty: '未找到匹配的组件',
        clear: '清空搜索',
        actions: '操作与导航',
        inputs: '表单控件',
        pickers: '选择器',
        display: '数据展示',
        overlays: '浮层与反馈',
        layout: '布局与上下文',
        preview: '预览',
        controls: '参数',
        reset: '重置',
        grid: '点阵背景',
        source: '示例源码',
        copy: '复制代码',
        link: '复制链接',
        copied: '已复制',
        failed: '复制失败，请手动选中并复制。',
        compare: '对比',
    },
};

export default locale;
