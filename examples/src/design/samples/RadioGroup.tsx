import { Radio, RadioGroup } from '@univerjs/design';
import { useState } from 'react';

export function RadioGroupDemo(props: { direction: 'horizontal' | 'vertical'; disabled: boolean }) {
    const [value, setValue] = useState('all');
    return (
        <RadioGroup {...props} aria-label="Print area" value={value} onChange={(next) => setValue(String(next))}>
            <Radio value="all">Workbook</Radio>
            <Radio value="sheet">Current sheet</Radio>
        </RadioGroup>
    );
}
