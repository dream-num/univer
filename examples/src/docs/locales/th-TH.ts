import { mergeLocales } from '@univerjs/core';
import core from '@univerjs/preset-docs-core/locales/th-TH';
import drawing from '@univerjs/preset-docs-drawing/locales/th-TH';
import hyperLink from '@univerjs/preset-docs-hyper-link/locales/th-TH';
import threadComment from '@univerjs/preset-docs-thread-comment/locales/th-TH';

export default mergeLocales(
    core,
    drawing,
    hyperLink,
    threadComment
);
