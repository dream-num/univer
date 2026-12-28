import { Input, Panel, PanelField, PanelSection, Switch } from '@univerjs/design';

export function PanelDemo({ required, invalid }: { required: boolean; invalid: boolean }) {
    return (
        <Panel>
            <PanelSection title="Chart">
                <PanelField label="Title" required={required}>
                    {(field) => <Input {...field} defaultValue="Quarterly revenue" />}
                </PanelField>
                <Switch defaultChecked>Show legend</Switch>
            </PanelSection>
            <PanelSection title="Labels" defaultExpanded={false}>
                <Switch>Show values</Switch>
            </PanelSection>
            <PanelSection title="Data" collapsible={false}>
                <PanelField label="Range" error={invalid ? 'Choose a range that includes the header.' : undefined}>
                    {(field) => <Input {...field} defaultValue="B2:D12" />}
                </PanelField>
            </PanelSection>
        </Panel>
    );
}
