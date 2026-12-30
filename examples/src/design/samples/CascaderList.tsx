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
            children: ['−12', '(12)'].map((label) => ({ label, value: label })),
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
    return <FormatList key={String(empty)} empty={empty} />;
}

function FormatList({ empty }: { empty: boolean }) {
    const [value, setValue] = useState(empty ? [] : ['currency', 'USD', '(12)']);
    return (
        <CascaderList
            wrapperClassName="univer-h-44"
            contentClassName="univer-px-0.5 [&_button]:univer-text-xs"
            options={options}
            value={value}
            onChange={setValue}
        />
    );
}
