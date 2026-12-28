import { Checkbox } from '@univerjs/design';
import { useState } from 'react';

export function CheckboxDemo({ disabled, wrap }: { disabled: boolean; wrap: boolean }) {
    const [rows, setRows] = useState(true);
    const [columns, setColumns] = useState(false);
    return (
        <div className="univer-flex univer-max-w-56 univer-flex-col univer-gap-3">
            <Checkbox
                disabled={disabled}
                checked={rows && columns}
                indeterminate={rows !== columns}
                onChange={(checked) => {
                    setRows(Boolean(checked));
                    setColumns(Boolean(checked));
                }}
            >
                Select all headers
            </Checkbox>
            <Checkbox checked={rows} onChange={(v) => setRows(Boolean(v))} disabled={disabled}>Row numbers</Checkbox>
            <Checkbox checked={columns} onChange={(v) => setColumns(Boolean(v))} disabled={disabled}>
                {wrap ? 'Repeat column headings on every printed page' : 'Column headings'}
            </Checkbox>
        </div>
    );
}
