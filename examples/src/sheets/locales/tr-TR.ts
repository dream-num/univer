import { mergeLocales } from '@univerjs/core';
import conditionalFormatting from '@univerjs/preset-sheets-conditional-formatting/locales/tr-TR';
import core from '@univerjs/preset-sheets-core/locales/tr-TR';
import dataValidation from '@univerjs/preset-sheets-data-validation/locales/tr-TR';
import drawing from '@univerjs/preset-sheets-drawing/locales/tr-TR';
import filter from '@univerjs/preset-sheets-filter/locales/tr-TR';
import findReplace from '@univerjs/preset-sheets-find-replace/locales/tr-TR';
import hyperLink from '@univerjs/preset-sheets-hyper-link/locales/tr-TR';
import note from '@univerjs/preset-sheets-note/locales/tr-TR';
import sort from '@univerjs/preset-sheets-sort/locales/tr-TR';
import table from '@univerjs/preset-sheets-table/locales/tr-TR';
import threadComment from '@univerjs/preset-sheets-thread-comment/locales/tr-TR';

export default mergeLocales(
    core,
    drawing,
    conditionalFormatting,
    dataValidation,
    filter,
    findReplace,
    hyperLink,
    note,
    sort,
    table,
    threadComment
);
