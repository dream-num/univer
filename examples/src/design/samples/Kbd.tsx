import { KBD } from '@univerjs/design';

export function KbdDemo({ keyboard }: { keyboard: string }) {
    return (
        <div className="univer-flex univer-flex-wrap univer-items-center univer-gap-3">
            <KBD keyboard="Shift" />
            <KBD keyboard="⌥ + B" />
            <KBD keyboard={keyboard} />
        </div>
    );
}
