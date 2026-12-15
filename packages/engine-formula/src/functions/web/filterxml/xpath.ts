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

import { UniverError, UniverErrorCode } from '@univerjs/core';
import type { IParsedXml, IXmlNode } from './parser';

type Axis = 'child' | 'attribute' | 'namespace' | 'self' | 'parent' | 'descendant' | 'descendant-or-self' |
    'ancestor' | 'ancestor-or-self' | 'following-sibling' | 'preceding-sibling';

type NodeTest = (node: IXmlNode) => boolean;

type Predicate = number | ((node: IXmlNode, position: number, size: number) => boolean);

const AXES = new Set<string>([
    'child',
    'attribute',
    'namespace',
    'self',
    'parent',
    'descendant',
    'descendant-or-self',
    'ancestor',
    'ancestor-or-self',
    'following-sibling',
    'preceding-sibling',
]);

const TOKEN = /[\t\n\r ]+|'[^']*'|"[^"]*"|\/\/|::|\.\.|!=|[\p{L}_][\p{L}\p{M}\p{N}_.\u00B7-]*(?::(?:[\p{L}_][\p{L}\p{M}\p{N}_.\u00B7-]*|\*))?|\d+|[()\[\]@/|*,.=]/uy;

const NAME = /^[\p{L}_][\p{L}\p{M}\p{N}_.\u00B7-]*(?::(?:[\p{L}_][\p{L}\p{M}\p{N}_.\u00B7-]*|\*))?$/u;

const QUOTED = /^(?:"[^"]*"|'[^']*')$/;

function tokenize(path: string): string[] {
    const pattern = new RegExp(TOKEN);
    const tokens: string[] = [];
    while (pattern.lastIndex < path.length) {
        const token = pattern.exec(path)?.[0];
        if (token === undefined) {
            throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Unsupported XPath syntax');
        }
        if (!/^[\t\n\r ]/.test(token)) {
            tokens.push(token);
        }
    }
    return tokens;
}

function nameTest(xml: IParsedXml, name: string, axis: Axis): NodeTest {
    const kind = axis === 'attribute' || axis === 'namespace' ? axis : 'element';
    if (name === '*') {
        return (node) => node.kind === kind;
    }
    if (!NAME.test(name)) {
        throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Invalid XPath name test');
    }
    const [first, second] = name.split(':');
    const namespace = second ? xml.namespaces.get(first) : kind === 'element' ? xml.defaultNamespace : '';
    if (namespace === undefined) {
        throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Unknown XPath namespace');
    }
    const localName = second ?? first;
    return (node) => node.kind === kind && (localName === '*' || node.localName === localName) &&
        node.namespace === namespace;
}

function textNode(node: IXmlNode): boolean {
    return node.kind === 'text';
}

function nodeString(node: IXmlNode, visit: (count: number) => void): string {
    if (node.kind !== 'element' && node.kind !== 'document') {
        return node.value;
    }
    const texts: string[] = [];
    const pending = [...node.children].reverse();
    while (pending.length) {
        const child = pending.pop()!;
        visit(child.children.length + 1);
        if (textNode(child)) {
            texts.push(child.value);
        } else {
            for (let i = child.children.length - 1; i >= 0; i--) {
                pending.push(child.children[i]);
            }
        }
    }
    return texts.join('');
}

function uniqueInOrder(nodes: IXmlNode[]): IXmlNode[] {
    return [...new Set(nodes)].sort((a, b) => a.order - b.order);
}

class XPathQuery {
    private _position = 0;
    private _remainingVisits = 1_000_000;
    private readonly _namespaceNodes = new WeakMap<IXmlNode, IXmlNode[]>();

    constructor(private readonly _xml: IParsedXml, private readonly _tokens: string[]) {}

    select(): IXmlNode[] {
        const nodes = this._union(0);
        if (this._peek() !== undefined) {
            throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Unexpected XPath token');
        }
        return nodes;
    }

    private _peek(): string | undefined {
        return this._tokens[this._position];
    }

    private _take(): string {
        const token = this._peek();
        if (token === undefined) {
            throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Incomplete XPath expression');
        }
        this._position++;
        return token;
    }

    private _accept(token: string): boolean {
        if (this._peek() !== token) {
            return false;
        }
        this._position++;
        return true;
    }

    private _expect(token: string): void {
        if (!this._accept(token)) {
            throw new UniverError(UniverErrorCode.INVALID_XPATH, `Expected XPath token ${token}`);
        }
    }

    private _union(depth: number): IXmlNode[] {
        if (depth > 128) {
            throw new UniverError(UniverErrorCode.INVALID_XPATH, 'XPath nesting limit exceeded');
        }
        const nodes = this._path(depth);
        while (this._accept('|')) {
            for (const node of this._path(depth)) {
                nodes.push(node);
            }
        }
        return uniqueInOrder(nodes);
    }

