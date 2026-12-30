import { Radio } from '@univerjs/design';
import { useState } from 'react';

export function RadioDemo({ disabled, wrap }: { disabled: boolean; wrap: boolean }) {
    const [value, setValue] = useState('Portrait');
    return (
        <div className="univer-flex univer-max-w-56 univer-flex-col univer-gap-3">
            {['Portrait', 'Landscape', 'Auto'].map((item) => (
                <Radio
                    key={item}
                    disabled={disabled}
                    name="orientation"
                    checked={item === value}
                    value={item}
                    onChange={(next) => setValue(String(next))}
                >
                    {item === 'Auto' && wrap ? 'Match orientation automatically when printing multiple sheets' : item}
                </Radio>
            ))}
        </div>
    );
}
