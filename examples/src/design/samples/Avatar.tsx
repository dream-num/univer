import { Avatar } from '@univerjs/design';

const portrait = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
    <rect width="48" height="48" fill="#BCF0DA"/>
    <circle cx="24" cy="50" r="20" fill="#046C4E"/>
    <circle cx="24" cy="19" r="11" fill="#046C4E"/>
</svg>`;

export function AvatarDemo({ shape, size, initials }: {
    shape: 'circle' | 'square';
    size: 'small' | 'middle';
    initials: string;
}) {
    return (
        <div className="univer-flex univer-items-center univer-gap-4">
            <Avatar shape={shape} size={size}>{Array.from(initials).slice(0, 2).join('')}</Avatar>
            <Avatar shape={shape} size={size} src={`data:image/svg+xml,${encodeURIComponent(portrait)}`} alt="Alex" />
        </div>
    );
}