    private _path(depth: number): IXmlNode[] {
        let nodes: IXmlNode[];
        if (this._accept('(')) {
            nodes = this._union(depth + 1);
            this._expect(')');
            nodes = this._filter(nodes, this._predicates());
        } else {
            const root = [this._xml.document];
            const descendants = this._accept('//');
            if (!descendants && this._accept('/') && [undefined, '|', ')'].includes(this._peek())) {
                return root;
            }
            nodes = this._step(root, descendants);
        }
        while (this._peek() === '/' || this._peek() === '//') {
            nodes = this._step(nodes, this._take() === '//');
        }
        return nodes;
    }

    private _step(context: IXmlNode[], descendants: boolean): IXmlNode[] {
        let axis: Axis = 'child';
        let test: NodeTest;
        if (this._accept('.') || this._accept('..')) {
            axis = this._tokens[this._position - 1] === '.' ? 'self' : 'parent';
            test = () => true;
        } else {
            if (this._accept('@')) {
                axis = 'attribute';
            } else if (this._tokens[this._position + 1] === '::') {
                const token = this._take();
                if (!AXES.has(token)) {
                    throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Unsupported XPath axis');
                }
                axis = token as Axis;
                this._expect('::');
            }
            const name = this._take();
            if (this._accept('(')) {
                switch (name) {
                    case 'node':
                        test = () => true;
                        break;
                    case 'text':
                        test = textNode;
                        break;
                    case 'comment':
                        test = (node) => node.kind === 'comment';
                        break;
                    case 'processing-instruction': {
                        const target = this._peek() === ')' ? undefined : this._literal();
                        test = (node) => node.kind === 'instruction' && (target === undefined || node.name === target);
                        break;
                    }
                    default:
                        throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Unsupported XPath node test');
                }
                this._expect(')');
            } else {
                test = nameTest(this._xml, name, axis);
            }
        }
        const predicates = this._predicates();
        const position = typeof predicates[0] === 'number' ? predicates[0] : undefined;
        if (position !== undefined) {
            predicates.shift();
        }
        const result: IXmlNode[] = [];
        const parents = descendants ? this._descendants(context) : context;
        for (const parent of parents) {
            this._visit(1);
            const candidates = this._match(this._axis(parent, axis), test, position);
            for (const node of this._filter(candidates, predicates)) {
                result.push(node);
            }
        }
        return uniqueInOrder(result);
    }

    private _match(nodes: Iterable<IXmlNode>, test: NodeTest, position?: number): IXmlNode[] {
        const candidates: IXmlNode[] = [];
        let matched = 0;
        for (const node of nodes) {
            this._visit(1);
            if (!test(node)) {
                continue;
            }
            matched++;
            if (position === undefined || position === matched) {
                candidates.push(node);
            }
            if (position !== undefined && matched >= position) {
                break;
            }
        }
        return candidates;
    }

    private _descendants(roots: IXmlNode[]): IXmlNode[] {
        const seen = new Set<IXmlNode>();
        const pending = [...roots];
        while (pending.length) {
            const node = pending.pop()!;
            if (seen.has(node)) {
                continue;
            }
            seen.add(node);
            this._visit(node.children.length + 1);
            for (const child of node.children) {
                pending.push(child);
            }
        }
        return [...seen];
    }

    private _axis(node: IXmlNode, axis: Axis): Iterable<IXmlNode> {
        switch (axis) {
            case 'child': return node.children;
            case 'attribute': return node.attributes;
            case 'namespace': return this._getNamespaceNodes(node);
            case 'self': return [node];
            case 'parent': return node.parent ? [node.parent] : [];
            case 'descendant': return this._descendants([node]).filter((candidate) => candidate !== node).sort((a, b) => a.order - b.order);
            case 'descendant-or-self': return this._descendants([node]).sort((a, b) => a.order - b.order);
            case 'ancestor':
            case 'ancestor-or-self': {
                const result: IXmlNode[] = [];
                for (let parent = axis === 'ancestor' ? node.parent : node; parent; parent = parent.parent) {
                    result.push(parent);
                }
                return result;
            }
            case 'following-sibling': return this._siblings(node, 1);
            case 'preceding-sibling': return this._siblings(node, -1);
        }
    }

