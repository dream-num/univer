import { Button, message, Messager, MessageType, removeMessage } from '@univerjs/design';
import { useCallback, useEffect, useState } from 'react';

const messages = {
    [MessageType.Success]: 'Workbook saved.',
    [MessageType.Info]: 'Two people are editing this sheet.',
    [MessageType.Warning]: 'Three cells contain circular references.',
    [MessageType.Error]: 'Could not sync changes. Try again.',
    [MessageType.Loading]: 'Recalculating formulas…',
};

export function MessageDemo({ persistent, longText }: { persistent: boolean; longText: boolean }) {
    const [ids] = useState(() => new Set<string>());

    const clear = useCallback(() => {
        ids.forEach((id) => removeMessage(id));
        ids.clear();
    }, [ids]);

    useEffect(() => clear, [clear]);

    function show(type: MessageType) {
        const id = message({
            type,
            content: longText
                ? `${messages[type]} Review the named ranges, chart bindings and comments before sharing the workbook.`
                : messages[type],
            duration: persistent || type === MessageType.Loading ? Infinity : 3000,
            onClose: () => ids.delete(id),
        });
        ids.add(id);
    }

    return (
        <div className="univer-flex univer-flex-wrap univer-justify-center univer-gap-2">
            {Object.values(MessageType).map((type) => (
                <Button key={type} onClick={() => show(type)}>{type}</Button>
            ))}
            <Button variant="text" onClick={clear}>Clear all</Button>
            <Messager expand />
        </div>
    );
}
