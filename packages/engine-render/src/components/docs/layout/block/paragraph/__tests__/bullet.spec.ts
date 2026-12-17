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

import type { IBullet, ILists, INestingLevel } from '@univerjs/core';
import { BulletAlignment, ListGlyphType } from '@univerjs/core';
import { describe, expect, it } from 'vitest';
import { dealWithBullet, getDefaultBulletSke } from '../bullet';

function createNestingLevel(overrides: Partial<INestingLevel> = {}): INestingLevel {
    return {
        bulletAlignment: BulletAlignment.START,
        glyphFormat: '%1.',
        startNumber: 1,
        ...overrides,
    };
}

function createLists(nestingLevels: INestingLevel[]): ILists {
    return {
        'test-list': {
            listType: 'test-list',
            nestingLevel: nestingLevels,
        },
    };
}

function createBullet(overrides: Partial<IBullet> = {}): IBullet {
    return {
        listId: 'list-1',
        listType: 'test-list',
        nestingLevel: 0,
        ...overrides,
    };
}

it('uses the document font classification for list-marker glyphs', () => {
    const lists = createLists([createNestingLevel({ textStyle: { ff: 'Authored Roman' } })]);
    const result = dealWithBullet(createBullet(), lists, undefined, undefined, false, undefined, {
        fontFamilyClasses: { 'Authored Roman': 'roman' },
    });
    expect(result?.fontStyle?.fontFamily).toBe('"Authored Roman", serif');
    expect(result?.ts?.ff).toBe('Authored Roman');
});

