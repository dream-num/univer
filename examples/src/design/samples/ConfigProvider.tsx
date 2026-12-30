import { Button, ConfigProvider, Confirm } from '@univerjs/design';
import enUS from '@univerjs/design/locale/en-US';
import { useState } from 'react';

const locale = {
    ...enUS.design,
    Confirm: { cancel: 'Keep filters', confirm: 'Clear filters' },
};

export function ConfigProviderDemo({ direction }: { direction: 'ltr' | 'rtl' }) {
    const [visible, setVisible] = useState(false);
    return (
        <ConfigProvider locale={locale} mountContainer={document.body} direction={direction}>
            <Button onClick={() => setVisible(true)}>Clear filters</Button>
            <Confirm
                title="Clear filters?"
                visible={visible}
                onClose={() => setVisible(false)}
                onConfirm={() => setVisible(false)}
            >
                All rows will be visible.
            </Confirm>
        </ConfigProvider>
    );
}
