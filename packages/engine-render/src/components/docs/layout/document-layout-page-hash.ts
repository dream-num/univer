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

import type { IDocumentSkeletonPage, IDocumentSkeletonTable } from '../../../basics/i-document-skeleton-cached';
import { PAGINATED_OFFSET_NORMALIZATION_ORIGIN } from './document-layout-page-patch';

// Keep this traversal in sync with serializeDocumentSkeletonPage(page, true) and
// shiftPageCharacterOffsets. Streaming the fields avoids allocating a page patch.

enum Node {
    Value,
    BodyPage,
    EmbeddedPage,
    StoryPage,
    Section,
    Column,
    Line,
    Bullet,
    Divide,
    Glyph,
    Drawing,
    Table,
    Row,
    ColumnGroup,
    GroupColumn,
    BodyNote,
    Note,
    Decoration,
}

enum Token {
    Null,
    False,
    True,
    Number,
    String,
    Array,
    Object,
    End,
}

function finalizeWord(word: number): string {
    // MurmurHash3's 32-bit finalizer avalanches the bits before encoding the digest.
    let mixed = Math.imul(word ^ (word >>> 16), 0x85EBCA6B);
    mixed = Math.imul(mixed ^ (mixed >>> 13), 0xC2B2AE35);
    return ((mixed ^ (mixed >>> 16)) >>> 0).toString(16).padStart(8, '0');
}

class PageGeometryHash {
    private _a = 0x811C9DC5;
    private _b = 0x9E3779B9;
    private _c = 0x85EBCA6B;
    private _d = 0xC2B2AE35;
    private readonly _float = new Float64Array(1);
    private readonly _words = new Uint32Array(this._float.buffer);

    digest(): string {
        return finalizeWord(this._a) + finalizeWord(this._b) + finalizeWord(this._c) + finalizeWord(this._d);
    }

    private _mix(word: number): void {
        // Rotations spread the high bit into lower positions. With XOR and odd
        // multiplication alone, two flips of a float's sign bit cancel.
        let a = Math.imul(this._a ^ word, 0x85EBCA77);
        a = (a << 13) | (a >>> 19);
        let b = Math.imul(this._b ^ Math.imul(word, 0x9E3779B1), 0xC2B2AE3D);
        b = (b << 15) | (b >>> 17);
        let c = Math.imul(this._c ^ a ^ word, 0x27D4EB2F);
        c = (c << 11) | (c >>> 21);
        let d = Math.imul(this._d ^ b ^ word, 0x165667B1);
        d = (d << 17) | (d >>> 15);
        this._a = (a + d) | 0;
        this._b = (b + a) | 0;
        this._c = (c + b) | 0;
        this._d = (d + c) | 0;
    }

    private _string(value: string): void {
        this._mix(Token.String);
        this._mix(value.length);
        // The length distinguishes an odd trailing code unit from a pair
        // ending in zero. Pack pairs to limit mixing work for strings and keys.
        let i = 0;
        for (; i + 1 < value.length; i += 2) {
            this._mix(value.charCodeAt(i) | (value.charCodeAt(i + 1) << 16));
        }
        if (i < value.length) {
            this._mix(value.charCodeAt(i));
        }
    }

    private _number(value: number): void {
        if (!Number.isFinite(value)) {
            this._mix(Token.Null);
            return;
        }
        this._mix(Token.Number);
        this._float[0] = value || 0; // JSON treats negative zero as zero.
        this._mix(this._words[0]);
        this._mix(this._words[1]);
    }

    private _array(values: unknown[], node: Node, delta: number): void {
        this._mix(Token.Array);
        this._mix(values.length);
        for (const value of values) {
            this.write(value, node, delta);
        }
    }

    private _entries(values: Map<string, unknown>, node: Node, delta: number): void {
        this._mix(Token.Array);
        this._mix(values.size);
        for (const [key, value] of values) {
            this._mix(Token.Array);
            this._mix(2);
            this._string(key);
            this.write(value, node, delta);
        }
    }

