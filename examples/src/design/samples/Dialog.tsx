import { Button, Dialog, Field, Input } from '@univerjs/design';
import { useState } from 'react';

export function DialogDemo(props: { draggable: boolean; maskClosable: boolean; closable: boolean }) {
    const [open, setOpen] = useState(false);
    const [name, setName] = useState('Sheet 1');
    const [draft, setDraft] = useState(name);
    return (
        <>
            <Button
                onClick={() => {
                    setDraft(name);
                    setOpen(true);
                }}
            >
                Rename
                {' '}
                {name}
            </Button>
            <Dialog
                {...props}
                open={open}
                title="Rename sheet"
                onOpenChange={setOpen}
                preservePositionOnDestroy
                showOk
                showCancel
                onOk={() => {
                    setName(draft.trim() || name);
                    setOpen(false);
                }}
                onCancel={() => setOpen(false)}
            >
                <Field label="Sheet name">
                    {(field) => <Input {...field} value={draft} maxLength={24} onChange={setDraft} />}
                </Field>
            </Dialog>
        </>
    );
}
