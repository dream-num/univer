import { Button, Dropdown, Switch } from '@univerjs/design';
import { MoreDownIcon } from '@univerjs/icons';

export function DropdownDemo({ side, disabled }: { side: 'top' | 'right' | 'bottom' | 'left'; disabled: boolean }) {
    return (
        <Dropdown
            disabled={disabled}
            side={side}
            overlay={(
                <div className="univer-grid univer-gap-3 univer-p-3">
                    <Switch defaultChecked>Gridlines</Switch>
                    <Dropdown
                        side="right"
                        overlay={(
                            <div className="univer-grid univer-gap-3 univer-p-3">
                                <Switch defaultChecked>Row numbers</Switch>
                                <Switch defaultChecked>Column letters</Switch>
                            </div>
                        )}
                    >
                        <Button>Headers</Button>
                    </Dropdown>
                </div>
            )}
        >
            <Button disabled={disabled}>
                View
                <MoreDownIcon aria-hidden="true" />
            </Button>
        </Dropdown>
    );
}
