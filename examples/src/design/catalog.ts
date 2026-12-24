import type { ComponentType, ReactElement } from 'react';
import {
    CalendarIcon,
    CursorsIcon,
    DropdownListIcon,
    GridOutlineIcon,
    ObjectLayersIcon,
    TableIcon,
} from '@univerjs/icons';
import { createElement } from 'react';
import type { Controls, Values } from './playground-state';
import { AccordionDemo } from './samples/Accordion';
import { AvatarDemo } from './samples/Avatar';
import { BadgeDemo } from './samples/Badge';
import { ButtonDemo } from './samples/Button';
import { ButtonGroupDemo } from './samples/ButtonGroup';
import { CalendarDemo } from './samples/Calendar';
import { CascaderListDemo } from './samples/CascaderList';
import { CheckboxDemo } from './samples/Checkbox';
import { CheckboxGroupDemo } from './samples/CheckboxGroup';
import { ColorPickerDemo } from './samples/ColorPicker';
import { ConfigProviderDemo } from './samples/ConfigProvider';
import { ConfirmDemo } from './samples/Confirm';
import { DatePickerDemo } from './samples/DatePicker';
import { DateRangePickerDemo } from './samples/DateRangePicker';
import { DialogDemo } from './samples/Dialog';
import { DraggableListDemo } from './samples/DraggableList';
import { DropdownDemo } from './samples/Dropdown';
import { FormLayoutDemo } from './samples/FormLayout';
import { GalleryDemo } from './samples/Gallery';
import { GradientColorPickerDemo } from './samples/GradientColorPicker';
import { HoverCardDemo } from './samples/HoverCard';
import { InputDemo } from './samples/Input';
import { InputNumberDemo } from './samples/InputNumber';
import { KbdDemo } from './samples/Kbd';
import { MessageDemo } from './samples/Message';
import { PagerDemo } from './samples/Pager';
import { PanelDemo } from './samples/Panel';
import { PopupDemo } from './samples/Popup';
import { RadioDemo } from './samples/Radio';
import { RadioGroupDemo } from './samples/RadioGroup';
import { SegmentedDemo } from './samples/Segmented';
import { SelectDemo } from './samples/Select';
import { SelectListDemo } from './samples/SelectList';
import { SwitchDemo } from './samples/Switch';
import { TooltipDemo } from './samples/Tooltip';
import { TreeDemo } from './samples/Tree';

export interface ISample {
    name: string;
    controls: Controls;
    source: string;
    render: (values: Values) => ReactElement;
}

const sources = import.meta.glob<string>('./samples/*.tsx', { eager: true, import: 'default', query: '?raw' });

function sample<T extends object>(
    name: string,
    Component: ComponentType<T>,
    controls: {
        [K in keyof T]: T[K] extends boolean ? boolean : string extends T[K] ? string : readonly (T[K] & string)[]
    }
): ISample {
    return {
        name,
        controls,
        source: sources[`./samples/${name}.tsx`],
        render: (values) => createElement(Component, values as T),
    };
}

const directions = ['horizontal', 'vertical'] as const;
const sizes = ['small', 'mini', 'middle', 'large'] as const;
const placement = ['bottom', 'top', 'right', 'left'] as const;

