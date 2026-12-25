import { Pager } from '@univerjs/design';
import { useState } from 'react';

export function PagerDemo({ loop }: { loop: boolean }) {
    const [page, setPage] = useState(1);
    return <Pager value={page} total={10} onChange={setPage} loop={loop} />;
}
