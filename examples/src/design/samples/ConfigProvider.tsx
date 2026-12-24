import { Button, ConfigProvider, Confirm } from '@univerjs/design';
import enUS from '@univerjs/design/locale/en-US';
import zhCN from '@univerjs/design/locale/zh-CN';
import { useState } from 'react';

export function ConfigProviderDemo({ direction }: { direction: 'ltr' | 'rtl' }) {
    const [locale, setLocale] = useState<typeof enUS>();
    return (
        <div className="univer-flex univer-gap-2">
            <Button onClick={() => setLocale(enUS)}>English</Button>
            <Button onClick={() => setLocale(zhCN)}>简体中文</Button>
            <ConfigProvider locale={locale?.design} mountContainer={document.body} direction={direction}>
                <Confirm
                    title={locale === enUS ? 'Clear filters?' : '清除筛选条件？'}
                    visible={!!locale}
                    onClose={() => setLocale(undefined)}
                    onConfirm={() => setLocale(undefined)}
                >
                    {locale === enUS ? 'All rows will be visible.' : '将显示所有行。'}
                </Confirm>
            </ConfigProvider>
        </div>
    );
}
