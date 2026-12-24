import design from '@univerjs/design/locale/ar-SA';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'المكونات',
        search: 'ابحث عن مكون',
        empty: 'لا توجد نتائج',
        clear: 'مسح البحث',
        actions: 'الإجراءات',
        inputs: 'عناصر النماذج',
        pickers: 'أدوات الاختيار',
        display: 'عرض البيانات',
        overlays: 'النوافذ المنبثقة',
        layout: 'التخطيط والسياق',
        preview: 'معاينة',
        controls: 'الخصائص',
        reset: 'إعادة ضبط',
        grid: 'شبكة نقطية',
        source: 'المصدر',
        copy: 'نسخ الكود',
        link: 'نسخ الرابط',
        copied: 'تم النسخ',
        failed: 'تعذر النسخ. حدد النص وانسخه يدويًا.',
        compare: 'مقارنة',
    },
};

export default locale;
