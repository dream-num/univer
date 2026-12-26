import { Avatar, Button, HoverCard } from '@univerjs/design';

export function HoverCardDemo({ instant }: { instant: boolean }) {
    return (
        <HoverCard
            openDelay={instant ? 0 : 400}
            overlay={(
                <div className="univer-flex univer-items-center univer-gap-3 univer-p-3">
                    <Avatar>AL</Avatar>
                    <HoverCard openDelay={0} overlay={<div className="univer-p-3">Can edit all sheets</div>}>
                        <Button variant="link">Editor</Button>
                    </HoverCard>
                </div>
            )}
        >
            <Button variant="link">Alex Lee</Button>
        </HoverCard>
    );
}
