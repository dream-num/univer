import { Button, Confirm } from '@univerjs/design';
import { useState } from 'react';

export function ConfirmDemo({ title, customText }: { title: string; customText: boolean }) {
    const [visible, setVisible] = useState(false);
    const [cleared, setCleared] = useState(false);
    return (
        <>
            {cleared
                ? <Button onClick={() => setCleared(false)}>Restore filters</Button>
                : <Button onClick={() => setVisible(true)}>Clear filters</Button>}
            <Confirm
                title={title || 'Clear filters?'}
                visible={visible}
                confirmText={customText ? 'Clear' : undefined}
                cancelText={customText ? 'Keep filters' : undefined}
                onClose={() => setVisible(false)}
                onConfirm={() => {
                    setCleared(true);
                    setVisible(false);
                }}
            >
                All rows will be visible.
            </Confirm>
        </>
    );
}
