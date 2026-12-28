import type { IButtonProps } from '@univerjs/design';
import { Button } from '@univerjs/design';
import { IncreaseIcon } from '@univerjs/icons';
import { useState } from 'react';

interface IButtonDemoProps {
    label: string;
    variant: NonNullable<IButtonProps['variant']>;
    size: 'small' | 'middle' | 'large' | 'extra-large';
    icon: boolean;
    disabled: boolean;
}

export function ButtonDemo({ label, variant, size, icon, disabled }: IButtonDemoProps) {
    const [count, setCount] = useState(0);
    return (
        <div className="univer-relative univer-flex univer-h-12 univer-min-w-0 univer-items-center">
            <Button
                className="univer-max-w-full"
                variant={variant}
                size={size}
                disabled={disabled}
                onClick={() => setCount((n) => n + 1)}
            >
                {icon && <IncreaseIcon aria-hidden="true" />}
                <span className="univer-truncate" title={label}>{label || 'Add sheet'}</span>
            </Button>
            <output className="univer-absolute univer-top-full univer-w-full univer-text-center univer-text-xs">
                {count > 0 && `onClick × ${count}`}
            </output>
        </div>
    );
}
