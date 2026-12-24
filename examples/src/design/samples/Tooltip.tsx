import { Button, Tooltip } from '@univerjs/design';

export function TooltipDemo({ placement, title }: { placement: 'top' | 'right' | 'bottom' | 'left'; title: string }) {
    const filename = 'Quarterly revenue by region and product category.xlsx';
    return (
        <div className="univer-grid univer-justify-items-center univer-gap-4">
            <Tooltip title={title} placement={placement}>
                <Button>Export</Button>
            </Tooltip>
            <Tooltip title={filename} showIfEllipsis>
                <Button className="!univer-block univer-w-44 univer-truncate" variant="text">{filename}</Button>
            </Tooltip>
            <Tooltip title="No overflow" showIfEllipsis asChild={false}>
                <span>Sheet 1</span>
            </Tooltip>
        </div>
    );
}
