import { Calendar } from '@univerjs/design';
import { useState } from 'react';

export function CalendarDemo(props: { showTime: boolean; showSelection: boolean }) {
    const [date, setDate] = useState(() => new Date());
    return <Calendar {...props} value={date} onValueChange={setDate} />;
}
