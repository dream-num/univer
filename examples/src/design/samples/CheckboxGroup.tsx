import { Checkbox, CheckboxGroup } from '@univerjs/design';
import { useState } from 'react';

export function CheckboxGroupDemo(props: { direction: 'horizontal' | 'vertical'; disabled: boolean }) {
    const [values, setValues] = useState<Array<string | boolean | number>>(['grid']);
    return (
        <CheckboxGroup {...props} aria-label="View options" value={values} onChange={setValues}>
            <Checkbox value="grid">Gridlines</Checkbox>
            <Checkbox value="headers">Headers</Checkbox>
        </CheckboxGroup>
    );
}
