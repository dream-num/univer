import { Input, Pager } from '@univerjs/design';
import { useState } from 'react';

interface IInputDemoProps {
    size: 'mini' | 'small' | 'middle' | 'large';
    allowClear: boolean;
    disabled: boolean;
    pager: boolean;
    placeholder: string;
}

export function InputDemo({ pager, ...props }: IInputDemoProps) {
    const [value, setValue] = useState('Quarterly revenue by product and region');
    const [page, setPage] = useState(1);
    return (
        <Input
            {...props}
            aria-label="Find in sheet"
            value={value}
            onChange={setValue}
            slot={pager && <Pager value={page} total={10} onChange={setPage} loop />}
        />
    );
}
