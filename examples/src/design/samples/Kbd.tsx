import { KBD } from '@univerjs/design';

export function KbdDemo({ keyboard }: { keyboard: string }) {
    return (
        <div
            className="
              univer-flex univer-min-w-0 univer-flex-wrap univer-items-center univer-justify-center univer-gap-3
            "
        >
            <KBD keyboard="Shift" />
            <KBD keyboard="⌥ + B" />
            <KBD
                className="
                  univer-max-w-full univer-overflow-x-auto
                  [&>kbd]:univer-shrink-0
                "
                keyboard={keyboard}
            />
        </div>
    );
}
