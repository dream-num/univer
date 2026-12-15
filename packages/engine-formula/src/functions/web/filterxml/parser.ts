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

type XmlNodeKind = 'document' | 'element' | 'attribute' | 'namespace' | 'text' | 'comment' | 'instruction';

export interface IXmlNode {
    kind: XmlNodeKind;
    order: number;
    name: string;
    localName: string;
    namespace: string;
    value: string;
    displayText?: string;
    ignorableText?: boolean;
    children: IXmlNode[];
    attributes: IXmlNode[];
    parent?: IXmlNode;
    namespaceBindings?: ReadonlyMap<string, string>;
    preserveSpace: boolean;
}

export interface IParsedXml {
    document: IXmlNode;
    namespaces: ReadonlyMap<string, string>;
    defaultNamespace: string;
}

const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';

const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/';

const XML_NAME = '[\\p{L}_][\\p{L}\\p{M}\\p{N}_.\\u00b7-]*';

const QUALIFIED_NAME = new RegExp(`^(${XML_NAME})(?::(${XML_NAME}))?$`, 'u');

const ATTRIBUTE = /[\t\n ]+([^\t\n =/>]+)[\t\n ]*=[\t\n ]*(?:"([^"<]*)"|'([^'<]*)')/y;

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/[\p{L}_][^<>"']*>|<[\p{L}_](?:[^<>"']|"[^"<]*"|'[^'<]*')*>|[^<]+/uy;

const DECLARATION = /^<\?xml[\t\n ]+version[\t\n ]*=[\t\n ]*(?:"1\.[01]"|'1\.[01]')(?:[\t\n ]+encoding[\t\n ]*=[\t\n ]*(?:"[A-Za-z][\w.-]*"|'[A-Za-z][\w.-]*'))?(?:[\t\n ]+standalone[\t\n ]*=[\t\n ]*(?:"(?:yes|no)"|'(?:yes|no)'))?[\t\n ]*\?>$/;

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function trimXmlSpace(value: string): string {
    return value.replace(/^[\t\n\r ]+|[\t\n\r ]+$/g, '');
}

function validXmlCharacter(code: number): boolean {
    return code === 9 || code === 10 || code === 13 ||
        (code >= 0x20 && code <= 0xD7FF) ||
        (code >= 0xE000 && code <= 0xFFFD) ||
        (code >= 0x10000 && code <= 0x10FFFF);
}

function decodeXml(value: string): string {
    return value.replace(/&(?:(#[0-9]+|#x[\da-fA-F]+|amp|lt|gt|quot|apos);)?/g, (_, entity?: string) => {
        if (!entity) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML entity');
        }
        if (entity[0] !== '#') {
            return ENTITIES[entity];
        }
        const code = entity[1] === 'x' ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
        if (!validXmlCharacter(code)) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML character reference');
        }
        return String.fromCodePoint(code);
    });
}

function splitName(name: string): [prefix: string, localName: string] {
    const parts = QUALIFIED_NAME.exec(name);
    if (!parts) {
        throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML name');
    }
    return parts[2] ? [parts[1], parts[2]] : ['', parts[1]];
}

function readOpeningTag(token: string) {
    const selfClosing = token.endsWith('/>');
    const body = token.slice(1, selfClosing ? -2 : -1);
    const name = /^[^\t\n />]+/.exec(body)?.[0];
    if (!name) {
        throw new UniverError(UniverErrorCode.INVALID_XML, 'Missing XML element name');
    }
    const entries = new Map<string, string>();
    const attribute = new RegExp(ATTRIBUTE);
    attribute.lastIndex = name.length;
    while (attribute.lastIndex < body.length) {
        const offset = attribute.lastIndex;
        const entry = attribute.exec(body);
        if (!entry && !trimXmlSpace(body.slice(offset))) {
            break;
        }
        if (!entry || entries.has(entry[1])) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML attributes');
        }
        entries.set(entry[1], decodeXml((entry[2] ?? entry[3]).replace(/[\t\n]/g, ' ')));
    }
    return { selfClosing, name, entries };
}

