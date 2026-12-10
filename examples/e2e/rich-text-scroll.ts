import type { ICellData, ITextRun } from '@univerjs/core';
import { BooleanNumber, HorizontalAlign, LocaleType, TextDecoration, WrapStrategy } from '@univerjs/core';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import enUS from '@univerjs/preset-sheets-core/locales/en-US';
import { createUniver } from '@univerjs/presets';

function richCell(text: string, runs: number, shrink: boolean): ICellData {
    const textRuns: ITextRun[] = Array.from({ length: runs }, (_, i) => ({
        st: Math.floor(i * text.length / runs),
        ed: Math.floor((i + 1) * text.length / runs),
        ts: { bl: i % 2 ? BooleanNumber.FALSE : BooleanNumber.TRUE },
    }));
    return {
        s: { ff: 'Arial', fs: 10, tb: WrapStrategy.CLIP, stf: shrink ? BooleanNumber.TRUE : BooleanNumber.FALSE },
        p: { id: crypto.randomUUID(), documentStyle: {}, body: { dataStream: `${text}\r\n`, paragraphs: [{ startIndex: text.length, paragraphId: 'p' }], textRuns } },
    };
}

const { univer, univerAPI } = createUniver({
    locale: LocaleType.EN_US,
    locales: { [LocaleType.EN_US]: enUS },
    presets: [UniverSheetsCorePreset({ container: 'app' })],
});
const text = 'Rich text scroll sample';
const params = new URLSearchParams(location.search);
const denseShrink = params.has('dense-shrink');
const wave = params.has('wave');
const allDecorated = wave || params.has('all-decorated');
const decorationColor = '#7246ab';
const runs = Number(params.get('runs') ?? 1);
const cells = Array.from({ length: denseShrink ? 100 : 48 }, (_, row) => Array.from({ length: 20 }, (_, col) => {
    const cell = richCell(denseShrink ? `R${row + 1} C${col + 1} · ${wave ? '好👨‍👨‍👦ी שָׁל :) Rôj' : 'Sample text'}` : text, runs, denseShrink || col === 0);
    if (wave) Object.assign(cell.s!, { ht: HorizontalAlign.CENTER, it: BooleanNumber.TRUE });
    if (denseShrink && (allDecorated || (row % 4 === 0 && col % 2 === 0))) {
        const styles = cell.p!.body!.textRuns!;
        styles[0].ts!.ul = allDecorated
            ? { s: BooleanNumber.TRUE, c: BooleanNumber.FALSE, cl: { rgb: decorationColor } }
            : { s: BooleanNumber.TRUE };
        styles[styles.length - 1].ts!.st = { s: BooleanNumber.TRUE };
        if (wave) {
            styles[0].ts!.ul.t = TextDecoration.WAVE;
            styles[styles.length - 1].ts!.st!.t = TextDecoration.WAVE;
        }
    }
    return cell;
}));
const book = univerAPI.createWorkbook({
    id: 'scroll-test',
    sheetOrder: ['sheet'],
    sheets: { sheet: {
        id: 'sheet',
        name: 'Rich text',
        rowCount: cells.length,
        columnCount: 20,
        defaultRowHeight: 27,
        defaultColumnWidth: 112,
        cellData: cells,
        ...(denseShrink ? {
            // Isolate text repairs from platform-specific gridline repainting.
            showGridlines: BooleanNumber.FALSE,
            mergeData: [{ startRow: 5, endRow: 20, startColumn: 0, endColumn: 8 }],
        } : {}),
    } },
});

export { book, decorationColor, richCell, runs, univer };