    write(value: unknown, node: Node, delta: number): void {
        if (value == null) {
            this._mix(Token.Null);
            return;
        }
        switch (typeof value) {
            case 'string':
                this._string(value);
                return;
            case 'number':
                this._number(value);
                return;
            case 'boolean':
                this._mix(value ? Token.True : Token.False);
                return;
            case 'object':
                break;
            default:
                this._mix(Token.Null);
                return;
        }
        if (Array.isArray(value)) {
            this._array(value, node, delta);
            return;
        }

        const record = value as Record<string, unknown>;
        const isLocalRange = node === Node.StoryPage || (node === Node.EmbeddedPage && record.st === 0 && record.ed === 0);
        const offsetDelta = isLocalRange ? 0 : delta;

        this._mix(Token.Object);
        for (const key in record) {
            if (!Object.prototype.hasOwnProperty.call(record, key) ||
                (key === 'parent' && node !== Node.Value && node !== Node.Drawing && node !== Node.Bullet && node !== Node.Decoration) ||
                (key === 'drawingOrigin' && node === Node.Drawing) ||
                (key === 'tableSource' && node === Node.Table) ||
                (key === 'rowSource' && node === Node.Row)) {
                continue;
            }
            const child = record[key];
            if (child === undefined || typeof child === 'function' || typeof child === 'symbol' ||
                ((node === Node.BodyPage || node === Node.EmbeddedPage || node === Node.StoryPage) &&
                    (key === 'notes' || key === 'noteDecorations') && child === null)) {
                continue;
            }
            this._string(key);
            this._writeProperty(child, key, node, offsetDelta);
        }
        if (node === Node.Table) {
            const table = value as IDocumentSkeletonTable;
            this._string('resolvedTableColumns');
            this.write(table.tableSource.tableColumns, Node.Value, 0);
            this._string('tableSourceId');
            this._string(table.tableSource.tableId);
        } else if (node === Node.Row) {
            this._string('rowSourceIndex');
            this.write(record.index, Node.Value, 0);
        }
        this._mix(Token.End);
    }

    private _writeProperty(value: unknown, key: string, node: Node, delta: number): void {
        // Mirror shiftPageCharacterOffsets, including the independent coordinate
        // spaces of note stories, without changing the live skeleton.
        if (delta !== 0 && typeof value === 'number' && (
            ((key === 'st' || key === 'ed') && node >= Node.BodyPage && node <= Node.GroupColumn &&
                node !== Node.Bullet && node !== Node.Glyph && node !== Node.Drawing) ||
            (key === 'paragraphIndex' && node === Node.Line) ||
            (key === 'startIndexItem' && node === Node.Bullet) ||
            (key === 'referenceIndex' && node === Node.BodyNote)
        )) {
            this._number(value + delta);
            return;
        }

        switch (node) {
            case Node.BodyPage:
            case Node.EmbeddedPage:
            case Node.StoryPage:
                switch (key) {
                    case 'sections':
                        this.write(value, Node.Section, delta);
                        return;
                    case 'notes':
                        this.write(value, node === Node.BodyPage ? Node.BodyNote : Node.Note, delta);
                        return;
                    case 'noteDecorations':
                        this.write(value, Node.Decoration, 0);
                        return;
                    case 'skeDrawings':
                        this._entries(value as Map<string, unknown>, Node.Drawing, 0);
                        return;
                    case 'skeTables':
                        this._entries(value as Map<string, unknown>, Node.Table, delta);
                        return;
                    case 'skeColumnGroups':
                        this._entries(value as Map<string, unknown>, Node.ColumnGroup, delta);
                        return;
                }
                break;
            case Node.Section:
                if (key === 'columns') return this.write(value, Node.Column, delta);
                break;
            case Node.Column:
                if (key === 'lines') return this.write(value, Node.Line, delta);
                break;
            case Node.Line:
                if (key === 'divides') return this.write(value, Node.Divide, delta);
                if (key === 'bullet') return this.write(value, Node.Bullet, delta);
                break;
            case Node.Divide:
                if (key === 'glyphGroup') return this.write(value, Node.Glyph, 0);
                break;
            case Node.Table:
                if (key === 'rows') return this.write(value, Node.Row, delta);
                break;
            case Node.Row:
                if (key === 'cells') return this.write(value, Node.EmbeddedPage, delta);
                break;
            case Node.ColumnGroup:
                if (key === 'columns') return this.write(value, Node.GroupColumn, delta);
                break;
            case Node.GroupColumn:
                if (key === 'page') return this.write(value, Node.EmbeddedPage, delta);
                break;
            case Node.BodyNote:
            case Node.Note:
            case Node.Decoration:
                if (key === 'page') return this.write(value, Node.StoryPage, 0);
                break;
        }
        this.write(value, Node.Value, 0);
    }
}

/** Fingerprints the geometry in serializeDocumentSkeletonPage(page, true), normalized for tail reuse. */
export function hashDocumentSkeletonPageGeometry(page: IDocumentSkeletonPage): string {
    const hash = new PageGeometryHash();
    hash.write(page, Node.BodyPage, PAGINATED_OFFSET_NORMALIZATION_ORIGIN - page.st);
    return hash.digest();
}
