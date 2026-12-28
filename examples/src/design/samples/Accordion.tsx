import { Accordion, Checkbox, Switch } from '@univerjs/design';
import { useState } from 'react';

export function AccordionDemo({ expanded }: { expanded: boolean }) {
    const [checked, setChecked] = useState(false);
    return (
        <Accordion
            key={String(expanded)}
            defaultOpenIndex={expanded ? 0 : null}
            items={[
                { label: 'View', children: <Switch defaultChecked>Show gridlines</Switch> },
                { label: 'Print', children: <Checkbox checked={checked} onChange={(v) => setChecked(Boolean(v))}>Fit to page</Checkbox> },
                { label: 'Export', children: <Switch>Include comments</Switch> },
            ]}
        />
    );
}
