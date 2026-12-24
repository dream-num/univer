import type { IGradientValue } from '@univerjs/design';
import { GradientColorPicker } from '@univerjs/design';
import { useState } from 'react';

export function GradientColorPickerDemo(props: { compact: boolean; size: 'small' | 'large'; showValue: boolean }) {
    const [value, setValue] = useState<IGradientValue>({
        type: 'linear',
        angle: 30,
        stops: [{ color: '#2C53F1', offset: 0 }, { color: '#26BD97', offset: 100 }],
    });
    return (
        <div className="univer-w-full">
            <GradientColorPicker
                className="
                  univer-box-border
                  [&_[data-u-comp=segmented]>button]:univer-px-0.5
                "
                compact={props.compact}
                size={props.size}
                value={value}
                onChange={setValue}
            />
            {props.showValue && (
                <pre className="univer-overflow-auto univer-text-xs" dir="ltr">{JSON.stringify(value, null, 2)}</pre>
            )}
        </div>
    );
}
