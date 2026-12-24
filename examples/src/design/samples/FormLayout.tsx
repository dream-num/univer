import { FormLayout, Input, Select } from '@univerjs/design';
import { useState } from 'react';

export function FormLayoutDemo({ invalid }: { invalid: boolean }) {
    const [sheet, setSheet] = useState('');
    return (
        <div className="univer-w-full">
            <FormLayout label="Range name" desc="Use letters, numbers and underscores.">
                <Input aria-label="Range name" defaultValue="Quarter_1" />
            </FormLayout>
            <FormLayout label="Sheet" error={invalid && !sheet ? 'Select a sheet.' : undefined}>
                <Select
                    aria-label="Sheet"
                    placeholder="Select a sheet"
                    options={['Revenue', 'Expenses'].map((name) => ({ label: name, value: name }))}
                    value={sheet}
                    onChange={setSheet}
                />
            </FormLayout>
        </div>
    );
}
