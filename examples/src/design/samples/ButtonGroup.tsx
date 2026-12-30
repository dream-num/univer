import { Button, ButtonGroup } from '@univerjs/design';
import { useState } from 'react';

export function ButtonGroupDemo({ orientation, disabled }: { orientation: 'horizontal' | 'vertical'; disabled: boolean }) {
    const [view, setView] = useState('Day');
    return (
        <ButtonGroup orientation={orientation}>
            {['Day', 'Week', 'Month'].map((item) => (
                <Button
                    key={item}
                    aria-pressed={view === item}
                    variant={view === item ? 'primary' : 'default'}
                    disabled={disabled && item === 'Week'}
                    onClick={() => setView(item)}
                >
                    {item}
                </Button>
            ))}
        </ButtonGroup>
    );
}
