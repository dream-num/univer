import { Button, Tooltip } from '@univerjs/design';

interface ITooltipDemoProps {
    title: string;
    placement: 'top' | 'right' | 'bottom' | 'left';
    showIfEllipsis: boolean;
}

export function TooltipDemo({ placement, title, showIfEllipsis }: ITooltipDemoProps) {
    const filename = 'Quarterly revenue by region.xlsx';
    // Keep the measured width stable while the tooltip fades in.
    const tooltipProps = { placement, className: 'univer-max-w-[min(24rem,100vw_-_1rem)] !univer-zoom-in-100' };
    return (
        <div
            className="
              univer-grid univer-w-64 univer-max-w-full univer-grid-cols-[auto_minmax(0,1fr)] univer-items-center
              univer-justify-items-start univer-gap-x-4 univer-gap-y-2 univer-text-xs univer-text-gray-500
              dark:!univer-text-gray-300
              [&>button:hover]:univer-bg-gray-100
              dark:[&>button:hover]:!univer-bg-gray-700
              [&>button]:univer-w-fit [&>button]:univer-max-w-full [&>button]:univer-truncate
              [&>button]:univer-rounded-md [&>button]:univer-border-none [&>button]:univer-bg-transparent
              [&>button]:univer-px-2 [&>button]:univer-py-1.5 [&>button]:univer-text-sm [&>button]:univer-text-gray-900
              dark:[&>button]:!univer-text-gray-0
            "
        >
            <span>Default</span>
            <Tooltip title={title} {...tooltipProps}>
                <Button>Export</Button>
            </Tooltip>
            <span>Fits</span>
            <Tooltip title="Sheet 1" {...tooltipProps} showIfEllipsis={showIfEllipsis} asChild={false}>
                Sheet 1
            </Tooltip>
            {/* Truncate the trigger itself so Tooltip can measure its overflow. */}
            <span>Truncated</span>
            <Tooltip title={filename} {...tooltipProps} showIfEllipsis={showIfEllipsis} asChild={false}>
                {filename}
            </Tooltip>
        </div>
    );
}
