import { MultipleSelect, Select } from '@univerjs/design';
import { useState } from 'react';

const options = Array.from({ length: 20 }, (_, index) => ({
    label: index === 2 ? 'Quarterly revenue by territory and distribution channel' : `Sheet ${index + 1}`,
    value: String(index),
}));

interface ISelectDemoProps {
    mode: 'single' | 'multiple' | 'grouped' | 'empty';
    size: 'small' | 'large';
    disabled: boolean;
    borderless: boolean;
}

export function SelectDemo({ mode, ...props }: ISelectDemoProps) {
    const [value, setValue] = useState('0');
    const [selected, setSelected] = useState(['0', '1']);
    if (mode === 'multiple') {
        return (
            <MultipleSelect
                {...props}
                aria-label="Sheets"
                placeholder="Select sheets"
                value={selected}
                options={options}
                onChange={setSelected}
            />
        );
    }

    const grouped = [
        { ...options[0], label: <strong>Current sheet</strong> },
        { options: options.slice(1, 4) },
        { options: options.slice(4) },
    ];
    const items = mode === 'grouped' ? grouped : options;
    return (
        <Select
            {...props}
            aria-label="Sheet"
            value={mode === 'empty' ? '' : value}
            options={mode === 'empty' ? [] : items}
            placeholder={mode === 'empty' ? 'No sheets' : 'Select a sheet'}
            onChange={setValue}
        />
    );
}
