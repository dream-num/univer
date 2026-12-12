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

export {
    AddDocCommentDecorationMutation,
    CreateDocTextRangeCommentCommand,
    executeDocTextRangeComment,
    prepareDocTextRangeComment,
} from './commands/commands/create-doc-text-range-comment.command';
export type {
    IAddDocTextRangeCommentParams,
    ICreateDocTextRangeCommentParams,
    IDocCommentDecorationMutationParams,
    IPreparedDocTextRangeComment,
} from './commands/commands/create-doc-text-range-comment.command';
export { DEFAULT_DOC_SUBUNIT_ID } from './common/const';
export { DOCS_THREAD_COMMENT_PLUGIN_CONFIG_KEY } from './config/config';
export type { IUniverDocsThreadCommentConfig } from './config/config';
export { UniverDocsThreadCommentPlugin } from './plugin';
