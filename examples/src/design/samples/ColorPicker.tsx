import { borderClassName, clsx, ColorPicker, ColorPickerPanel, ColorSelect } from '@univerjs/design';
import { useState } from 'react';

export function ColorPickerDemo({ mode }: { mode: 'hex' | 'rgba' | 'panel' | 'select' }) {
    const [hex, setHex] = useState('#2C53F1');
    const [rgba, setRgba] = useState('rgba(44, 83, 241, 0.5)');
    const [fill, setFill] = useState<string | null>('#2C53F1');

    if (mode === 'select') {
        return (
            <ColorSelect
                aria-label="Fill color"
                placeholder="Default"
                resetLabel="Reset"
                transparentLabel="Transparent"
                value={fill}
                onChange={setFill}
                onReset={() => setFill(null)}
            />
        );
    }

    return (
        <div
            className={clsx(borderClassName, `
              univer-box-border univer-grid univer-w-full univer-grid-cols-1 univer-gap-3 univer-rounded-lg
              univer-bg-gray-0 univer-p-3
              dark:!univer-bg-gray-700
            `)}
        >
            {mode === 'hex' && <ColorPicker format="hex" value={hex} onChange={setHex} />}
            {mode === 'rgba' && <ColorPicker format="rgba" value={rgba} onChange={setRgba} />}
            {mode === 'panel' && <ColorPickerPanel value={hex} onConfirm={setHex} />}
            <output className="univer-text-center univer-font-mono univer-text-xs" dir="ltr">
                {mode === 'rgba' ? rgba : hex}
            </output>
        </div>
    );
}
