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

import type {
    IAdjustability,
    IDocumentSkeletonBoundingBox,
    IDocumentSkeletonGlyph,
    IDocumentSkeletonPage,
    IDocumentSkeletonTable,
} from '../../../basics/i-document-skeleton-cached';
import { PAGINATED_OFFSET_NORMALIZATION_ORIGIN } from './document-layout-page-patch';

// Keep this traversal in sync with serializeDocumentSkeletonPage(page, true) and
// shiftPageCharacterOffsets. Streaming the fields avoids allocating a page patch.

// Compile-time exhaustiveness guards for the typed Glyph / BoundingBox / Adjustability fast paths.
// Adding a field to any of these interfaces forces updating the corresponding fast-path writer below.
type ExactKeys<Actual extends PropertyKey, Expected extends PropertyKey> =
    [Exclude<Actual, Expected>, Exclude<Expected, Actual>] extends [never, never] ? true : never;

type _AssertGlyphKeys = ExactKeys<
    Exclude<keyof IDocumentSkeletonGlyph, 'parent'>,
    | 'glyphId'
    | 'glyphType'
    | 'streamType'
    | 'width'
    | 'bBox'
    | 'xOffset'
    | 'autoSpacing'
    | 'leadingPunctuationCompression'
    | 'left'
    | 'count'
    | 'content'
    | 'fieldLayoutContent'
    | 'referenceSourceBoundary'
    | 'suppressLineExpansion'
    | 'raw'
    | 'adjustability'
    | 'isJustifiable'
    | 'ts'
    | 'fontStyle'
    | 'url'
    | 'featureId'
    | 'drawingId'
    | 'noteId'
    | 'noteSeparator'
    | 'fauxBoldStrokeWidth'
    | 'kerningAdjustment'
    | 'tabLeader'
    | 'tabAlignedTextWidth'
    | 'tabFirstTokenWidth'
    | 'tabAlignedNumberWidth'
    | 'textSpacing'
>;
type _AssertBoundingBoxKeys = ExactKeys<
    keyof IDocumentSkeletonBoundingBox,
    | 'width'
    | 'ba'
    | 'bd'
    | 'fontAscent'
    | 'fontDescent'
    | 'normalLineHeight'
    | 'lineLeading'
    | 'aba'
    | 'abd'
    | 'sp'
    | 'sbr'
    | 'sbo'
    | 'spr'
    | 'spo'
>;
type _AssertAdjustabilityKeys = ExactKeys<
    keyof IAdjustability,
    'stretchability' | 'shrinkability'
>;