type CreateNode = (kind: XmlNodeKind, value?: string, parent?: IXmlNode) => IXmlNode;

function createNodeFactory(): CreateNode {
    let order = 0;
    return (kind, value = '', parent) => ({
        kind,
        order: order++,
        name: '',
        localName: '',
        namespace: '',
        value,
        children: [],
        attributes: [],
        parent,
        preserveSpace: parent?.preserveSpace ?? false,
    });
}

function resolveName(node: IXmlNode, name: string, scope: ReadonlyMap<string, string>): void {
    const [prefix, localName] = splitName(name);
    const namespace = prefix || node.kind === 'element' ? scope.get(prefix) : '';
    if (prefix && !namespace) {
        throw new UniverError(UniverErrorCode.INVALID_XML, 'Unknown XML namespace');
    }
    Object.assign(node, { name, localName, namespace: namespace ?? '' });
}

function isNamespaceDeclaration(name: string): boolean {
    return name === 'xmlns' || name.startsWith('xmlns:');
}

function resolveScope(
    entries: Map<string, string>,
    inherited: Map<string, string>,
    namespaces: Map<string, string>
): Map<string, string> {
    let scope = inherited;
    for (const [name, uri] of entries) {
        if (!isNamespaceDeclaration(name)) {
            continue;
        }
        const prefix = name === 'xmlns' ? '' : splitName(name)[1];
        const previous = namespaces.get(prefix);
        if ((prefix && !uri) || prefix === 'xmlns' || uri === XMLNS_NAMESPACE ||
            (uri === XML_NAMESPACE && prefix !== 'xml') ||
            (previous !== undefined && previous !== uri)) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid or conflicting XML namespace');
        }
        namespaces.set(prefix, uri);
        if (scope === inherited) {
            scope = new Map(inherited);
        }
        scope.set(prefix, uri);
    }
    return scope;
}

function createElement(
    token: string,
    parent: IXmlNode,
    inherited: Map<string, string>,
    namespaces: Map<string, string>,
    createNode: CreateNode
) {
    const { name, entries, selfClosing } = readOpeningTag(token);
    const scope = resolveScope(entries, inherited, namespaces);
    const node = createNode('element', '', parent);
    resolveName(node, name, scope);
    node.namespaceBindings = scope;
    const expandedNames = new Set<string>();
    for (const [key, value] of entries) {
        if (isNamespaceDeclaration(key)) {
            continue;
        }
        const attribute = createNode('attribute', value, node);
        resolveName(attribute, key, scope);
        const expandedName = `${attribute.namespace}\0${attribute.localName}`;
        if (expandedNames.has(expandedName)) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Duplicate XML attribute');
        }
        expandedNames.add(expandedName);
        node.attributes.push(attribute);
        if (attribute.namespace === XML_NAMESPACE && attribute.localName === 'space' &&
            (value === 'preserve' || value === 'default')) {
            node.preserveSpace = value === 'preserve';
        }
    }
    return { node, scope, selfClosing };
}

function appendText(parent: IXmlNode, value: string, displayText: string, createNode: CreateNode, ignorable = false): void {
    const previous = parent.children[parent.children.length - 1];
    if (previous?.kind === 'text') {
        previous.value += value;
        previous.displayText = (previous.displayText ?? '') + displayText;
        previous.ignorableText &&= ignorable;
        return;
    }
    const text = createNode('text', value, parent);
    text.displayText = displayText;
    if (ignorable) {
        text.ignorableText = true;
    }
    parent.children.push(text);
}

