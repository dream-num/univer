import { CascaderList } from '@univerjs/design';
import { useState } from 'react';

const options = [
    { label: 'General', value: 'general' },
    {
        label: 'Currency',
        value: 'currency',
        children: ['USD', 'EUR', 'CNY'].map((code) => ({
            label: code,
            value: code,
            children: ['−1,234.00', '(1,234.00)'].map((label) => ({ label, value: label })),
        })),
    },
    {
        label: 'Percent',
        value: 'percent',
        children: Array.from({ length: 20 }, (_, i) => ({ label: `${(i + 1) * 5}%`, value: String(i) })),
    },
    { label: 'Custom', value: 'custom', children: [] },
];

export function CascaderListDemo({ empty }: { empty: boolean }) {
    const [value, setValue] = useState(['currency', 'USD', '(1,234.00)']);
    return (
        <CascaderList
            wrapperClassName="univer-h-44"
            options={empty ? [] : options}
            value={empty ? [] : value}
            onChange={setValue}
        />
    );
}
