import { borderClassName, Button, clsx, DraggableList } from '@univerjs/design';
import { ArrowDownIcon, ArrowUpIcon, MenuIcon } from '@univerjs/icons';
import { useState } from 'react';

export function DraggableListDemo({ compact }: { compact: boolean }) {
    const [list, setList] = useState([{ title: 'Revenue' }, { title: 'Costs' }, { title: 'Margin' }]);

    function move(index: number, step: number) {
        setList((current) => {
            const next = [...current];
            next.splice(index + step, 0, ...next.splice(index, 1));
            return next;
        });
    }

    return (
        <DraggableList
            list={list}
            className="univer-w-full"
            idKey="title"
            draggableHandle="[data-handle]"
            margin={[0, compact ? 4 : 12]}
            onListChange={setList}
            itemRender={({ title }, index) => (
                <div
                    className={clsx(borderClassName, `
                      univer-flex univer-items-center univer-rounded-md univer-bg-gray-0 univer-p-1
                      dark:!univer-bg-gray-700
                    `)}
                >
                    <span
                        data-handle
                        className="
                          univer-flex univer-flex-1 univer-cursor-grab univer-touch-none univer-items-center
                          univer-gap-2 univer-px-2
                        "
                    >
                        <MenuIcon aria-hidden="true" />
                        {title}
                    </span>
                    {[-1, 1].map((step) => (
                        <Button
                            key={step}
                            size="icon"
                            variant="text"
                            aria-label={`Move ${title} ${step < 0 ? 'up' : 'down'}`}
                            disabled={!list[index + step]}
                            onClick={() => move(index, step)}
                        >
                            {step < 0 ? <ArrowUpIcon /> : <ArrowDownIcon />}
                        </Button>
                    ))}
                </div>
            )}
        />
    );
}
