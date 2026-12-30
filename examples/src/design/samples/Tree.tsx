import { findNodePathFromTree, mergeTreeSelected, Tree, TreeSelectionMode } from '@univerjs/design';
import { useState } from 'react';

const data = ['2025', '2026'].map((year) => ({
    key: year,
    title: year,
    children: ['Q1', 'Q2', 'Q3', 'Q4'].map((quarter) => ({
        key: year + quarter,
        title: quarter,
        children: ['Revenue', 'Costs', 'Margin'].map((title) => ({ key: year + quarter + title, title })),
    })),
}));

export function TreeDemo({ defaultExpandAll }: { defaultExpandAll: boolean }) {
    const [keys, setKeys] = useState<string[]>([]);
    return (
        <Tree
            key={String(defaultExpandAll)}
            data={data}
            defaultExpandAll={defaultExpandAll}
            selectionMode={TreeSelectionMode.ONLY_LEAF_NODE}
            valueGroup={keys}
            onChange={({ key }) => setKeys((prev) => mergeTreeSelected(data, prev, findNodePathFromTree(data, key)))}
        />
    );
}