function appendContent(token: string, parent: IXmlNode, offset: number, createNode: CreateNode): void {
    if (token.startsWith('<!--')) {
        const value = token.slice(4, -3);
        if (value.includes('--') || value.endsWith('-')) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML comment');
        }
        parent.children.push(createNode('comment', value, parent));
    } else if (token.startsWith('<?')) {
        const body = token.slice(2, -2);
        const separator = body.search(/[\t\n ]/);
        const name = separator < 0 ? body : body.slice(0, separator);
        splitName(name);
        if (name.toLowerCase() === 'xml') {
            if (offset !== 0 || name !== 'xml' || !DECLARATION.test(token)) {
                throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML declaration');
            }
        } else {
            const instruction = createNode('instruction', separator < 0 ? '' : trimXmlSpace(body.slice(separator)), parent);
            instruction.name = name;
            parent.children.push(instruction);
        }
    } else if (token.startsWith('<![CDATA[')) {
        if (parent.kind === 'document') {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'CDATA outside the XML root');
        }
        const value = token.slice(9, -3);
        appendText(parent, value, value, createNode);
    } else if (parent.kind === 'document') {
        if (trimXmlSpace(token)) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Text outside the XML root');
        }
    } else {
        if (token.includes(']]>')) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML character data');
        }
        const value = decodeXml(token);
        const displayText = parent.preserveSpace ? value : trimXmlSpace(value);
        appendText(parent, value, displayText, createNode, displayText === '' && !token.includes('&'));
    }
}

export function parseFilterXml(input: string): IParsedXml {
    const xml = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    for (const character of xml) {
        if (!validXmlCharacter(character.codePointAt(0)!)) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML character');
        }
    }
    const createNode = createNodeFactory();
    const namespaces = new Map([['xml', XML_NAMESPACE]]);
    const document = createNode('document');
    const frames = [{ node: document, scope: new Map(namespaces) }];
    const tokens = new RegExp(TOKEN);
    let root: IXmlNode | undefined;
    let offset = 0;

    while (offset < xml.length) {
        const match = tokens.exec(xml);
        if (!match) {
            throw new UniverError(UniverErrorCode.INVALID_XML, 'Malformed XML or unsupported markup');
        }
        const [token] = match;
        const { node: parent, scope } = frames[frames.length - 1];
        if (token.startsWith('</')) {
            if (parent === document || parent.name !== trimXmlSpace(token.slice(2, -1))) {
                throw new UniverError(UniverErrorCode.INVALID_XML, 'Mismatched XML closing tag');
            }
            const keep = (child: IXmlNode) => child.kind !== 'text' || (child.value !== '' && !child.ignorableText);
            if (parent.children.some((child) => !keep(child))) {
                parent.children = parent.children.filter(keep);
            }
            frames.pop();
        } else if (token.startsWith('<') && !token.startsWith('<?') && !token.startsWith('<!')) {
            if (frames.length > 128 || (parent === document && root)) {
                throw new UniverError(UniverErrorCode.INVALID_XML, 'Invalid XML tree');
            }
            const frame = createElement(token, parent, scope, namespaces, createNode);
            parent.children.push(frame.node);
            if (parent === document) {
                root = frame.node;
            }
            if (!frame.selfClosing) {
                frames.push(frame);
            }
        } else {
            appendContent(token, parent, offset, createNode);
        }
        offset = tokens.lastIndex;
    }
    if (!root || frames.length !== 1) {
        throw new UniverError(UniverErrorCode.INVALID_XML, 'Incomplete XML document');
    }
    return { document, namespaces, defaultNamespace: root.namespaceBindings?.get('') ?? '' };
}

export function readFilterXmlNode(node: IXmlNode): string {
    if (node.kind === 'namespace') {
        return node.value;
    }
    if (node.kind === 'attribute') {
        return trimXmlSpace(node.value);
    }
    if (node.kind !== 'element') {
        return '';
    }
    return node.children.map((child) => {
        if (child.kind === 'text') {
            return child.displayText ?? child.value;
        }
        return '';
    }).join('');
}
