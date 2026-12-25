import { DatePicker, FormLayout } from '@univerjs/design';
import { useState } from 'react';

interface IDatePickerDemoProps {
    size: 'mini' | 'small' | 'middle' | 'large';
    disabled: boolean;
    showTime: boolean;
    invalid: boolean;
    empty: boolean;
}

export function DatePickerDemo(props: IDatePickerDemoProps) {
    return <StartDate key={String(props.empty)} {...props} />;
}

function StartDate({ invalid, empty, ...props }: IDatePickerDemoProps) {
    const [date, setDate] = useState(() => empty ? undefined : new Date());
    return (
        <FormLayout label="Start date" error={invalid ? 'Choose a date before the deadline.' : undefined}>
            <DatePicker
                {...props}
                aria-label="Start date"
                placeholder="Choose date"
                value={date}
                onValueChange={setDate}
            />
        </FormLayout>
    );
}