type DigestWords = readonly [number, number, number, number];
type IPageHashFastPathSchemaGuard = [_AssertGlyphKeys, _AssertBoundingBoxKeys, _AssertAdjustabilityKeys];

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
    private _styleCache: Map<object, DigestWords> | null = null;
    private _subHash: PageGeometryHash | null = null;
    declare private readonly _schemaGuard: IPageHashFastPathSchemaGuard | undefined;

    reset(): void {
        this._a = 0x811C9DC5;
        this._b = 0x9E3779B9;
        this._c = 0x85EBCA6B;
        this._d = 0xC2B2AE35;
    }

    digestWords(): DigestWords {
        return [this._a, this._b, this._c, this._d];
    }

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
                if (key === 'glyphGroup') {
                    if (Array.isArray(value)) {
                        this._writeGlyphArray(value as IDocumentSkeletonGlyph[]);
                        return;
                    }
                    this.write(value, Node.Glyph, 0);
                    return;
                }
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

    private _writeCachedStyle(style: object): void {
        let cache = this._styleCache;
        if (cache == null) {
            cache = new Map();
            this._styleCache = cache;
        }
        let words = cache.get(style);
        if (words === undefined) {
            let sub = this._subHash;
            if (sub == null) {
                sub = new PageGeometryHash();
                this._subHash = sub;
            } else {
                sub.reset();
            }
            sub.write(style, Node.Value, 0);
            words = sub.digestWords();
            cache.set(style, words);
        }
        this._mix(Token.Object);
        this._mix(words[0]);
        this._mix(words[1]);
        this._mix(words[2]);
        this._mix(words[3]);
    }

    private _writeNumberValue(value: unknown): void {
        if (typeof value === 'number') {
            this._number(value);
        } else {
            this.write(value, Node.Value, 0);
        }
    }

    private _writeStringValue(value: unknown): void {
        if (typeof value === 'string') {
            this._string(value);
        } else {
            this.write(value, Node.Value, 0);
        }
    }

    private _writeNumberField(tag: number, value: unknown): void {
        this._mix(tag);
        this._writeNumberValue(value);
    }

    private _writeStringField(tag: number, value: unknown): void {
        this._mix(tag);
        this._writeStringValue(value);
    }

    private _writeBooleanField(tag: number, value: unknown): void {
        this._mix(tag);
        if (typeof value === 'boolean') {
            this._mix(value ? Token.True : Token.False);
        } else {
            this.write(value, Node.Value, 0);
        }
    }

    private _writeBoundingBox(bBox: IDocumentSkeletonBoundingBox): void {
        this._mix(Token.Object);
        if (bBox.width !== undefined) this._writeNumberField(101, bBox.width);
        if (bBox.ba !== undefined) this._writeNumberField(102, bBox.ba);
        if (bBox.bd !== undefined) this._writeNumberField(103, bBox.bd);
        if (bBox.aba !== undefined) this._writeNumberField(104, bBox.aba);
        if (bBox.abd !== undefined) this._writeNumberField(105, bBox.abd);
        if (bBox.sp !== undefined) this._writeNumberField(106, bBox.sp);
        if (bBox.sbr !== undefined) this._writeNumberField(107, bBox.sbr);
        if (bBox.sbo !== undefined) this._writeNumberField(108, bBox.sbo);
        if (bBox.spr !== undefined) this._writeNumberField(109, bBox.spr);
        if (bBox.spo !== undefined) this._writeNumberField(110, bBox.spo);
        if (bBox.fontAscent !== undefined) this._writeNumberField(111, bBox.fontAscent);
        if (bBox.fontDescent !== undefined) this._writeNumberField(112, bBox.fontDescent);
        if (bBox.normalLineHeight !== undefined) this._writeNumberField(113, bBox.normalLineHeight);
        if (bBox.lineLeading !== undefined) this._writeNumberField(114, bBox.lineLeading);
        this._mix(Token.End);
    }

    private _writeNumberPair(pair: [number, number]): void {
        if (Array.isArray(pair) && pair.length === 2) {
            this._mix(Token.Array);
            this._mix(2);
            this._writeNumberValue(pair[0]);
            this._writeNumberValue(pair[1]);
        } else {
            this.write(pair, Node.Value, 0);
        }
    }

    private _writeAdjustability(adjustability: IAdjustability): void {
        this._mix(Token.Object);
        if (adjustability.stretchability !== undefined) {
            this._mix(201);
            this._writeNumberPair(adjustability.stretchability);
        }
        if (adjustability.shrinkability !== undefined) {
            this._mix(202);
            this._writeNumberPair(adjustability.shrinkability);
        }
        this._mix(Token.End);
    }

    private _writeGlyphArray(glyphs: IDocumentSkeletonGlyph[]): void {
        this._mix(Token.Array);
        this._mix(glyphs.length);
        for (let i = 0; i < glyphs.length; i++) {
            const glyph = glyphs[i];
            if (glyph == null) {
                this._mix(Token.Null);
            } else {
                this._writeGlyph(glyph);
            }
        }
    }

    private _writeGlyph(glyph: IDocumentSkeletonGlyph): void {
        this._mix(Token.Object);
        if (glyph.glyphType !== undefined) this._writeNumberField(10, glyph.glyphType);
        if (glyph.streamType !== undefined) this._writeStringField(11, glyph.streamType);
        if (glyph.width !== undefined) this._writeNumberField(12, glyph.width);
        if (glyph.xOffset !== undefined) this._writeNumberField(13, glyph.xOffset);
        if (glyph.left !== undefined) this._writeNumberField(14, glyph.left);
        if (glyph.count !== undefined) this._writeNumberField(15, glyph.count);
        if (glyph.content !== undefined) this._writeStringField(16, glyph.content);
        if (glyph.raw !== undefined) this._writeStringField(17, glyph.raw);
        if (glyph.isJustifiable !== undefined) this._writeBooleanField(18, glyph.isJustifiable);
        if (glyph.bBox !== undefined) {
            this._mix(19);
            if (glyph.bBox === null) {
                this._mix(Token.Null);
            } else {
                this._writeBoundingBox(glyph.bBox);
            }
        }
        if (glyph.adjustability !== undefined) {
            this._mix(20);
            if (glyph.adjustability === null) {
                this._mix(Token.Null);
            } else {
                this._writeAdjustability(glyph.adjustability);
            }
        }
        if (glyph.ts !== undefined) {
            this._mix(21);
            if (glyph.ts === null) {
                this._mix(Token.Null);
            } else {
                this._writeCachedStyle(glyph.ts);
            }
        }
        if (glyph.fontStyle !== undefined) {
            this._mix(22);
            if (glyph.fontStyle === null) {
                this._mix(Token.Null);
            } else {
                this._writeCachedStyle(glyph.fontStyle);
            }
        }
        if (glyph.kerningAdjustment !== undefined) this._writeNumberField(23, glyph.kerningAdjustment);
        if (glyph.autoSpacing !== undefined) {
            this._mix(24);
            this._writeNumberPair(glyph.autoSpacing);
        }
        if (glyph.leadingPunctuationCompression !== undefined) this._writeNumberField(25, glyph.leadingPunctuationCompression);
        if (glyph.glyphId !== undefined) this._writeStringField(26, glyph.glyphId);
        if (glyph.fieldLayoutContent !== undefined) this._writeStringField(27, glyph.fieldLayoutContent);
        if (glyph.referenceSourceBoundary !== undefined) this._writeBooleanField(28, glyph.referenceSourceBoundary);
        if (glyph.suppressLineExpansion !== undefined) this._writeBooleanField(29, glyph.suppressLineExpansion);
        if (glyph.url !== undefined) this._writeStringField(30, glyph.url);
        if (glyph.featureId !== undefined) this._writeStringField(31, glyph.featureId);
        if (glyph.drawingId !== undefined) this._writeStringField(32, glyph.drawingId);
        if (glyph.noteId !== undefined) this._writeStringField(33, glyph.noteId);
        if (glyph.noteSeparator !== undefined) this._writeBooleanField(34, glyph.noteSeparator);
        if (glyph.fauxBoldStrokeWidth !== undefined) this._writeNumberField(35, glyph.fauxBoldStrokeWidth);
        if (glyph.tabLeader !== undefined) {
            this._mix(36);
            this.write(glyph.tabLeader, Node.Value, 0);
        }
        if (glyph.tabAlignedTextWidth !== undefined) this._writeNumberField(37, glyph.tabAlignedTextWidth);
        if (glyph.tabFirstTokenWidth !== undefined) this._writeNumberField(38, glyph.tabFirstTokenWidth);
        if (glyph.tabAlignedNumberWidth !== undefined) this._writeNumberField(39, glyph.tabAlignedNumberWidth);
        if (glyph.textSpacing !== undefined) {
            this._mix(40);
            this.write(glyph.textSpacing, Node.Value, 0);
        }
        this._mix(Token.End);
    }
}

/** Fingerprints the geometry in serializeDocumentSkeletonPage(page, true), normalized for tail reuse. */
export function hashDocumentSkeletonPageGeometry(page: IDocumentSkeletonPage): string {
    const hash = new PageGeometryHash();
    hash.write(page, Node.BodyPage, PAGINATED_OFFSET_NORMALIZATION_ORIGIN - page.st);
    return hash.digest();
}
