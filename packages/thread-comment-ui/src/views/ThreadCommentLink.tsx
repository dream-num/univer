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

import { isSafeUrl } from '@univerjs/core';
import type { TextNode } from './thread-comment-editor/util';
import type { IThreadCommentLinkProps } from './thread-comment-host';

/** Find HTTP(S) URLs in plain text. Offsets are UTF-16 indices with an exclusive end, as in String.slice. */
export function findCommentLinks(text: string): Array<{ start: number; end: number; url: string }> {
    const links = [];
    const pattern = /https?:\/\/[^\s<>"“”‘’「」『』《》【】（），。！？、；：…]+/gi;
    for (const match of text.matchAll(pattern)) {
        const start = match.index;
        if (start && /\w/.test(text[start - 1])) {
            continue;
        }

        // Preserve balanced parentheses in paths and brackets around IPv6 hosts.
        let end = start + match[0].length;
        let parentheses = 0;
        let brackets = 0;
        for (const char of match[0]) {
            if (char === '(') parentheses++;
            if (char === ')') parentheses--;
            if (char === '[') brackets++;
            if (char === ']') brackets--;
        }
        while (end > start) {
            const char = text[end - 1];
            if (char === ')' && parentheses < 0) {
                parentheses++;
            } else if (char === ']' && brackets < 0) {
                brackets++;
            } else if (!/[.,:;!?'}]/.test(char)) {
                break;
            }
            end--;
        }

        const url = text.slice(start, end);
        if (isSafeUrl(url)) {
            links.push({ start, end, url });
        }
    }
    return links;
}

export function renderCommentLinks(
    node: Exclude<TextNode, { type: 'mention' }>,
    Link: React.ComponentType<IThreadCommentLinkProps>,
    context: Omit<IThreadCommentLinkProps, 'label' | 'url'>,
    offset: number
) {
    if (node.type === 'hyperlink') {
        const url = node.range.properties?.url;
        return isSafeUrl(url) ? <Link key={offset} {...context} url={url} label={node.content} /> : node.content;
    }

    const links = findCommentLinks(node.content);
    if (!links.length) {
        return node.content;
    }

    const parts: React.ReactNode[] = [];
    let position = 0;
    for (const { start, end, url } of links) {
        parts.push(node.content.slice(position, start), <Link key={offset + start} {...context} url={url} label={url} />);
        position = end;
    }
    parts.push(node.content.slice(position));
    return parts;
}
