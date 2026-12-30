import { mergeLocales } from '@univerjs/core';
import conditionalFormatting from '@univerjs/preset-sheets-conditional-formatting/locales/th-TH';
import core from '@univerjs/preset-sheets-core/locales/th-TH';
import dataValidation from '@univerjs/preset-sheets-data-validation/locales/th-TH';
import drawing from '@univerjs/preset-sheets-drawing/locales/th-TH';
import filter from '@univerjs/preset-sheets-filter/locales/th-TH';
import findReplace from '@univerjs/preset-sheets-find-replace/locales/th-TH';
import hyperLink from '@univerjs/preset-sheets-hyper-link/locales/th-TH';
import note from '@univerjs/preset-sheets-note/locales/th-TH';
import sort from '@univerjs/preset-sheets-sort/locales/th-TH';
import table from '@univerjs/preset-sheets-table/locales/th-TH';
import threadComment from '@univerjs/preset-sheets-thread-comment/locales/th-TH';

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
