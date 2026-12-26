import { ConfigContext, ConfigProvider, FormLayout, InputNumber } from '@univerjs/design';
import { useContext } from 'react';

interface IInputNumberDemoProps {
    size: 'mini' | 'small' | 'middle' | 'large';
    format: 'integer' | 'decimal' | 'percent' | 'empty';
    allowClear: boolean;
    controls: boolean;
    disabled: boolean;
    invalid: boolean;
    rtl: boolean;
}

export function InputNumberDemo({ format, invalid, rtl, ...props }: IInputNumberDemoProps) {
    const context = useContext(ConfigContext);
    const percent = format === 'percent';
    const decimal = format === 'decimal';
    const step = decimal ? 0.1 : 1;
    return (
        <ConfigProvider {...context} direction={rtl ? 'rtl' : context.direction}>
            <FormLayout label="Scale" error={invalid ? 'Scale is outside the printable area.' : undefined}>
                <InputNumber
                    {...props}
                    key={format}
                    aria-label="Scale"
                    min={0}
                    max={percent ? 100 : 20}
                    step={percent ? 5 : step}
                    precision={decimal ? 1 : 0}
                    defaultValue={format === 'empty' ? undefined : 10}
                    placeholder="Enter scale"
                    allowEmpty
                    formatter={percent ? (value) => `${value}%` : undefined}
                    parser={percent ? (value) => value?.replace(/%/g, '') ?? '' : undefined}
                />
            </FormLayout>
        </ConfigProvider>
    );
}
