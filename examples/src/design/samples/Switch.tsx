import { Switch } from '@univerjs/design';
import { useState } from 'react';

export function SwitchDemo({ disabled }: { disabled: boolean }) {
    const [checked, setChecked] = useState(true);
    return (
        <div className="univer-flex univer-flex-col univer-gap-3">
            <Switch checked={checked} onChange={setChecked} disabled={disabled}>Show gridlines</Switch>
            <Switch defaultChecked={false} disabled={disabled}>Show formulas</Switch>
        </div>
    );
}
