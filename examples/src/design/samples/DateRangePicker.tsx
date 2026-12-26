import { DateRangePicker } from '@univerjs/design';
import { useState } from 'react';

export function DateRangePickerDemo(props: { disabled: boolean; size: 'mini' | 'small' | 'middle' | 'large' }) {
    const [range, setRange] = useState<[Date, Date]>(() => {
        const start = new Date();
        const end = new Date(start);
        end.setDate(start.getDate() + 7);
        return [start, end];
    });
    return <DateRangePicker {...props} aria-label="Reporting period" value={range} onValueChange={setRange} />;
}
