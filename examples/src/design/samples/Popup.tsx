import { Button, Popup } from '@univerjs/design';
import { useEffect, useState } from 'react';

export function PopupDemo({ above }: { above: boolean }) {
    const [offset, setOffset] = useState<[number, number]>();

    useEffect(() => {
        if (!offset) return;

        const dismiss = () => setOffset(undefined);
        window.addEventListener('scroll', dismiss, true);
        window.addEventListener('resize', dismiss);
        return () => {
            window.removeEventListener('scroll', dismiss, true);
            window.removeEventListener('resize', dismiss);
        };
    }, [offset]);

    return (
        <>
            <Button
                aria-expanded={!!offset}
                onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setOffset(offset ? undefined : [rect.left, above ? rect.top - 8 : rect.bottom + 8]);
                }}
                onBlur={() => setOffset(undefined)}
                onKeyDown={(event) => {
                    if (event.key === 'Escape') setOffset(undefined);
                }}
            >
                Cell details
            </Button>
            {offset && (
                <Popup visible offset={offset} placementY={above ? 'above' : 'below'}>
                    <div
                        className="
                          univer-bg-gray-0 univer-p-3
                          dark:!univer-bg-gray-700
                        "
                    >
                        B4 = SUM(B1:B3)
                    </div>
                </Popup>
            )}
        </>
    );
}
