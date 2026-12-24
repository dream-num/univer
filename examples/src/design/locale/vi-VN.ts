import design from '@univerjs/design/locale/vi-VN';
import type enUS from './en-US';

const locale: typeof enUS = {
    ...design,
    playground: {
        components: 'Thành phần',
        search: 'Tìm thành phần',
        empty: 'Không có kết quả',
        clear: 'Xóa tìm kiếm',
        actions: 'Thao tác',
        inputs: 'Biểu mẫu',
        pickers: 'Bộ chọn',
        display: 'Hiển thị dữ liệu',
        overlays: 'Lớp phủ',
        layout: 'Bố cục và ngữ cảnh',
        preview: 'Xem trước',
        controls: 'Thuộc tính',
        reset: 'Đặt lại',
        grid: 'Lưới chấm',
        source: 'Mã nguồn',
        copy: 'Sao chép mã',
        link: 'Sao chép liên kết',
        copied: 'Đã sao chép',
        failed: 'Không sao chép được. Hãy chọn và sao chép thủ công.',
        compare: 'So sánh',
    },
};

export default locale;
