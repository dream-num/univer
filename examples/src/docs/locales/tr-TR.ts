import { mergeLocales } from '@univerjs/core';
import core from '@univerjs/preset-docs-core/locales/tr-TR';
import drawing from '@univerjs/preset-docs-drawing/locales/tr-TR';
import hyperLink from '@univerjs/preset-docs-hyper-link/locales/tr-TR';
import threadComment from '@univerjs/preset-docs-thread-comment/locales/tr-TR';

export default mergeLocales(
    core,
    drawing,
    hyperLink,
    threadComment
);