export const groups = [
    {
        title: 'playground.actions',
        Icon: CursorsIcon,
        samples: [
            sample('Button', ButtonDemo, {
                label: 'Add sheet',
                variant: ['primary', 'default', 'danger', 'text', 'link', 'ghost'],
                size: ['large', 'small', 'middle', 'extra-large'],
                icon: true,
                disabled: false,
            }),
            sample('ButtonGroup', ButtonGroupDemo, { orientation: directions, disabled: true }),
            sample('Kbd', KbdDemo, { keyboard: '⌘ + ⌥ + B' }),
            sample('Pager', PagerDemo, { loop: true }),
            sample('Segmented', SegmentedDemo, { disabled: false }),
        ],
    },
    {
        title: 'playground.inputs',
        Icon: DropdownListIcon,
        samples: [
            sample('Input', InputDemo, {
                placeholder: 'Find in sheet',
                size: sizes,
                pager: true,
                allowClear: true,
                disabled: false,
            }),
            sample('InputNumber', InputNumberDemo, {
                size: sizes,
                format: ['integer', 'decimal', 'percent', 'empty'],
                allowClear: true,
                controls: true,
                disabled: false,
                invalid: false,
                rtl: false,
            }),
            sample('Checkbox', CheckboxDemo, { disabled: false, wrap: true }),
            sample('CheckboxGroup', CheckboxGroupDemo, { direction: directions, disabled: false }),
            sample('Radio', RadioDemo, { disabled: false, wrap: true }),
            sample('RadioGroup', RadioGroupDemo, { direction: directions, disabled: false }),
            sample('Switch', SwitchDemo, { disabled: false }),
            sample('Select', SelectDemo, {
                mode: ['single', 'multiple', 'grouped', 'empty'],
                size: ['small', 'large'],
                disabled: false,
                borderless: false,
            }),
            sample('SelectList', SelectListDemo, { multiple: false, hideCheckMark: false }),
            sample('CascaderList', CascaderListDemo, { empty: false }),
        ],
    },
    {
        title: 'playground.pickers',
        Icon: CalendarIcon,
        samples: [
            sample('ColorPicker', ColorPickerDemo, { mode: ['hex', 'rgba', 'panel', 'select'] }),
            sample('GradientColorPicker', GradientColorPickerDemo, {
                size: ['small', 'large'],
                compact: false,
                showValue: false,
            }),
            sample('Calendar', CalendarDemo, { showTime: true, showSelection: true }),
            sample('DatePicker', DatePickerDemo, {
                size: sizes,
                showTime: false,
                disabled: false,
                invalid: false,
                empty: false,
            }),
            sample('DateRangePicker', DateRangePickerDemo, { size: sizes, disabled: false }),
        ],
    },
    {
        title: 'playground.display',
        Icon: TableIcon,
        samples: [
            sample('Avatar', AvatarDemo, {
                initials: 'AL',
                shape: ['circle', 'square'],
                size: ['middle', 'small'],
            }),
            sample('Badge', BadgeDemo, {
                label: 'Draft',
                variant: ['primary', 'default', 'success', 'warning', 'danger'],
                closable: true,
            }),
            sample('DraggableList', DraggableListDemo, { compact: false }),
            sample('Gallery', GalleryDemo, { single: false }),
            sample('Tree', TreeDemo, { defaultExpandAll: true }),
        ],
    },
    {
        title: 'playground.overlays',
        Icon: ObjectLayersIcon,
        samples: [
            sample('Confirm', ConfirmDemo, { title: 'Clear filters?', customText: false }),
            sample('Dialog', DialogDemo, { draggable: false, maskClosable: true, closable: true }),
            sample('Dropdown', DropdownDemo, { side: placement, disabled: false }),
            sample('HoverCard', HoverCardDemo, { instant: true }),
            sample('Message', MessageDemo, { persistent: false, longText: false }),
            sample('Popup', PopupDemo, { above: false }),
            sample('Tooltip', TooltipDemo, { title: 'Download as a spreadsheet', placement }),
        ],
    },
    {
        title: 'playground.layout',
        Icon: GridOutlineIcon,
        samples: [
            sample('Accordion', AccordionDemo, { expanded: true }),
            sample('ConfigProvider', ConfigProviderDemo, { direction: ['ltr', 'rtl'] }),
            sample('FormLayout', FormLayoutDemo, { invalid: true }),
            sample('Panel', PanelDemo, { required: true, invalid: true }),
        ],
    },
] as const;

export const samples = groups.flatMap((group) => group.samples);
