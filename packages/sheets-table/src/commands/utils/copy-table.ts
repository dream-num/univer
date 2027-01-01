/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type { LexerTreeBuilder } from '@univerjs/engine-formula';
import { generateStringWithSequence, sequenceNodeType, splitTableStructuredRef } from '@univerjs/engine-formula';

export function reserveCopiedTableName(original: string, tableId: string, occupied: Set<string>): string {
    // Concurrent copies can start with the same set of names. Use the new ID and avoid a minus operator.
    const suffix = tableId.slice(0, 8).replaceAll('-', '_');
    let index = 1;
    let name: string;
    do {
        const tail = index === 1 ? `_${suffix}` : `_${suffix}_${index}`;
        name = original.slice(0, 255 - tail.length) + tail;
        index++;
    } while (occupied.has(name.toLowerCase()));
    occupied.add(name.toLowerCase());
    return name;
}

export function remapTableFormula(formula: string, lexer: LexerTreeBuilder, names: ReadonlyMap<string, string>): string {
    const nodes = lexer.sequenceNodesBuilder(formula);
    if (!nodes) return formula;

    let changed = false;
    for (const [index, node] of nodes.entries()) {
        // Bare table names can be function tokens. Leave actual function calls alone.
        if (typeof node === 'string' || (node.nodeType !== sequenceNodeType.TABLE && node.nodeType !== sequenceNodeType.FUNCTION)) continue;
        if (nodes[index + 1] === '(') continue;

        const { unitQualifier, tableName } = splitTableStructuredRef(node.token);
        if (unitQualifier || !tableName) continue;

        const name = names.get(tableName.toLowerCase());
        if (!name) continue;

        // The lexer can share token objects with other formulas in its cache.
        nodes[index] = { ...node, token: node.token.replace(tableName, () => name) };
        changed = true;
    }

    if (!changed) return formula;
    // Totals-row templates may be stored without an equals sign.
    return (formula.startsWith('=') ? '=' : '') + generateStringWithSequence(nodes);
}