describe('bullet', () => {
    describe('dealWithBullet', () => {
        it('reads a single placeholder digit and preserves following digits and literal percent signs', () => {
            const lists = createLists([
                createNestingLevel({ glyphType: ListGlyphType.DECIMAL, startNumber: 0, glyphFormat: '%1%' }),
                createNestingLevel({ glyphType: ListGlyphType.DECIMAL, startNumber: 0, glyphFormat: '%135.%2' }),
            ]);
            const first = dealWithBullet(createBullet(), lists)!;
            expect(first.symbol).toBe('1%');
            expect(dealWithBullet(createBullet({ nestingLevel: 1 }), lists, [first])?.symbol).toBe('135.1');
        });

        it('keeps an explicitly unnumbered level empty even when its format contains a counter', () => {
            const lists = createLists([createNestingLevel({ glyphType: ListGlyphType.NONE, glyphFormat: '.%1' })]);
            expect(dealWithBullet(createBullet(), lists)?.symbol).toBe('');
        });

        it('returns undefined when bullet is missing', () => {
            expect(dealWithBullet(undefined, {} as unknown as ILists)).toBeUndefined();
        });

        it('returns undefined when lists is missing', () => {
            expect(dealWithBullet(createBullet(), undefined as unknown as ILists)).toBeUndefined();
        });

        it('falls back to default bullet when list is missing', () => {
            const bullet = createBullet();
            const result = dealWithBullet(bullet, {} as unknown as ILists);
            expect(result).toBeDefined();
            expect(result!.symbol).toBe('\u25CF');
            expect(result!.listId).toBe('list-1');
        });

        it('falls back to default bullet when nestingLevel is missing', () => {
            const bullet = createBullet();
            const lists = {
                'test-list': {
                    listType: 'test-list',
                },
            };
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result).toBeDefined();
            expect(result?.symbol).toBe('\u25CF');
        });

        it('falls back to default bullet when nesting level index is out of bounds', () => {
            const bullet = createBullet({ nestingLevel: 5 });
            const lists = createLists([createNestingLevel()]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result).toBeDefined();
            expect(result?.symbol).toBe('\u25CF');
        });

        it('generates ordered list symbol with glyphFormat', () => {
            const bullet = createBullet();
            const lists = createLists([
                createNestingLevel({ glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL }),
            ]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result).toBeDefined();
            expect(result!.symbol).toBe('2.');
            expect(result!.bulletType).toBe(true);
        });

        it.each([
            [0, '一、'],
            [9, '十、'],
            [10, '十一、'],
            [100, '一百零一、'],
        ])('generates Chinese counting symbol %s', (startNumber, expected) => {
            const bullet = createBullet();
            const lists = createLists([
                createNestingLevel({ glyphFormat: '%1、', glyphType: ListGlyphType.CHINESE_COUNTING, startNumber }),
            ]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result?.symbol).toBe(expected);
        });

        it('uses glyphSymbol directly for unordered list', () => {
            const bullet = createBullet();
            const lists = createLists([
                createNestingLevel({ glyphSymbol: '\u2022' }),
            ]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result).toBeDefined();
            expect(result!.symbol).toBe('\u2022');
            expect(result!.bulletType).toBe(false);
        });

        it('maps a legacy Wingdings character code to its Unicode visual equivalent', () => {
            const bullet = createBullet({ textStyle: { ff: 'Wingdings' } });
            const lists = createLists([
                createNestingLevel({ glyphSymbol: '\u00A7' }),
            ]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result).toBeDefined();
            expect(result!.symbol).toBe('\u25AA');
            expect(result!.ts.ff).toBe('Wingdings');
        });

        it('maps the Wingdings arrow used by PowerPoint bullet lists', () => {
            const bullet = createBullet({ textStyle: { ff: 'Wingdings' } });
            const lists = createLists([
                createNestingLevel({ glyphSymbol: '\u00D8' }),
            ]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result?.symbol).toBe('\u27A2');
            expect(result?.ts.ff).toBe('Wingdings');
            expect(result?.fontStyle?.fontFamily.toLowerCase()).not.toContain('wingdings');
        });

        it('maps the legacy Symbol PUA bullet U+F0B7 to Unicode bullet and strips Symbol from render fontStyle while preserving ts.ff', () => {
            const quoted = dealWithBullet(
                createBullet({ textStyle: { ff: '"Symbol", Arial' } }),
                createLists([createNestingLevel({ glyphSymbol: '\uF0B7' })]) as unknown as ILists
            );
            expect(quoted?.symbol).toBe('\u2022');
            expect(quoted?.ts.ff).toBe('"Symbol", Arial');
            expect(quoted?.fontStyle?.fontFamily).toContain('Arial');
            expect(quoted?.fontStyle?.fontFamily.toLowerCase()).not.toContain('symbol');

            const bare = dealWithBullet(
                createBullet(),
                createLists([createNestingLevel({ glyphSymbol: '\uF0B7', textStyle: { ff: 'Symbol' } })]) as unknown as ILists,
                undefined,
                undefined,
                false,
                { ff: 'Calibri', fs: 11 }
            );
            expect(bare?.symbol).toBe('\u2022');
            expect(bare?.ts.ff).toBe('Symbol');
            expect(bare?.fontStyle?.fontFamily).toContain('Calibri');
            expect(bare?.fontStyle?.fontFamily.toLowerCase()).not.toContain('symbol');

            const bulletOverride = dealWithBullet(
                createBullet({ textStyle: { ff: 'Symbol' } }),
                createLists([createNestingLevel({ glyphSymbol: '\uF0B7' })]) as unknown as ILists,
                undefined,
                undefined,
                false,
                { ff: 'Calibri', fs: 11 }
            );
            expect(bulletOverride?.symbol).toBe('\u2022');
            expect(bulletOverride?.ts.ff).toBe('Symbol');
            expect(bulletOverride?.fontStyle?.fontFamily).toContain('Calibri');
            expect(bulletOverride?.fontStyle?.fontFamily.toLowerCase()).not.toContain('symbol');

            const multiSymbol = dealWithBullet(
                createBullet({ textStyle: { ff: 'Symbol, Wingdings, Arial' } }),
                createLists([createNestingLevel({ glyphSymbol: '\uF0B7' })]) as unknown as ILists
            );
            expect(multiSymbol?.symbol).toBe('\u2022');
            expect(multiSymbol?.fontStyle?.fontFamily).toContain('Arial');
            expect(multiSymbol?.fontStyle?.fontFamily.toLowerCase()).not.toContain('symbol');
            expect(multiSymbol?.fontStyle?.fontFamily.toLowerCase()).not.toContain('wingdings');

            const nestedFallback = dealWithBullet(
                createBullet({ textStyle: { ff: 'Arial' } }),
                createLists([createNestingLevel({ glyphSymbol: '\uF0B7', textStyle: { ff: 'Symbol' } })]) as unknown as ILists,
                undefined,
                undefined,
                false,
                { ff: 'Symbol', fs: 11 }
            );
            expect(nestedFallback?.symbol).toBe('\u2022');
            expect(nestedFallback?.fontStyle?.fontFamily).toContain('Arial');
            expect(nestedFallback?.fontStyle?.fontFamily.toLowerCase()).not.toContain('symbol');
        });

        it('does not remap non-Symbol fonts or unverified Symbol code points', () => {
            const arialPua = dealWithBullet(
                createBullet({ textStyle: { ff: 'Arial' } }),
                createLists([createNestingLevel({ glyphSymbol: '\uF0B7' })]) as unknown as ILists
            );
            expect(arialPua?.symbol).toBe('\uF0B7');
            expect(arialPua?.fontStyle?.fontFamily).toContain('Arial');

            const symbolMiddleDot = dealWithBullet(
                createBullet({ textStyle: { ff: 'Symbol' } }),
                createLists([createNestingLevel({ glyphSymbol: '\u00B7' })]) as unknown as ILists
            );
            expect(symbolMiddleDot?.symbol).toBe('\u00B7');
            expect(symbolMiddleDot?.fontStyle?.fontFamily).toContain('Symbol');

            const symbolF0A7 = dealWithBullet(
                createBullet({ textStyle: { ff: 'Symbol' } }),
                createLists([createNestingLevel({ glyphSymbol: '\uF0A7' })]) as unknown as ILists
            );
            expect(symbolF0A7?.symbol).toBe('\uF0A7');
        });

        it('preserves explicitly requested compact spacing', () => {
            const bullet = createBullet();
            const lists = createLists([createNestingLevel({ glyphSymbol: '\u2022' })]);
            const result = dealWithBullet(
                bullet,
                lists as unknown as ILists,
                undefined,
                undefined,
                true,
                { fs: 15 }
            );
            expect(result!.compactSpacing).toBe(true);
            expect(result!.preserveTextLineHeight).toBe(true);
            expect(result!.ts.fs).toBe(15);
        });

        it('handles multi-level glyphFormat', () => {
            const bullet = createBullet({ nestingLevel: 1 });
            const lists = createLists([
                createNestingLevel({ glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL }),
                createNestingLevel({ glyphFormat: '%1.%2.', glyphType: ListGlyphType.DECIMAL }),
            ]);
            const listLevelAncestors: Array<Record<string, unknown> | null> = [
                { startIndexItem: 2, symbol: '2.' },
                null,
            ];
            const result = dealWithBullet(bullet, lists as unknown as ILists, listLevelAncestors as unknown as Parameters<typeof dealWithBullet>[2]);
            expect(result).toBeDefined();
            expect(result?.symbol).toBe('2.2.');
        });

        it('renders legal numbering placeholders as decimal values', () => {
            const bullet = createBullet({ nestingLevel: 1 });
            const lists = createLists([
                createNestingLevel({ glyphType: ListGlyphType.UPPER_ROMAN }),
                createNestingLevel({
                    glyphFormat: '%1.%2.',
                    glyphType: ListGlyphType.DECIMAL,
                    isLegal: true,
                }),
            ]);
            const listLevelAncestors: Array<Record<string, unknown> | null> = [
                { startIndexItem: 3, startNumber: 0, symbol: 'III.' },
                null,
            ];

            const result = dealWithBullet(
                bullet,
                lists as unknown as ILists,
                listLevelAncestors as unknown as Parameters<typeof dealWithBullet>[2]
            );

            expect(result?.symbol).toBe('2.2.');
        });

        it('merges textStyle from bullet and nestingLevel', () => {
            const bullet = createBullet({ textStyle: { fs: 14 } });
            const lists = createLists([
                createNestingLevel({ textStyle: { ff: 'Arial' }, glyphType: ListGlyphType.DECIMAL }),
            ]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result).toBeDefined();
            expect(result!.ts.fs).toBe(14);
            expect(result!.ts.ff).toBe('Arial');
        });

        it('inherits paragraph text style when the bullet has no explicit style', () => {
            const bullet = createBullet();
            const lists = createLists([createNestingLevel({ glyphSymbol: '\u2022' })]);

            const result = dealWithBullet(
                bullet,
                lists as unknown as ILists,
                undefined,
                undefined,
                true,
                { ff: 'Arial', fs: 24 }
            );

            expect(result!.ts.ff).toBe('Arial');
            expect(result!.ts.fs).toBe(24);
        });

        it('includes paragraphProperties from nestingLevel', () => {
            const bullet = createBullet();
            const lists = createLists([
                createNestingLevel({
                    glyphType: ListGlyphType.DECIMAL,
                    paragraphProperties: {
                        indentFirstLine: { v: 10 },
                    },
                }),
            ]);
            const result = dealWithBullet(bullet, lists as unknown as ILists);
            expect(result).toBeDefined();
            expect(result!.paragraphProperties).toBeDefined();
        });

        it('inherits startIndexItem from listLevelAncestors', () => {
            const bullet = createBullet();
            const lists = createLists([
                createNestingLevel({ glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL }),
            ]);
            const listLevelAncestors: Array<Record<string, unknown> | null> = [
                { startIndexItem: 5, symbol: '5.' },
            ];
            const result = dealWithBullet(bullet, lists as unknown as ILists, listLevelAncestors as unknown as Parameters<typeof dealWithBullet>[2]);
            expect(result).toBeDefined();
            expect(result?.startIndexItem).toBe(6);
        });

        it('restarts an ordered sequence without changing the parent level counter', () => {
            const lists = createLists([
                createNestingLevel({ glyphFormat: '%1.', glyphType: ListGlyphType.DECIMAL, startNumber: 0 }),
                createNestingLevel({ glyphFormat: '%2.', glyphType: ListGlyphType.LOWER_LETTER, startNumber: 0 }),
            ]);
            const listLevelAncestors: Array<Record<string, unknown> | null> = [
                { startIndexItem: 3, startNumber: 0, symbol: '2.' },
                { startIndexItem: 3, startNumber: 0, symbol: 'b.' },
            ];

            const restarted = dealWithBullet(
                createBullet({ nestingLevel: 1, startNumber: 0 }),
                lists as unknown as ILists,
                listLevelAncestors as unknown as Parameters<typeof dealWithBullet>[2]
            );

            expect(restarted?.symbol).toBe('a.');
            expect(restarted?.startIndexItem).toBe(2);
            expect(restarted?.startNumber).toBe(0);
            expect(listLevelAncestors[0]?.startIndexItem).toBe(3);
        });
    });

    describe('getDefaultBulletSke', () => {
        it('returns a default bullet skeleton without an absolute font style', () => {
            const result = getDefaultBulletSke('list-default');
            expect(result.listId).toBe('list-default');
            expect(result.symbol).toBe('\u25CF');
            expect(result.ts.ff).toBeUndefined();
            expect(result.ts.fs).toBeUndefined();
            expect(result.startIndexItem).toBe(1);
            expect(result.paragraphProperties).toMatchObject({
                hanging: { v: 21 },
                indentStart: { v: 21 },
            });
        });

        it('uses custom startIndex', () => {
            const result = getDefaultBulletSke('list-default', 10);
            expect(result.startIndexItem).toBe(10);
        });
    });
});
