import design from '@univerjs/design/locale/ja-JP';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'コンポーネント',
        search: 'コンポーネントを検索',
        empty: '一致する項目がありません',
        clear: '検索をクリア',
        actions: '操作・ナビゲーション',
        inputs: 'フォーム',
        pickers: 'ピッカー',
        display: 'データ表示',
        overlays: 'オーバーレイ',
        layout: 'レイアウトと設定',
        preview: 'プレビュー',
        controls: 'パラメーター',
        reset: 'リセット',
        grid: 'ドットグリッド',
        source: 'ソースコード',
        copy: 'コードをコピー',
        link: 'リンクをコピー',
        copied: 'コピーしました',
        failed: 'コピーできません。手動で選択してコピーしてください。',
        compare: '比較',
    },
};

export default locale;
