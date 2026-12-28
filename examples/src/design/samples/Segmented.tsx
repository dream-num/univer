import { Segmented } from '@univerjs/design';

export function SegmentedDemo({ disabled }: { disabled: boolean }) {
    return (
        <Segmented
            aria-label="Filter mode"
            className="univer-w-56 univer-max-w-full"
            items={[
                { label: 'By values', value: 'values' },
                { label: 'By condition', value: 'condition', disabled },
            ]}
        />
    );
}
