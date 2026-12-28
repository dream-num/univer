import { Badge, Button } from '@univerjs/design';
import { useState } from 'react';

export function BadgeDemo({ label, variant, closable }: {
    label: string;
    variant: 'default' | 'primary' | 'success' | 'warning' | 'danger';
    closable: boolean;
}) {
    const [visible, setVisible] = useState(true);
    return visible
        ? <Badge variant={variant} closable={closable} onClose={() => setVisible(false)}>{label || 'Draft'}</Badge>
        : <Button onClick={() => setVisible(true)}>Restore badge</Button>;
}