    private* _siblings(node: IXmlNode, direction: 1 | -1): IterableIterator<IXmlNode> {
        const siblings = node.parent?.children;
        if (!siblings || node.kind === 'attribute' || node.kind === 'namespace') {
            return;
        }

        // Children are in document order, including after whitespace-only nodes are removed.
        let low = 0;
        let high = siblings.length - 1;
        while (low <= high) {
            this._visit(1);
            const mid = Math.floor((low + high) / 2);
            if (siblings[mid] === node) {
                for (let i = mid + direction; i >= 0 && i < siblings.length; i += direction) {
                    yield siblings[i];
                }
                return;
            }
            if (siblings[mid].order < node.order) {
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }
    }

    private _getNamespaceNodes(node: IXmlNode): IXmlNode[] {
        if (!node.namespaceBindings) {
            return [];
        }
        const cached = this._namespaceNodes.get(node);
        if (cached) {
            return cached;
        }
        this._visit(node.namespaceBindings.size);
        const nodes: IXmlNode[] = [];
        for (const [prefix, uri] of node.namespaceBindings) {
            if (!uri) {
                continue;
            }
            nodes.push({
                kind: 'namespace',
                order: node.order + (nodes.length + 1) / (node.namespaceBindings.size + 1),
                name: prefix,
                localName: prefix,
                namespace: '',
                value: uri,
                children: [],
                attributes: [],
                parent: node,
                preserveSpace: false,
            });
        }
        this._namespaceNodes.set(node, nodes);
        return nodes;
    }

    private _filter(candidates: IXmlNode[], predicates: Predicate[]): IXmlNode[] {
        return predicates.reduce((nodes, predicate) => {
            if (typeof predicate === 'number') {
                const node = nodes[predicate - 1];
                return node ? [node] : [];
            }
            this._visit(nodes.length);
            return nodes.filter((node, index) => predicate(node, index + 1, nodes.length));
        }, candidates);
    }

    private _predicates(): Predicate[] {
        const predicates: Predicate[] = [];
        while (this._accept('[')) {
            predicates.push(this._predicate());
            this._expect(']');
        }
        return predicates;
    }

    private _literal(): string {
        const token = this._take();
        if (!QUOTED.test(token)) {
            throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Expected an XPath string literal');
        }
        return token.slice(1, -1);
    }

    private _predicate(): Predicate {
        const token = this._peek();
        if (token !== undefined && /^\d+$/.test(token)) {
            return Number(this._take());
        }
        if (token === 'last' || token === 'position') {
            this._take();
            this._expect('(');
            this._expect(')');
            if (token === 'last' && this._peek() === ']') {
                return (_, position, size) => position === size;
            }
            this._expect('=');
            if (this._accept('last')) {
                this._expect('(');
                this._expect(')');
                return (_, position, size) => (token === 'last' ? size : position) === size;
            }
            const number = this._take();
            if (!/^\d+$/.test(number)) {
                throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Expected an XPath position');
            }
            const index = Number(number);
            return token === 'position' ? index : (_, _position, size) => size === index;
        }
        if (this._accept('contains') || this._accept('starts-with')) {
            const contains = this._tokens[this._position - 1] === 'contains';
            this._expect('(');
            const values = this._predicateValues();
            this._expect(',');
            const literal = this._literal();
            this._expect(')');
            return (node) => {
                const selection = values(node);
                const value = typeof selection === 'string' ? selection : selection[0] ?? '';
                this._visit(value.length);
                return contains ? value.includes(literal) : value.startsWith(literal);
            };
        }
        const values = this._predicateValues();
        const operator = this._peek();
        if (operator !== '=' && operator !== '!=') {
            return (node) => values(node).length !== 0;
        }
        this._take();
        const literal = this._literal();
        return (node) => {
            const selection = values(node);
            const matches = (value: string) => (value === literal) === (operator === '=');
            return typeof selection === 'string' ? matches(selection) : selection.some(matches);
        };
    }

    private _predicateValues(): (node: IXmlNode) => string | string[] {
        if (this._accept('@')) {
            const test = nameTest(this._xml, this._take(), 'attribute');
            return (node) => node.attributes.filter(test).map((attribute) => attribute.value);
        }
        if (this._accept('.')) {
            return (node) => [nodeString(node, (count) => this._visit(count))];
        }
        const name = this._take();
        this._expect('(');
        this._expect(')');
        switch (name) {
            case 'local-name': return (node) => node.localName;
            case 'name': return (node) => node.name;
            case 'namespace-uri': return (node) => node.namespace;
            case 'text': return (node) => node.children.filter(textNode).map((child) => child.value);
            default: throw new UniverError(UniverErrorCode.INVALID_XPATH, 'Unsupported XPath predicate');
        }
    }

    private _visit(count: number): void {
        this._remainingVisits -= count;
        if (this._remainingVisits < 0) {
            throw new UniverError(UniverErrorCode.INVALID_XPATH, 'XPath evaluation limit exceeded');
        }
    }
}

export function selectFilterXml(xml: IParsedXml, path: string): IXmlNode[] {
    // FILTERXML consumes node selections, with the predicates implemented above.
    return new XPathQuery(xml, tokenize(path)).select();
}
