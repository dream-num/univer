import { SelectList } from '@univerjs/design';
import { useState } from 'react';

const options = Array.from({ length: 20 }, (_, i) => ({ label: `Sheet ${i + 1}`, value: String(i) }));

export function SelectListDemo({ multiple, hideCheckMark }: { multiple: boolean; hideCheckMark: boolean }) {
    const [values, setValues] = useState(['3']);
    return (
        <SelectList
            className="univer-max-h-56"
            options={options}
            multiple={multiple}
            hideCheckMark={hideCheckMark}
            value={multiple ? values : values[0] ?? ''}
            onChange={(next) => setValues(next ? [next].flat() : [])}
        />
    );
}
