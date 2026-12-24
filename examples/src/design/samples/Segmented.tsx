import { Segmented } from '@univerjs/design';

export function SegmentedDemo({ disabled }: { disabled: boolean }) {
    return (
        <Segmented
            aria-label="Filter mode"
            items={[
                { label: 'By values', value: 'values' },
                { label: 'By condition', value: 'condition', disabled },
            ]}
        />
    );
}
